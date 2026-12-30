import { AlarmClock, ArrowRight, Footprints, PackageOpen, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { Live } from "@/components/act";
import { RunDialog } from "@/components/run-form";
import { BinLabel, Head } from "@/components/ui";
import { getI18n, pageTitle } from "@/lib/i18n/server";
import { isoDate } from "@/lib/format";
import { can } from "@/lib/permissions";
import { allow } from "@/lib/session";
import { drivers } from "@/services/people";
import { trucks, waiting, walkers, type Truck } from "@/services/queries";

export const generateMetadata = pageTitle("Trucks");
export default async function Board() {
  const user = await allow("see");
  const { t, n, time, weekday } = await getI18n();
  const now = new Date();
  const [list, w, walking, who] = await Promise.all([trucks(now), waiting(now), walkers(), drivers()]);
  const plan = can(user, "plan");
  const stage = (label: string, done: number, of: number) => <div className="stage"><div><span>{label}</span><b>{of ? `${n(done)}/${n(of)}` : "–"}</b></div><i><i style={{ width: `${of ? (done / of) * 100 : 0}%` }} /></i></div>;
  const word = (r: Truck) => {
    if (r.status === "done") return <p>{r.failed ? t("Back, {n} not delivered", { n: r.failed }) : t("Back, all delivered")}</p>;
    if (r.status === "out") return <p>{t("On the road since {time}. {n} of {all} stops done.", { time: time(r.leftAt!), n: r.over, all: r.orders })}</p>;
    if (r.status === "planned") return <p className={r.late ? "late" : ""}>{r.late ? t("Should have left. It was never released.") : r.orders ? t("{n} orders wait for release", { n: r.orders }) : t("Nothing on it yet")}</p>;
    const gap = Math.round((r.leavesAt.getTime() - r.readyAt!.getTime()) / 60_000);
    if (r.loaded === r.parcels && r.packed === r.orders) return <p className="fine">{t("Loaded and ready to leave")}</p>;
    return r.late ? <p className="late"><AlarmClock aria-hidden />{t("Ready about {time}, {n} minutes late", { time: time(r.readyAt!), n: Math.max(1, -gap) })}</p> : <p className="fine">{t("Ready about {time}, {n} minutes to spare", { time: time(r.readyAt!), n: gap })}</p>;
  };
  return <><Live /><Head title={t("Trucks")} lead={t("What leaves when, and whether it will be ready.")}>{plan && <RunDialog drivers={who} today={isoDate(now)} />}</Head>
    <div className="board"><ol className="trucks">{list.length === 0 && <li className="empty">{t("No truck is planned. Add a run to begin.")}</li>}{list.map((r) => <li key={r.id} className={`${r.status}${r.late ? " is-late" : ""}`}>
      <div className="clock"><b>{time(r.leavesAt)}</b><small>{isoDate(r.leavesAt) === isoDate(now) ? t("Today") : weekday(r.leavesAt)}</small></div>
      <div className="what"><h2><Link href={`/runs/${r.id}`}>{r.name}</Link></h2><small>{r.no}, {r.plate}{r.driver && `, ${r.driver}`}</small>{word(r)}</div>
      <div className="stages">{stage(t("Picked"), r.picked, r.picks)}{stage(t("Packed"), r.packed, r.orders)}{stage(t("Loaded"), r.loaded, r.parcels)}</div>
      <Link className="go" href={`/runs/${r.id}`} aria-label={t("Open {name}", { name: r.no })}><ArrowRight /></Link></li>)}</ol>
      <aside className="beside"><section><h2>{t("Waiting")}</h2><ul className="todo">
        {w.urgent > 0 && <li className="hot"><Link href="/tasks"><TriangleAlert />{t("Refills a picker needs now")}<b>{n(w.urgent)}</b></Link></li>}
        <li><Link href="/pick">{t("Walks nobody has taken")}<b>{n(w.walks)}</b></Link></li><li><Link href="/pack">{t("Orders to pack")}<b>{n(w.pack)}</b></Link></li><li><Link href="/tasks">{t("Goods to carry")}<b>{n(w.carry)}</b></Link></li><li><Link href="/tasks">{t("Places to count")}<b>{n(w.count)}</b></Link></li>
        {plan && <li><Link href="/orders?show=loose">{t("Orders on no truck")}<b>{n(w.loose)}</b></Link></li>}<li><Link href="/receiving"><PackageOpen />{t("Deliveries due")}<b>{n(w.due)}</b></Link></li></ul></section>
        <section><h2>{t("Walking now")}</h2>{walking.length === 0 ? <p className="soft">{t("Nobody is picking at the moment.")}</p> : <ul className="walking">{walking.map((x) => <li key={x.id}><Footprints aria-hidden /><div><b>{x.name}</b><small>{x.run}, {t("{n} of {all} places", { n: x.done, all: x.all })}</small></div>{x.at && <BinLabel code={x.at} />}</li>)}</ul>}</section></aside></div></>;
}
