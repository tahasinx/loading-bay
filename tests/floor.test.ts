import { and, asc, eq, sql } from "drizzle-orm";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { bins, getDb, getPool, items, jobs, moves, orderLines, orders, parcels, picks, runs, stock, tasks, totes, users } from "@/db";
import { seedBase, seedDemo, wipe } from "@/db/demo";
import type { User } from "@/lib/permissions";
import { signIn } from "@/services/auth";
import { transact } from "@/services/context";
import * as floor from "@/services/floor";
import * as plan from "@/services/orders";
import { createKey, keyOwner } from "@/services/people";
import * as goods from "@/services/stock";

if (!process.env.DATABASE_URL?.includes("test")) throw new Error("Tests erase data. Point DATABASE_URL at a database with 'test' in its name.");
const db = getDb();
let boss: User, jamal: User, rafiq: User, shila: User, milon: User;
const sku = async (s: string) => (await db.select().from(items).where(eq(items.sku, s)))[0]!;
const binOf = async (id: number) => (await db.select().from(bins).where(eq(bins.id, id)))[0]!;
const get = async (id: number) => (await db.select().from(orders).where(eq(orders.id, id)))[0]!;
const total = async (itemId: number, kind?: string) => (await db.select({ n: sql<number>`coalesce(sum(${stock.qty}), 0)::int` }).from(stock).innerJoin(bins, eq(bins.id, stock.binId)).where(and(eq(stock.itemId, itemId), kind ? eq(bins.kind, kind as "face") : undefined)))[0]!.n;

beforeAll(() => migrate(db, { migrationsFolder: "drizzle" }));
beforeEach(async () => { await wipe(); [boss, jamal, rafiq, shila, milon] = (await seedBase()) as unknown as [User, User, User, User, User]; });
afterAll(() => getPool().end());

const truck = (over: Partial<plan.RunInput> = {}) => transact(boss, (c) => plan.saveRun(c, { name: "North", plate: "DM 1", driverId: rafiq.id, leavesAt: new Date(Date.now() + 7_200_000), maxKg: 1500, maxLitres: 7000, ...over }));
const order = (runId: number | null, customer: number, lines: [string, number][], ref = "") => transact(boss, async (c) => plan.createOrder(c, { ref, customer: { id: customer }, runId, lines: await Promise.all(lines.map(async ([s, qty]) => ({ itemId: (await sku(s)).id, qty }))) }));
const openPick = async (jobId: number) => (await db.select({ p: picks, code: bins.code, i: items }).from(picks).innerJoin(bins, eq(bins.id, picks.binId)).innerJoin(items, eq(items.id, picks.itemId)).where(and(eq(picks.jobId, jobId), eq(picks.status, "open"))).orderBy(asc(picks.seq)))[0];
async function start(who = jamal) {
  const job = await transact(who, floor.claim);
  for (const t of await db.select().from(totes).where(eq(totes.jobId, job.id))) if (!t.code) await transact(who, (c) => floor.setTote(c, t.id, `T-${String(t.id).padStart(3, "0")}`));
  return job;
}
async function refillAll() {
  for (const t of await db.select().from(tasks).where(and(eq(tasks.kind, "refill"), eq(tasks.status, "open")))) await transact(shila, async (c) => goods.carry(c, t.id, (await binOf(t.toBinId!)).code));
}
async function fetchAll(who = jamal) {
  const job = await start(who);
  for (let p = await openPick(job.id); p; p = await openPick(job.id)) await transact(who, (c) => floor.pick(c, { pickId: p!.p.id, bin: p!.code, item: p!.i.barcode, qty: p!.p.qty }));
}
async function packOne(orderId: number) {
  const lines = await db.select({ l: orderLines, i: items }).from(orderLines).innerJoin(items, eq(items.id, orderLines.itemId)).where(eq(orderLines.orderId, orderId));
  return transact(shila, (c) => floor.pack(c, { orderId, box: "XL", grams: 1050 + lines.reduce((s, { l, i }) => s + l.picked * i.grams, 0), sure: false, lines: lines.map(({ l }) => ({ lineId: l.id, qty: l.picked })) }));
}

describe("from order to signature", () => {
  it("takes two orders through every hand", async () => {
    const run = await truck();
    const a = await order(run.id, 1, [["TEA-04", 4], ["SAL-01", 3]]), b = await order(run.id, 2, [["TEA-04", 2], ["SOA-06", 5]]);
    const before = await total((await sku("TEA-04")).id);
    expect(await transact(boss, (c) => plan.release(c, run.id))).toEqual({ orders: 2, missing: [] });
    expect(await db.select().from(jobs)).toHaveLength(1); // both fit on one cart
    await refillAll();
    await fetchAll();
    expect(await total((await sku("TEA-04")).id)).toBe(before - 6);
    expect((await get(a.id)).status).toBe("picked");
    const pa = (await packOne(a.id)).parcel, pb = (await packOne(b.id)).parcel;
    await expect(transact(jamal, (c) => floor.load(c, run.id, pa.code))).rejects.toThrow("Stop 2 is not loaded yet");
    await expect(transact(jamal, (c) => floor.leave(c, run.id, false))).rejects.toThrow("Nothing is loaded yet.");
    await transact(jamal, (c) => floor.load(c, run.id, pb.code));
    await expect(transact(jamal, (c) => floor.leave(c, run.id, false))).rejects.toThrow("1 orders are not on the truck");
    await transact(jamal, (c) => floor.load(c, run.id, pa.code.toLowerCase()));
    await transact(jamal, (c) => floor.leave(c, run.id, false));
    await expect(transact(milon, (c) => floor.deliver(c, { orderId: a.id, receivedBy: "X", signature: "M1 1L2 2" }))).rejects.toThrow("another driver");
    await expect(transact(rafiq, (c) => floor.deliver(c, { orderId: a.id, receivedBy: "X", signature: "<script>" }))).rejects.toThrow("Ask for a signature.");
    await transact(rafiq, (c) => floor.deliver(c, { orderId: a.id, receivedBy: "Mr Karim", signature: "M1.0 1.0L2.0 2.0" }));
    await transact(rafiq, (c) => floor.fail(c, b.id, "Closed"));
    expect((await db.select().from(runs))[0]!.status).toBe("done");
    // What came back stands at the returns and waits for a rack.
    expect(await total((await sku("SOA-06")).id, "returns")).toBe(5);
    expect(await db.select().from(tasks).where(and(eq(tasks.kind, "putaway"), eq(tasks.status, "open")))).toHaveLength(2);
  });

  it("lets nothing wrong into the tote", async () => {
    const run = await truck();
    await order(run.id, 1, [["TEA-04", 4]]);
    await transact(boss, (c) => plan.release(c, run.id));
    await refillAll();
    const job = await transact(jamal, floor.claim), p = (await openPick(job.id))!;
    const tryIt = (over: object, who = jamal) => transact(who, (c) => floor.pick(c, { pickId: p.p.id, bin: p.code, item: p.i.barcode, qty: 4, ...over }));
    await expect(tryIt({})).rejects.toThrow("labelled tote");
    const [tote] = await db.select().from(totes);
    await expect(transact(jamal, (c) => floor.setTote(c, tote!.id, "BOX 1"))).rejects.toThrow("Tote labels");
    await transact(jamal, (c) => floor.setTote(c, tote!.id, "t-001"));
    await expect(tryIt({ bin: "A-01-9" })).rejects.toThrow("Wrong place");
    await expect(tryIt({ item: "999" })).rejects.toThrow("Wrong item");
    await expect(tryIt({ qty: 5 })).rejects.toThrow("Only 4 are needed");
    await expect(tryIt({}, shila)).rejects.toThrow("not your walk");
    await expect(tryIt({}, rafiq)).rejects.toThrow("Your role");
    await tryIt({});
    await expect(tryIt({})).rejects.toThrow("not your walk"); // the walk is over
  });
});

describe("stock that is not there", () => {
  it("owes the customer the rest in an order of its own", async () => {
    const run = await truck({ maxKg: 1e6, maxLitres: 1e6 }), mop = await sku("MOP-01"), all = await total(mop.id);
    const a = await order(run.id, 1, [["MOP-01", all + 7], ["TEA-04", 1]], "WEB-1");
    const r = await transact(boss, (c) => plan.release(c, run.id));
    expect(r.missing).toEqual([a.no]);
    const [back] = await db.select().from(orders).where(eq(orders.parentId, a.id));
    expect(back).toMatchObject({ status: "new", runId: null, ref: "WEB-1" });
    expect((await db.select().from(orderLines).where(eq(orderLines.orderId, back!.id)))[0]).toMatchObject({ itemId: mop.id, qty: 7 });
    // The same stock cannot be promised twice.
    const run2 = await truck(), b = await order(run2.id, 2, [["MOP-01", 1]]);
    expect(await transact(boss, (c) => plan.release(c, run2.id))).toEqual({ orders: 0, missing: [b.no] });
    expect((await get(b.id)).runId).toBeNull();
  });

  it("finds the rest elsewhere when a face holds less than booked, and has the face counted twice", async () => {
    const run = await truck(), tea = await sku("TEA-04"), face = await binOf(tea.faceBinId!);
    const [row] = await db.select().from(stock).where(eq(stock.binId, face.id));
    const a = await order(run.id, 1, [["TEA-04", 6]]);
    await transact(boss, (c) => plan.release(c, run.id));
    const job = await start(), p = (await openPick(job.id))!;
    expect(p.code).toBe(face.code);
    expect(await transact(jamal, (c) => floor.pick(c, { pickId: p.p.id, bin: p.code, item: "tea-04", qty: 2 }))).toEqual({ done: false, missing: null });
    const next = (await openPick(job.id))!;
    expect(next.p.qty).toBe(4);
    expect((await binOf(next.p.binId)).kind).toBe("bulk");
    await transact(jamal, (c) => floor.pick(c, { pickId: next.p.id, bin: next.code, item: next.i.barcode, qty: 4 }));
    expect((await get(a.id)).status).toBe("picked");
    const [count] = await db.select().from(tasks).where(eq(tasks.kind, "count"));
    expect(await transact(jamal, (c) => goods.count(c, count!.id, 0))).toBe("again");
    await expect(transact(jamal, (c) => goods.count(c, count!.id, 0))).rejects.toThrow("somebody else");
    expect(await transact(shila, (c) => goods.count(c, count!.id, 0))).toBe("done");
    expect(await db.select().from(stock).where(eq(stock.binId, face.id))).toEqual([]);
    const [lost] = await db.select().from(moves).where(eq(moves.kind, "count"));
    expect(lost!.qty).toBe(row!.qty - 2);
    await expect(db.update(moves).set({ qty: 1 })).rejects.toThrow();
  });

  it("asks a manager when two counts differ", async () => {
    const tea = await sku("TEA-04");
    await transact(boss, (c) => goods.askForCount(c, tea.faceBinId!, tea.id));
    const [t] = await db.select().from(tasks);
    expect(await transact(jamal, (c) => goods.count(c, t!.id, 3))).toBe("again");
    expect(await transact(shila, (c) => goods.count(c, t!.id, 5))).toBe("manager");
    await expect(transact(shila, (c) => goods.count(c, t!.id, 5))).rejects.toThrow("A manager has to count");
    expect(await transact(boss, (c) => goods.count(c, t!.id, 5))).toBe("done");
    expect(await total(tea.id, "face")).toBe(5);
  });
});

describe("the racks", () => {
  it("brings a refill before the picker needs it", async () => {
    const run = await truck({ maxKg: 1e6, maxLitres: 1e6 }), tea = await sku("TEA-04");
    await db.update(stock).set({ qty: 3 }).where(eq(stock.binId, tea.faceBinId!));
    await order(run.id, 1, [["TEA-04", 8]]);
    await transact(boss, (c) => plan.release(c, run.id));
    const [t] = await db.select().from(tasks).where(eq(tasks.kind, "refill"));
    expect(t).toMatchObject({ qty: 5, urgent: true, toBinId: tea.faceBinId });
    const job = await start();
    const picked = () => openPick(job.id).then((p) => transact(jamal, (c) => floor.pick(c, { pickId: p!.p.id, bin: p!.code, item: p!.i.barcode, qty: p!.p.qty })));
    await expect(picked()).rejects.toThrow(/are booked in/);
    await expect(transact(jamal, async (c) => floor.pick(c, { pickId: (await openPick(job.id))!.p.id, bin: (await binOf(tea.faceBinId!)).code, item: tea.barcode, qty: 1 }))).rejects.toThrow("A refill is on its way");
    await expect(transact(shila, (c) => goods.carry(c, t!.id, "F-20-4"))).rejects.toThrow("has to go to the face");
    await refillAll();
    expect(await picked()).toEqual({ done: true, missing: null });
    expect(await db.select().from(tasks).where(and(eq(tasks.kind, "refill"), eq(tasks.status, "open")))).not.toHaveLength(0); // the empty face is topped up
  });

  it("takes in goods with batch and date, and puts them where they belong", async () => {
    const tea = await sku("TEA-04"), salt = await sku("SAL-01");
    const r = await transact(boss, (c) => goods.createReceipt(c, { supplier: "Meghna", expectedOn: "2027-01-01", lines: [{ itemId: tea.id, qty: 200 }, { itemId: salt.id, qty: 3 }] }));
    const line = (n: number, over: object = {}) => transact(jamal, (c) => goods.receiveLine(c, { lineId: n, qty: 200, lot: "X1", expires: "2030-01-01", ...over }));
    await expect(line(1, { lot: "" })).rejects.toThrow("needs a batch");
    await expect(line(1, { expires: "2020-01-01" })).rejects.toThrow("already expired");
    await expect(line(1, { qty: 221 })).rejects.toThrow("Only 200 were announced");
    await line(1);
    const [t] = await db.select().from(tasks);
    expect((await binOf(t!.toBinId!)).kind).toBe("bulk"); // too much for the face
    const taken = (await db.select({ code: bins.code }).from(stock).innerJoin(bins, eq(bins.id, stock.binId)).where(and(eq(bins.kind, "bulk"), eq(stock.itemId, salt.id))))[0]!;
    await expect(transact(jamal, (c) => goods.carry(c, t!.id, taken.code))).rejects.toThrow("already holds");
    await transact(jamal, async (c) => goods.carry(c, t!.id, (await binOf(t!.toBinId!)).code));
    await transact(jamal, (c) => goods.closeReceipt(c, r.id));
    await expect(line(1, { qty: 1 })).rejects.toThrow("already closed");
  });

  it("sends out first what expires first, and never what has expired", async () => {
    const tea = await sku("TEA-04");
    await db.delete(stock).where(eq(stock.itemId, tea.id));
    await db.insert(stock).values([{ binId: tea.faceBinId!, itemId: tea.id, lot: "new", expires: "2031-01-01", qty: 9 }, { binId: tea.faceBinId!, itemId: tea.id, lot: "old", expires: "2030-01-01", qty: 2 }]);
    const [far] = await db.select().from(bins).where(eq(bins.code, "F-19-4"));
    await db.insert(stock).values({ binId: far!.id, itemId: tea.id, lot: "gone", expires: "2020-01-01", qty: 50 });
    const run = await truck();
    await order(run.id, 1, [["TEA-04", 15]]);
    await transact(boss, (c) => plan.release(c, run.id));
    expect((await db.select().from(orderLines)).map((l) => l.qty).sort()).toEqual([11, 4]);
    expect(await transact(boss, (c) => goods.take(c, tea.faceBinId!, tea.id, 3))).toEqual([{ lot: "old", expires: "2030-01-01", qty: 2 }, { lot: "new", expires: "2031-01-01", qty: 1 }]);
  });
});

describe("people in each other's way", () => {
  it("never gives two pickers the same walk", async () => {
    const run = await truck({ maxKg: 1e6, maxLitres: 1e6 });
    for (let n = 1; n <= 9; n++) await order(run.id, n, [["TEA-04", 2], ["SOA-06", 1]]);
    await transact(boss, (c) => plan.release(c, run.id));
    const [x, y] = await Promise.all([transact(jamal, floor.claim), transact(shila, floor.claim)]);
    expect(x.id).not.toBe(y.id);
  });
  it("never promises the same piece to two trucks", async () => {
    const mop = await sku("MOP-01"), all = await total(mop.id), one = await truck({ maxKg: 1e6, maxLitres: 1e6 }), two = await truck({ maxKg: 1e6, maxLitres: 1e6 });
    await order(one.id, 1, [["MOP-01", all]]); await order(two.id, 2, [["MOP-01", all]]);
    await Promise.all([one, two].map((r) => transact(boss, (c) => plan.release(c, r.id))));
    const [promised] = await db.select({ n: sql<number>`sum(${picks.qty})::int` }).from(picks);
    expect(promised!.n).toBe(all);
  });
  it("counts a double click once", async () => {
    const run = await truck();
    await order(run.id, 1, [["TEA-04", 4]]);
    await transact(boss, (c) => plan.release(c, run.id));
    await refillAll();
    const job = await start(), p = (await openPick(job.id))!;
    const twice = await Promise.allSettled([1, 2].map(() => transact(jamal, (c) => floor.pick(c, { pickId: p.p.id, bin: p.code, item: p.i.barcode, qty: 4 }))));
    expect(twice.map((t) => t.status).sort()).toEqual(["fulfilled", "rejected"]);
  });
});

describe("the table and the truck", () => {
  it("notices a wrong weight, a wrong truck, and a full one", async () => {
    const run = await truck(), other = await truck({ name: "South", maxKg: 40, maxLitres: 200 });
    const a = await order(run.id, 1, [["TEA-04", 4]]);
    await transact(boss, (c) => plan.release(c, run.id)); await refillAll(); await fetchAll();
    const [l] = await db.select().from(orderLines);
    const box = (over: object) => transact(shila, (c) => floor.pack(c, { orderId: a.id, box: "S", grams: 180 + 4 * 430, sure: false, lines: [{ lineId: l!.id, qty: 4 }], ...over }));
    await expect(box({ grams: 1470 })).rejects.toThrow("The scale says 1470 g, but it should be about 1900 g");
    await expect(box({ lines: [{ lineId: l!.id, qty: 5 }] })).rejects.toThrow("only 4 were picked");
    const { parcel } = await box({ lines: [{ lineId: l!.id, qty: 3 }], grams: 1470 });
    expect((await get(a.id)).status).toBe("picked"); // one is still on the table
    await box({ lines: [{ lineId: l!.id, qty: 1 }], grams: 610 });
    await expect(transact(jamal, (c) => floor.load(c, other.id, parcel.code))).rejects.toThrow("has not been released");
    const c2 = await order(other.id, 2, [["SAL-01", 2]]);
    await transact(boss, (c) => plan.release(c, other.id));
    await expect(transact(jamal, (c) => floor.load(c, other.id, parcel.code))).rejects.toThrow(`Stop. ${parcel.code} belongs on ${run.no}, North.`);
    await expect(order(other.id, 3, [["RIC-05", 9]])).rejects.toThrow("too heavy");
    expect((await db.select().from(orders)).length).toBe(2); // the refused order was not kept
    // What is not ready stays here and can take a later truck.
    await transact(jamal, (c) => floor.load(c, run.id, parcel.code));
    await expect(transact(jamal, (c) => floor.leave(c, run.id, true))).rejects.toThrow("Nothing is loaded yet."); // half an order does not go
    expect((await get(c2.id)).status).toBe("picking");
  });
  it("puts picked goods back when an order is cancelled", async () => {
    const run = await truck(), a = await order(run.id, 1, [["TEA-04", 4]]);
    await transact(boss, (c) => plan.release(c, run.id)); await refillAll(); await fetchAll();
    const { parcel } = await packOne(a.id);
    await transact(boss, (c) => plan.cancelOrder(c, a.id));
    await expect(transact(jamal, (c) => floor.load(c, run.id, parcel.code))).rejects.toThrow("is on no truck");
    expect(await total((await sku("TEA-04")).id, "returns")).toBe(4);
    expect((await db.select().from(totes))[0]!.free).toBe(true);
    await expect(packOne(a.id)).rejects.toThrow("not waiting to be packed");
  });
  it("puts orders on carts so that no order is torn apart without need", async () => {
    const run = await truck({ maxKg: 1e6, maxLitres: 1e6 });
    for (let n = 1; n <= 8; n++) await order(run.id, n, [["TEA-04", 1], [n % 2 ? "BRO-01" : "SOA-06", 1]]);
    await order(run.id, 9, [["BUC-16", 5]]); // 105 litres need three totes of 45
    await transact(boss, (c) => plan.release(c, run.id));
    const all = await db.select().from(totes);
    expect(all).toHaveLength(11);
    const carts = await db.select().from(jobs);
    expect(carts).toHaveLength(2);
    expect(new Set(all.filter((t) => t.orderId === 9).map((t) => t.jobId)).size).toBe(1);
    for (const j of carts) expect(j.metres).toBeLessThanOrEqual(j.snakeMetres);
  });
});

describe("the doors", () => {
  it("knows its people and its keys", async () => {
    await expect(signIn("manager@demo.test", "wrong")).rejects.toThrow("do not match");
    expect((await signIn(" Manager@demo.test", "loading-demo")).name).toBe("Farzana Akter");
    const key = await transact(boss, (c) => createKey(c, "Shop"));
    expect(key).toMatch(/^lb_/);
    expect((await keyOwner(key))?.name).toBe("Shop");
    expect(await keyOwner("lb_nothing")).toBeNull();
    await expect(transact(jamal, (c) => createKey(c, "x"))).rejects.toThrow("Your role");
  });
});

it("keeps ten days of the demo consistent", async () => {
  await wipe(); await seedDemo();
  // Every piece in the racks is what its moves add up to, apart from what stood there on the first day.
  const { rows } = await db.execute(sql`select o.no from orders o join order_lines l on l.order_id = o.id where o.status in ('out', 'delivered') and (l.packed <> l.qty or l.picked <> l.qty)`);
  expect(rows).toEqual([]);
  const lots = await db.execute(sql`select p.id from picks p left join pick_lots t on t.pick_id = p.id where p.status = 'done' group by p.id having coalesce(sum(t.qty), 0) <> p.taken`);
  expect(lots.rows).toEqual([]);
  expect((await db.select().from(parcels)).length).toBeGreaterThan(100);
});

it("looks for empty places that are really empty", async () => {
  const tea = await sku("TEA-04"), used = new Set((await db.select({ id: stock.binId }).from(stock)).map((s) => s.id));
  for (let n = 0; n < 12; n++) {
    const id = await transact(boss, (c) => goods.placeFor(c, tea, 500, `N${n}`));
    expect(used.has(id!)).toBe(false);
    used.add(id!);
    await db.insert(stock).values({ binId: id!, itemId: tea.id, lot: `N${n}`, qty: 500 });
  }
});
