import { notFound } from "next/navigation";
import { Barcode } from "@/components/barcode";
import { getI18n } from "@/lib/i18n/server";
import { toId } from "@/lib/params";
import { allow } from "@/lib/session";
import { parcelLabel, theSite } from "@/services/queries";
export default async function Label({ params }: { params: Promise<{ id: string }> }) {
  await allow("see");
  const { t, n, weight, moment } = await getI18n(), [x, house] = await Promise.all([parcelLabel(toId((await params).id)), theSite()]);
  if (!x) notFound();
  return <article className="label"><small>{t("From {name}", { name: house.name })}</small><h1>{x.c.name}</h1><p className="to">{x.c.address}<br />{x.c.phone}</p><Barcode text={x.p.code} /><p className="code">{x.p.code}</p>
    <div className="cells"><div><small>{t("Truck")}</small><b>{x.r?.name ?? "–"}</b>{x.r && <small>{moment(x.r.leavesAt)}</small>}</div><div><small>{t("Stop")}</small><b>{x.o.stop ? n(x.o.stop) : "–"}</b></div><div><small>{t("Parcel")}</small><b>{t("{n} of {all}", { n: x.at, all: x.of })}</b></div><div><small>{t("Weight")}</small><b>{weight(x.p.grams)}</b></div></div>
    <table><tbody>{x.inside.map((i) => <tr key={i.sku}><td>{i.name}</td><td>{i.sku}</td><td className="num">{n(i.qty)}</td></tr>)}</tbody></table><small>{x.o.no}{x.o.ref && `, ${x.o.ref}`}</small></article>;
}
