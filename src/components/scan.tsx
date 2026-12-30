"use client";
import { Camera, CornerDownLeft, ScanBarcode, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useI18n } from "./i18n";

type Detector = { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> };
/**
 * Takes a code from a hand scanner, which types it and presses Enter, from the camera where the browser can read
 * barcodes, or from the keyboard. `demo` offers the right code to people who have no labels to scan.
 */
export function Scan({ label, onScan, busy, demo, demoMode }: { label: string; onScan: (code: string) => void; busy?: boolean; demo?: string; demoMode: boolean }) {
  const { t } = useI18n();
  const [code, setCode] = useState("");
  const [able, setAble] = useState(false);
  const [looking, setLooking] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { setAble("BarcodeDetector" in window && !!navigator.mediaDevices); }, []);
  useEffect(() => { if (!busy && matchMedia("(pointer: fine)").matches) input.current?.focus(); }, [busy, label]);
  const send = (value: string) => { if (value.trim()) { onScan(value.trim()); setCode(""); } };
  return <div className="scan"><form onSubmit={(e) => { e.preventDefault(); send(code); }}><label htmlFor={`scan-${label}`}>{label}</label>
    <div className="scan-row"><ScanBarcode aria-hidden /><input ref={input} id={`scan-${label}`} value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" autoCapitalize="characters" spellCheck={false} disabled={busy} />
      <button className="btn square" aria-label={t("Enter")} disabled={busy}><CornerDownLeft /></button>{able && <button type="button" className="btn square" aria-label={t("Scan with the camera")} onClick={() => setLooking(true)}><Camera /></button>}</div></form>
    {demoMode && demo && <button type="button" className="link" disabled={busy} onClick={() => send(demo)}>{t("Demo: scan {code}", { code: demo })}</button>}
    {looking && <Eye onCode={(c) => { setLooking(false); send(c); }} onClose={() => setLooking(false)} />}</div>;
}
function Eye({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const { t } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  const [refused, setRefused] = useState(false);
  const found = useRef(onCode);
  found.current = onCode;
  useEffect(() => {
    let stream: MediaStream | undefined, over = false, timer = 0;
    const detector = new (window as unknown as { BarcodeDetector: new (o: object) => Detector }).BarcodeDetector({ formats: ["code_128", "ean_13", "qr_code"] });
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }).then(async (s) => {
      if (over) return s.getTracks().forEach((x) => x.stop());
      stream = s; video.current!.srcObject = s; await video.current!.play();
      const look = async () => { const [hit] = await detector.detect(video.current!).catch(() => []); if (over) return; if (hit) found.current(hit.rawValue); else timer = window.setTimeout(look, 150); };
      void look();
    }).catch(() => setRefused(true));
    return () => { over = true; clearTimeout(timer); stream?.getTracks().forEach((x) => x.stop()); };
  }, []);
  return <div className="eye"><video ref={video} playsInline muted />{refused && <p>{t("The camera is not allowed. Change it in the browser.")}</p>}<button type="button" className="btn" onClick={onClose}><X />{t("Close")}</button></div>;
}
