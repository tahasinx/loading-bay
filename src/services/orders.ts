import { and, asc, eq, inArray, max, ne, sql } from "drizzle-orm";
import { customers, items, jobs, orderLines, orders, pickLots, picks, runs, site, totes, type Tx } from "@/db";
import { RuleError } from "@/lib/errors";
import { m } from "@/lib/i18n/message";
import { shortest, snake, type Hall, type Place } from "@/lib/walk";
import { must, need, nextNo, note, type Ctx } from "./context";
import { bringBack, firstToExpire, free, refill, topUp } from "./stock";

export type OrderInput = { ref: string; customer: { id: number } | { name: string; address: string; phone: string }; runId?: number | null; note?: string; lines: { itemId: number; qty: number }[] };

export async function createOrder(ctx: Ctx, input: OrderInput, parentId?: number) {
  if (parentId === undefined) need(ctx, "plan");
  if (input.lines.length === 0) throw new RuleError("Add at least one item.");
  if (input.ref && parentId === undefined) {
    const [same] = await ctx.tx.select({ no: orders.no }).from(orders).where(and(eq(orders.ref, input.ref), sql`${orders.parentId} is null`));
    if (same) throw new RuleError(m("{no} already has the reference {ref}.", { no: same.no, ref: input.ref }));
  }
  let customerId: number;
  if ("id" in input.customer) customerId = input.customer.id;
  else {
    const c = input.customer, [known] = await ctx.tx.select().from(customers).where(and(eq(customers.name, c.name), eq(customers.address, c.address)));
    customerId = (known ?? (await ctx.tx.insert(customers).values(c).returning())[0]!).id;
  }
  const no = await nextNo(ctx, "SO");
  const wanted = new Map<number, number>();
  for (const l of input.lines) wanted.set(l.itemId, (wanted.get(l.itemId) ?? 0) + l.qty);
  const [o] = await ctx.tx.insert(orders).values({ no, ref: input.ref, customerId, note: input.note ?? "", createdAt: ctx.at, parentId }).returning();
  await ctx.tx.insert(orderLines).values([...wanted].map(([itemId, qty]) => ({ orderId: o!.id, itemId, qty })));
  await note(ctx, no, parentId === undefined ? "Order entered" : "Backorder for what was missing");
  if (input.runId) await assign(ctx, o!.id, input.runId);
  return o!;
}

export async function loadOf(tx: Tx, runId: number) {
  const [row] = await tx.select({ grams: sql<number>`coalesce(sum(${orderLines.qty} * ${items.grams}), 0)::int`, millilitres: sql<number>`coalesce(sum(${orderLines.qty} * ${items.millilitres}), 0)::int` })
    .from(orderLines).innerJoin(orders, eq(orders.id, orderLines.orderId)).innerJoin(items, eq(items.id, orderLines.itemId)).where(and(eq(orders.runId, runId), ne(orders.status, "cancelled")));
  return row!;
}
/** Puts a new order on a truck as its last stop, or takes it off with null. */
export async function assign(ctx: Ctx, orderId: number, runId: number | null) {
  need(ctx, "plan");
  const order = must((await ctx.tx.select().from(orders).where(eq(orders.id, orderId)).for("update"))[0]);
  if (order.status !== "new") throw new RuleError(m("{no} is already being worked on.", { no: order.no }));
  let stop = 0;
  if (runId) {
    const run = must((await ctx.tx.select().from(runs).where(eq(runs.id, runId)).for("update"))[0]);
    if (run.status === "out" || run.status === "done") throw new RuleError(m("{no} has already left.", { no: run.no }));
    // An order for a customer that is on the truck anyway shares the stop.
    const [shared] = await ctx.tx.select({ stop: orders.stop }).from(orders).where(and(eq(orders.runId, runId), eq(orders.customerId, order.customerId), ne(orders.id, orderId)));
    const [last] = await ctx.tx.select({ n: max(orders.stop) }).from(orders).where(eq(orders.runId, runId));
    stop = shared?.stop ?? (last?.n ?? 0) + 1;
    await ctx.tx.update(orders).set({ runId, stop }).where(eq(orders.id, orderId));
    const load = await loadOf(ctx.tx, runId);
    if (load.grams > run.maxKg * 1000) throw new RuleError(m("The truck would be too heavy: {n} of {max} kg.", { n: Math.round(load.grams / 1000), max: run.maxKg }));
    if (load.millilitres > run.maxLitres * 1000) throw new RuleError(m("The truck would be too full: {n} of {max} litres.", { n: Math.round(load.millilitres / 1000), max: run.maxLitres }));
    await note(ctx, order.no, m("Put on {run}", { run: run.no }));
  } else await ctx.tx.update(orders).set({ runId: null, stop: 0 }).where(eq(orders.id, orderId));
}
export async function moveStop(ctx: Ctx, runId: number, stop: number, by: 1 | -1) {
  need(ctx, "plan");
  const run = must((await ctx.tx.select().from(runs).where(eq(runs.id, runId)).for("update"))[0]);
  if (run.status === "out" || run.status === "done") throw new RuleError(m("{no} has already left.", { no: run.no }));
  const list = await ctx.tx.select({ id: orders.id, stop: orders.stop }).from(orders).where(eq(orders.runId, runId)).orderBy(asc(orders.stop));
  const stops = [...new Set(list.map((o) => o.stop))], i = stops.indexOf(stop), other = stops[i + by];
  if (i < 0 || other === undefined) return;
  for (const o of list) if (o.stop === stop || o.stop === other) await ctx.tx.update(orders).set({ stop: o.stop === stop ? other : stop }).where(eq(orders.id, o.id));
}

export type RunInput = { name: string; plate: string; driverId: number | null; leavesAt: Date; maxKg: number; maxLitres: number };
export async function saveRun(ctx: Ctx, input: RunInput, id?: number) {
  need(ctx, "plan");
  if (id === undefined) {
    const no = await nextNo(ctx, "R");
    const [run] = await ctx.tx.insert(runs).values({ no, ...input }).returning();
    await note(ctx, no, "Run planned");
    return run!;
  }
  const [run] = await ctx.tx.update(runs).set(input).where(and(eq(runs.id, id), inArray(runs.status, ["planned", "released"]))).returning();
  if (!run) throw new RuleError("This truck has already left.");
  return run;
}

/** What is missing goes into an order of its own, so that nothing a customer asked for is forgotten. */
export async function backorder(ctx: Ctx, order: typeof orders.$inferSelect, lines: { lineId: number; itemId: number; qty: number }[]) {
  for (const l of lines) await ctx.tx.update(orderLines).set({ qty: sql`${orderLines.qty} - ${l.qty}` }).where(eq(orderLines.id, l.lineId));
  const root = order.parentId ?? order.id;
  const [open] = await ctx.tx.select().from(orders).where(and(eq(orders.parentId, root), eq(orders.status, "new"), sql`${orders.runId} is null`, ne(orders.id, order.id)));
  if (open) {
    const there = await ctx.tx.select().from(orderLines).where(eq(orderLines.orderId, open.id));
    for (const l of lines) {
      const same = there.find((t) => t.itemId === l.itemId);
      if (same) await ctx.tx.update(orderLines).set({ qty: sql`${orderLines.qty} + ${l.qty}` }).where(eq(orderLines.id, same.id));
      else await ctx.tx.insert(orderLines).values({ orderId: open.id, itemId: l.itemId, qty: l.qty });
    }
    return open.no;
  }
  return (await createOrder(ctx, { ref: order.ref, customer: { id: order.customerId }, note: order.note, lines }, root)).no;
}

export const hallOf = (s: typeof site.$inferSelect): Hall => ({ aisles: s.aisles, bays: s.bays, bayMetres: s.bayMetres, aisleMetres: s.aisleMetres });
type Want = { lineId: number; itemId: number; binId: number; place: Place; code: string; qty: number; litres: number };

/**
 * Lets the floor start on a truck: promises the stock, sends refills ahead of the pickers, puts orders together
 * on carts so that each cart walks little, and finds the shortest walk for each.
 */
export async function release(ctx: Ctx, runId: number) {
  need(ctx, "plan");
  const run = must((await ctx.tx.select().from(runs).where(eq(runs.id, runId)).for("update"))[0]);
  if (run.status === "out" || run.status === "done") throw new RuleError(m("{no} has already left.", { no: run.no }));
  const todo = await ctx.tx.select().from(orders).where(and(eq(orders.runId, runId), eq(orders.status, "new"))).orderBy(asc(orders.stop), asc(orders.id)).for("update");
  if (todo.length === 0) throw new RuleError("There are no new orders on this truck.");
  const lines = await ctx.tx.select({ l: orderLines, i: items }).from(orderLines).innerJoin(items, eq(items.id, orderLines.itemId)).where(inArray(orderLines.orderId, todo.map((o) => o.id))).orderBy(asc(orderLines.id));
  const [house] = await ctx.tx.select().from(site);
  const hall = hallOf(house!);
  const open = await free(ctx, lines.map((l) => l.i.id));
  const left = (itemId: number) => [...(open.get(itemId)?.values() ?? [])];

  const byOrder: { order: typeof orders.$inferSelect; wants: Want[] }[] = [];
  const refillFor = new Map<number, { item: typeof items.$inferSelect; need: number }>();
  const missing: string[] = [];
  for (const order of todo) {
    const wants: Want[] = [], short: { lineId: number; itemId: number; qty: number }[] = [];
    for (const { l, i } of lines.filter((x) => x.l.orderId === order.id)) {
      const cells = left(i.id), total = cells.reduce((s, c) => s + Math.max(0, c.qty), 0);
      let n = Math.min(l.qty, total);
      if (n < l.qty) short.push({ lineId: l.id, itemId: i.id, qty: l.qty - n });
      const want = (c: (typeof cells)[number], qty: number) => wants.push({ lineId: l.id, itemId: i.id, binId: c.binId, place: c, code: c.code, qty, litres: (qty * i.millilitres) / 1000 });
      const face = cells.find((c) => c.binId === i.faceBinId);
      if (i.faceBinId && n > 0) {
        // Everything is taken at the face. What it lacks comes down from the bulk racks first.
        const here = Math.max(0, face?.qty ?? 0);
        if (n > here) {
          let lack = n - here;
          const r = refillFor.get(i.id) ?? refillFor.set(i.id, { item: i, need: 0 }).get(i.id)!;
          r.need += lack;
          for (const c of cells.filter((c) => c.kind === "bulk" && c.qty > 0).sort(firstToExpire)) { const q = Math.min(c.qty, lack); c.qty -= q; lack -= q; }
        }
        const cell = face ?? await faceCell(ctx, i.faceBinId);
        if (face) face.qty -= Math.min(n, here);
        want(cell, n);
      } else for (const c of cells.filter((c) => c.qty > 0).sort(firstToExpire)) { const q = Math.min(c.qty, n); if (q <= 0) break; want(c, q); c.qty -= q; n -= q; }
    }
    if (wants.length === 0) {
      await ctx.tx.update(orders).set({ runId: null, stop: 0 }).where(eq(orders.id, order.id));
      await note(ctx, order.no, m("Taken off {run}: nothing in stock", { run: run.no }));
      missing.push(order.no);
      continue;
    }
    if (short.length) { missing.push(order.no); await note(ctx, order.no, m("Not everything is in stock. The rest is in {no}.", { no: await backorder(ctx, order, short) })); }
    byOrder.push({ order, wants });
  }
  for (const { item, need: lack } of [...refillFor.values()].sort((a, b) => a.item.id - b.item.id)) await refill(ctx, item, lack, true, run.no);
  for (const cart of carts(byOrder, hall, house!.totesPerCart, house!.toteLitres)) await openJob(ctx, runId, cart, hall);
  if (byOrder.length) await ctx.tx.update(orders).set({ status: "picking" }).where(inArray(orders.id, byOrder.map((b) => b.order.id)));
  if (run.status === "planned" && byOrder.length) await ctx.tx.update(runs).set({ status: "released", releasedAt: ctx.at }).where(eq(runs.id, runId));
  await note(ctx, run.no, m("Released with {n} orders", { n: byOrder.length }));
  return { orders: byOrder.length, missing };
}
async function faceCell(ctx: Ctx, binId: number) {
  const { bins } = await import("@/db");
  const [b] = await ctx.tx.select().from(bins).where(eq(bins.id, binId));
  return { binId, code: b!.code, kind: b!.kind, aisle: b!.aisle, bay: b!.bay, qty: 0, expires: null };
}

type Slot = { order: typeof orders.$inferSelect; wants: Want[] };
/** Splits an order over as many totes as it needs, then fills carts with the orders that add the least walking. */
export function carts(all: { order: typeof orders.$inferSelect; wants: Want[] }[], hall: Hall, perCart: number, toteLitres: number): Slot[][] {
  const inTotes = all.map(({ order, wants }) => {
    const slots: Slot[] = [{ order, wants: [] }];
    let room = toteLitres;
    for (const w of [...wants].sort((a, b) => a.code.localeCompare(b.code))) {
      const each = w.litres / w.qty;
      for (let n = w.qty; n > 0;) {
        // A piece larger than a tote still gets one to itself.
        const fits = Math.min(n, Math.max(Math.floor(room / each), room === toteLitres ? 1 : 0));
        if (fits > 0) { slots.at(-1)!.wants.push({ ...w, qty: fits, litres: fits * each }); room -= fits * each; n -= fits; }
        if (n > 0) { slots.push({ order, wants: [] }); room = toteLitres; }
      }
    }
    return slots;
  });
  const places = (slots: Slot[]) => slots.flatMap((s) => s.wants.map((w) => w.place));
  const metres = (slots: Slot[]) => shortest(hall, places(slots)).metres;
  const pool = inTotes.flatMap((slots) => Array.from({ length: Math.ceil(slots.length / perCart) }, (_, i) => slots.slice(i * perCart, (i + 1) * perCart)));
  const out: Slot[][] = [];
  while (pool.length) {
    // Begin with the order that has to walk furthest, because others can join it on the way.
    const first = pool.map((s, i) => ({ i, d: metres(s) })).sort((a, b) => b.d - a.d || a.i - b.i)[0]!;
    const cart = pool.splice(first.i, 1)[0]!;
    for (;;) {
      const now = metres(cart);
      const next = pool.map((s, i) => ({ i, more: cart.length + s.length <= perCart ? metres([...cart, ...s]) - now - metres(s) : Infinity })).filter((x) => x.more < Infinity).sort((a, b) => a.more - b.more || a.i - b.i)[0];
      if (!next) break;
      cart.push(...pool.splice(next.i, 1)[0]!);
    }
    out.push(cart);
  }
  return out;
}
async function openJob(ctx: Ctx, runId: number, cart: Slot[], hall: Hall) {
  const all = cart.flatMap((s, slot) => s.wants.map((w) => ({ ...w, slot })));
  const walk = shortest(hall, all.map((w) => w.place));
  const [job] = await ctx.tx.insert(jobs).values({ runId, metres: walk.metres, snakeMetres: snake(hall, all.map((w) => w.place)) }).returning();
  const slots = await ctx.tx.insert(totes).values(cart.map((s, i) => ({ jobId: job!.id, orderId: s.order.id, slot: i + 1 }))).returning();
  await ctx.tx.insert(picks).values(walk.order.map((n, i) => { const w = all[n]!; return { jobId: job!.id, toteId: slots.find((s) => s.slot === w.slot + 1)!.id, lineId: w.lineId, itemId: w.itemId, binId: w.binId, seq: i + 1, qty: w.qty }; }));
}

export async function cancelOrder(ctx: Ctx, id: number) {
  need(ctx, "plan");
  const order = must((await ctx.tx.select().from(orders).where(eq(orders.id, id)).for("update"))[0]);
  if (!["new", "picking", "picked", "packed"].includes(order.status)) throw new RuleError(m("{no} has already left.", { no: order.no }));
  const mine = await ctx.tx.select({ p: picks }).from(picks).innerJoin(orderLines, eq(orderLines.id, picks.lineId)).where(eq(orderLines.orderId, id)).for("update", { of: picks });
  for (const { p } of mine) {
    if (p.status === "open") await ctx.tx.update(picks).set({ status: "cancelled" }).where(eq(picks.id, p.id));
    if (p.taken > 0) await bringBack(ctx, p.itemId, await ctx.tx.select({ lot: pickLots.lot, expires: pickLots.expires, qty: pickLots.qty }).from(pickLots).where(eq(pickLots.pickId, p.id)), order.no);
  }
  await ctx.tx.update(totes).set({ free: true }).where(eq(totes.orderId, id));
  await ctx.tx.update(orders).set({ status: "cancelled", closedAt: ctx.at, runId: null, stop: 0 }).where(eq(orders.id, id));
  await note(ctx, order.no, "Order cancelled");
  for (const jobId of new Set(mine.map(({ p }) => p.jobId))) await closeJob(ctx, jobId);
}
/** A walk ends when nothing is left to fetch. */
export async function closeJob(ctx: Ctx, jobId: number) {
  const left = await ctx.tx.select({ id: picks.id }).from(picks).where(and(eq(picks.jobId, jobId), eq(picks.status, "open")));
  if (left.length) return false;
  const [job] = await ctx.tx.update(jobs).set({ status: "done", doneAt: ctx.at }).where(and(eq(jobs.id, jobId), ne(jobs.status, "done"))).returning();
  if (!job) return true;
  const here = await ctx.tx.selectDistinct({ id: totes.orderId }).from(totes).where(eq(totes.jobId, jobId));
  for (const { id } of here) {
    const [open] = await ctx.tx.select({ n: sql<number>`count(*)::int` }).from(picks).innerJoin(orderLines, eq(orderLines.id, picks.lineId)).where(and(eq(orderLines.orderId, id), eq(picks.status, "open")));
    if (open!.n === 0) await ctx.tx.update(orders).set({ status: "picked" }).where(and(eq(orders.id, id), eq(orders.status, "picking")));
  }
  const used = await ctx.tx.selectDistinct({ itemId: picks.itemId }).from(picks).where(eq(picks.jobId, jobId));
  for (const u of used.sort((a, b) => a.itemId - b.itemId)) await topUp(ctx, u.itemId);
  return true;
}
