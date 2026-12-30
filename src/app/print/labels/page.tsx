import { and, asc, eq, gt } from "drizzle-orm";
import { Barcode } from "@/components/barcode";
import { bins, getDb } from "@/db";
import { allow } from "@/lib/session";
export default async function Labels({ searchParams }: { searchParams: Promise<{ aisle?: string; totes?: string }> }) {
  await allow("see");
  const s = await searchParams, aisle = Number(s.aisle) || 0;
  const list = s.totes ? Array.from({ length: 60 }, (_, i) => ({ code: `T-${String(i + 1).padStart(3, "0")}`, bay: 0 })) : await getDb().select({ code: bins.code, bay: bins.bay }).from(bins).where(and(eq(bins.aisle, aisle), gt(bins.level, 0))).orderBy(asc(bins.code));
  return <div className="sheet-labels">{list.map((b) => <div key={b.code} className={b.bay ? (b.bay % 2 ? "left" : "right") : ""}><b>{b.code}</b><Barcode text={b.code} /></div>)}</div>;
}
