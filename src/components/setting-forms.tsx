"use client";
import { KeyRound, Pencil, UserPlus } from "lucide-react";
import { useState } from "react";
import type { Role } from "@/lib/permissions";
import { Dialog, Said, useAct } from "./act";
import { useI18n } from "./i18n";

export function PasswordForm() {
  const { t } = useI18n(), { run, busy, result } = useAct(), [f, set] = useState({ old: "", next: "" });
  return <section className="card"><h2>{t("Your password")}</h2><form className="stack" onSubmit={(e) => { e.preventDefault(); run("changePassword", f, (r) => { if (!r.error) location.assign("/login"); }); }}><label className="field"><span>{t("Current password")}</span><input type="password" autoComplete="current-password" required value={f.old} onChange={(e) => set({ ...f, old: e.target.value })} /></label><label className="field"><span>{t("New password")}</span><input type="password" autoComplete="new-password" required minLength={10} value={f.next} onChange={(e) => set({ ...f, next: e.target.value })} /></label><button className="btn" disabled={busy}>{t("Change password")}</button><Said result={result} /></form></section>;
}
export function KeyForm() {
  const { t } = useI18n(), { run, busy, result } = useAct(), [name, setName] = useState("");
  return <form className="stack" onSubmit={(e) => { e.preventDefault(); run("createKey", name, (r) => { if (!r.error) setName(""); }); }}><div className="scan-row"><label className="field"><span>{t("What is it for?")}</span><input required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} /></label><button className="btn" disabled={busy}><KeyRound />{t("Make key")}</button></div>{typeof result.data === "string" && !result.error && <><p>{t("Copy the key now. It is not shown again.")}</p><input readOnly aria-label={t("New key")} value={result.data} onFocus={(e) => e.target.select()} /></>}<Said result={result} /></form>;
}
type Person = { id: number; name: string; email: string; role: Role; active: boolean };
export function UserDialog({ user }: { user?: Person }) {
  const { t } = useI18n(), { run, busy, result } = useAct(), [open, setOpen] = useState(false);
  const [f, set] = useState({ name: user?.name ?? "", email: user?.email ?? "", role: user?.role ?? ("floor" as Role), active: user?.active ?? true, password: "" });
  return <><button className={user ? "btn quiet" : "btn"} onClick={() => setOpen(true)}>{user ? <Pencil /> : <UserPlus />}{user ? t("Edit") : t("Add person")}</button><Dialog open={open} title={user ? user.name : t("Add person")} onClose={() => setOpen(false)}><form className="stack" onSubmit={(e) => { e.preventDefault(); run("saveUser", { ...f, id: user?.id }, (r) => { if (!r.error) setOpen(false); }); }}>
    <label className="field"><span>{t("Name")}</span><input required maxLength={120} value={f.name} onChange={(e) => set({ ...f, name: e.target.value })} /></label><label className="field"><span>{t("Email")}</span><input type="email" required maxLength={200} value={f.email} onChange={(e) => set({ ...f, email: e.target.value })} /></label>
    <label className="field"><span>{t("What they do")}</span><select value={f.role} onChange={(e) => set({ ...f, role: e.target.value as Role })}><option value="manager">{t("Manager: plans and sees everything")}</option><option value="floor">{t("Warehouse: picks, packs, loads, carries, counts")}</option><option value="driver">{t("Driver: delivers")}</option></select></label>
    <label className="field"><span>{user ? t("New password, or empty to keep it") : t("Password")}</span><input type="password" autoComplete="new-password" minLength={10} required={!user} value={f.password} onChange={(e) => set({ ...f, password: e.target.value })} /></label>{user && <label className="tick"><input type="checkbox" checked={f.active} onChange={(e) => set({ ...f, active: e.target.checked })} />{t("May sign in")}</label>}
    <div className="actions"><button className="btn main" disabled={busy}>{t("Save")}</button><button type="button" className="btn" onClick={() => setOpen(false)}>{t("Cancel")}</button></div><Said result={result} /></form></Dialog></>;
}
export function CustomerForm({ customer }: { customer: { id: number; name: string; address: string; phone: string } }) {
  const { t } = useI18n(), { run, busy, result } = useAct(), [open, setOpen] = useState(false), [f, set] = useState({ name: customer.name, address: customer.address, phone: customer.phone });
  const field = (key: keyof typeof f, label: string, must = true) => <label className="field"><span>{label}</span><input required={must} maxLength={120} value={f[key]} onChange={(e) => set({ ...f, [key]: e.target.value })} /></label>;
  return <><button className="btn quiet" aria-label={t("Edit {name}", { name: customer.name })} onClick={() => setOpen(true)}><Pencil /></button><Dialog open={open} title={customer.name} onClose={() => setOpen(false)}><form className="stack" onSubmit={(e) => { e.preventDefault(); run("saveCustomer", { id: customer.id, ...f }, (r) => { if (!r.error) setOpen(false); }); }}>{field("name", t("Name"))}{field("address", t("Address"))}{field("phone", t("Phone"), false)}<div className="actions"><button className="btn main" disabled={busy}>{t("Save")}</button><button type="button" className="btn" onClick={() => setOpen(false)}>{t("Cancel")}</button></div><Said result={result} /></form></Dialog></>;
}
export function SiteForm({ site }: { site: { name: string; aisles: number; bays: number; levels: number; bayMetres: number; aisleMetres: number; totesPerCart: number; toteLitres: number } }) {
  const { t } = useI18n(), { run, busy, result } = useAct();
  const [f, set] = useState({ name: site.name, aisles: String(site.aisles), bays: String(site.bays), levels: String(site.levels), bayMetres: String(Math.round(site.bayMetres * 100) / 100), aisleMetres: String(Math.round(site.aisleMetres * 100) / 100), totesPerCart: String(site.totesPerCart), toteLitres: String(site.toteLitres) });
  const field = (key: keyof typeof f, label: string) => <label className="field"><span>{label}</span><input required inputMode={key === "name" ? undefined : "decimal"} value={f[key]} onChange={(e) => set({ ...f, [key]: e.target.value })} /></label>;
  return <section className="card"><h2>{t("The building")}</h2><form className="stack" onSubmit={(e) => { e.preventDefault(); run("saveSite", f); }}>{field("name", t("Name"))}<div className="pair">{field("aisles", t("Aisles"))}{field("bays", t("Bays in an aisle"))}{field("levels", t("Levels"))}</div><div className="pair">{field("bayMetres", t("Width of a bay, metres"))}{field("aisleMetres", t("From aisle to aisle, metres"))}</div><div className="pair">{field("totesPerCart", t("Totes on a cart"))}{field("toteLitres", t("Litres in a tote"))}</div><p className="soft">{t("Levels 1 and 2 are faces, which people reach by hand. Higher levels hold bulk.")}</p><button className="btn" disabled={busy}>{t("Save")}</button><Said result={result} /></form></section>;
}
