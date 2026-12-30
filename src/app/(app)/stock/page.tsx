import { FileDown } from "lucide-react";
import Link from "next/link";
import { ItemDialog } from "@/components/item-form";
import { Head } from "@/components/ui";
import { getI18n, pageTitle } from "@/lib/i18n/server";
import { can } from "@/lib/permissions";
import { allow } from "@/lib/session";
import { stockList } from "@/services/queries";

export const generateMetadata = pageTitle("Stock");
export default async function Stock({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const user = await allow("see"), { t, n, date } = await getI18n(), q = ((await searchParams).q ?? "").slice(0, 100), list = await stockList(q);
  return <><Head title={t("Stock")} lead={t("{n} items", { n: list.length })}><a className="btn" href="/api/export/stock"><FileDown />{t("As a table")}</a>{can(user, "plan") && <ItemDialog />}</Head>
    <form role="search" className="filters"><input type="search" name="q" defaultValue={q} aria-label={t("Search by name, number or barcode")} placeholder={t("Name, number or barcode")} /></form>
    {list.length === 0 ? <p className="empty">{t("No items here.")}</p> : <div className="scroll"><table className="list"><thead><tr><th>{t("Item")}</th><th>{t("Face")}</th><th>{t("At the face")}</th><th className="num">{t("In all")}</th><th className="num">{t("Ordered")}</th><th>{t("Expires first")}</th></tr></thead><tbody>{list.map((i) => <tr key={i.id} className={i.active ? "" : "faded"}><td><Link href={`/stock/${i.id}`}><b>{i.name}</b></Link><small>{i.sku}</small></td><td>{i.face ? <b>{i.face}</b> : "–"}</td>
      <td>{i.face ? <div className="level"><div><i className={i.atFace < i.faceMin ? "low" : ""} style={{ width: `${Math.min(100, (i.atFace / i.faceMax) * 100)}%` }} /><u style={{ left: `${(i.faceMin / i.faceMax) * 100}%` }} /></div><span>{n(i.atFace)}/{n(i.faceMax)}</span></div> : "–"}</td><td className={`num ${i.all < i.wanted ? "late" : ""}`}>{n(i.all)}</td><td className="num">{n(i.wanted)}</td><td className={i.expired ? "late" : ""}>{i.soon ? date(i.soon) : "–"}</td></tr>)}</tbody></table></div>}</>;
}
