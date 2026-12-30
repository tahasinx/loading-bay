"use client";
import { Said, useAct } from "./act";
import { useI18n } from "./i18n";
export function AssignRun({ orderId, runId, started, runs }: { orderId: number; runId: number | null; started: boolean; runs: { id: number; label: string }[] }) {
  const { t } = useI18n();
  const { run, busy, result } = useAct();
  return <><select aria-label={t("Truck")} disabled={busy} value={runId ?? ""} onChange={(e) => run("assign", { orderId, runId: e.target.value ? Number(e.target.value) : null, started })}><option value="" disabled={started}>{t("On no truck")}</option>{runs.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select>{result.error && <Said result={result} />}</>;
}
