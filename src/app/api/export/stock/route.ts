import { writeCsv } from "@/lib/csv";
import { can } from "@/lib/permissions";
import { findUser } from "@/lib/session";
import { stockList } from "@/services/queries";
export async function GET() {
  const user = await findUser();
  if (!user || !can(user, "see")) return new Response("Sign in first.", { status: 401 });
  const rows = (await stockList("")).map((i) => [i.sku, i.name, i.barcode, i.face ?? "", i.atFace, i.all, i.wanted, i.soon ?? ""]);
  return new Response(writeCsv([["item", "name", "barcode", "face", "at_face", "in_stock", "ordered", "expires_first"], ...rows]), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="stock.csv"' } });
}
