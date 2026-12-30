"use client";
import { Eraser } from "lucide-react";
import { useRef, useState } from "react";
import { Said, useAct } from "./act";
import { useI18n } from "./i18n";

export function HandOver({ orderId }: { orderId: number }) {
  const { t } = useI18n();
  const { run, busy, result } = useAct();
  const [mode, setMode] = useState<"" | "yes" | "no">("");
  const [name, setName] = useState("");
  const [path, setPath] = useState("");
  const pad = useRef<SVGSVGElement>(null), drawing = useRef(false);
  const at = (e: React.PointerEvent) => { const b = pad.current!.getBoundingClientRect(); return `${(((e.clientX - b.left) / b.width) * 100).toFixed(1)} ${(((e.clientY - b.top) / b.height) * 50).toFixed(1)}`; };
  if (!mode) return <div className="actions"><button className="btn main" onClick={() => setMode("yes")}>{t("Hand over")}</button><button className="btn" onClick={() => setMode("no")}>{t("Cannot deliver")}</button></div>;
  if (mode === "no") return <form className="stack" onSubmit={(e) => { e.preventDefault(); run("fail", { orderId, reason: name }); }}><label className="field"><span>{t("Why not?")}</span><input autoFocus required minLength={3} maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /></label><p className="soft">{t("The goods come back to the warehouse and are booked in again.")}</p><div className="actions"><button className="btn main" disabled={busy}>{t("Take it back")}</button><button type="button" className="btn" onClick={() => setMode("")}>{t("Cancel")}</button></div><Said result={result} /></form>;
  return <form className="stack" onSubmit={(e) => { e.preventDefault(); run("deliver", { orderId, receivedBy: name, signature: path }); }}><label className="field"><span>{t("Who receives it?")}</span><input autoFocus required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></label>
    <div className="field"><span>{t("Signature")}</span><svg ref={pad} className="signature pad" viewBox="0 0 100 50" preserveAspectRatio="none" role="img" aria-label={t("Sign here")} onPointerDown={(e) => { drawing.current = true; e.currentTarget.setPointerCapture(e.pointerId); const p = at(e); setPath((s) => `${s}M${p}`); }} onPointerMove={(e) => { if (drawing.current) { const p = at(e); setPath((s) => (s.length < 19_000 ? `${s}L${p}` : s)); } }} onPointerUp={() => { drawing.current = false; }}><path d={path} /></svg>
      <button type="button" className="link" onClick={() => setPath("")}><Eraser />{t("Clear")}</button></div>
    <div className="actions"><button className="btn main" disabled={busy || path.length < 12}>{t("Delivered")}</button><button type="button" className="btn" onClick={() => setMode("")}>{t("Cancel")}</button></div><Said result={result} /></form>;
}
