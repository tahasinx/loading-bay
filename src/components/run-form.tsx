"use client";
import { Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog, Said, useAct } from "./act";
import { useI18n } from "./i18n";

export type RunValues = { id: number; name: string; plate: string; driverId: number | null; day: string; time: string; maxKg: number; maxLitres: number };
export function RunDialog({ drivers, today, run }: { drivers: { id: number; name: string }[]; today: string; run?: RunValues }) {
  const { t } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { run: send, busy, result } = useAct();
  const [f, set] = useState({ name: run?.name ?? "", plate: run?.plate ?? "", driverId: String(run?.driverId ?? ""), day: run?.day ?? today, time: run?.time ?? "15:00", maxKg: String(run?.maxKg ?? 1500), maxLitres: String(run?.maxLitres ?? 7000) });
  const field = (key: keyof typeof f, label: string, type = "text") => <label className="field"><span>{label}</span><input type={type} inputMode={key.startsWith("max") ? "numeric" : undefined} required maxLength={120} value={f[key]} onChange={(e) => set({ ...f, [key]: e.target.value })} /></label>;
  return <><button className={run ? "btn" : "btn main"} onClick={() => setOpen(true)}>{run ? <Pencil /> : <Plus />}{run ? t("Edit") : t("Add run")}</button>
    <Dialog open={open} title={run ? t("Edit run") : t("Add run")} onClose={() => setOpen(false)}><form className="stack" onSubmit={(e) => { e.preventDefault(); send("saveRun", { ...f, id: run?.id, driverId: f.driverId ? Number(f.driverId) : null }, (r) => { if (!r.error) { setOpen(false); if (!run) router.push(`/runs/${r.data}`); } }); }}>
      {field("name", t("Where it goes"))}<div className="pair">{field("day", t("Day"), "date")}{field("time", t("Leaves at"), "time")}</div>
      <div className="pair">{field("plate", t("Number plate"))}<label className="field"><span>{t("Driver")}</span><select value={f.driverId} onChange={(e) => set({ ...f, driverId: e.target.value })}><option value="">{t("Nobody yet")}</option>{drivers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label></div>
      <div className="pair">{field("maxKg", t("Carries at most, kg"))}{field("maxLitres", t("Holds at most, litres"))}</div>
      <div className="actions"><button className="btn main" disabled={busy}>{t("Save")}</button><button type="button" className="btn" onClick={() => setOpen(false)}>{t("Cancel")}</button></div><Said result={result} /></form></Dialog></>;
}
