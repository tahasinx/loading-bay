import { asc, eq } from "drizzle-orm";
import Link from "next/link";
import { NewReceipt } from "@/components/receipt-form";
import { Head } from "@/components/ui";
import { getDb, items } from "@/db";
import { isoDate } from "@/lib/format";
import { getI18n, pageTitle } from "@/lib/i18n/server";
import { can } from "@/lib/permissions";
import { allow } from "@/lib/session";
import { receiptList } from "@/services/queries";

export const generateMetadata = pageTitle("Incoming");
export default async function Receiving() {
  const user = await allow("see"), { t, n, date } = await getI18n();
  const [list, goods] = await Promise.all([receiptList(), getDb().select({ id: items.id, name: items.name, sku: items.sku }).from(items).where(eq(items.active, true)).orderBy(asc(items.name))]);
  const today = isoDate(new Date());
  return <><Head title={t("Incoming")} lead={t("What suppliers bring, checked at the dock before it goes to the racks.")}>{can(user, "plan") && <NewReceipt items={goods} today={today} />}</Head>
    {list.length === 0 ? <p className="empty">{t("No deliveries yet.")}</p> : <ul className="rows card">{list.map(({ r, expected, received }) => <li key={r.id}><div><Link href={`/receiving/${r.id}`}><b>{r.supplier}</b></Link><small>{r.no}, {date(r.expectedOn)}</small></div><span className="of">{n(received)}<small>/{n(expected)}</small></span><span className={`status ${r.status === "done" ? "good" : r.status === "arrived" ? "orange" : r.expectedOn < today ? "bad" : "plain"}`}>{r.status === "done" ? t("Taken in") : r.status === "arrived" ? t("At the dock") : r.expectedOn < today ? t("Overdue") : t("Expected")}</span></li>)}</ul>}</>;
}
