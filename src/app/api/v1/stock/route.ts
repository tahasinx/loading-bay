import { withKey } from "@/lib/api";
import { stockList } from "@/services/queries";
export const GET = (request: Request) => withKey(request, async () => Response.json((await stockList("")).filter((i) => i.active).map((i) => ({ sku: i.sku, name: i.name, inStock: i.all, ordered: i.wanted, free: Math.max(0, i.all - i.wanted) }))));
