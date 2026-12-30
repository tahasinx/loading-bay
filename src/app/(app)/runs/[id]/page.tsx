import { ArrowDown, ArrowUp, FileText, Footprints, PackagePlus, PlayCircle } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Do, Live } from "@/components/act";
import { FloorMap } from "@/components/floor-map";
import { RunDialog } from "@/components/run-form";
import { Bar, Head, Status } from "@/components/ui";
import { ZONE, isoDate } from "@/lib/format";
import { getI18n } from "@/lib/i18n/server";
import { toId } from "@/lib/params";
import { can } from "@/lib/permissions";
import { allow } from "@/lib/session";
import { hallOf } from "@/services/orders";
import { drivers } from "@/services/people";
import { runPage, theSite } from "@/services/queries";

export default async function Run({ params }: { params: Promise<{ id: string }> }) {
  const user = await allow("see"), { t, n, moment, time } = await getI18n();
  const run = await runPage(toId((await params).id));
  if (!run) notFound();
  const [house, who] = [await theSite(), await drivers()], hall = hallOf(house);
  const plan = can(user, "plan"), open = run.status === "planned" || run.status === "released";
  const kg = run.list.reduce((s, o) => s + o.grams, 0) / 1000, litres = run.list.reduce((s, o) => s + o.millilitres, 0) / 1000;
  const fresh = run.list.filter((o) => o.o.status === "new").length, stops = [...new Set(run.list.map((o) => o.o.stop))];
  const saved = run.walks.reduce((s, w) => s + w.snakeMetres - w.metres, 0);
  return <><Live /><Link className="back" href="/board">{t("Trucks")}</Link>
    <Head title={run.name} lead={<>{run.no}, {run.plate}{run.driver && `, ${run.driver}`}. {run.leftAt ? t("Left at {time}.", { time: moment(run.leftAt) }) : t("Leaves at {time}.", { time: moment(run.leavesAt) })}</>}>
      {plan && open && <RunDialog drivers={who} today={isoDate(new Date())} run={{ id: run.id, name: run.name, plate: run.plate, driverId: run.driverId, day: isoDate(run.leavesAt), time: new Intl.DateTimeFormat("en-GB", { timeZone: ZONE, hour: "2-digit", minute: "2-digit" }).format(run.leavesAt), maxKg: run.maxKg, maxLitres: run.maxLitres }} />}
      {run.status === "released" && <Link className="btn" href={`/load/${run.id}`}><PackagePlus />{t("Load the truck")}</Link>}
      <a className="btn" href={`/print/run/${run.id}`} target="_blank"><FileText />{t("Delivery list")}</a></Head>
    {plan && open && fresh > 0 && <div className="card act"><div><h2>{t("{n} orders wait for release", { n: fresh })}</h2><p>{t("Releasing promises the stock, sends refills ahead, and makes the walks.")}</p></div><Do job="release" input={run.id} className="btn main"><PlayCircle />{t("Release")}</Do></div>}
    <div className="two"><section className="card"><h2>{t("Stops")}</h2>
      {run.list.length === 0 ? <p className="soft">{t("Nothing on it yet. Put orders on this truck from the order list.")}</p> : <ol className="stops">{run.list.map(({ o, c, lines, grams }, i) => { const first = run.list[i - 1]?.o.stop !== o.stop, at = stops.indexOf(o.stop); return <li key={o.id}>
        <b className="no">{first && n(at + 1)}</b><div><Link href={`/orders/${o.id}`}>{c.name}</Link><small>{c.address}</small><small>{o.no}, {t("{n} lines", { n: lines })}, {t("{n} kg", { n: Math.round(grams / 100) / 10 })}</small></div><Status value={o.status} />
        {plan && open && first && stops.length > 1 && <span className="move">{at > 0 && <Do job="moveStop" input={{ runId: run.id, stop: o.stop, by: -1 }} className="btn quiet square"><ArrowUp aria-label={t("Visit {name} earlier", { name: c.name })} /></Do>}{at < stops.length - 1 && <Do job="moveStop" input={{ runId: run.id, stop: o.stop, by: 1 }} className="btn quiet square"><ArrowDown aria-label={t("Visit {name} later", { name: c.name })} /></Do>}</span>}</li>; })}</ol>}
      <div className="bars"><Bar value={kg} of={run.maxKg} label={t("{n} of {max} kg", { n: Math.round(kg), max: run.maxKg })} /><Bar value={litres} of={run.maxLitres} label={t("{n} of {max} litres", { n: Math.round(litres), max: run.maxLitres })} /></div></section>
      <section className="card"><h2>{t("Walks")}</h2>{run.walks.length === 0 ? <p className="soft">{t("The walks are made when the truck is released.")}</p> : <>{saved >= 1 && <p className="soft">{t("Together {n} metres shorter than up one aisle and down the next.", { n: Math.round(saved) })}</p>}<ul className="walks">{run.walks.map((w) => { const done = w.places.filter((p) => p.done).length; return <li key={w.id}><FloorMap hall={hall} stops={w.places} here={w.status === "walking"} label={t("Walk past {n} places", { n: w.places.length })} /><div><b><Footprints aria-hidden />{t("{n} metres", { n: Math.round(w.metres) })}</b><small>{t("{n} of {all} places", { n: done, all: w.places.length })}</small><small>{w.status === "done" ? t("{name}, done at {time}", { name: w.picker ?? "", time: time(w.doneAt!) }) : w.picker ?? t("Nobody yet")}</small>
        {plan && w.status === "walking" && <Do job="handBack" input={w.id} className="link">{t("Give it to somebody else")}</Do>}</div></li>; })}</ul></>}</section></div></>;
}
