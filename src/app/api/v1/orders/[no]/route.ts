import { eq, or } from "drizzle-orm";
import { getDb, orders } from "@/db";
import { fail, withKey } from "@/lib/api";
import { orderPage } from "@/services/queries";
/** Finds an order by its number here or by the reference it came with. */
export const GET = (request: Request, { params }: { params: Promise<{ no: string }> }) => withKey(request, async () => {
  const { no } = await params, [row] = await getDb().select({ id: orders.id }).from(orders).where(or(eq(orders.no, no), eq(orders.ref, no))).orderBy(orders.id).limit(1);
  const o = row && (await orderPage(row.id));
  if (!o) return fail(404, "There is no such order.");
  return Response.json({ number: o.no, reference: o.ref, status: o.status, truck: o.run && { number: o.run.no, leavesAt: o.run.leavesAt, leftAt: o.run.leftAt }, receivedBy: o.receivedBy, reason: o.failReason, closedAt: o.closedAt,
    lines: o.lines.map((l) => ({ sku: l.item.sku, quantity: l.qty, picked: l.picked, packed: l.packed, batches: l.lots.map((x) => x.lot) })), parcels: o.parcels.map((p) => ({ code: p.code, grams: p.grams })), backorders: o.family.map((f) => ({ number: f.no, status: f.status })) });
});
