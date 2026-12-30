import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { bins, customers, getDb, items, jobs, orderLines, orders, parcels, picks, site, stock, tasks, totes, users } from ".";
import { hashPassword } from "@/lib/crypto";
import { ean13 } from "@/lib/barcode";
import { boxFor } from "@/lib/boxes";
import { isoDate, shiftDate } from "@/lib/format";
import type { User } from "@/lib/permissions";
import { transact } from "@/services/context";
import * as floor from "@/services/floor";
import * as plan from "@/services/orders";
import * as goods from "@/services/stock";
import { DEMO_PASSWORD, DEMO_USERS } from "./demo-accounts";

/** The same numbers every time, so that the demo and its pictures do not change. */
function dice(seed: number) { return () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; }; }

export async function wipe() {
  await getDb().execute(sql`truncate users, api_keys, site, bins, items, stock, moves, receipts, receipt_lines, customers, runs, orders, order_lines, jobs, totes, picks, pick_lots, parcels, parcel_lines, tasks, counters, log restart identity cascade`);
}
const ITEMS: [string, string, number, number, boolean, number][] = [
  // number, name, grams, millilitres, has an expiry date, how often it is asked for
  ["RIC-05", "Miniket rice 5 kg", 5050, 6200, false, 9], ["LEN-01", "Red lentils 1 kg", 1010, 1300, true, 9], ["OIL-02", "Mustard oil 2 l", 1920, 2300, true, 8], ["SUG-01", "Sugar 1 kg", 1010, 1200, false, 8], ["SAL-01", "Salt 1 kg", 1005, 900, false, 7],
  ["TEA-04", "Black tea 400 g", 430, 1100, true, 8], ["MIL-05", "Milk powder 500 g", 530, 1400, true, 7], ["NOO-08", "Noodles, 8 pack", 540, 2900, true, 7], ["BIS-12", "Ginger biscuits, 12 pack", 960, 3400, true, 6], ["CHI-02", "Chilli powder 200 g", 215, 520, true, 6],
  ["TUR-02", "Turmeric powder 200 g", 215, 520, true, 5], ["COR-02", "Coriander powder 200 g", 210, 540, true, 4], ["FLO-02", "Wheat flour 2 kg", 2030, 2900, true, 6], ["SEM-01", "Semolina 1 kg", 1015, 1350, true, 3], ["VER-01", "Vermicelli 200 g, 6 pack", 1240, 3600, true, 3],
  ["SOA-06", "Bath soap, 6 bars", 640, 900, false, 7], ["DET-01", "Washing powder 1 kg", 1030, 1900, false, 7], ["DIS-05", "Dish soap 500 ml", 560, 640, false, 5], ["SHA-03", "Shampoo 340 ml", 390, 460, true, 5], ["TOO-02", "Toothpaste 200 g", 235, 330, true, 5],
  ["TBR-04", "Toothbrush, 4 pack", 80, 420, false, 3], ["TIS-06", "Tissue rolls, 6 pack", 720, 9800, false, 5], ["NAP-10", "Napkins, 10 pack", 900, 7600, false, 3], ["MOS-10", "Mosquito coils, 10 box", 1500, 3900, false, 5], ["BLE-01", "Bleach 1 l", 1120, 1250, true, 3],
  ["BUL-09", "LED bulb 9 W", 95, 610, false, 4], ["BAT-04", "Batteries AA, 4 pack", 98, 90, true, 4], ["MAT-10", "Matches, 10 box", 130, 380, false, 4], ["CAN-12", "Candles, 12 pack", 480, 760, false, 2], ["LIG-01", "Extension lead 3 m", 420, 1500, false, 2],
  ["PLA-06", "Melamine plates, set of 6", 1850, 5200, false, 2], ["GLA-06", "Water glasses, set of 6", 1720, 6100, false, 2], ["BUC-16", "Bucket 16 l", 690, 21000, false, 3], ["MOP-01", "Mop with handle", 940, 9600, false, 1], ["BRO-01", "Broom", 520, 8200, false, 1], ["JUG-02", "Water jug 2 l", 260, 4100, false, 2],
];
const SHOPS: [string, string, string][] = [
  ["Bhai Bhai Store", "12 Lake Road, Mirpur", "01700-000101"], ["Shathi Super Shop", "48 Station Road, Tongi", "01700-000102"], ["Nabila General Store", "7 College Gate, Savar", "01700-000103"], ["Karim & Sons", "91 New Market, Dhanmondi", "01700-000104"],
  ["City Mart Uttara", "Sector 7, Uttara", "01700-000105"], ["Padma Bazar", "3 Ferry Ghat, Narayanganj", "01700-000106"], ["Rupali Stores", "22 Court Road, Gazipur", "01700-000107"], ["Green Corner Shop", "15 Park Street, Banani", "01700-000108"],
  ["Hasan Traders", "60 Bus Stand, Savar", "01700-000109"], ["Lucky Departmental", "33 Main Road, Mohammadpur", "01700-000110"], ["Mayer Doa Store", "5 School Lane, Badda", "01700-000111"], ["Asha Mini Market", "18 Bridge Road, Keraniganj", "01700-000112"],
];

/** The building, its people and its stock, without any history. */
export async function seedBase(now = new Date()) {
  const db = getDb(), roll = dice(11);
  const hash = hashPassword(DEMO_PASSWORD);
  const people = await db.insert(users).values([...DEMO_USERS.map((u) => ({ ...u, passwordHash: hash })),
    { name: "Shila Begum", email: "shila@demo.test", role: "floor" as const, passwordHash: hash }, { name: "Milon Das", email: "milon@demo.test", role: "driver" as const, passwordHash: hash }]).returning();
  await db.insert(site).values({ name: "Tongi warehouse", aisles: 6, bays: 20, levels: 4, bayMetres: 1.4, aisleMetres: 3.6 });
  await buildBins();
  await db.insert(customers).values(SHOPS.map(([name, address, phone]) => ({ name, address, phone })));
  const all = await db.select().from(bins);
  // The most wanted goods stand at hand height near the packing table.
  const faces = all.filter((b) => b.kind === "face").sort((a, b) => a.aisle * 5 + a.bay - (b.aisle * 5 + b.bay) || a.level - b.level);
  const bulk = all.filter((b) => b.kind === "bulk");
  const today = isoDate(now);
  let n = 0;
  for (const [i, [sku, name, grams, millilitres, dated, speed]] of ITEMS.entries()) {
    const face = faces[Math.floor(i * 2.9)]!;
    const faceMax = Math.max(12, Math.min(120, Math.round((speed * 90_000) / millilitres / 6) * 6));
    const [item] = await db.insert(items).values({ sku, name, grams, millilitres, dated, barcode: ean13(`2${String(100 + i).padStart(6, "0")}${String(grams % 100000).padStart(5, "0")}`), faceBinId: face.id, faceMax, faceMin: Math.round(faceMax * 0.3) }).returning();
    const lot = (k: number) => (dated ? { lot: `L${String(260 + i)}${k}`, expires: shiftDate(today, 40 + k * 60 + Math.floor(roll() * 50)) } : { lot: "", expires: null });
    await db.insert(stock).values({ binId: face.id, itemId: item!.id, qty: Math.round(faceMax * (0.5 + roll() * 0.5)), ...lot(1) });
    for (let k = 0; k < 2 + Math.floor(speed / 3); k++) await db.insert(stock).values({ binId: bulk[(n++ * 7) % bulk.length]!.id, itemId: item!.id, qty: Math.round(faceMax * 1.5), ...lot(k + 1) });
  }
  return people;
}
/** Bin labels read aisle, bay, level: B-07-2. Levels 1 and 2 can be reached by hand, the rest is bulk. */
export async function buildBins() {
  const db = getDb(), [house] = await db.select().from(site);
  const rows: (typeof bins.$inferInsert)[] = [{ code: "DOCK", kind: "dock", aisle: 1, bay: 0, level: 0 }, { code: "RETURNS", kind: "returns", aisle: 1, bay: 0, level: 0 }];
  for (let a = 1; a <= house!.aisles; a++) for (let b = 1; b <= house!.bays; b++) for (let l = 1; l <= house!.levels; l++)
    rows.push({ code: `${String.fromCharCode(64 + a)}-${String(b).padStart(2, "0")}-${l}`, kind: l <= 2 ? "face" : "bulk", aisle: a, bay: b, level: l });
  await db.insert(bins).values(rows).onConflictDoNothing();
}

/** Ten working days through the real services, and a morning that is half done. */
export async function seedDemo(now = new Date()) {
  const db = getDb(), roll = dice(5);
  const [boss, jamal, rafiq, shila, milon] = (await seedBase(now)) as unknown as [User, User, User, User, User];
  const goodsList = await db.select().from(items).orderBy(asc(items.id));
  const shops = await db.select().from(customers).orderBy(asc(customers.id));
  const bag = goodsList.flatMap((g, i) => Array<typeof g>(ITEMS[i]![5]).fill(g));
  let ref = 70100;
  const order = (at: Date, shop: number, runId: number | null, lines = 2 + Math.floor(roll() * 5)) => transact(boss, (c) => {
    const what = new Map<number, number>();
    for (let k = 0; k < lines; k++) { const g = bag[Math.floor(roll() * bag.length)]!; what.set(g.id, g.millilitres > 5000 ? 1 + Math.floor(roll() * 2) : 2 + Math.floor(roll() * 9)); }
    return plan.createOrder(c, { ref: `WEB-${ref++}`, customer: { id: shops[shop % shops.length]!.id }, runId, lines: [...what].map(([itemId, qty]) => ({ itemId, qty })) });
  }, at);
  const minutes = (d: Date, m: number) => new Date(d.getTime() + m * 60_000);

  let toteNo = 1;
  /** Works through walks the way people do: `walks` of them to the end, and a few places of the next. */
  async function pickAll(runId: number, start: Date, walks = Infinity, places = 0) {
    const crew = [jamal, shila], clock = new Map(crew.map((u) => [u.id, start]));
    const open = await db.select().from(jobs).where(eq(jobs.runId, runId)).orderBy(asc(jobs.id));
    for (const [w, job] of open.entries()) {
      let upTo = w < walks ? Infinity : places;
      if (w > walks) break;
      const who = crew[(w + (walks === Infinity ? runId : 0)) % 2]!;
      let at = clock.get(who.id)!;
      await db.update(jobs).set({ status: "walking", pickerId: who.id, startedAt: at }).where(eq(jobs.id, job.id));
      for (const t of await db.select().from(totes).where(eq(totes.jobId, job.id))) await transact(who, (c) => floor.setTote(c, t.id, `T-${String((toteNo++ % 180) + 1).padStart(3, "0")}`), at);
      for (const task of await db.select().from(tasks).where(and(eq(tasks.kind, "refill"), eq(tasks.status, "open"))).orderBy(asc(tasks.id))) await carry(who, task.id, at);
      for (;;) {
        const [p] = await db.select({ p: picks, code: bins.code, i: items }).from(picks).innerJoin(bins, eq(bins.id, picks.binId)).innerJoin(items, eq(items.id, picks.itemId)).where(and(eq(picks.jobId, job.id), eq(picks.status, "open"))).orderBy(asc(picks.seq)).limit(1);
        if (!p || upTo-- <= 0) break;
        at = minutes(at, 0.5 + roll() * 0.9);
        const qty = p.p.qty > 3 && roll() < 0.012 ? p.p.qty - 1 : p.p.qty;
        await transact(who, (c) => floor.pick(c, { pickId: p.p.id, bin: p.code, item: p.i.barcode, qty }), at);
      }
      clock.set(who.id, minutes(at, 4));
    }
  }
  async function carry(who: User, id: number, at: Date) {
    const [t] = await db.select({ to: bins.code }).from(tasks).innerJoin(bins, eq(bins.id, tasks.toBinId)).where(eq(tasks.id, id));
    if (t) await transact(who, (c) => goods.carry(c, id, t.to), at);
  }
  async function packAll(runId: number, start: Date, howMany = Infinity) {
    let at = start;
    for (const o of await db.select().from(orders).where(and(eq(orders.runId, runId), eq(orders.status, "picked"))).orderBy(sql`${orders.stop} desc`)) {
      if (howMany-- <= 0) break;
      const lines = await db.select({ l: orderLines, i: items }).from(orderLines).innerJoin(items, eq(items.id, orderLines.itemId)).where(eq(orderLines.orderId, o.id));
      // Fill a box, then the next one.
      let left = lines.map(({ l, i }) => ({ lineId: l.id, i, n: l.picked }));
      while (left.some((l) => l.n > 0)) {
        let litres = 0, grams = 0;
        const inside = left.map((l) => { let q = 0; while (q < l.n && litres + l.i.millilitres <= 86_000 && grams + l.i.grams <= 24_000) { q++; litres += l.i.millilitres; grams += l.i.grams; } return { lineId: l.lineId, qty: q }; });
        const box = boxFor(litres, grams);
        at = minutes(at, 1.5 + roll() * 2);
        await transact(shila, (c) => floor.pack(c, { orderId: o.id, box: box.name, grams: grams + box.grams + Math.round(roll() * 40), sure: false, lines: inside }), at);
        left = left.map((l, k) => ({ ...l, n: l.n - inside[k]!.qty }));
      }
    }
    return at;
  }
  async function loadAll(runId: number, start: Date, howMany = Infinity) {
    let at = start;
    for (const p of await db.select({ code: parcels.code }).from(parcels).innerJoin(orders, eq(orders.id, parcels.orderId)).where(and(eq(orders.runId, runId), eq(orders.status, "packed"))).orderBy(sql`${orders.stop} desc`, asc(parcels.id))) {
      if (howMany-- <= 0) break;
      at = minutes(at, 0.6);
      await transact(jamal, (c) => floor.load(c, runId, p.code, howMany === Infinity ? false : true), at);
    }
    return at;
  }
  const newRun = (name: string, plate: string, driver: User, leavesAt: Date, at: Date) => transact(boss, (c) => plan.saveRun(c, { name, plate, driverId: driver.id, leavesAt, maxKg: 1500, maxLitres: 7000 }), at);
  const SIGN = "M12.0 40.0L20.5 18.0L28.0 44.0L36.5 22.0L48.0 38.5L70.0 30.0L88.0 34.0";

  const hour = (d: Date, h: number) => new Date(new Date(`${isoDate(d)}T00:00:00+06:00`).getTime() + h * 3_600_000);
  for (let back = 13; back >= 1; back--) {
    const day = new Date(now.getTime() - back * 86_400_000);
    if (new Date(`${isoDate(day)}T12:00:00+06:00`).getUTCDay() === 5) continue; // Friday
    for (const [n, [name, plate, driver, leaves]] of ([["Dhaka north", "DM-TA 11-4821", rafiq, 11], ["Savar and Gazipur", "DM-TA 14-0937", milon, 15]] as const).entries()) {
      const run = await newRun(name, plate, driver, hour(day, leaves), hour(day, leaves - 5));
      for (let k = 0; k < 4 + Math.floor(roll() * 3); k++) await order(hour(day, leaves - 5 + k * 0.1), back * 3 + n * 5 + k, run.id);
      await transact(boss, (c) => plan.release(c, run.id), hour(day, leaves - 3.5));
      await pickAll(run.id, hour(day, leaves - 3.3));
      const packed = await packAll(run.id, hour(day, leaves - 1.4));
      const loaded = await loadAll(run.id, packed);
      const gone = minutes(new Date(Math.max(loaded.getTime(), hour(day, leaves).getTime() - 14 * 60_000)), roll() * 21);
      await transact(jamal, (c) => floor.leave(c, run.id, true), gone);
      let at = gone;
      for (const o of await db.select().from(orders).where(and(eq(orders.runId, run.id), eq(orders.status, "out"))).orderBy(asc(orders.stop), asc(orders.id))) {
        at = minutes(at, 18 + roll() * 20);
        if (back === 4 && n === 0 && o.stop === 2) await transact(driver, (c) => floor.fail(c, o.id, "The shop was closed"), at);
        else await transact(driver, (c) => floor.deliver(c, { orderId: o.id, receivedBy: ["Mr Karim", "Ms Nahar", "Mr Alam", "Ms Rina"][Math.floor(roll() * 4)]!, signature: SIGN }), at);
      }
    }
    // The evening: whatever was brought back goes to the racks, and a few places are counted.
    for (const t of await db.select().from(tasks).where(and(inArray(tasks.kind, ["putaway", "refill"]), eq(tasks.status, "open")))) await carry(shila, t.id, hour(day, 17));
    await transact(boss, (c) => goods.countList(c, 3), hour(day, 17));
    for (const t of await db.select().from(tasks).where(and(eq(tasks.kind, "count"), eq(tasks.status, "open")))) {
      const [s] = await db.select({ n: sql<number>`coalesce(sum(${stock.qty}), 0)::int` }).from(stock).where(and(eq(stock.binId, t.fromBinId), eq(stock.itemId, t.itemId)));
      const found = t.ref && s!.n > 0 ? s!.n - 1 : s!.n;
      if ((await transact(jamal, (c) => goods.count(c, t.id, found), hour(day, 17.3))) === "again") await transact(shila, (c) => goods.count(c, t.id, found), hour(day, 17.5));
    }
  }
  // Supplies that arrived during the time keep the racks full.
  const lines = goodsList.slice(0, 5).map((g) => ({ itemId: g.id, qty: 60 }));
  const inbound = await transact(boss, (c) => goods.createReceipt(c, { supplier: "Meghna Foods", expectedOn: isoDate(now), lines }), minutes(now, -600));
  const { receiptLines } = await import(".");
  for (const [k, l] of (await db.select().from(receiptLines).where(eq(receiptLines.receiptId, inbound.id)).orderBy(asc(receiptLines.id))).slice(0, 3).entries())
    await transact(jamal, (c) => goods.receiveLine(c, { lineId: l.id, qty: l.expected, lot: goodsList[k]!.dated ? `MF-${isoDate(now).slice(2, 7).replace("-", "")}` : "", expires: goodsList[k]!.dated ? shiftDate(isoDate(now), 300) : null }), minutes(now, -50 + k));
  await transact(boss, (c) => goods.createReceipt(c, { supplier: "Clean Home Ltd", expectedOn: shiftDate(isoDate(now), 1), lines: goodsList.slice(15, 19).map((g) => ({ itemId: g.id, qty: 48 })) }), minutes(now, -300));

  // Today, as seen from this minute.
  const first = await newRun("Dhaka north", "DM-TA 11-4821", rafiq, minutes(now, -70), minutes(now, -420));
  for (let k = 0; k < 5; k++) await order(minutes(now, -400 + k), k, first.id);
  await transact(boss, (c) => plan.release(c, first.id), minutes(now, -300));
  await pickAll(first.id, minutes(now, -290));
  await packAll(first.id, minutes(now, -160));
  await loadAll(first.id, minutes(now, -95));
  await transact(jamal, (c) => floor.leave(c, first.id, true), minutes(now, -74));
  const [stop1] = await db.select().from(orders).where(and(eq(orders.runId, first.id), eq(orders.status, "out"))).orderBy(asc(orders.stop));
  await transact(rafiq, (c) => floor.deliver(c, { orderId: stop1!.id, receivedBy: "Mr Karim", signature: SIGN }), minutes(now, -25));

  const second = await newRun("Savar and Gazipur", "DM-TA 14-0937", milon, minutes(now, 95), minutes(now, -240));
  for (let k = 0; k < 9; k++) await order(minutes(now, -230 + k), 5 + k, second.id);
  await transact(boss, (c) => plan.release(c, second.id), minutes(now, -60));
  await pickAll(second.id, minutes(now, -40), 1, 6);
  await packAll(second.id, minutes(now, -14), 2);

  const third = await newRun("Old Dhaka and Narayanganj", "DM-TA 11-4821", rafiq, minutes(now, 300), minutes(now, -200));
  for (let k = 0; k < 6; k++) await order(minutes(now, -190 + k * 9), 3 + k * 2, third.id);
  await newRun("Dhaka north", "DM-TA 11-4821", rafiq, hour(minutes(now, 1440), 11), minutes(now, -180));
  for (let k = 0; k < 4; k++) await order(minutes(now, -60 + k * 12), 7 + k, null);
  await transact(boss, (c) => goods.countList(c, 4), minutes(now, -120));
}
