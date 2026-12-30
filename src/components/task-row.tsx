"use client";
import { ArrowRight, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { beep, Said, useAct } from "./act";
import { useI18n } from "./i18n";
import { Scan } from "./scan";

type Task = { id: number; kind: "putaway" | "refill" | "count"; status: string; urgent: boolean; qty: number; lot: string; from: string; to: string | null; item: string; sku: string; ref: string; again: boolean; foundBy: string | null };
export function TaskRow({ task, demoMode }: { task: Task; demoMode: boolean }) {
  const { t, n } = useI18n();
  const { run, busy, result } = useAct();
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState("");
  return <li className={open ? "open" : ""}><div><b>{task.item}</b><small>{task.sku}{task.lot && `, ${task.lot}`}{task.ref && `, ${task.ref}`}</small><span className="route"><b>{task.from}</b>{task.kind !== "count" && <><ArrowRight aria-hidden /><b>{task.to ?? t("any free place")}</b></>}</span>
    {task.urgent && <small className="late"><TriangleAlert aria-hidden />{t("A picker is waiting for this.")}</small>}{task.again && <small className="late">{task.status === "check" ? t("Two counts differ. A manager has to count now.") : t("{name} found something else than the books. Count again.", { name: task.foundBy ?? "" })}</small>}</div>
    {task.kind !== "count" && <span className="of">{n(task.qty)}</span>}{!open && <button className="btn" onClick={() => setOpen(true)}>{task.kind === "count" ? t("Count") : t("Carry")}</button>}
    {open && <div className="do">{task.kind === "count" ? <form className="scan-row" onSubmit={(e) => { e.preventDefault(); run("count", { taskId: task.id, found }, (r) => beep(!r.error)); }}><label className="field"><span>{t("How many are there?")}</span><input autoFocus inputMode="numeric" required value={found} onChange={(e) => setFound(e.target.value)} /></label><button className="btn main" disabled={busy}>{t("Save")}</button></form>
      : <Scan label={t("Scan where you put it")} busy={busy} demoMode={demoMode} demo={task.to ?? undefined} onScan={(bin) => run("carry", { taskId: task.id, bin }, (r) => beep(!r.error))} />}<Said result={result} /></div>}</li>;
}
