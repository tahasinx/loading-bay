import { and, asc, eq, gt, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { bins, items, moves, picks, receiptLines, receipts, stock, tasks, type MoveKind } from "@/db";
import { RuleError } from "@/lib/errors";
import { isoDate } from "@/lib/format";
import { m } from "@/lib/i18n/message";
import { must, need, nextNo, note, type Ctx } from "./context";

export type Lot = { lot: string; expires: string | null; qty: number };

/** Takes pieces out of a bin, those that expire first before all others. */
export async function take(ctx: Ctx, binId: number, itemId: number, qty: number, lot?: string): Promise<Lot[]> {
  const rows = await ctx.tx.select().from(stock).where(and(eq(stock.binId, binId), eq(stock.itemId, itemId), gt(stock.qty, 0), lot === undefined ? undefined : eq(stock.lot, lot)))
    .orderBy(sql`${stock.expires} asc nulls last`, asc(stock.id)).for("update");
  const there = rows.reduce((s, r) => s + r.qty, 0);
  if (there < qty) {
    const [bin] = await ctx.tx.select().from(bins).where(eq(bins.id, binId));
    throw new RuleError(m("Only {n} pieces are booked in {bin}.", { n: there, bin: bin!.code }));
  }
  const taken: Lot[] = [];
  for (const row of rows) {
    const n = Math.min(row.qty, qty - taken.reduce((s, t) => s + t.qty, 0));
    if (n === 0) break;
    await ctx.tx.update(stock).set({ qty: row.qty - n }).where(eq(stock.id, row.id));
    taken.push({ lot: row.lot, expires: row.expires, qty: n });
  }
  await ctx.tx.delete(stock).where(and(eq(stock.binId, binId), eq(stock.itemId, itemId), eq(stock.qty, 0)));
  return taken;
}
export async function put(ctx: Ctx, binId: number, itemId: number, lots: Lot[]) {
  for (const l of lots) await ctx.tx.insert(stock).values({ binId, itemId, ...l }).onConflictDoUpdate({ target: [stock.binId, stock.itemId, stock.lot], set: { qty: sql`${stock.qty} + ${l.qty}` } });
}
export async function book(ctx: Ctx, kind: MoveKind, itemId: number, lots: Lot[], fromBinId: number | null, toBinId: number | null, ref = "") {
  if (lots.length) await ctx.tx.insert(moves).values(lots.map((l) => ({ at: ctx.at, userId: ctx.user.id, kind, itemId, ...l, fromBinId, toBinId, ref })));
}
export async function binByCode(ctx: Ctx, code: string) {
  const [bin] = await ctx.tx.select().from(bins).where(eq(bins.code, code.trim().toUpperCase()));
  if (!bin) throw new RuleError(m("There is no place called {code}.", { code: code.trim().toUpperCase() || "?" }));
  return bin;
}
export const special = async (ctx: Ctx, kind: "dock" | "returns") => must((await ctx.tx.select().from(bins).where(eq(bins.kind, kind)))[0]);

/**
 * What can still be promised, by item and bin: pieces that are there and not expired, less those that open walks
 * and refills will take, plus what a refill will bring to the face.
 */
export async function free(ctx: Ctx, itemIds: number[]) {
  const map = new Map<number, Map<number, { binId: number; code: string; kind: string; aisle: number; bay: number; qty: number; expires: string | null }>>();
  if (itemIds.length === 0) return map;
  const all = [...new Set(itemIds)].sort((a, b) => a - b);
  // Whoever promises stock first holds these rows, so two runs cannot promise the same piece.
  await ctx.tx.select({ id: items.id }).from(items).where(inArray(items.id, all)).orderBy(asc(items.id)).for("update");
  const rows = await ctx.tx.select({ s: stock, b: bins }).from(stock).innerJoin(bins, eq(bins.id, stock.binId))
    .where(and(inArray(stock.itemId, all), inArray(bins.kind, ["face", "bulk"]), or(isNull(stock.expires), gt(stock.expires, isoDate(ctx.at))),
      // A picker found less here than the books say. Promise nothing from it until somebody has counted.
      sql`not exists (select 1 from ${tasks} t where t.kind = 'count' and t.status in ('open', 'check') and t.ref <> '' and t.from_bin_id = ${stock.binId} and t.item_id = ${stock.itemId})`));
  const cell = (itemId: number, b: { id: number; code: string; kind: string; aisle: number; bay: number }) => {
    const of = map.get(itemId) ?? map.set(itemId, new Map()).get(itemId)!;
    return of.get(b.id) ?? of.set(b.id, { binId: b.id, code: b.code, kind: b.kind, aisle: b.aisle, bay: b.bay, qty: 0, expires: null }).get(b.id)!;
  };
  for (const { s, b } of rows) { const c = cell(s.itemId, b); c.qty += s.qty; if (s.expires && (!c.expires || s.expires < c.expires)) c.expires = s.expires; }
  const wanted = await ctx.tx.select({ itemId: picks.itemId, b: bins, qty: picks.qty }).from(picks).innerJoin(bins, eq(bins.id, picks.binId)).where(and(eq(picks.status, "open"), inArray(picks.itemId, all)));
  for (const w of wanted) cell(w.itemId, w.b).qty -= w.qty;
  const refills = await ctx.tx.select().from(tasks).where(and(eq(tasks.kind, "refill"), eq(tasks.status, "open"), inArray(tasks.itemId, all)));
  if (refills.length) {
    const known = new Map((await ctx.tx.select().from(bins).where(inArray(bins.id, refills.flatMap((r) => [r.fromBinId, r.toBinId!])))).map((b) => [b.id, b]));
    for (const r of refills) { cell(r.itemId, known.get(r.fromBinId)!).qty -= r.qty; cell(r.itemId, known.get(r.toBinId!)!).qty += r.qty; }
  }
  return map;
}
export const firstToExpire = (a: { expires: string | null; code: string }, b: { expires: string | null; code: string }) => (a.expires ?? "9").localeCompare(b.expires ?? "9") || a.code.localeCompare(b.code);

/** Brings pieces down from the bulk racks until the face holds `wanted` more. */
export async function refill(ctx: Ctx, item: typeof items.$inferSelect, wanted: number, urgent: boolean, ref = "") {
  if (!item.faceBinId) return;
  const from = [...((await free(ctx, [item.id])).get(item.id)?.values() ?? [])].filter((c) => c.kind === "bulk" && c.qty > 0).sort(firstToExpire);
  for (const c of from) {
    if (wanted <= 0) break;
    const qty = Math.min(c.qty, wanted);
    await ctx.tx.insert(tasks).values({ kind: "refill", itemId: item.id, fromBinId: c.binId, toBinId: item.faceBinId, qty, urgent, createdAt: ctx.at, ref });
    wanted -= qty;
  }
}
/** Tops up a face that ran low, once. */
export async function topUp(ctx: Ctx, itemId: number) {
  const [item] = await ctx.tx.select().from(items).where(eq(items.id, itemId));
  if (!item?.faceBinId || item.faceMax === 0) return;
  // While a face waits for a count nobody knows what it holds. The count tops it up.
  const [doubt] = await ctx.tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.kind, "count"), inArray(tasks.status, ["open", "check"]), ne(tasks.ref, ""), eq(tasks.fromBinId, item.faceBinId)));
  if (doubt) return;
  const face = (await free(ctx, [itemId])).get(itemId)?.get(item.faceBinId)?.qty ?? 0;
  if (face < item.faceMin) await refill(ctx, item, item.faceMax - face, false);
}

/** Fast goods go straight to an empty face, all else to a bulk place as near to the face as possible. */
export async function placeFor(ctx: Ctx, item: typeof items.$inferSelect, qty: number, lot: string) {
  if (item.faceBinId) {
    const [now] = await ctx.tx.select({ n: sql<number>`coalesce(sum(${stock.qty}), 0)::int` }).from(stock).where(eq(stock.binId, item.faceBinId));
    const [coming] = await ctx.tx.select({ n: sql<number>`coalesce(sum(${tasks.qty}), 0)::int` }).from(tasks).where(and(eq(tasks.toBinId, item.faceBinId), eq(tasks.status, "open")));
    if (now!.n + coming!.n + qty <= item.faceMax) return item.faceBinId;
  }
  const [face] = item.faceBinId ? await ctx.tx.select().from(bins).where(eq(bins.id, item.faceBinId)) : [];
  const same = await ctx.tx.select({ id: bins.id }).from(stock).innerJoin(bins, eq(bins.id, stock.binId)).where(and(eq(bins.kind, "bulk"), eq(stock.itemId, item.id), eq(stock.lot, lot)));
  if (same[0]) return same[0].id;
  const [empty] = await ctx.tx.select({ id: bins.id }).from(bins).where(and(eq(bins.kind, "bulk"),
    sql`not exists (select 1 from ${stock} s where s.bin_id = "bins"."id")`, sql`not exists (select 1 from ${tasks} t where t.to_bin_id = "bins"."id" and t.status = 'open')`))
    .orderBy(sql`abs(${bins.aisle} - ${face?.aisle ?? 1}) * 3 + abs(${bins.bay} - ${face?.bay ?? 1}) + ${bins.level}`, asc(bins.id)).limit(1);
  return empty?.id ?? null;
}
async function toPutAway(ctx: Ctx, itemId: number, lots: Lot[], fromBinId: number, ref: string) {
  const [item] = await ctx.tx.select().from(items).where(eq(items.id, itemId));
  for (const l of lots) await ctx.tx.insert(tasks).values({ kind: "putaway", itemId, fromBinId, toBinId: await placeFor(ctx, item!, l.qty, l.lot), lot: l.lot, qty: l.qty, createdAt: ctx.at, ref });
}
/** Goods that came back, or were picked for an order that was cancelled. */
export async function bringBack(ctx: Ctx, itemId: number, lots: Lot[], ref: string) {
  const bin = await special(ctx, "returns");
  await put(ctx, bin.id, itemId, lots);
  await book(ctx, "return", itemId, lots, null, bin.id, ref);
  await toPutAway(ctx, itemId, lots, bin.id, ref);
}

export type ReceiptInput = { supplier: string; expectedOn: string; lines: { itemId: number; qty: number }[] };
export async function createReceipt(ctx: Ctx, input: ReceiptInput) {
  need(ctx, "plan");
  if (input.lines.length === 0) throw new RuleError("Add at least one item.");
  const no = await nextNo(ctx, "IN");
  const [r] = await ctx.tx.insert(receipts).values({ no, supplier: input.supplier, expectedOn: input.expectedOn, createdAt: ctx.at }).returning();
  await ctx.tx.insert(receiptLines).values(input.lines.map((l) => ({ receiptId: r!.id, itemId: l.itemId, expected: l.qty })));
  await note(ctx, no, "Announced");
  return r!;
}
export async function receiveLine(ctx: Ctx, input: { lineId: number; qty: number; lot: string; expires: string | null }) {
  need(ctx, "work");
  const row = must((await ctx.tx.select({ l: receiptLines, r: receipts, i: items }).from(receiptLines).innerJoin(receipts, eq(receipts.id, receiptLines.receiptId)).innerJoin(items, eq(items.id, receiptLines.itemId)).where(eq(receiptLines.id, input.lineId)).for("update", { of: receiptLines }))[0]);
  if (row.r.status === "done") throw new RuleError("This delivery is already closed.");
  if (row.i.dated && (!input.lot || !input.expires)) throw new RuleError(m("{item} needs a batch and an expiry date.", { item: row.i.name }));
  if (input.expires && input.expires <= isoDate(ctx.at)) throw new RuleError("These goods have already expired. Do not take them in.");
  if (row.l.received + input.qty > row.l.expected * 1.1) throw new RuleError(m("Only {n} were announced. Ask a manager before taking more.", { n: row.l.expected }));
  const [other] = await ctx.tx.select().from(stock).where(and(eq(stock.itemId, row.i.id), eq(stock.lot, input.lot), sql`${stock.expires} is distinct from ${input.expires}::date`)).limit(1);
  if (other && input.lot) throw new RuleError(m("Batch {lot} is already here with another expiry date.", { lot: input.lot }));
  const dock = await special(ctx, "dock"), lots = [{ lot: input.lot, expires: input.lot || input.expires ? input.expires : null, qty: input.qty }];
  await put(ctx, dock.id, row.i.id, lots);
  await book(ctx, "receive", row.i.id, lots, null, dock.id, row.r.no);
  await toPutAway(ctx, row.i.id, lots, dock.id, row.r.no);
  await ctx.tx.update(receiptLines).set({ received: row.l.received + input.qty }).where(eq(receiptLines.id, row.l.id));
  if (row.r.status === "expected") await ctx.tx.update(receipts).set({ status: "arrived" }).where(eq(receipts.id, row.r.id));
}
export async function closeReceipt(ctx: Ctx, id: number) {
  need(ctx, "work");
  const [r] = await ctx.tx.update(receipts).set({ status: "done", closedAt: ctx.at }).where(and(eq(receipts.id, id), eq(receipts.status, "arrived"))).returning();
  if (!r) throw new RuleError("Take in the goods first.");
  const lines = await ctx.tx.select().from(receiptLines).where(eq(receiptLines.receiptId, id));
  const missing = lines.reduce((s, l) => s + Math.max(0, l.expected - l.received), 0);
  await note(ctx, r.no, missing ? m("Closed, {n} pieces missing", { n: missing }) : "Closed, complete");
}

/** Puts goods away or refills a face. The scanned code says where they really went. */
export async function carry(ctx: Ctx, id: number, code: string) {
  need(ctx, "work");
  const task = must((await ctx.tx.select().from(tasks).where(and(eq(tasks.id, id), ne(tasks.kind, "count"))).for("update"))[0]);
  if (task.status !== "open") throw new RuleError("Somebody has already done this.");
  const [item] = await ctx.tx.select().from(items).where(eq(items.id, task.itemId));
  const to = await binByCode(ctx, code);
  if (task.kind === "refill" && to.id !== task.toBinId) throw new RuleError("This is the wrong place. A refill has to go to the face.");
  if (to.kind === "dock" || to.kind === "returns") throw new RuleError("Goods cannot stay here. Take them to a rack.");
  if (to.kind === "face" && to.id !== item!.faceBinId) throw new RuleError(m("{bin} is the face of another item.", { bin: to.code }));
  const [stranger] = to.kind === "bulk" ? await ctx.tx.select({ name: items.name }).from(stock).innerJoin(items, eq(items.id, stock.itemId)).where(and(eq(stock.binId, to.id), ne(stock.itemId, task.itemId))) : [];
  if (stranger) throw new RuleError(m("{bin} already holds {item}.", { bin: to.code, item: stranger.name }));
  const lots = await take(ctx, task.fromBinId, task.itemId, task.qty, task.kind === "putaway" ? task.lot : undefined);
  await put(ctx, to.id, task.itemId, lots);
  await book(ctx, task.kind as "putaway" | "refill", task.itemId, lots, task.fromBinId, to.id, task.ref);
  await ctx.tx.update(tasks).set({ status: "done", doneAt: ctx.at, userId: ctx.user.id, toBinId: to.id }).where(eq(tasks.id, id));
}

export async function askForCount(ctx: Ctx, binId: number, itemId: number, ref = "") {
  const [open] = await ctx.tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.kind, "count"), inArray(tasks.status, ["open", "check"]), eq(tasks.fromBinId, binId), eq(tasks.itemId, itemId)));
  if (!open) await ctx.tx.insert(tasks).values({ kind: "count", fromBinId: binId, itemId, createdAt: ctx.at, ref });
}
/** The places that nobody has counted for longest. */
export async function countList(ctx: Ctx, howMany: number) {
  need(ctx, "plan");
  const rows = await ctx.tx.selectDistinctOn([bins.id], { binId: bins.id, itemId: stock.itemId, countedAt: bins.countedAt }).from(bins).innerJoin(stock, eq(stock.binId, bins.id)).where(and(inArray(bins.kind, ["face", "bulk"]),
    sql`not exists (select 1 from ${tasks} t where t.kind = 'count' and t.status in ('open', 'check') and t.from_bin_id = ${bins.id})`)).orderBy(asc(bins.id));
  const next = rows.sort((a, b) => (a.countedAt?.getTime() ?? 0) - (b.countedAt?.getTime() ?? 0) || a.binId - b.binId).slice(0, howMany);
  for (const r of next) await askForCount(ctx, r.binId, r.itemId);
  return next.length;
}
async function setCounted(ctx: Ctx, task: typeof tasks.$inferSelect, found: number) {
  const rows = await ctx.tx.select().from(stock).where(and(eq(stock.binId, task.fromBinId), eq(stock.itemId, task.itemId))).orderBy(sql`${stock.expires} desc nulls first`, asc(stock.id)).for("update");
  const there = rows.reduce((s, r) => s + r.qty, 0);
  if (found < there) await book(ctx, "count", task.itemId, await take(ctx, task.fromBinId, task.itemId, there - found), task.fromBinId, null, `C-${task.id}`);
  if (found > there) {
    const lots = [{ lot: rows[0]?.lot ?? "", expires: rows[0]?.expires ?? null, qty: found - there }];
    await put(ctx, task.fromBinId, task.itemId, lots);
    await book(ctx, "count", task.itemId, lots, null, task.fromBinId, `C-${task.id}`);
  }
}
/** A count that agrees with the books ends there. One that does not needs a second person, and a manager if they differ too. */
export async function count(ctx: Ctx, id: number, found: number) {
  need(ctx, "work");
  const task = must((await ctx.tx.select().from(tasks).where(and(eq(tasks.id, id), eq(tasks.kind, "count"))).for("update"))[0]);
  if (task.status !== "open" && !(task.status === "check" && ctx.user.role === "manager")) throw new RuleError(task.status === "check" ? "Two counts differ. A manager has to count now." : "Somebody has already done this.");
  if (task.found !== null && task.foundBy === ctx.user.id && ctx.user.role !== "manager") throw new RuleError("The second count has to come from somebody else.");
  const [now] = await ctx.tx.select({ n: sql<number>`coalesce(sum(${stock.qty}), 0)::int` }).from(stock).where(and(eq(stock.binId, task.fromBinId), eq(stock.itemId, task.itemId)));
  const agreed = found === now!.n || task.status === "check" || (task.found !== null && task.found === found);
  if (agreed) {
    await setCounted(ctx, task, found);
    await ctx.tx.update(tasks).set({ status: "done", doneAt: ctx.at, userId: ctx.user.id, found, expected: now!.n }).where(eq(tasks.id, id));
    await ctx.tx.update(bins).set({ countedAt: ctx.at }).where(eq(bins.id, task.fromBinId));
    await topUp(ctx, task.itemId);
    return "done" as const;
  }
  await ctx.tx.update(tasks).set({ status: task.found === null ? "open" : "check", found, expected: now!.n, foundBy: ctx.user.id }).where(eq(tasks.id, id));
  return task.found === null ? ("again" as const) : ("manager" as const);
}
