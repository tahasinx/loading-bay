import { and, asc, desc, eq, gte, ilike, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { bins, customers, getDb, items, jobs, log, moves, orderLines, orders, parcelLines, parcels, pickLots, picks, receiptLines, receipts, runs, site, stock, tasks, totes, users, type OrderStatus } from "@/db";
import { isoDate, moment } from "@/lib/format";

const count = (where?: SQL) => (where ? sql<number>`count(*) filter (where ${where})::int` : sql<number>`count(*)::int`);
export const theSite = async () => (await getDb().select().from(site))[0]!;

/** How far each truck is: fetched places, packed orders and loaded parcels. */
async function progress(ids: number[]) {
  if (!ids.length) return new Map<number, Progress>();
  const db = getDb();
  const [a, b, c, d] = await Promise.all([
    db.select({ id: jobs.runId, all: count(ne(picks.status, "cancelled")), done: count(eq(picks.status, "done")) }).from(jobs).innerJoin(picks, eq(picks.jobId, jobs.id)).where(inArray(jobs.runId, ids)).groupBy(jobs.runId),
    db.select({ id: orders.runId, all: count(), started: count(inArray(orders.status, ["picking", "picked"])), fresh: count(eq(orders.status, "new")), packed: count(inArray(orders.status, ["packed", "out", "delivered", "failed"])), over: count(inArray(orders.status, ["delivered", "failed"])), failed: count(eq(orders.status, "failed")) }).from(orders).where(and(inArray(orders.runId, ids), ne(orders.status, "cancelled"))).groupBy(orders.runId),
    db.select({ id: orders.runId, all: count(), loaded: count(sql`${parcels.loadedAt} is not null`) }).from(parcels).innerJoin(orders, eq(orders.id, parcels.orderId)).where(inArray(orders.runId, ids)).groupBy(orders.runId),
    db.select({ id: jobs.runId, walking: count(eq(jobs.status, "walking")) }).from(jobs).where(inArray(jobs.runId, ids)).groupBy(jobs.runId),
  ]);
  return new Map(ids.map((id) => {
    const p = a.find((x) => x.id === id), o = b.find((x) => x.id === id), q = c.find((x) => x.id === id);
    return [id, { picks: p?.all ?? 0, picked: p?.done ?? 0, orders: o?.all ?? 0, fresh: o?.fresh ?? 0, packed: o?.packed ?? 0, over: o?.over ?? 0, failed: o?.failed ?? 0, parcels: q?.all ?? 0, loaded: q?.loaded ?? 0, walking: d.find((x) => x.id === id)?.walking ?? 0 }];
  }));
}
export type Progress = { picks: number; picked: number; orders: number; fresh: number; packed: number; over: number; failed: number; parcels: number; loaded: number; walking: number };

/** Minutes one place, one order and one parcel took lately. */
async function pace() {
  const { rows } = await getDb().execute(sql`select
    (select extract(epoch from sum(done_at - started_at)) / 60 / nullif(sum(n), 0) from (select j.done_at, j.started_at, (select count(*) from picks p where p.job_id = j.id) n from jobs j where j.status = 'done' and j.started_at is not null order by j.id desc limit 30) x) as pick`);
  return { pick: Number(rows[0]!.pick ?? 0) || 1, pack: 3, load: 0.6 };
}
export async function trucks(now = new Date()) {
  const db = getDb(), today = isoDate(now);
  const driver = alias(users, "driver");
  const rows = await db.select({ r: runs, driver: driver.name }).from(runs).leftJoin(driver, eq(driver.id, runs.driverId))
    .where(or(inArray(runs.status, ["planned", "released", "out"]), gte(runs.leavesAt, moment(today, "00:00")))).orderBy(asc(runs.leavesAt));
  const [far, speed] = [await progress(rows.map((r) => r.r.id)), await pace()];
  return rows.map(({ r, driver }) => {
    const p = far.get(r.id)!;
    // Two people usually pick at once, or as many as are walking now.
    const hands = Math.max(p.walking, Math.min(2, Math.max(1, Math.ceil((p.picks - p.picked) / 12))));
    const minutes = ((p.picks - p.picked) * speed.pick) / hands + (p.orders - p.packed) * speed.pack + Math.max(p.orders - p.packed, p.parcels - p.loaded) * speed.load;
    const readyAt = r.status === "released" ? new Date(now.getTime() + minutes * 60_000) : null;
    return { ...r, driver, ...p, readyAt, late: r.status === "released" ? readyAt! > r.leavesAt : r.status === "planned" && r.leavesAt < now };
  });
}
export type Truck = Awaited<ReturnType<typeof trucks>>[number];
export async function waiting(now = new Date()) {
  const db = getDb(), today = isoDate(now);
  const [[o], [t], [r]] = await Promise.all([
    db.select({ loose: count(and(isNull(orders.runId), inArray(orders.status, ["new", "picking", "picked", "packed"]))!), pack: count(eq(orders.status, "picked")) }).from(orders),
    db.select({ carry: count(and(ne(tasks.kind, "count"), eq(tasks.status, "open"))!), urgent: count(and(tasks.urgent, eq(tasks.status, "open"))!), count: count(and(eq(tasks.kind, "count"), inArray(tasks.status, ["open", "check"]))!) }).from(tasks),
    db.select({ due: count(and(ne(receipts.status, "done"), sql`${receipts.expectedOn} <= ${today}`)!) }).from(receipts),
  ]);
  const [walks] = await db.select({ n: count() }).from(jobs).where(eq(jobs.status, "open"));
  return { ...o!, ...t!, due: r!.due, walks: walks!.n };
}
export async function walkers() {
  return getDb().select({ id: jobs.id, name: users.name, run: runs.name, runId: runs.id, startedAt: jobs.startedAt, metres: jobs.metres,
    all: sql<number>`(select count(*) from ${picks} p where p.job_id = ${jobs.id} and p.status <> 'cancelled')::int`, done: sql<number>`(select count(*) from ${picks} p where p.job_id = ${jobs.id} and p.status = 'done')::int`,
    at: sql<string | null>`(select b.code from ${picks} p join ${bins} b on b.id = p.bin_id where p.job_id = ${jobs.id} and p.status = 'open' order by p.seq limit 1)` })
    .from(jobs).innerJoin(users, eq(users.id, jobs.pickerId)).innerJoin(runs, eq(runs.id, jobs.runId)).where(eq(jobs.status, "walking")).orderBy(asc(jobs.id));
}

export async function runPage(id: number) {
  const db = getDb();
  const [run] = await db.select({ r: runs, driver: users.name }).from(runs).leftJoin(users, eq(users.id, runs.driverId)).where(eq(runs.id, id));
  if (!run) return null;
  const list = await db.select({ o: orders, c: customers, grams: sql<number>`coalesce((select sum(l.qty * i.grams) from ${orderLines} l join ${items} i on i.id = l.item_id where l.order_id = ${orders.id}), 0)::int`, millilitres: sql<number>`coalesce((select sum(l.qty * i.millilitres) from ${orderLines} l join ${items} i on i.id = l.item_id where l.order_id = ${orders.id}), 0)::int`, lines: sql<number>`(select count(*) from ${orderLines} l where l.order_id = ${orders.id} and l.qty > 0)::int` })
    .from(orders).innerJoin(customers, eq(customers.id, orders.customerId)).where(and(eq(orders.runId, id), ne(orders.status, "cancelled"))).orderBy(asc(orders.stop), asc(orders.id));
  const walks = await db.select({ j: jobs, picker: users.name }).from(jobs).leftJoin(users, eq(users.id, jobs.pickerId)).where(eq(jobs.runId, id)).orderBy(asc(jobs.id));
  const places = walks.length ? await db.select({ p: picks, b: bins }).from(picks).innerJoin(bins, eq(bins.id, picks.binId)).where(and(inArray(picks.jobId, walks.map((w) => w.j.id)), ne(picks.status, "cancelled"))).orderBy(asc(picks.seq), asc(picks.id)) : [];
  const boxes = list.length ? await db.select().from(parcels).where(inArray(parcels.orderId, list.map((l) => l.o.id))).orderBy(asc(parcels.id)) : [];
  return { ...run.r, driver: run.driver, list, walks: walks.map((w) => ({ ...w.j, picker: w.picker, places: places.filter((p) => p.p.jobId === w.j.id).map((p) => ({ aisle: p.b.aisle, bay: p.b.bay, code: p.b.code, done: p.p.status === "done" })) })), parcels: boxes, far: (await progress([id])).get(id)! };
}

export const PAGE = 50;
export async function orderList(f: { q: string; show: string; page: number }) {
  const db = getDb();
  const only: Record<string, SQL | undefined> = { loose: and(isNull(orders.runId), inArray(orders.status, ["new", "picking", "picked", "packed"])), work: inArray(orders.status, ["new", "picking", "picked", "packed", "out"]), done: inArray(orders.status, ["delivered", "failed", "cancelled"]) };
  const like = `%${f.q.replace(/[\\%_]/g, "\\$&")}%`;
  const where = and(only[f.show], f.q ? or(ilike(orders.no, like), ilike(orders.ref, like), ilike(customers.name, like)) : undefined);
  const rows = await db.select({ o: orders, c: customers, run: { id: runs.id, no: runs.no, name: runs.name, leavesAt: runs.leavesAt }, lines: sql<number>`(select count(*) from ${orderLines} l where l.order_id = ${orders.id} and l.qty > 0)::int`, pieces: sql<number>`(select coalesce(sum(l.qty), 0) from ${orderLines} l where l.order_id = ${orders.id})::int` })
    .from(orders).innerJoin(customers, eq(customers.id, orders.customerId)).leftJoin(runs, eq(runs.id, orders.runId)).where(where).orderBy(desc(orders.id)).limit(PAGE + 1).offset(f.page * PAGE);
  return { rows: rows.slice(0, PAGE), more: rows.length > PAGE };
}
export const openRuns = () => getDb().select().from(runs).where(inArray(runs.status, ["planned", "released"])).orderBy(asc(runs.leavesAt));
export async function orderPage(id: number) {
  const db = getDb();
  const [row] = await db.select({ o: orders, c: customers, run: runs }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId)).leftJoin(runs, eq(runs.id, orders.runId)).where(eq(orders.id, id));
  if (!row) return null;
  const root = row.o.parentId ?? row.o.id;
  const [lines, boxes, history, family, lots] = await Promise.all([
    db.select({ l: orderLines, i: items }).from(orderLines).innerJoin(items, eq(items.id, orderLines.itemId)).where(eq(orderLines.orderId, id)).orderBy(asc(orderLines.id)),
    db.select().from(parcels).where(eq(parcels.orderId, id)).orderBy(asc(parcels.id)),
    db.select({ l: log, name: users.name }).from(log).leftJoin(users, eq(users.id, log.userId)).where(eq(log.doc, row.o.no)).orderBy(desc(log.id)),
    db.select({ id: orders.id, no: orders.no, status: orders.status }).from(orders).where(and(or(eq(orders.parentId, root), eq(orders.id, root)), ne(orders.id, id))).orderBy(asc(orders.id)),
    db.select({ lineId: picks.lineId, lot: pickLots.lot, qty: sql<number>`sum(${pickLots.qty})::int` }).from(pickLots).innerJoin(picks, eq(picks.id, pickLots.pickId)).innerJoin(orderLines, eq(orderLines.id, picks.lineId)).where(and(eq(orderLines.orderId, id), ne(pickLots.lot, ""))).groupBy(picks.lineId, pickLots.lot),
  ]);
  return { ...row.o, customer: row.c, run: row.run, lines: lines.map(({ l, i }) => ({ ...l, item: i, lots: lots.filter((x) => x.lineId === l.id) })), parcels: boxes, history, family };
}

/** Everything a picker needs, for the walk they are on. */
export async function myWalk(userId: number) {
  const db = getDb();
  const [job] = await db.select({ j: jobs, run: runs }).from(jobs).innerJoin(runs, eq(runs.id, jobs.runId)).where(and(eq(jobs.pickerId, userId), eq(jobs.status, "walking")));
  if (!job) return null;
  const slots = await db.select({ t: totes, no: orders.no, stop: orders.stop, customer: customers.name }).from(totes).innerJoin(orders, eq(orders.id, totes.orderId)).innerJoin(customers, eq(customers.id, orders.customerId)).where(and(eq(totes.jobId, job.j.id), ne(orders.status, "cancelled"))).orderBy(asc(totes.slot));
  const all = await db.select({ p: picks, b: bins, i: items, slot: totes.slot }).from(picks).innerJoin(bins, eq(bins.id, picks.binId)).innerJoin(items, eq(items.id, picks.itemId)).innerJoin(totes, eq(totes.id, picks.toteId)).where(and(eq(picks.jobId, job.j.id), ne(picks.status, "cancelled"))).orderBy(asc(picks.seq), asc(picks.id));
  const next = all.find((x) => x.p.status === "open");
  const first = next ? (await db.select().from(stock).where(and(eq(stock.binId, next.b.id), eq(stock.itemId, next.i.id))).orderBy(sql`${stock.expires} asc nulls last`, asc(stock.id)))[0] : undefined;
  const booked = next ? (await db.select({ n: sql<number>`coalesce(sum(${stock.qty}), 0)::int` }).from(stock).where(and(eq(stock.binId, next.b.id), eq(stock.itemId, next.i.id))))[0]!.n : 0;
  const coming = next ? (await db.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.kind, "refill"), eq(tasks.status, "open"), eq(tasks.toBinId, next.b.id))))[0] : undefined;
  return { id: job.j.id, metres: job.j.metres, run: { no: job.run.no, name: job.run.name, leavesAt: job.run.leavesAt }, slots: slots.map((s) => ({ id: s.t.id, slot: s.t.slot, code: s.t.code, order: s.no, stop: s.stop, customer: s.customer })),
    places: all.map((x) => ({ aisle: x.b.aisle, bay: x.b.bay, done: x.p.status === "done" })), left: all.filter((x) => x.p.status === "open").length,
    next: next ? { id: next.p.id, bin: next.b.code, bay: next.b.bay, level: next.b.level, item: next.i.name, sku: next.i.sku, barcode: next.i.barcode, qty: next.p.qty, slot: next.slot, lot: first?.lot ?? "", expires: first?.expires ?? null, waits: !!coming && booked < next.p.qty } : null };
}
export async function lastWalk(userId: number, now = new Date()) {
  const [row] = await getDb().select({ walks: count(), metres: sql<number>`coalesce(sum(${jobs.metres}), 0)::float`, saved: sql<number>`coalesce(sum(${jobs.snakeMetres} - ${jobs.metres}), 0)::float`, places: sql<number>`coalesce(sum((select count(*) from ${picks} p where p.job_id = "jobs"."id" and p.status = 'done')), 0)::int` }).from(jobs).where(and(eq(jobs.pickerId, userId), eq(jobs.status, "done"), gte(jobs.doneAt, moment(isoDate(now), "00:00"))));
  return row!;
}

export async function toPack() {
  const db = getDb();
  const rows = await db.select({ o: orders, customer: customers.name, run: runs.name, leavesAt: runs.leavesAt, pieces: sql<number>`(select sum(l.picked - l.packed) from ${orderLines} l where l.order_id = ${orders.id})::int` }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId)).leftJoin(runs, eq(runs.id, orders.runId)).where(eq(orders.status, "picked")).orderBy(asc(runs.leavesAt), desc(orders.stop));
  const codes = rows.length ? await db.select().from(totes).where(and(inArray(totes.orderId, rows.map((r) => r.o.id)), eq(totes.free, false))) : [];
  return rows.map((r) => ({ ...r, totes: codes.filter((t) => t.orderId === r.o.id).map((t) => t.code ?? "") }));
}
/** The order in a tote, or with that number. */
export async function packing(code: string) {
  const db = getDb(), clean = code.trim().toUpperCase();
  const [tote] = await db.select().from(totes).where(and(eq(totes.code, clean), eq(totes.free, false)));
  const [o] = await db.select({ o: orders, c: customers }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId)).where(tote ? eq(orders.id, tote.orderId) : eq(orders.no, clean));
  if (!o) return null;
  const lines = await db.select({ l: orderLines, i: items }).from(orderLines).innerJoin(items, eq(items.id, orderLines.itemId)).where(eq(orderLines.orderId, o.o.id)).orderBy(asc(orderLines.id));
  const boxes = await db.select().from(parcels).where(eq(parcels.orderId, o.o.id)).orderBy(asc(parcels.id));
  const mine = await db.select().from(totes).where(and(eq(totes.orderId, o.o.id), eq(totes.free, false)));
  return { id: o.o.id, no: o.o.no, status: o.o.status, note: o.o.note, customer: o.c, totes: mine.map((t) => t.code ?? ""), parcels: boxes,
    lines: lines.filter(({ l }) => l.picked > 0).map(({ l, i }) => ({ id: l.id, left: l.picked - l.packed, name: i.name, sku: i.sku, barcode: i.barcode, grams: i.grams, millilitres: i.millilitres })) };
}

export async function driving(user: { id: number; role: string }) {
  const db = getDb();
  const rows = await db.select().from(runs).where(and(inArray(runs.status, ["released", "out"]), user.role === "driver" ? eq(runs.driverId, user.id) : undefined)).orderBy(asc(runs.leavesAt));
  const stops = rows.length ? await db.select({ o: orders, c: customers, parcels: sql<number>`(select count(*) from ${parcels} p where p.order_id = ${orders.id})::int` }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId)).where(and(inArray(orders.runId, rows.map((r) => r.id)), ne(orders.status, "cancelled"))).orderBy(asc(orders.stop), asc(orders.id)) : [];
  return rows.map((r) => ({ ...r, stops: stops.filter((s) => s.o.runId === r.id) }));
}

export async function taskList() {
  const from = alias(bins, "from_bin"), to = alias(bins, "to_bin"), by = alias(users, "by");
  return getDb().select({ t: tasks, item: items, from: from.code, to: to.code, foundBy: by.name }).from(tasks).innerJoin(items, eq(items.id, tasks.itemId)).innerJoin(from, eq(from.id, tasks.fromBinId)).leftJoin(to, eq(to.id, tasks.toBinId)).leftJoin(by, eq(by.id, tasks.foundBy))
    .where(inArray(tasks.status, ["open", "check"])).orderBy(desc(tasks.urgent), asc(from.aisle), asc(from.bay), asc(tasks.id));
}
export async function receiptList() {
  return getDb().select({ r: receipts, expected: sql<number>`(select sum(l.expected) from ${receiptLines} l where l.receipt_id = "receipts"."id")::int`, received: sql<number>`(select sum(l.received) from ${receiptLines} l where l.receipt_id = "receipts"."id")::int` }).from(receipts).orderBy(sql`${receipts.status} = 'done'`, asc(receipts.expectedOn), desc(receipts.id)).limit(100);
}
export async function receiptPage(id: number) {
  const db = getDb(), [r] = await db.select().from(receipts).where(eq(receipts.id, id));
  return r ? { ...r, lines: await db.select({ l: receiptLines, i: items }).from(receiptLines).innerJoin(items, eq(items.id, receiptLines.itemId)).where(eq(receiptLines.receiptId, id)).orderBy(asc(receiptLines.id)) } : null;
}

export async function stockList(q: string, now = new Date()) {
  const db = getDb(), like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
  const face = alias(bins, "face");
  const rows = await db.select({ i: items, face: face.code }).from(items).leftJoin(face, eq(face.id, items.faceBinId)).where(q ? or(ilike(items.name, like), ilike(items.sku, like), ilike(items.barcode, like)) : undefined).orderBy(desc(items.active), asc(items.name));
  const [there, wanted] = await Promise.all([
    db.select({ itemId: stock.itemId, all: sql<number>`sum(${stock.qty})::int`, face: sql<number>`coalesce(sum(${stock.qty}) filter (where ${bins.kind} = 'face'), 0)::int`, soon: sql<string | null>`min(${stock.expires})` }).from(stock).innerJoin(bins, eq(bins.id, stock.binId)).groupBy(stock.itemId),
    db.select({ itemId: orderLines.itemId, n: sql<number>`sum(${orderLines.qty} - ${orderLines.picked})::int` }).from(orderLines).innerJoin(orders, eq(orders.id, orderLines.orderId)).where(inArray(orders.status, ["new", "picking"])).groupBy(orderLines.itemId),
  ]);
  const today = isoDate(now);
  return rows.map(({ i, face }) => { const s = there.find((t) => t.itemId === i.id), w = wanted.find((x) => x.itemId === i.id)?.n ?? 0; return { ...i, face, all: s?.all ?? 0, atFace: s?.face ?? 0, soon: s?.soon ?? null, wanted: w, expired: !!s?.soon && s.soon <= today }; });
}
export async function itemPage(id: number) {
  const db = getDb(), face = alias(bins, "face");
  const [row] = await db.select({ i: items, face: face.code }).from(items).leftJoin(face, eq(face.id, items.faceBinId)).where(eq(items.id, id));
  if (!row) return null;
  const from = alias(bins, "from_bin"), to = alias(bins, "to_bin");
  const [places, history, lots] = await Promise.all([
    db.select({ s: stock, b: bins }).from(stock).innerJoin(bins, eq(bins.id, stock.binId)).where(eq(stock.itemId, id)).orderBy(sql`${bins.kind} = 'face' desc`, sql`${stock.expires} asc nulls last`, asc(bins.code)),
    db.select({ m: moves, from: from.code, to: to.code, name: users.name }).from(moves).leftJoin(from, eq(from.id, moves.fromBinId)).leftJoin(to, eq(to.id, moves.toBinId)).innerJoin(users, eq(users.id, moves.userId)).where(eq(moves.itemId, id)).orderBy(desc(moves.id)).limit(40),
    // A recall: who got which batch?
    db.select({ lot: pickLots.lot, orderId: orders.id, no: orders.no, customer: customers.name, phone: customers.phone, status: orders.status, qty: sql<number>`sum(${pickLots.qty})::int` }).from(pickLots).innerJoin(picks, eq(picks.id, pickLots.pickId)).innerJoin(orderLines, eq(orderLines.id, picks.lineId)).innerJoin(orders, eq(orders.id, orderLines.orderId)).innerJoin(customers, eq(customers.id, orders.customerId))
      .where(and(eq(picks.itemId, id), ne(pickLots.lot, ""), inArray(orders.status, ["picking", "picked", "packed", "out", "delivered"]))).groupBy(pickLots.lot, orders.id, orders.no, customers.name, customers.phone, orders.status).orderBy(desc(orders.id)).limit(200),
  ]);
  return { ...row.i, face: row.face, places, history, lots };
}
export async function racks() {
  const db = getDb();
  const [all, inside] = await Promise.all([db.select().from(bins).orderBy(asc(bins.code)), db.select({ binId: stock.binId, itemId: items.id, item: items.name, qty: sql<number>`sum(${stock.qty})::int`, max: items.faceMax, min: items.faceMin, soon: sql<string | null>`min(${stock.expires})` }).from(stock).innerJoin(items, eq(items.id, stock.itemId)).groupBy(stock.binId, items.id)]);
  const faces = await db.select({ id: items.id, binId: items.faceBinId, item: items.name, max: items.faceMax, min: items.faceMin }).from(items).where(sql`${items.faceBinId} is not null`);
  const at = new Map(inside.map((s) => [s.binId, s])), face = new Map(faces.map((f) => [f.binId!, f]));
  return all.map((b) => { const s = at.get(b.id), f = face.get(b.id); return { id: b.id, code: b.code, kind: b.kind, aisle: b.aisle, bay: b.bay, level: b.level, itemId: s?.itemId ?? f?.id ?? null, item: s?.item ?? f?.item ?? null, qty: s?.qty ?? 0, max: f?.max ?? 0, min: f?.min ?? 0, soon: s?.soon ?? null }; });
}

export async function report(days: number, now = new Date()) {
  const db = getDb(), since = moment(isoDate(new Date(now.getTime() - (days - 1) * 86_400_000)), "00:00");
  const day = (c: SQL | typeof runs.leftAt) => sql<string>`to_char(${c} at time zone 'Asia/Dhaka', 'YYYY-MM-DD')`;
  const [gone, walks, people, picked, counted, shipped] = await Promise.all([
    db.select({ day: day(runs.leftAt), all: count(), onTime: count(sql`${runs.leftAt} <= ${runs.leavesAt} + interval '5 minutes'`) }).from(runs).where(gte(runs.leftAt, since)).groupBy(sql`1`).orderBy(sql`1`),
    db.select({ metres: sql<number>`coalesce(sum(${jobs.metres}), 0)::float`, snake: sql<number>`coalesce(sum(${jobs.snakeMetres}), 0)::float`, n: count() }).from(jobs).where(and(eq(jobs.status, "done"), gte(jobs.doneAt, since))),
    db.execute(sql`select u.name, sum(x.n)::int as places, sum(x.hours)::float as hours, sum(x.short)::int as short from users u join (select j.picker_id, (select count(*) from picks p where p.job_id = j.id and p.status = 'done') n, (select count(*) from picks p where p.job_id = j.id and p.status = 'done' and p.taken < p.qty) short, extract(epoch from j.done_at - j.started_at) / 3600 hours from jobs j where j.status = 'done' and j.done_at >= ${since.toISOString()} and j.started_at is not null) x on x.picker_id = u.id group by u.id order by places desc`),
    db.select({ all: count(), short: count(sql`${picks.taken} < ${picks.qty}`) }).from(picks).where(and(eq(picks.status, "done"), gte(picks.at, since))),
    db.select({ all: count(), right: count(sql`${tasks.found} = ${tasks.expected}`) }).from(tasks).where(and(eq(tasks.kind, "count"), eq(tasks.status, "done"), gte(tasks.doneAt, since))),
    db.select({ day: day(sql`${parcels.packedAt}`), n: sql<number>`count(distinct ${parcels.orderId})::int` }).from(parcels).where(gte(parcels.packedAt, since)).groupBy(sql`1`).orderBy(sql`1`),
  ]);
  const [ends] = await db.select({ delivered: count(eq(orders.status, "delivered")), failed: count(eq(orders.status, "failed")) }).from(orders).where(gte(orders.closedAt, since));
  const list = Array.from({ length: days }, (_, i) => isoDate(new Date(now.getTime() - (days - 1 - i) * 86_400_000)));
  return { days: list.map((d) => ({ day: d, orders: shipped.find((s) => s.day === d)?.n ?? 0 })), trucks: gone.reduce((s, g) => ({ all: s.all + g.all, onTime: s.onTime + g.onTime }), { all: 0, onTime: 0 }), walk: walks[0]!, people: people.rows as { name: string; places: number; hours: number; short: number }[], picks: picked[0]!, counts: counted[0]!, ends: ends! };
}
export type { OrderStatus };
export async function parcelLabel(id: number) {
  const db = getDb();
  const [row] = await db.select({ p: parcels, o: orders, c: customers, r: runs }).from(parcels).innerJoin(orders, eq(orders.id, parcels.orderId)).innerJoin(customers, eq(customers.id, orders.customerId)).leftJoin(runs, eq(runs.id, orders.runId)).where(eq(parcels.id, id));
  if (!row) return null;
  const [inside, mates] = await Promise.all([db.select({ name: items.name, sku: items.sku, qty: parcelLines.qty }).from(parcelLines).innerJoin(orderLines, eq(orderLines.id, parcelLines.lineId)).innerJoin(items, eq(items.id, orderLines.itemId)).where(eq(parcelLines.parcelId, id)), db.select({ id: parcels.id }).from(parcels).where(eq(parcels.orderId, row.o.id)).orderBy(asc(parcels.id))]);
  return { ...row, inside, at: mates.findIndex((x) => x.id === id) + 1, of: mates.length };
}
