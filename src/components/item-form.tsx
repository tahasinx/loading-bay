"use client";
import { Pencil, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog, Said, useAct } from "./act";
import { useI18n } from "./i18n";

type Item = { id: number; sku: string; name: string; barcode: string; grams: number; millilitres: number; dated: boolean; face: string | null; faceMin: number; faceMax: number; active: boolean };
export function ItemDialog({ item }: { item?: Item }) {
  const { t } = useI18n(), router = useRouter(), { run, busy, result } = useAct();
  const [open, setOpen] = useState(false);
  const [f, set] = useState({ sku: item?.sku ?? "", name: item?.name ?? "", barcode: item?.barcode ?? "", grams: String(item?.grams ?? ""), millilitres: String(item?.millilitres ?? ""), dated: item?.dated ?? false, face: item?.face ?? "", faceMin: String(item?.faceMin ?? 10), faceMax: String(item?.faceMax ?? 40), active: item?.active ?? true });
  const field = (key: "sku" | "name" | "barcode" | "grams" | "millilitres" | "face" | "faceMin" | "faceMax", label: string, must = true) => <label className="field"><span>{label}</span><input required={must} maxLength={120} inputMode={["grams", "millilitres", "faceMin", "faceMax"].includes(key) ? "numeric" : undefined} value={f[key]} onChange={(e) => set({ ...f, [key]: e.target.value })} /></label>;
  return <><button className={item ? "btn" : "btn main"} onClick={() => setOpen(true)}>{item ? <Pencil /> : <Plus />}{item ? t("Edit") : t("Add item")}</button><Dialog open={open} title={item ? t("Edit item") : t("Add item")} onClose={() => setOpen(false)}><form className="stack" onSubmit={(e) => { e.preventDefault(); run("saveItem", { ...f, id: item?.id, faceMin: f.face ? f.faceMin : 0, faceMax: f.face ? f.faceMax : 0 }, (r) => { if (!r.error) { setOpen(false); if (!item) router.push(`/stock/${r.data}`); } }); }}>
    {field("name", t("Name"))}<div className="pair">{field("sku", t("Item number"))}{field("barcode", t("Barcode"))}</div><div className="pair">{field("grams", t("Weight of one, grams"))}{field("millilitres", t("Space for one, millilitres"))}</div>
    <label className="tick"><input type="checkbox" checked={f.dated} onChange={(e) => set({ ...f, dated: e.target.checked })} />{t("Has batches and an expiry date")}</label>
    {field("face", t("Face, such as A-03-1. Leave it empty to pick from the bulk racks."), false)}{f.face && <div className="pair">{field("faceMin", t("Refill below"))}{field("faceMax", t("Holds at most"))}</div>}
    {item && <label className="tick"><input type="checkbox" checked={f.active} onChange={(e) => set({ ...f, active: e.target.checked })} />{t("Can be ordered")}</label>}
    <div className="actions"><button className="btn main" disabled={busy}>{t("Save")}</button><button type="button" className="btn" onClick={() => setOpen(false)}>{t("Cancel")}</button></div><Said result={result} /></form></Dialog></>;
}
