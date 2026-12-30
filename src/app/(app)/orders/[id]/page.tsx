import { Printer } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AssignRun } from "@/components/assign";
import { Do } from "@/components/act";
import { Head, Status } from "@/components/ui";
import { getI18n } from "@/lib/i18n/server";
import { toId } from "@/lib/params";
import { allow } from "@/lib/session";
import { openRuns, orderPage } from "@/services/queries";

export default async function Order({ params }: { params: Promise<{ id: string }> }) {
  await allow("plan");
  const { t, n, moment, weight } = await getI18n();
  const [o, runs] = await Promise.all([orderPage(toId((await params).id)), openRuns()]);
  if (!o) notFound();
  const loose = o.status === "new" || (!o.runId && ["picking", "picked", "packed"].includes(o.status));
  return <><Link className="back" href="/orders">{t("Orders")}</Link>
    <Head title={o.no} lead={<>{o.customer.name}, {o.customer.address}{o.customer.phone && `, ${o.customer.phone}`}{o.ref && <><br />{t("Their reference: {ref}", { ref: o.ref })}</>}</>}><Status value={o.status} />{["new", "picking", "picked", "packed"].includes(o.status) && <Do job="cancelOrder" input={o.id} ask={t("Cancel the whole order?")}>{t("Cancel order")}</Do>}</Head>
    <div className="two"><section className="card"><h2>{t("Items")}</h2><div className="scroll"><table><thead><tr><th>{t("Item")}</th><th className="num">{t("Ordered")}</th><th className="num">{t("Picked")}</th><th className="num">{t("Packed")}</th></tr></thead><tbody>{o.lines.map((l) => <tr key={l.id}><td><Link href={`/stock/${l.itemId}`}>{l.item.name}</Link><small>{l.item.sku}{l.lots.length > 0 && `, ${t("batch {list}", { list: l.lots.map((x) => x.lot).join(", ") })}`}</small></td><td className="num">{n(l.qty)}</td><td className="num">{n(l.picked)}</td><td className="num">{n(l.packed)}</td></tr>)}</tbody></table></div>
      {o.note && <p>{t("Note: {note}", { note: o.note })}</p>}{o.family.length > 0 && <p>{t("Belongs together with")} {o.family.map((f) => <Link key={f.id} href={`/orders/${f.id}`}>{f.no} </Link>)}</p>}</section>
      <div className="stack"><section className="card"><h2>{t("Truck")}</h2>{loose ? <AssignRun orderId={o.id} runId={o.runId} started={o.status !== "new"} runs={runs.map((r) => ({ id: r.id, label: `${moment(r.leavesAt)} ${r.name}` }))} /> : o.run ? <p><Link href={`/runs/${o.run.id}`}>{o.run.no}, {o.run.name}</Link><br />{moment(o.run.leavesAt)}</p> : <p className="soft">{t("On no truck")}</p>}</section>
        {o.signature && <section className="card"><h2>{t("Received by {name}", { name: o.receivedBy ?? "" })}</h2><p className="soft">{moment(o.closedAt!)}</p><svg className="signature" viewBox="0 0 100 50" role="img" aria-label={t("Signature")}><path d={o.signature} /></svg></section>}
        {o.failReason && <section className="card"><h2>{t("Not delivered")}</h2><p>{o.failReason}</p></section>}
        {o.parcels.length > 0 && <section className="card"><h2>{t("Parcels")}</h2><ul className="rows">{o.parcels.map((p) => <li key={p.id}><div><b>{p.code}</b><small>{t("Box {box}", { box: p.box })}, {weight(p.grams)}</small></div><a className="btn quiet" href={`/print/parcel/${p.id}`} target="_blank"><Printer />{t("Label")}</a></li>)}</ul></section>}
        <section className="card"><h2>{t("What happened")}</h2><ol className="history">{o.history.map(({ l, name }) => <li key={l.id}><b>{t({ key: l.action, params: l.params })}</b><small>{moment(l.at)}{name && `, ${name}`}</small></li>)}</ol></section></div></div></>;
}
