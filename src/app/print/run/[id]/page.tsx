import { notFound } from "next/navigation";
import { getI18n } from "@/lib/i18n/server";
import { toId } from "@/lib/params";
import { allow } from "@/lib/session";
import { runPage } from "@/services/queries";
export default async function DeliveryList({ params }: { params: Promise<{ id: string }> }) {
  await allow("see");
  const { t, n, weight, moment } = await getI18n(), r = await runPage(toId((await params).id));
  if (!r) notFound();
  const stops = [...new Set(r.list.map((o) => o.o.stop))];
  return <article className="sheet"><h1>{t("Delivery list")} {r.no}</h1><p>{r.name}, {r.plate}{r.driver && `, ${r.driver}`}<br />{moment(r.leftAt ?? r.leavesAt)}</p><table><thead><tr><th>{t("Stop")}</th><th>{t("Customer")}</th><th>{t("Parcels")}</th><th className="num">{t("Weight")}</th><th className="sign">{t("Signature")}</th></tr></thead><tbody>{r.list.map(({ o, c }) => { const mine = r.parcels.filter((p) => p.orderId === o.id); return <tr key={o.id}><td>{n(stops.indexOf(o.stop) + 1)}</td><td><b>{c.name}</b><br />{c.address}<br />{c.phone}<br />{o.no}</td><td>{mine.map((p) => <span key={p.id}>{p.code} ({p.box})<br /></span>)}</td><td className="num">{weight(mine.reduce((s, p) => s + p.grams, 0))}</td><td>{o.signature && <svg className="signature" viewBox="0 0 100 50"><path d={o.signature} /></svg>}</td></tr>; })}</tbody></table></article>;
}
