"use client";
import { CircleCheck, TriangleAlert } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { act, type Job, type Result } from "@/app/actions";
import { m } from "@/lib/i18n/message";
import { useI18n } from "./i18n";

/** Sends one piece of work and keeps what came of it. */
export function useAct() {
  const [result, setResult] = useState<Result>({});
  const [busy, start] = useTransition();
  const run = useCallback((job: Job, input: unknown, then?: (r: Result) => void) => start(async () => {
    let r: Result;
    try { r = await act(job, input); } catch { r = { error: m("No connection. Nothing was saved. Try again.") }; }
    setResult(r);
    then?.(r);
  }), []);
  return { run, busy, result, clear: useCallback(() => setResult({}), []) };
}
export function Said({ result }: { result: Result }) {
  const { t } = useI18n();
  if (result.error) return <p role="alert" className="said bad"><TriangleAlert />{t(result.error)}</p>;
  return <p role="status" className="said good">{result.done && <><CircleCheck />{t(result.done)}</>}</p>;
}
/** One button for one piece of work. With `ask` it needs a second press. */
export function Do({ job, input, children, className = "btn", ask, then }: { job: Job; input: unknown; children: ReactNode; className?: string; ask?: string; then?: (r: Result) => void }) {
  const { run, busy, result } = useAct();
  const { t } = useI18n();
  const [sure, setSure] = useState(false);
  if (ask && sure) return <span className="ask"><span>{ask}</span><button className="btn danger" disabled={busy} onClick={() => run(job, input, (r) => { if (r.error) setSure(false); then?.(r); })}>{t("Yes")}</button><button className="btn" onClick={() => setSure(false)}>{t("No")}</button><Said result={result} /></span>;
  return <><button type="button" className={className} disabled={busy} onClick={() => (ask ? setSure(true) : run(job, input, then))}>{children}</button>{(result.error || result.done) && <Said result={result} />}</>;
}
export function Dialog({ open, title, onClose, children }: { open: boolean; title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return <dialog ref={ref} aria-label={title} onClose={onClose}>{open && <><h2>{title}</h2>{children}</>}</dialog>;
}
/** Asks the server for news while somebody is looking. */
export function Live({ seconds = 15 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => { const timer = setInterval(() => { if (!document.hidden && !document.querySelector("dialog[open]")) router.refresh(); }, seconds * 1000); return () => clearInterval(timer); }, [router, seconds]);
  return null;
}
let audio: AudioContext | undefined;
/** People on the floor look at the rack, not at the screen: high for right, low and long for wrong. */
export function beep(good: boolean) {
  try {
    audio ??= new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain();
    o.frequency.value = good ? 1320 : 180; o.type = good ? "sine" : "square"; g.gain.value = 0.08;
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + (good ? 0.09 : 0.4));
    if (!good) navigator.vibrate?.(200);
  } catch { /* no sound here */ }
}
