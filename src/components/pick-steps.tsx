"use client";
import { Check, Clock, Minus, Plus, Redo2 } from "lucide-react";
import { useState } from "react";
import type { Hall } from "@/lib/walk";
import type { myWalk } from "@/services/queries";
import { beep, Do, Said, useAct } from "./act";
import { FloorMap } from "./floor-map";
import { useI18n } from "./i18n";
import { Scan } from "./scan";

type Walk = NonNullable<Awaited<ReturnType<typeof myWalk>>>;
export function PickSteps({ walk, hall, demoMode }: { walk: Walk; hall: Hall; demoMode: boolean }) {
  const { t, n, time } = useI18n();
  const bare = walk.slots.find((s) => !s.code);
  const { run, busy, result } = useAct();
  const total = walk.places.length, done = total - walk.left;
  return <div className="picking"><header><div><b>{walk.run.name}</b><small>{t("Leaves at {time}.", { time: time(walk.run.leavesAt) })} {t("{n} of {all} places", { n: done, all: total })}</small></div><Do job="handBack" input={walk.id} ask={t("Give the walk back?")} className="btn quiet">{t("Stop here")}</Do></header>
    <div className="progress" role="img" aria-label={t("{n} of {all} places", { n: done, all: total })}><i style={{ width: `${(done / total) * 100}%` }} /></div>
    <div className="pick-body">{bare ? <section className="card stack"><h1>{t("Put a tote on place {n}", { n: bare.slot })}</h1><p>{t("It is for {customer}, stop {stop}.", { customer: bare.customer, stop: bare.stop })}</p><Scan key={bare.id} label={t("Tote label")} busy={busy} demoMode={demoMode} demo={`T-${String(200 + (bare.id % 700)).padStart(3, "0")}`} onScan={(code) => run("setTote", { toteId: bare.id, code }, (r) => beep(!r.error))} /><Said result={result} /></section>
      : walk.next && <Step key={walk.next.id} next={walk.next} demoMode={demoMode} />}
      <aside><Cart slots={walk.slots} now={bare?.slot ?? walk.next?.slot} /><FloorMap hall={hall} stops={walk.places} label={t("The way from here, {n} places", { n: walk.left })} /><p className="soft">{t("The whole walk is {n} metres.", { n: Math.round(walk.metres) })}</p></aside></div></div>;
}
function Cart({ slots, now }: { slots: Walk["slots"]; now?: number }) {
  const { n } = useI18n();
  return <ol className="cart">{slots.map((s) => <li key={s.id} className={s.slot === now ? "now" : ""}><b>{n(s.slot)}</b><small>{s.code ?? "–"}</small></li>)}</ol>;
}
function Step({ next, demoMode }: { next: NonNullable<Walk["next"]>; demoMode: boolean }) {
  const { t, n, shortDate } = useI18n();
  const { run, busy, result, clear } = useAct();
  const [bin, setBin] = useState("");
  const [item, setItem] = useState("");
  const [qty, setQty] = useState(next.qty);
  const [wrong, setWrong] = useState("");
  const say = (good: boolean, words = "") => { beep(good); setWrong(words); clear(); };
  const [aisle, bay, level] = next.bin.split("-");
  const left = Number(bay) % 2 === 1;
  return <section className="step"><div className={`rack-label ${left ? "left" : "right"}`} aria-label={next.bin}><b>{aisle}</b><b>{bay}</b><b>{level}</b></div><div className="rack-words" aria-hidden><span>{t("Aisle")}</span><span>{left ? t("Bay, left") : t("Bay, right")}</span><span>{t("Level")}</span></div>
    {next.waits && !bin && <p className="said warn"><Clock />{t("A refill is on its way to this place. Do the others first.")}</p>}
    {!bin ? <Scan label={t("Scan the rack label")} busy={busy} demoMode={demoMode} demo={next.bin} onScan={(c) => (c.toUpperCase() === next.bin ? (setBin(c), say(true)) : say(false, t("Wrong place. Go to {bin}.", { bin: next.bin })))} />
      : <><div className="thing"><div><h1>{next.item}</h1><p>{next.sku}{next.expires && <><br />{t("Take those from batch {lot}, best before {date}", { lot: next.lot, date: shortDate(next.expires) })}</>}</p></div><strong>{n(next.qty)}</strong></div>
        {!item ? <Scan label={t("Scan the item")} busy={busy} demoMode={demoMode} demo={next.barcode} onScan={(c) => ([next.barcode, next.sku].includes(c.toUpperCase()) ? (setItem(c), say(true)) : say(false, t("Wrong item. You need {item}.", { item: next.item })))} />
          : <div className="into"><p>{t("Into tote")} <b>{n(next.slot)}</b></p><div className="counter"><button className="btn square" aria-label={t("One less")} disabled={qty === 0} onClick={() => setQty(qty - 1)}><Minus /></button><output aria-label={t("Pieces")}>{n(qty)}</output><button className="btn square" aria-label={t("One more")} disabled={qty === next.qty} onClick={() => setQty(qty + 1)}><Plus /></button></div>
            {qty < next.qty && <p className="said warn">{t("Only if there are no more. The place will be counted, and the rest is looked for elsewhere.")}</p>}
            <button className="btn main huge" autoFocus disabled={busy} onClick={() => run("pick", { pickId: next.id, bin, item, qty }, (r) => beep(!r.error))}><Check />{qty === next.qty ? t("{n} are in the tote", { n: qty }) : t("Only {n} there", { n: qty })}</button></div>}</>}
    {wrong && <p className="said bad" role="alert">{wrong}</p>}<Said result={result} /><Do job="later" input={next.id} className="link"><Redo2 />{t("Do this one later")}</Do></section>;
}
