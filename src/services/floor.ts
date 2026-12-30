import { and, asc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { bins, items, jobs, orderLines, orders, parcelLines, parcels, pickLots, picks, runs, site, tasks, totes } from "@/db";
import { BOXES } from "@/lib/boxes";
import { RuleError } from "@/lib/errors";
import { m } from "@/lib/i18n/message";
import { shortest } from "@/lib/walk";
import { must, need, nextNo, note, type Ctx } from "./context";
import { backorder, closeJob, hallOf } from "./orders";
import { askForCount, book, bringBack, free, take } from "./stock";

/** Gives a picker the walk they are on, or the next one for the truck that leaves first. */
export async function claim(ctx: Ctx) {
  need(ctx, "work");
  const [mine] = await ctx.tx.select().from(jobs).where(and(eq(jobs.pickerId, ctx.user.id), eq(jobs.status, "walking")));
  if (mine) return mine;
  // Two pickers who ask at the same moment get different walks.
  const [next] = await ctx.tx.select({ id: jobs.id }).from(jobs).innerJoin(runs, eq(runs.id, jobs.runId)).where(eq(jobs.status, "open")).orderBy(asc(runs.leavesAt), asc(jobs.id)).limit(1).for("update", { of: jobs, skipLocked: true });
  if (!next) throw new RuleError("There is nothing to pick at the moment.");
  const [job] = await ctx.tx.update(jobs).set({ status: "walking", pickerId: ctx.user.id, startedAt: ctx.at }).where(eq(jobs.id, next.id)).returning();
  return job!;
}
/** Hands an unfinished walk back, for the end of a shift. What was picked stays in its totes. */
export async function handBack(ctx: Ctx, jobId: number) {
  const [job] = await ctx.tx.update(jobs).set({ status: "open", pickerId: null }).where(and(eq(jobs.id, jobId), eq(jobs.status, "walking"), ctx.user.role === "manager" ? undefined : eq(jobs.pickerId, ctx.user.id))).returning();
  if (!job) throw new RuleError("This is not your walk.");
}
async function myJob(ctx: Ctx, jobId: number) {
  need(ctx, "work");
  const job = must((await ctx.tx.select().from(jobs).where(eq(jobs.id, jobId)).for("update"))[0]);
  if (job.status !== "walking" || job.pickerId !== ctx.user.id) throw new RuleError("This is not your walk.");
  return job;
}
export async function setTote(ctx: Ctx, toteId: number, code: string) {
  const tote = must((await ctx.tx.select().from(totes).where(eq(totes.id, toteId)))[0]);
  await myJob(ctx, tote.jobId);
  const clean = code.trim().toUpperCase();
  if (!/^T-\d{3}$/.test(clean)) throw new RuleError("Tote labels look like T-014.");
  const [used] = await ctx.tx.select().from(totes).where(and(eq(totes.code, clean), eq(totes.free, false), ne(totes.id, toteId)));
  if (used) throw new RuleError(m("{code} still holds another order.", { code: clean }));
  await ctx.tx.update(totes).set({ code: clean }).where(eq(totes.id, toteId));
}
const sameItem = (item: typeof items.$inferSelect, code: string) => [item.barcode, item.sku.toUpperCase()].includes(code.trim().toUpperCase());

export async function pick(ctx: Ctx, input: { pickId: number; bin: string; item: string; qty: number }) {
  const found = must((await ctx.tx.select({ p: picks, b: bins, i: items, l: orderLines, o: orders, t: totes }).from(picks).innerJoin(bins, eq(bins.id, picks.binId)).innerJoin(items, eq(items.id, picks.itemId)).innerJoin(orderLines, eq(orderLines.id, picks.lineId)).innerJoin(orders, eq(orders.id, orderLines.orderId)).innerJoin(totes, eq(totes.id, picks.toteId)).where(eq(picks.id, input.pickId)))[0]);
  const { b, i, o } = found;
  const job = await myJob(ctx, found.p.jobId);
  const [p] = await ctx.tx.select().from(picks).where(eq(picks.id, input.pickId)).for("update");
  if (p!.status !== "open") throw new RuleError("This has already been picked.");
  if (!found.t.code) throw new RuleError("Put a labelled tote on the cart first.");
  if (input.bin.trim().toUpperCase() !== b.code) throw new RuleError(m("Wrong place. Go to {bin}.", { bin: b.code }));
  if (!sameItem(i, input.item)) throw new RuleError(m("Wrong item. You need {item}.", { item: i.name }));
  if (input.qty < 0 || input.qty > p!.qty) throw new RuleError(m("Only {n} are needed here.", { n: p!.qty }));

  if (input.qty < p!.qty) {
    const [coming] = await ctx.tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.kind, "refill"), eq(tasks.status, "open"), eq(tasks.toBinId, b.id)));
    if (coming) throw new RuleError("A refill is on its way to this place. Do the others first.");
  }
  if (input.qty > 0) {
    const lots = await take(ctx, b.id, i.id, input.qty);
    await book(ctx, "pick", i.id, lots, b.id, null, o.no);
    await ctx.tx.insert(pickLots).values(lots.map((l) => ({ pickId: p!.id, ...l })));
    await ctx.tx.update(orderLines).set({ picked: sql`${orderLines.picked} + ${input.qty}` }).where(eq(orderLines.id, p!.lineId));
  }
  await ctx.tx.update(picks).set({ status: "done", taken: input.qty, at: ctx.at, userId: ctx.user.id }).where(eq(picks.id, p!.id));
  let missing: string | null = null;
  const lack = p!.qty - input.qty;
  if (lack > 0) missing = await somewhereElse(ctx, { p: p!, item: i, order: o, bin: b, lack });
  const done = await closeJob(ctx, job.id);
  return { done, missing };
}
/** The place held less than the books say: have it counted, look for the rest elsewhere, and owe the customer what is nowhere. */
async function somewhereElse(ctx: Ctx, { p, item, order, bin, lack }: { p: typeof picks.$inferSelect; item: typeof items.$inferSelect; order: typeof orders.$inferSelect; bin: typeof bins.$inferSelect; lack: number }) {
  await askForCount(ctx, bin.id, item.id, order.no);
  const others = [...((await free(ctx, [item.id])).get(item.id)?.values() ?? [])].filter((c) => c.binId !== bin.id && c.qty > 0);
  for (const c of others) {
    if (lack === 0) break;
    const n = Math.min(c.qty, lack);
    await ctx.tx.insert(picks).values({ jobId: p.jobId, toteId: p.toteId, lineId: p.lineId, itemId: item.id, binId: c.binId, seq: p.seq, qty: n });
    lack -= n;
  }
  await rewalk(ctx, p.jobId);
  if (lack === 0) return null;
  const no = await backorder(ctx, order, [{ lineId: p.lineId, itemId: item.id, qty: lack }]);
  await note(ctx, order.no, m("{n} of {item} were not in the rack. The rest is in {no}.", { n: lack, item: item.name, no }));
  const [left] = await ctx.tx.select({ n: sql<number>`coalesce(sum(${orderLines.qty}), 0)::int` }).from(orderLines).where(eq(orderLines.orderId, order.id));
  if (left!.n === 0) {
    await ctx.tx.update(orders).set({ status: "cancelled", closedAt: ctx.at }).where(eq(orders.id, order.id));
    await ctx.tx.update(totes).set({ free: true }).where(eq(totes.orderId, order.id));
  }
  return no;
}
/** Finds the shortest walk again for what is still open. */
export async function rewalk(ctx: Ctx, jobId: number) {
  const open = await ctx.tx.select({ p: picks, b: bins }).from(picks).innerJoin(bins, eq(bins.id, picks.binId)).where(and(eq(picks.jobId, jobId), eq(picks.status, "open"))).orderBy(asc(picks.seq), asc(picks.id));
  if (!open.length) return;
  const [house] = await ctx.tx.select().from(site);
  const [last] = await ctx.tx.select({ n: sql<number>`coalesce(max(${picks.seq}), 0)::int` }).from(picks).where(and(eq(picks.jobId, jobId), eq(picks.status, "done")));
  for (const [i, n] of shortest(hallOf(house!), open.map((o) => o.b)).order.entries()) await ctx.tx.update(picks).set({ seq: last!.n + i + 1 }).where(eq(picks.id, open[n]!.p.id));
}
/** Leaves a place for the end of the walk, for example while its refill is on the way. */
export async function later(ctx: Ctx, pickId: number) {
  const p = must((await ctx.tx.select().from(picks).where(and(eq(picks.id, pickId), eq(picks.status, "open"))))[0]);
  await myJob(ctx, p.jobId);
  const [last] = await ctx.tx.select({ n: sql<number>`max(${picks.seq})::int` }).from(picks).where(eq(picks.jobId, p.jobId));
  await ctx.tx.update(picks).set({ seq: last!.n + 1 }).where(eq(picks.id, pickId));
}

export type ParcelInput = { orderId: number; box: string; grams: number; sure: boolean; lines: { lineId: number; qty: number }[] };
export async function pack(ctx: Ctx, input: ParcelInput) {
  need(ctx, "work");
  const order = must((await ctx.tx.select().from(orders).where(eq(orders.id, input.orderId)).for("update"))[0]);
  if (order.status !== "picked") throw new RuleError(order.status === "picking" ? "Some of this order is still being picked." : "This order is not waiting to be packed.");
  const box = BOXES.find((b) => b.name === input.box);
  if (!box) throw new RuleError("Choose a box.");
  const inside = input.lines.filter((l) => l.qty > 0);
  if (inside.length === 0) throw new RuleError("Scan what goes into the box first.");
  const all = await ctx.tx.select({ l: orderLines, i: items }).from(orderLines).innerJoin(items, eq(items.id, orderLines.itemId)).where(eq(orderLines.orderId, order.id));
  let expected = box.grams;
  for (const l of inside) {
    const line = must(all.find((a) => a.l.id === l.lineId));
    if (l.qty > line.l.picked - line.l.packed) throw new RuleError(m("Too many of {item}: only {n} were picked.", { item: line.i.name, n: line.l.picked - line.l.packed }));
    expected += l.qty * line.i.grams;
  }
  if (input.grams > box.maxGrams + box.grams) throw new RuleError("This is too heavy for the box. Take a larger one, or two.");
  const off = Math.abs(input.grams - expected);
  if (off > Math.max(60, expected * 0.03) && !input.sure) throw new RuleError(m("The scale says {is} g, but it should be about {should} g. Look into the box again.", { is: input.grams, should: Math.round(expected) }));
  const code = await nextNo(ctx, "P");
  const [parcel] = await ctx.tx.insert(parcels).values({ code, orderId: order.id, box: box.name, grams: input.grams, expectedGrams: Math.round(expected), packedBy: ctx.user.id, packedAt: ctx.at }).returning();
  await ctx.tx.insert(parcelLines).values(inside.map((l) => ({ parcelId: parcel!.id, ...l })));
  for (const l of inside) await ctx.tx.update(orderLines).set({ packed: sql`${orderLines.packed} + ${l.qty}` }).where(eq(orderLines.id, l.lineId));
  const [left] = await ctx.tx.select({ n: sql<number>`sum(${orderLines.picked} - ${orderLines.packed})::int` }).from(orderLines).where(eq(orderLines.orderId, order.id));
  if (left!.n === 0) {
    await ctx.tx.update(orders).set({ status: "packed" }).where(eq(orders.id, order.id));
    await ctx.tx.update(totes).set({ free: true }).where(eq(totes.orderId, order.id));
  }
  await note(ctx, order.no, m("Packed in {code}", { code }));
  return { parcel: parcel!, done: left!.n === 0 };
}

/** The last stop goes in first, so that the first stop stands at the door. */
export async function load(ctx: Ctx, runId: number, code: string, anyway = false) {
  need(ctx, "work");
  const clean = code.trim().toUpperCase();
  const run = must((await ctx.tx.select().from(runs).where(eq(runs.id, runId)).for("update"))[0]);
  if (run.status !== "released") throw new RuleError(run.status === "planned" ? "This run has not been released yet." : m("{no} has already left.", { no: run.no }));
  const [row] = await ctx.tx.select({ p: parcels, o: orders }).from(parcels).innerJoin(orders, eq(orders.id, parcels.orderId)).where(eq(parcels.code, clean));
  if (!row) throw new RuleError(m("There is no parcel {code}.", { code: clean || "?" }));
  if (row.o.runId !== runId) {
    const [other] = row.o.runId ? await ctx.tx.select().from(runs).where(eq(runs.id, row.o.runId)) : [];
    throw new RuleError(other ? m("Stop. {code} belongs on {run}, {name}.", { code: clean, run: other.no, name: other.name }) : m("Stop. {code} is on no truck.", { code: clean }));
  }
  if (row.p.loadedAt) throw new RuleError(m("{code} is already loaded.", { code: clean }));
  const [before] = await ctx.tx.select({ stop: orders.stop }).from(orders).leftJoin(parcels, eq(parcels.orderId, orders.id))
    .where(and(eq(orders.runId, runId), gt(orders.stop, row.o.stop), inArray(orders.status, ["picking", "picked", "packed"]), isNull(parcels.loadedAt))).orderBy(sql`${orders.stop} desc`).limit(1);
  if (before && !anyway) throw new RuleError(m("Stop {n} is not loaded yet and has to go in first.", { n: before.stop }));
  await ctx.tx.update(parcels).set({ loadedAt: ctx.at }).where(eq(parcels.id, row.p.id));
  return row.p;
}
export async function unload(ctx: Ctx, parcelId: number) {
  need(ctx, "work");
  const row = must((await ctx.tx.select({ p: parcels, r: runs }).from(parcels).innerJoin(orders, eq(orders.id, parcels.orderId)).innerJoin(runs, eq(runs.id, orders.runId)).where(eq(parcels.id, parcelId)))[0]);
  if (row.r.status !== "released") throw new RuleError(m("{no} has already left.", { no: row.r.no }));
  await ctx.tx.update(parcels).set({ loadedAt: null }).where(eq(parcels.id, parcelId));
}
export async function leave(ctx: Ctx, runId: number, leaveBehind: boolean) {
  need(ctx, "work");
  const run = must((await ctx.tx.select().from(runs).where(eq(runs.id, runId)).for("update"))[0]);
  if (run.status !== "released") throw new RuleError(run.status === "planned" ? "This run has not been released yet." : m("{no} has already left.", { no: run.no }));
  const all = await ctx.tx.select().from(orders).where(and(eq(orders.runId, runId), ne(orders.status, "cancelled"))).orderBy(asc(orders.stop)).for("update");
  const boxes = all.length ? await ctx.tx.select().from(parcels).where(inArray(parcels.orderId, all.map((o) => o.id))) : [];
  const ready = all.filter((o) => o.status === "packed" && boxes.filter((b) => b.orderId === o.id).every((b) => b.loadedAt));
  const rest = all.filter((o) => !ready.includes(o));
  if (ready.length === 0) throw new RuleError("Nothing is loaded yet.");
  if (rest.length && !leaveBehind) throw new RuleError(m("{n} orders are not on the truck yet. Load them, or leave them for the next run.", { n: rest.length }));
  for (const o of rest) {
    await ctx.tx.update(parcels).set({ loadedAt: null }).where(eq(parcels.orderId, o.id));
    await ctx.tx.update(orders).set({ runId: null, stop: 0 }).where(eq(orders.id, o.id));
    await note(ctx, o.no, m("Left behind by {run}", { run: run.no }));
  }
  await ctx.tx.update(orders).set({ status: "out" }).where(inArray(orders.id, ready.map((o) => o.id)));
  await ctx.tx.update(runs).set({ status: "out", leftAt: ctx.at }).where(eq(runs.id, runId));
  await note(ctx, run.no, m("Left with {n} orders", { n: ready.length }));
}
/** Orders that were left behind when half done go on another truck. */
export async function putOnRun(ctx: Ctx, orderId: number, runId: number) {
  need(ctx, "plan");
  const o = must((await ctx.tx.select().from(orders).where(eq(orders.id, orderId)).for("update"))[0]);
  const run = must((await ctx.tx.select().from(runs).where(eq(runs.id, runId)).for("update"))[0]);
  if (o.runId || !["picking", "picked", "packed"].includes(o.status)) throw new RuleError(m("{no} is already being worked on.", { no: o.no }));
  if (run.status === "out" || run.status === "done") throw new RuleError(m("{no} has already left.", { no: run.no }));
  const [last] = await ctx.tx.select({ n: sql<number>`coalesce(max(${orders.stop}), 0)::int` }).from(orders).where(eq(orders.runId, runId));
  await ctx.tx.update(orders).set({ runId, stop: last!.n + 1 }).where(eq(orders.id, orderId));
  if (run.status === "planned") await ctx.tx.update(runs).set({ status: "released", releasedAt: ctx.at }).where(eq(runs.id, runId));
  await note(ctx, o.no, m("Put on {run}", { run: run.no }));
}

async function onMyTruck(ctx: Ctx, orderId: number) {
  need(ctx, "drive");
  const row = must((await ctx.tx.select({ o: orders, r: runs }).from(orders).innerJoin(runs, eq(runs.id, orders.runId)).where(eq(orders.id, orderId)).for("update", { of: orders }))[0]);
  if (ctx.user.role === "driver" && row.r.driverId !== ctx.user.id) throw new RuleError("This is on another driver's truck.");
  if (row.o.status !== "out") throw new RuleError(m("{no} is not on the road.", { no: row.o.no }));
  return row;
}
async function endRun(ctx: Ctx, run: typeof runs.$inferSelect) {
  const [left] = await ctx.tx.select({ n: sql<number>`count(*)::int` }).from(orders).where(and(eq(orders.runId, run.id), eq(orders.status, "out")));
  if (left!.n === 0) await ctx.tx.update(runs).set({ status: "done", backAt: ctx.at }).where(eq(runs.id, run.id));
}
export async function deliver(ctx: Ctx, input: { orderId: number; receivedBy: string; signature: string }) {
  const { o, r } = await onMyTruck(ctx, input.orderId);
  if (!/^(M[\d. ]+(L[\d. ]+)*)+$/.test(input.signature) || input.signature.length > 20_000) throw new RuleError("Ask for a signature.");
  await ctx.tx.update(orders).set({ status: "delivered", closedAt: ctx.at, receivedBy: input.receivedBy, signature: input.signature }).where(eq(orders.id, o.id));
  await note(ctx, o.no, m("Received by {name}", { name: input.receivedBy }));
  await endRun(ctx, r);
}
export async function fail(ctx: Ctx, orderId: number, reason: string) {
  const { o, r } = await onMyTruck(ctx, orderId);
  const lots = await ctx.tx.select({ itemId: picks.itemId, lot: pickLots.lot, expires: pickLots.expires, qty: sql<number>`sum(${pickLots.qty})::int` }).from(pickLots).innerJoin(picks, eq(picks.id, pickLots.pickId)).innerJoin(orderLines, eq(orderLines.id, picks.lineId)).where(eq(orderLines.orderId, orderId)).groupBy(picks.itemId, pickLots.lot, pickLots.expires);
  for (const itemId of new Set(lots.map((l) => l.itemId))) await bringBack(ctx, itemId, lots.filter((l) => l.itemId === itemId).map(({ lot, expires, qty }) => ({ lot, expires, qty })), o.no);
  await ctx.tx.update(orders).set({ status: "failed", closedAt: ctx.at, failReason: reason }).where(eq(orders.id, o.id));
  await note(ctx, o.no, m("Not delivered: {reason}", { reason }));
  await endRun(ctx, r);
}
