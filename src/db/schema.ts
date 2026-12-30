import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, jsonb, pgTable, primaryKey, real, serial, text, timestamp, unique, uniqueIndex } from "drizzle-orm/pg-core";
import type { Role } from "@/lib/permissions";
import type { Params } from "@/lib/i18n/message";

const at = (name: string) => timestamp(name, { withTimezone: true });

export const users = pgTable("users", {
  id: serial().primaryKey(), name: text().notNull(), email: text().notNull().unique(), passwordHash: text("password_hash").notNull(),
  role: text().$type<Role>().notNull(), active: boolean().notNull().default(true),
  failedLogins: integer("failed_logins").notNull().default(0), lockedUntil: at("locked_until"), passwordChangedAt: at("password_changed_at"),
});
export const apiKeys = pgTable("api_keys", { id: serial().primaryKey(), name: text().notNull(), hash: text().notNull().unique(), createdAt: at("created_at").notNull().defaultNow(), usedAt: at("used_at") });

/** One row: the building and how it is worked. */
export const site = pgTable("site", {
  id: integer().primaryKey().default(1), name: text().notNull(), aisles: integer().notNull(), bays: integer().notNull(), levels: integer().notNull(),
  bayMetres: real("bay_metres").notNull(), aisleMetres: real("aisle_metres").notNull(),
  totesPerCart: integer("totes_per_cart").notNull().default(6), toteLitres: integer("tote_litres").notNull().default(45),
}, (t) => [check("one_site", sql`${t.id} = 1`)]);

export type BinKind = "face" | "bulk" | "dock" | "returns";
export const bins = pgTable("bins", {
  id: serial().primaryKey(), code: text().notNull().unique(), kind: text().$type<BinKind>().notNull(),
  aisle: integer().notNull(), bay: integer().notNull(), level: integer().notNull(), countedAt: at("counted_at"),
});
export const items = pgTable("items", {
  id: serial().primaryKey(), sku: text().notNull().unique(), name: text().notNull(), barcode: text().notNull().unique(),
  grams: integer().notNull(), millilitres: integer().notNull(), dated: boolean().notNull().default(false),
  faceBinId: integer("face_bin_id").references(() => bins.id), faceMin: integer("face_min").notNull().default(0), faceMax: integer("face_max").notNull().default(0),
  active: boolean().notNull().default(true),
}, (t) => [uniqueIndex("one_item_per_face").on(t.faceBinId)]);

export const stock = pgTable("stock", {
  id: serial().primaryKey(), binId: integer("bin_id").notNull().references(() => bins.id), itemId: integer("item_id").notNull().references(() => items.id),
  lot: text().notNull().default(""), expires: date(), qty: integer().notNull(),
}, (t) => [unique().on(t.binId, t.itemId, t.lot), index().on(t.itemId), check("never_below_zero", sql`${t.qty} >= 0`)]);
export type MoveKind = "receive" | "putaway" | "refill" | "pick" | "count" | "return" | "move";
/** Every piece that ever moved. Rows are only added. */
export const moves = pgTable("moves", {
  id: serial().primaryKey(), at: at("at").notNull(), userId: integer("user_id").notNull().references(() => users.id), kind: text().$type<MoveKind>().notNull(),
  itemId: integer("item_id").notNull().references(() => items.id), lot: text().notNull(), expires: date(), qty: integer().notNull(),
  fromBinId: integer("from_bin_id").references(() => bins.id), toBinId: integer("to_bin_id").references(() => bins.id), ref: text().notNull().default(""),
}, (t) => [index().on(t.itemId, t.at), check("moves_something", sql`${t.qty} > 0`)]);

export const receipts = pgTable("receipts", {
  id: serial().primaryKey(), no: text().notNull().unique(), supplier: text().notNull(), expectedOn: date("expected_on").notNull(),
  status: text().$type<"expected" | "arrived" | "done">().notNull().default("expected"), createdAt: at("created_at").notNull(), closedAt: at("closed_at"),
});
export const receiptLines = pgTable("receipt_lines", {
  id: serial().primaryKey(), receiptId: integer("receipt_id").notNull().references(() => receipts.id), itemId: integer("item_id").notNull().references(() => items.id),
  expected: integer().notNull(), received: integer().notNull().default(0),
});

export const customers = pgTable("customers", { id: serial().primaryKey(), name: text().notNull(), address: text().notNull(), phone: text().notNull().default("") });

export type RunStatus = "planned" | "released" | "out" | "done";
export const runs = pgTable("runs", {
  id: serial().primaryKey(), no: text().notNull().unique(), name: text().notNull(), plate: text().notNull(), driverId: integer("driver_id").references(() => users.id),
  leavesAt: at("leaves_at").notNull(), maxKg: integer("max_kg").notNull(), maxLitres: integer("max_litres").notNull(),
  status: text().$type<RunStatus>().notNull().default("planned"), releasedAt: at("released_at"), leftAt: at("left_at"), backAt: at("back_at"),
}, (t) => [index().on(t.leavesAt)]);

export type OrderStatus = "new" | "picking" | "picked" | "packed" | "out" | "delivered" | "failed" | "cancelled";
export const orders = pgTable("orders", {
  id: serial().primaryKey(), no: text().notNull().unique(), ref: text().notNull().default(""), customerId: integer("customer_id").notNull().references(() => customers.id),
  runId: integer("run_id").references(() => runs.id), stop: integer().notNull().default(0), status: text().$type<OrderStatus>().notNull().default("new"),
  parentId: integer("parent_id"), note: text().notNull().default(""), createdAt: at("created_at").notNull(),
  closedAt: at("closed_at"), receivedBy: text("received_by"), signature: text(), failReason: text("fail_reason"),
}, (t) => [index().on(t.runId), index().on(t.status), uniqueIndex("one_order_per_ref").on(t.ref).where(sql`${t.ref} <> '' and ${t.parentId} is null`)]);
export const orderLines = pgTable("order_lines", {
  id: serial().primaryKey(), orderId: integer("order_id").notNull().references(() => orders.id), itemId: integer("item_id").notNull().references(() => items.id),
  qty: integer().notNull(), picked: integer().notNull().default(0), packed: integer().notNull().default(0),
}, (t) => [index().on(t.orderId), check("in_order", sql`0 <= ${t.packed} and ${t.packed} <= ${t.picked} and ${t.picked} <= ${t.qty}`)]);

/** One walk with one cart. */
export const jobs = pgTable("jobs", {
  id: serial().primaryKey(), runId: integer("run_id").notNull().references(() => runs.id), status: text().$type<"open" | "walking" | "done">().notNull().default("open"),
  pickerId: integer("picker_id").references(() => users.id), startedAt: at("started_at"), doneAt: at("done_at"), metres: real().notNull(), snakeMetres: real("snake_metres").notNull(),
}, (t) => [index().on(t.status)]);
export const totes = pgTable("totes", {
  id: serial().primaryKey(), jobId: integer("job_id").notNull().references(() => jobs.id), orderId: integer("order_id").notNull().references(() => orders.id),
  slot: integer().notNull(), code: text(), free: boolean().notNull().default(false),
}, (t) => [unique().on(t.jobId, t.slot), uniqueIndex("one_use_per_tote").on(t.code).where(sql`not ${t.free}`)]);
export const picks = pgTable("picks", {
  id: serial().primaryKey(), jobId: integer("job_id").notNull().references(() => jobs.id), toteId: integer("tote_id").notNull().references(() => totes.id),
  lineId: integer("line_id").notNull().references(() => orderLines.id), itemId: integer("item_id").notNull().references(() => items.id), binId: integer("bin_id").notNull().references(() => bins.id),
  seq: integer().notNull(), qty: integer().notNull(), taken: integer().notNull().default(0),
  status: text().$type<"open" | "done" | "cancelled">().notNull().default("open"), at: at("at"), userId: integer("user_id").references(() => users.id),
}, (t) => [index().on(t.jobId), index().on(t.status, t.itemId)]);
/** Which lots went into an order, so that a recall finds the customers. */
export const pickLots = pgTable("pick_lots", { pickId: integer("pick_id").notNull().references(() => picks.id), lot: text().notNull(), expires: date(), qty: integer().notNull() }, (t) => [primaryKey({ columns: [t.pickId, t.lot] })]);

export const parcels = pgTable("parcels", {
  id: serial().primaryKey(), code: text().notNull().unique(), orderId: integer("order_id").notNull().references(() => orders.id), box: text().notNull(), grams: integer().notNull(), expectedGrams: integer("expected_grams").notNull(),
  packedBy: integer("packed_by").notNull().references(() => users.id), packedAt: at("packed_at").notNull(), loadedAt: at("loaded_at"),
}, (t) => [index().on(t.orderId)]);
export const parcelLines = pgTable("parcel_lines", { parcelId: integer("parcel_id").notNull().references(() => parcels.id), lineId: integer("line_id").notNull().references(() => orderLines.id), qty: integer().notNull() }, (t) => [primaryKey({ columns: [t.parcelId, t.lineId] })]);

export type TaskKind = "putaway" | "refill" | "count";
export const tasks = pgTable("tasks", {
  id: serial().primaryKey(), kind: text().$type<TaskKind>().notNull(), itemId: integer("item_id").notNull().references(() => items.id),
  fromBinId: integer("from_bin_id").notNull().references(() => bins.id), toBinId: integer("to_bin_id").references(() => bins.id),
  lot: text().notNull().default(""), qty: integer().notNull().default(0), status: text().$type<"open" | "check" | "done" | "cancelled">().notNull().default("open"), urgent: boolean().notNull().default(false),
  // Counting: what was found first, and by whom, until a second count agrees.
  found: integer(), expected: integer(), foundBy: integer("found_by").references(() => users.id),
  createdAt: at("created_at").notNull(), doneAt: at("done_at"), userId: integer("user_id").references(() => users.id), ref: text().notNull().default(""),
}, (t) => [index().on(t.status, t.kind)]);

export const counters = pgTable("counters", { prefix: text().primaryKey(), last: integer().notNull() });
export const log = pgTable("log", {
  id: serial().primaryKey(), at: at("at").notNull(), userId: integer("user_id").references(() => users.id), doc: text().notNull(), action: text().notNull(), params: jsonb().$type<Params>().notNull(),
}, (t) => [index().on(t.doc)]);
