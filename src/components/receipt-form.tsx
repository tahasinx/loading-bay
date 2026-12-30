"use client";
import { PackageCheck, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog, Said, useAct } from "./act";
import { useI18n } from "./i18n";
import { firstLine, Lines, toLines } from "./order-form";

export function NewReceipt({ items, today }: { items: { id: number; name: string; sku: string }[]; today: string }) {
  const { t } = useI18n(), router = useRouter();
  const [open, setOpen] = useState(false), [lines, setLines] = useState(firstLine), [supplier, setSupplier] = useState(""), [day, setDay] = useState(today);
  const { run, busy, result } = useAct();
  return <><button className="btn main" onClick={() => setOpen(true)}><Plus />{t("Announce a delivery")}</button><Dialog open={open} title={t("Announce a delivery")} onClose={() => setOpen(false)}><form className="stack" onSubmit={(e) => { e.preventDefault(); run("createReceipt", { supplier, expectedOn: day, lines: toLines(lines) }, (r) => { if (!r.error) router.push(`/receiving/${r.data}`); }); }}>
    <div className="pair"><label className="field"><span>{t("Supplier")}</span><input required maxLength={120} value={supplier} onChange={(e) => setSupplier(e.target.value)} /></label><label className="field"><span>{t("Arrives on")}</span><input type="date" required value={day} onChange={(e) => setDay(e.target.value)} /></label></div>
    <Lines items={items} lines={lines} set={setLines} /><div className="actions"><button className="btn main" disabled={busy}>{t("Save")}</button><button type="button" className="btn" onClick={() => setOpen(false)}>{t("Cancel")}</button></div><Said result={result} /></form></Dialog></>;
}
export function TakeIn({ line }: { line: { id: number; name: string; sku: string; dated: boolean; expected: number; received: number } }) {
  const { t, n } = useI18n(), { run, busy, result } = useAct();
  const open = Math.max(0, line.expected - line.received);
  const [qty, setQty] = useState(String(open)), [lot, setLot] = useState(""), [expires, setExpires] = useState("");
  return <li><div><b>{line.name}</b><small>{line.sku}</small></div><span className="of">{n(line.received)}<small>/{n(line.expected)}</small></span>
    {open > 0 && <form className="do take" onSubmit={(e) => { e.preventDefault(); run("receive", { lineId: line.id, qty, lot, expires: expires || null }, (r) => { if (!r.error) { setQty(String(Math.max(0, open - Number(qty)) || "")); setLot(""); setExpires(""); } }); }}><label className="field"><span>{t("Pieces")}</span><input inputMode="numeric" required value={qty} onChange={(e) => setQty(e.target.value)} /></label>
      {line.dated && <><label className="field"><span>{t("Batch")}</span><input required maxLength={40} value={lot} onChange={(e) => setLot(e.target.value)} /></label><label className="field"><span>{t("Best before")}</span><input type="date" required value={expires} onChange={(e) => setExpires(e.target.value)} /></label></>}
      <button className="btn" disabled={busy}><PackageCheck />{t("Take in")}</button><Said result={result} /></form>}</li>;
}
