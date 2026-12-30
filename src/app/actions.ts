"use server";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { RuleError } from "@/lib/errors";
import { moment } from "@/lib/format";
import { isLocale, k, toLatin } from "@/lib/i18n";
import { asMessage, m, type Message, type Text } from "@/lib/i18n/message";
import { LANGUAGE_COOKIE } from "@/lib/i18n/server";
import { HOME } from "@/lib/permissions";
import { currentUser, endSession, startSession } from "@/lib/session";
import { signIn } from "@/services/auth";
import { transact, type Ctx } from "@/services/context";
import * as floor from "@/services/floor";
import { importOrders } from "@/services/intake";
import * as plan from "@/services/orders";
import * as people from "@/services/people";
import * as goods from "@/services/stock";

export type Result = { error?: Message; done?: Message; data?: unknown };

const id = z.number().int().positive();
const number = (v: unknown) => { const x = typeof v === "string" ? toLatin(v).replace(/[,\s]/g, "") : v; return x === "" || x === null ? NaN : Number(x); };
const whole = (least: number, most = 1_000_000) => z.preprocess(number, z.number(k("Enter a whole number.")).int(k("Enter a whole number.")).min(least, k("This number is too small.")).max(most, k("This number is too large.")));
const metres = z.preprocess(number, z.number(k("Enter a number.")).min(0.5, k("This number is too small.")).max(50, k("This number is too large.")));
const text = (most = 200) => z.string().trim().max(most, k("This text is too long."));
const named = text(120).min(2, k("Fill in every name."));
const day = z.iso.date(k("Choose a date."));
const email = z.email(k("Enter an email address."));

/** A piece of work: what it accepts, what it does, and what it says afterwards. */
type Work = { in: z.ZodType; go: (c: Ctx, input: never) => Promise<unknown>; say?: Text | ((out: never) => Text | undefined) };
const work = <S extends z.ZodType, R>(input: S, go: (c: Ctx, v: z.output<S>) => Promise<R>, say?: Text | ((out: R) => Text | undefined)): Work => ({ in: input, go: go as Work["go"], say: say as Work["say"] });

const line = z.object({ itemId: id, qty: whole(1) });
const WORK = {
  createOrder: work(z.object({ ref: text(60), customer: z.union([z.object({ id }), z.object({ name: named, address: named, phone: text(40) })]), runId: id.nullable(), note: text(500), lines: z.array(line).max(200) }), plan.createOrder),
  importOrders: work(z.string().max(2_000_000), importOrders, (n) => m("Orders taken in: {n}", { n })),
  assign: work(z.object({ orderId: id, runId: id.nullable(), started: z.boolean() }), (c, v) => (v.started && v.runId ? floor.putOnRun(c, v.orderId, v.runId) : plan.assign(c, v.orderId, v.runId)), k("Saved.")),
  cancelOrder: work(id, plan.cancelOrder, k("Order cancelled")),
  moveStop: work(z.object({ runId: id, stop: z.number().int(), by: z.union([z.literal(1), z.literal(-1)]) }), (c, v) => plan.moveStop(c, v.runId, v.stop, v.by)),
  saveRun: work(z.object({ id: id.optional(), name: named, plate: named, driverId: id.nullable(), day, time: z.string().regex(/^\d{2}:\d{2}$/, k("Choose a time.")), maxKg: whole(1, 60_000), maxLitres: whole(1, 200_000) }), async (c, v) => (await plan.saveRun(c, { name: v.name, plate: v.plate, driverId: v.driverId, leavesAt: moment(v.day, v.time), maxKg: v.maxKg, maxLitres: v.maxLitres }, v.id)).id, k("Saved.")),
  release: work(id, plan.release, (r) => (r.missing.length ? m("{n} orders released. Not everything was in stock for: {list}", { n: r.orders, list: r.missing.join(", ") }) : m("{n} orders released.", { n: r.orders }))),
  claim: work(z.null(), async (c) => { await floor.claim(c); }),
  handBack: work(id, floor.handBack),
  setTote: work(z.object({ toteId: id, code: text(20) }), (c, v) => floor.setTote(c, v.toteId, v.code)),
  pick: work(z.object({ pickId: id, bin: text(20), item: text(60), qty: whole(0) }), floor.pick, (r) => (r.missing ? m("The rest is nowhere in the racks. It is owed in {no}.", { no: r.missing }) : r.done ? k("The walk is done. Bring the cart to the table.") : undefined)),
  later: work(id, floor.later),
  pack: work(z.object({ orderId: id, box: text(5), grams: whole(1, 100_000), sure: z.boolean(), lines: z.array(z.object({ lineId: id, qty: z.number().int().min(0) })).max(200) }), async (c, v) => { const r = await floor.pack(c, v); return { id: r.parcel.id, code: r.parcel.code, done: r.done }; }),
  load: work(z.object({ runId: id, code: text(20), anyway: z.boolean() }), async (c, v) => (await floor.load(c, v.runId, v.code, v.anyway)).code, (code) => m("{code} is loaded.", { code })),
  unload: work(id, floor.unload),
  leave: work(z.object({ runId: id, leaveBehind: z.boolean() }), (c, v) => floor.leave(c, v.runId, v.leaveBehind), k("Have a good trip.")),
  deliver: work(z.object({ orderId: id, receivedBy: named, signature: z.string().min(5, k("Ask for a signature.")).max(20_000) }), floor.deliver),
  fail: work(z.object({ orderId: id, reason: text().min(3, k("Give a short reason.")) }), (c, v) => floor.fail(c, v.orderId, v.reason)),
  carry: work(z.object({ taskId: id, bin: text(20) }), (c, v) => goods.carry(c, v.taskId, v.bin), k("Done.")),
  count: work(z.object({ taskId: id, found: whole(0) }), (c, v) => goods.count(c, v.taskId, v.found), (r) => ({ done: k("Counted."), again: k("That differs from the books. A second person has to count."), manager: k("The two counts differ. A manager has to count.") })[r]),
  countList: work(whole(1, 100), goods.countList, (n) => m("Places to count: {n}", { n })),
  countBin: work(z.object({ binId: id, itemId: id }), (c, v) => goods.askForCount(c, v.binId, v.itemId), k("Put on the list.")),
  createReceipt: work(z.object({ supplier: named, expectedOn: day, lines: z.array(line).max(200) }), async (c, v) => (await goods.createReceipt(c, v)).id),
  receive: work(z.object({ lineId: id, qty: whole(1), lot: text(40), expires: day.nullable() }), goods.receiveLine, k("Taken in. It waits at the dock.")),
  closeReceipt: work(id, goods.closeReceipt),
  saveItem: work(z.object({ id: id.optional(), sku: text(40).min(1, k("Fill in every name.")), name: named, barcode: text(60).min(1, k("Fill in every name.")).regex(/^[ -~]+$/, k("A barcode holds only plain letters and digits.")), grams: whole(1), millilitres: whole(1), dated: z.boolean(), face: text(20), faceMin: whole(0), faceMax: whole(0), active: z.boolean() }), (c, v) => people.saveItem(c, v, v.id), k("Saved.")),
  saveCustomer: work(z.object({ id, name: named, address: named, phone: text(40) }), (c, v) => people.saveCustomer(c, { name: v.name, address: v.address, phone: v.phone }, v.id), k("Saved.")),
  saveSite: work(z.object({ name: named, aisles: whole(1, 26), bays: whole(2, 99), levels: whole(1, 9), bayMetres: metres, aisleMetres: metres, totesPerCart: whole(1, 30), toteLitres: whole(5, 500) }), people.saveSite, k("Saved.")),
  saveUser: work(z.object({ id: id.optional(), name: named, email, role: z.enum(["manager", "floor", "driver"]), active: z.boolean(), password: text() }), (c, v) => people.saveUser(c, v, v.id), k("Saved.")),
  changePassword: work(z.object({ old: text(), next: text() }), (c, v) => people.changePassword(c, v.old, v.next), k("Your password is changed. Sign in again.")),
  createKey: work(named, people.createKey),
  removeKey: work(id, people.removeKey),
} satisfies Record<string, Work>;
export type Job = keyof typeof WORK;

/** The one door for everything a person does. Whether they may is decided by the service behind it. */
export async function act(job: Job, input: unknown): Promise<Result> {
  const user = await currentUser();
  const w: Work | undefined = Object.hasOwn(WORK, job) ? WORK[job] : undefined;
  if (!w) return { error: m("Something was missing. Check what you entered.") };
  try {
    const value = w.in.parse(input);
    const data = await transact(user, (c) => w.go(c, value as never));
    revalidatePath("/", "layout");
    const said = typeof w.say === "function" ? w.say(data as never) : w.say;
    return { done: said ? asMessage(said) : undefined, data };
  } catch (e) {
    if (e instanceof RuleError) return { error: e.text };
    if (e instanceof z.ZodError) { const said = e.issues[0]!.message; return { error: m(/^(Invalid|Too|Unrec|Expected)/.test(said) ? k("Something was missing. Check what you entered.") : said) }; }
    console.error(e);
    return { error: m("This could not be saved. Nothing was changed. Try again.") };
  }
}

export async function setLanguage(form: FormData) {
  const lang = form.get("lang");
  if (isLocale(lang)) (await cookies()).set(LANGUAGE_COOKIE, lang, { path: "/", maxAge: 31_536_000, sameSite: "lax" });
  revalidatePath("/", "layout");
}
export async function login(_: Result, form: FormData): Promise<Result> {
  let home: string;
  try {
    const user = await signIn(String(form.get("email") ?? "").slice(0, 200), String(form.get("password") ?? "").slice(0, 200));
    await startSession(user.id);
    home = HOME[user.role];
  } catch (e) {
    if (e instanceof RuleError) return { error: e.text };
    throw e;
  }
  redirect(home);
}
export async function logout() { await endSession(); redirect("/login"); }
