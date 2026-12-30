"use client";
import { FileUp, Plus, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog, Said, useAct } from "./act";
import { useI18n } from "./i18n";

type Item = { id: number; name: string; sku: string };
export type Line = { key: number; itemId: string; qty: string };
export const toLines = (lines: Line[]) => lines.filter((l) => l.itemId).map((l) => ({ itemId: Number(l.itemId), qty: l.qty }));
export function Lines({ items, lines, set }: { items: Item[]; lines: Line[]; set: (l: Line[]) => void }) {
  const { t } = useI18n();
  const change = (key: number, part: Partial<Line>) => set(lines.map((l) => (l.key === key ? { ...l, ...part } : l)));
  return <fieldset><legend>{t("Items")}</legend>{lines.map((l) => <div className="line" key={l.key}><select aria-label={t("Item")} required value={l.itemId} onChange={(e) => change(l.key, { itemId: e.target.value })}><option value="">{t("Choose an item")}</option>{items.map((i) => <option key={i.id} value={i.id}>{i.name} ({i.sku})</option>)}</select>
    <input aria-label={t("Quantity")} inputMode="numeric" required value={l.qty} onChange={(e) => change(l.key, { qty: e.target.value })} /><button type="button" className="btn quiet square" aria-label={t("Remove this item")} disabled={lines.length === 1} onClick={() => set(lines.filter((x) => x !== l))}><Trash2 /></button></div>)}
    <button type="button" className="link" onClick={() => set([...lines, { key: Math.max(...lines.map((l) => l.key)) + 1, itemId: "", qty: "1" }])}><Plus />{t("Another item")}</button></fieldset>;
}
export const firstLine: Line[] = [{ key: 1, itemId: "", qty: "1" }];

export function NewOrder({ customers, items, runs }: { customers: { id: number; name: string; address: string }[]; items: Item[]; runs: { id: number; label: string }[] }) {
  const { t } = useI18n();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { run, busy, result } = useAct(), table = useAct();
  const [lines, setLines] = useState(firstLine);
  const [f, set] = useState({ customer: "", name: "", address: "", phone: "", ref: "", runId: "", note: "" });
  const input = (key: keyof typeof f, label: string, must = true) => <label className="field"><span>{label}</span><input required={must} maxLength={key === "note" ? 500 : 120} value={f[key]} onChange={(e) => set({ ...f, [key]: e.target.value })} /></label>;
  return <><label className="btn"><FileUp />{t("Take in a table")}<input type="file" accept=".csv,.txt,text/csv" onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ""; if (file) void file.text().then((text) => table.run("importOrders", text)); }} /></label><button className="btn main" onClick={() => setOpen(true)}><Plus />{t("New order")}</button>
    {(table.result.done || table.result.error) && <Said result={table.result} />}{table.result.error && <p className="soft">{t("The table needs the columns reference, customer, address, phone, sku and quantity.")}</p>}
    <Dialog open={open} title={t("New order")} onClose={() => setOpen(false)}><form className="stack" onSubmit={(e) => { e.preventDefault(); run("createOrder", { ref: f.ref, note: f.note, runId: f.runId ? Number(f.runId) : null, customer: f.customer === "new" ? { name: f.name, address: f.address, phone: f.phone } : { id: Number(f.customer) }, lines: toLines(lines) }, (r) => { if (!r.error) { setOpen(false); router.push(`/orders/${(r.data as { id: number }).id}`); } }); }}>
      <label className="field"><span>{t("Customer")}</span><select required value={f.customer} onChange={(e) => set({ ...f, customer: e.target.value })}><option value="">{t("Choose a customer")}</option><option value="new">{t("Somebody new")}</option>{customers.map((c) => <option key={c.id} value={c.id}>{c.name}, {c.address}</option>)}</select></label>
      {f.customer === "new" && <>{input("name", t("Name"))}{input("address", t("Address"))}{input("phone", t("Phone"), false)}</>}
      <Lines items={items} lines={lines} set={setLines} />
      <div className="pair">{input("ref", t("Their reference"), false)}<label className="field"><span>{t("Truck")}</span><select value={f.runId} onChange={(e) => set({ ...f, runId: e.target.value })}><option value="">{t("Decide later")}</option>{runs.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select></label></div>
      {input("note", t("Note for the packer"), false)}
      <div className="actions"><button className="btn main" disabled={busy}>{t("Save")}</button><button type="button" className="btn" onClick={() => setOpen(false)}>{t("Cancel")}</button></div><Said result={result} /></form></Dialog></>;
}
