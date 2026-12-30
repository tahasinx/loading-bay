import Link from "next/link";
import { notFound } from "next/navigation";
import { Do } from "@/components/act";
import { ItemDialog } from "@/components/item-form";
import { Head, STATUS } from "@/components/ui";
import { k } from "@/lib/i18n";
import { isoDate } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { toId } from "@/lib/params";
import { can } from "@/lib/permissions";
import { allow } from "@/lib/session";
import { itemPage } from "@/services/queries";

const KIND = { receive: k("Taken in"), putaway: k("Put away"), refill: k("Refilled"), pick: k("Picked"), count: k("Corrected by a count"), return: k("Came back"), move: k("Moved") };
export default async function Item({ params }: { params: Promise<{ id: string }> }) {
  const user = await allow("see"), { t, n, date, moment, weight } = await getI18n(), i = await itemPage(toId((await params).id));
  if (!i) notFound();
  const plan = can(user, "plan"), today = isoDate(new Date()), lots = [...new Set(i.lots.map((l) => l.lot))];
  return <><Link className="back" href="/stock">{t("Stock")}</Link><Head title={i.name} lead={`${i.sku}, ${i.barcode}, ${weight(i.grams)}`}>{plan && <ItemDialog item={i} />}</Head>
    <div className="two"><section className="card"><h2>{t("Where it is")}</h2>{i.places.length === 0 ? <p className="soft">{t("None in stock.")}</p> : <ul className="rows">{i.places.map(({ s, b }) => <li key={s.id}><div><b>{b.code}</b><small>{b.kind === "face" ? t("Face") : b.kind === "bulk" ? t("Bulk") : b.kind === "dock" ? t("Dock") : t("Returns")}{s.lot && `, ${s.lot}`}{s.expires && <span className={s.expires <= today ? "late" : ""}>, {s.expires <= today ? t("expired {date}", { date: date(s.expires) }) : t("best before {date}", { date: date(s.expires) })}</span>}</small></div><span className="of">{n(s.qty)}</span>{plan && ["face", "bulk"].includes(b.kind) && <Do job="countBin" input={{ binId: b.id, itemId: i.id }} className="btn quiet">{t("Have it counted")}</Do>}</li>)}</ul>}</section>
      <div className="stack"><section className="card"><h2>{t("Movements")}</h2>{i.history.length === 0 ? <p className="soft">{t("Nothing has moved yet.")}</p> : <ol className="history">{i.history.map(({ m, from, to, name }) => <li key={m.id}><b>{t(KIND[m.kind])}: {n(m.qty)}</b><small>{[from, to].filter(Boolean).join(" → ")}{m.ref && `, ${m.ref}`}{m.lot && `, ${m.lot}`}</small><small>{moment(m.at)}, {name}</small></li>)}</ol>}</section>
        {lots.length > 0 && <section className="card"><h2>{t("Who got which batch")}</h2><p className="soft">{t("For a recall: every customer who received it.")}</p>{lots.map((lot) => <details key={lot}><summary><b>{lot}</b> {t("{n} pieces", { n: i.lots.filter((l) => l.lot === lot).reduce((s, l) => s + l.qty, 0) })}</summary><ul className="rows">{i.lots.filter((l) => l.lot === lot).map((l) => <li key={l.no}><div>{plan ? <Link href={`/orders/${l.orderId}`}>{l.customer}</Link> : l.customer}<small>{l.no}, {l.phone}, {t(STATUS[l.status][0])}</small></div><span className="of">{n(l.qty)}</span></li>)}</ul></details>)}</section>}</div></div></>;
}
