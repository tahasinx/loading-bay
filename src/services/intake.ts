import { inArray } from "drizzle-orm";
import { items } from "@/db";
import { readCsv } from "@/lib/csv";
import { RuleError } from "@/lib/errors";
import { m } from "@/lib/i18n/message";
import { toLatin } from "@/lib/i18n";
import { must, need, type Ctx } from "./context";
import { createOrder } from "./orders";

/** Orders from outside name items by their number. */
export async function orderBySku(ctx: Ctx, input: { ref: string; customer: { name: string; address: string; phone: string }; note?: string; lines: { sku: string; qty: number }[] }) {
  const wanted = input.lines.map((l) => l.sku.trim().toUpperCase());
  const known = wanted.length ? await ctx.tx.select().from(items).where(inArray(items.sku, wanted)) : [];
  const strange = wanted.find((s) => !known.some((i) => i.sku === s && i.active));
  if (strange !== undefined) throw new RuleError(m("There is no item {sku}.", { sku: strange || "?" }));
  return createOrder(ctx, { ...input, lines: input.lines.map((l, n) => ({ itemId: must(known.find((i) => i.sku === wanted[n])).id, qty: l.qty })) });
}
const COLUMNS = ["reference", "customer", "address", "phone", "sku", "quantity"] as const;
/** One row for each line of an order. Rows with the same reference belong together. All or nothing is taken in. */
export async function importOrders(ctx: Ctx, text: string) {
  need(ctx, "plan");
  const [head, ...rows] = readCsv(text);
  const at = Object.fromEntries(COLUMNS.map((c) => [c, head?.findIndex((h) => h.toLowerCase() === c) ?? -1])) as Record<(typeof COLUMNS)[number], number>;
  const lacks = COLUMNS.find((c) => at[c] < 0 && c !== "phone");
  if (lacks) throw new RuleError(m("The table has no column \"{column}\".", { column: lacks }));
  if (rows.length === 0) throw new RuleError("The table has no rows.");
  const byRef = new Map<string, Parameters<typeof orderBySku>[1]>();
  rows.forEach((r, i) => {
    const get = (c: (typeof COLUMNS)[number]) => r[at[c]] ?? "", qty = Number(toLatin(get("quantity")));
    if (!get("reference") || !get("customer") || !get("address")) throw new RuleError(m("Row {n} lacks a reference, customer or address.", { n: i + 2 }));
    if (!Number.isInteger(qty) || qty < 1 || qty > 100_000) throw new RuleError(m("Row {n} has no whole quantity.", { n: i + 2 }));
    const o = byRef.get(get("reference")) ?? byRef.set(get("reference"), { ref: get("reference"), customer: { name: get("customer"), address: get("address"), phone: get("phone") }, lines: [] }).get(get("reference"))!;
    o.lines.push({ sku: get("sku"), qty });
  });
  for (const o of byRef.values()) await orderBySku(ctx, o);
  return byRef.size;
}
