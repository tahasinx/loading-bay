import Link from "next/link";
import { notFound } from "next/navigation";
import { Do } from "@/components/act";
import { TakeIn } from "@/components/receipt-form";
import { Head } from "@/components/ui";
import { getI18n } from "@/lib/i18n/server";
import { toId } from "@/lib/params";
import { allow } from "@/lib/session";
import { receiptPage } from "@/services/queries";

export default async function Receipt({ params }: { params: Promise<{ id: string }> }) {
  await allow("see");
  const { t, n, date } = await getI18n(), r = await receiptPage(toId((await params).id));
  if (!r) notFound();
  const missing = r.lines.reduce((s, { l }) => s + Math.max(0, l.expected - l.received), 0);
  return <><Link className="back" href="/receiving">{t("Incoming")}</Link><Head title={r.supplier} lead={`${r.no}, ${date(r.expectedOn)}`}>{r.status === "arrived" && <Do job="closeReceipt" input={r.id} className="btn main" ask={missing ? t("{n} pieces are missing. Close anyway?", { n: missing }) : undefined}>{t("Close the delivery")}</Do>}</Head>
    <section className="card"><h2>{t("Items")}</h2><ul className="rows">{r.lines.map(({ l, i }) => r.status === "done" ? <li key={l.id}><div><b>{i.name}</b><small>{i.sku}</small></div><span className="of">{n(l.received)}<small>/{n(l.expected)}</small></span></li> : <TakeIn key={l.id} line={{ id: l.id, name: i.name, sku: i.sku, dated: i.dated, expected: l.expected, received: l.received }} />)}</ul></section></>;
}
