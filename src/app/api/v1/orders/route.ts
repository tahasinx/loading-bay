import { z } from "zod";
import { withKey } from "@/lib/api";
import { transact } from "@/services/context";
import { orderBySku } from "@/services/intake";
const input = z.object({ reference: z.string().trim().min(1).max(60), customer: z.object({ name: z.string().trim().min(2).max(120), address: z.string().trim().min(2).max(120), phone: z.string().trim().max(40).default("") }), note: z.string().max(500).default(""), lines: z.array(z.object({ sku: z.string().min(1).max(40), quantity: z.number().int().min(1).max(100_000) })).min(1).max(200) });
export const POST = (request: Request) => withKey(request, async (user) => {
  const o = input.parse(await request.json());
  const made = await transact(user, (c) => orderBySku(c, { ref: o.reference, customer: o.customer, note: o.note, lines: o.lines.map((l) => ({ sku: l.sku, qty: l.quantity })) }));
  return Response.json({ number: made.no, status: made.status }, { status: 201 });
});
