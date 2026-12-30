import { createHash, randomBytes } from "node:crypto";
import { and, eq, ne, sql } from "drizzle-orm";
import { apiKeys, bins, customers, getDb, items, site, stock, users } from "@/db";
import { checkPassword, hashPassword } from "@/lib/crypto";
import { RuleError } from "@/lib/errors";
import { m } from "@/lib/i18n/message";
import type { Role } from "@/lib/permissions";
import { must, need, note, type Ctx } from "./context";

const digest = (key: string) => createHash("sha256").update(key).digest("hex");
/** The key itself is shown once. Only its fingerprint is kept. */
export async function createKey(ctx: Ctx, name: string) {
  need(ctx, "plan");
  const key = `lb_${randomBytes(24).toString("base64url")}`;
  await ctx.tx.insert(apiKeys).values({ name, hash: digest(key) });
  return key;
}
export async function removeKey(ctx: Ctx, id: number) { need(ctx, "plan"); await ctx.tx.delete(apiKeys).where(eq(apiKeys.id, id)); }
export async function keyOwner(key: string) {
  const [row] = await getDb().update(apiKeys).set({ usedAt: new Date() }).where(eq(apiKeys.hash, digest(key))).returning();
  return row ?? null;
}

const MIN = 10;
const long = (password: string) => { if (password.length < MIN) throw new RuleError(m("A password needs at least {n} characters.", { n: MIN })); return hashPassword(password); };
export async function saveUser(ctx: Ctx, input: { name: string; email: string; role: Role; active: boolean; password: string }, id?: number) {
  need(ctx, "plan");
  const email = input.email.trim().toLowerCase();
  const [same] = await ctx.tx.select().from(users).where(and(eq(users.email, email), id ? ne(users.id, id) : undefined));
  if (same) throw new RuleError("Somebody already uses this email.");
  if (id === undefined) { await ctx.tx.insert(users).values({ name: input.name, email, role: input.role, passwordHash: long(input.password) }); return; }
  if (id === ctx.user.id && (input.role !== "manager" || !input.active)) throw new RuleError("You cannot take your own access away.");
  await ctx.tx.update(users).set({ name: input.name, email, role: input.role, active: input.active, ...(input.password ? { passwordHash: long(input.password), passwordChangedAt: ctx.at, failedLogins: 0, lockedUntil: null } : {}) }).where(eq(users.id, id));
}
export async function changePassword(ctx: Ctx, old: string, next: string) {
  const me = must((await ctx.tx.select().from(users).where(eq(users.id, ctx.user.id)))[0]);
  if (!checkPassword(old, me.passwordHash)) throw new RuleError("The current password is wrong.");
  await ctx.tx.update(users).set({ passwordHash: long(next), passwordChangedAt: ctx.at }).where(eq(users.id, me.id));
}

export type ItemInput = { sku: string; name: string; barcode: string; grams: number; millilitres: number; dated: boolean; face: string; faceMin: number; faceMax: number; active: boolean };
export async function saveItem(ctx: Ctx, input: ItemInput, id?: number) {
  need(ctx, "plan");
  const sku = input.sku.trim().toUpperCase(), barcode = input.barcode.trim().toUpperCase();
  const [same] = await ctx.tx.select().from(items).where(and(sql`(${items.sku} = ${sku} or ${items.barcode} = ${barcode})`, id ? ne(items.id, id) : undefined));
  if (same) throw new RuleError(m("{item} already has this number or barcode.", { item: same.name }));
  let faceBinId: number | null = null;
  if (input.face.trim()) {
    const code = input.face.trim().toUpperCase(), [bin] = await ctx.tx.select().from(bins).where(eq(bins.code, code));
    if (bin?.kind !== "face") throw new RuleError(m("{bin} is not a place that can be reached by hand.", { bin: code }));
    const [owner] = await ctx.tx.select().from(items).where(and(eq(items.faceBinId, bin.id), id ? ne(items.id, id) : undefined));
    if (owner) throw new RuleError(m("{bin} is the face of {item}.", { bin: code, item: owner.name }));
    if (input.faceMax < 1 || input.faceMin >= input.faceMax) throw new RuleError("The most a face holds has to be more than the point where it is refilled.");
    faceBinId = bin.id;
  }
  const values = { sku, barcode, name: input.name, grams: input.grams, millilitres: input.millilitres, dated: input.dated, faceBinId, faceMin: faceBinId ? input.faceMin : 0, faceMax: faceBinId ? input.faceMax : 0, active: input.active };
  if (id === undefined) return (await ctx.tx.insert(items).values(values).returning())[0]!.id;
  const [old] = await ctx.tx.select().from(items).where(eq(items.id, id)).for("update");
  if (old!.faceBinId && old!.faceBinId !== faceBinId) {
    const [left] = await ctx.tx.select().from(stock).where(eq(stock.binId, old!.faceBinId));
    if (left) throw new RuleError("The old face still holds pieces. Move or count them away first.");
  }
  await ctx.tx.update(items).set(values).where(eq(items.id, id));
  return id;
}
export async function saveCustomer(ctx: Ctx, input: { name: string; address: string; phone: string }, id: number) {
  need(ctx, "plan");
  await ctx.tx.update(customers).set(input).where(eq(customers.id, id));
}
/** The racks can grow. They cannot shrink, because places may hold goods. */
export async function saveSite(ctx: Ctx, input: { name: string; aisles: number; bays: number; levels: number; bayMetres: number; aisleMetres: number; totesPerCart: number; toteLitres: number }) {
  need(ctx, "plan");
  const [old] = await ctx.tx.select().from(site).for("update");
  if (old && (input.aisles < old.aisles || input.bays < old.bays || input.levels < old.levels)) throw new RuleError("The racks can only grow. Their places may hold goods.");
  await ctx.tx.insert(site).values({ id: 1, ...input }).onConflictDoUpdate({ target: site.id, set: input });
  const rows: (typeof bins.$inferInsert)[] = [{ code: "DOCK", kind: "dock", aisle: 1, bay: 0, level: 0 }, { code: "RETURNS", kind: "returns", aisle: 1, bay: 0, level: 0 }];
  for (let a = 1; a <= input.aisles; a++) for (let b = 1; b <= input.bays; b++) for (let l = 1; l <= input.levels; l++) rows.push({ code: `${String.fromCharCode(64 + a)}-${String(b).padStart(2, "0")}-${l}`, kind: l <= 2 ? "face" : "bulk", aisle: a, bay: b, level: l });
  for (let i = 0; i < rows.length; i += 1000) await ctx.tx.insert(bins).values(rows.slice(i, i + 1000)).onConflictDoNothing();
  await note(ctx, "SITE", "Racks changed");
}
export const drivers = () => getDb().select({ id: users.id, name: users.name }).from(users).where(and(eq(users.role, "driver"), eq(users.active, true))).orderBy(users.name);
