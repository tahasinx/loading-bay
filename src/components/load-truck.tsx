"use client";
import { CircleCheck, Truck, Undo2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import type { OrderStatus, RunStatus } from "@/db";
import { beep, Do, Said, useAct } from "./act";
import { useI18n } from "./i18n";
import { Scan } from "./scan";

type Row = { id: number; no: string; stop: number; customer: string; status: OrderStatus; parcels: { id: number; code: string; box: string; loaded: boolean }[] };
export function LoadTruck({ runId, status, list, demoMode }: { runId: number; status: RunStatus; list: Row[]; demoMode: boolean }) {
  const { t, n } = useI18n();
  const { run, busy, result } = useAct();
  const [code, setCode] = useState("");
  const next = list.find((o) => o.status !== "packed" || o.parcels.some((p) => !p.loaded)), missing = list.filter((o) => o.status !== "packed" || o.parcels.some((p) => !p.loaded)).length;
  const demo = next?.parcels.find((p) => !p.loaded)?.code ?? list.flatMap((o) => o.parcels).find((p) => !p.loaded)?.code;
  const send = (c: string, anyway: boolean) => { setCode(c); run("load", { runId, code: c, anyway }, (r) => beep(!r.error)); };
  if (status === "planned") return <p className="empty">{t("This run has not been released yet.")}</p>;
  if (status !== "released") return <section className="card act"><div><h2><Truck aria-hidden />{t("This truck has left.")}</h2></div><Link className="btn" href="/board">{t("Trucks")}</Link></section>;
  return <div className="two"><section className="card stack"><Scan label={t("Scan each parcel as it goes in")} busy={busy} demoMode={demoMode} demo={demo} onScan={(c) => send(c, false)} /><Said result={result} />
    {result.error?.key.startsWith("Stop {n} is not") && <button className="btn" disabled={busy} onClick={() => send(code, true)}>{t("Load {code} anyway", { code: code.toUpperCase() })}</button>}
    {missing === 0 ? <><p className="fine"><CircleCheck aria-hidden />{t("Everything is on the truck.")}</p><Do job="leave" input={{ runId, leaveBehind: false }} className="btn main huge"><Truck />{t("The truck leaves")}</Do></>
      : <Do job="leave" input={{ runId, leaveBehind: true }} ask={t("Leave {n} orders behind? They can take another truck.", { n: missing })}>{t("Leave without the rest")}</Do>}</section>
    <section className="card"><h2>{t("In this order")}</h2><ol className="stops">{list.map((o) => <li key={o.id} className={o === next ? "now" : ""}><b className="no">{n(o.stop)}</b><div><b>{o.customer}</b><small>{o.no}</small>{o.parcels.length === 0 || o.status !== "packed" ? <small className="late">{o.status === "picked" ? t("Waiting to be packed") : o.status === "new" ? t("Not released") : t("Being picked")}</small> : null}
      <span className="codes">{o.parcels.map((p) => <span key={p.id} className={p.loaded ? "in" : ""}><b>{p.code}</b> {p.box}{p.loaded && <Do job="unload" input={p.id} className="btn quiet square"><Undo2 aria-label={t("Take {code} out again", { code: p.code })} /></Do>}</span>)}</span></div></li>)}</ol></section></div>;
}
