"use client";
import { ArrowLeft, Check, CircleCheck, Printer } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { BOXES, boxFor } from "@/lib/boxes";
import type { packing } from "@/services/queries";
import { beep, Said, useAct } from "./act";
import { useI18n } from "./i18n";
import { Scan } from "./scan";

export function ToteScan({ demoMode, demo, missed }: { demoMode: boolean; demo?: string; missed: string }) {
  const { t } = useI18n(), router = useRouter();
  return <><Scan label={t("Tote label or order number")} demoMode={demoMode} demo={demo} onScan={(c) => router.push(`/pack?code=${encodeURIComponent(c)}`)} />{missed && <p className="said bad" role="alert">{t("Nothing belongs to {code}.", { code: missed })}</p>}</>;
}
export function PackTable({ order, demoMode }: { order: NonNullable<Awaited<ReturnType<typeof packing>>>; demoMode: boolean }) {
  const { t, n, weight } = useI18n();
  const { run, busy, result, clear } = useAct();
  const [inside, setInside] = useState<Record<number, number>>({});
  const [box, setBox] = useState("");
  const [grams, setGrams] = useState("");
  const [sure, setSure] = useState(false);
  const [wrong, setWrong] = useState("");
  const [last, setLast] = useState<number | null>(null);
  const todo = order.lines.filter((l) => l.left > 0);
  const has = (id: number) => inside[id] ?? 0;
  const sum = (key: "grams" | "millilitres") => order.lines.reduce((s, l) => s + has(l.id) * l[key], 0);
  const best = boxFor(sum("millilitres"), sum("grams")), use = BOXES.find((b) => b.name === box) ?? best;
  const pieces = order.lines.reduce((s, l) => s + has(l.id), 0), missing = todo.reduce((s, l) => s + l.left - has(l.id), 0);
  const next = todo.find((l) => has(l.id) < l.left);
  const add = (id: number, by: number) => { clear(); setInside({ ...inside, [id]: Math.max(0, has(id) + by) }); };
  const scan = (code: string) => {
    const hit = order.lines.find((l) => [l.barcode, l.sku].includes(code.toUpperCase()));
    if (!hit) { beep(false); setWrong(t("This does not belong to the order.")); return; }
    if (has(hit.id) >= hit.left) { beep(false); setWrong(t("Enough of {item}. Put this one aside.", { item: hit.name })); return; }
    beep(true); setWrong(""); add(hit.id, 1);
  };
  const expected = sum("grams") + use.grams;
  return <><Link className="back" href="/pack"><ArrowLeft />{t("Pack")}</Link><header className="head"><div><h1>{order.customer.name}</h1><p>{order.no}, {order.customer.address}</p></div><span className="codes">{order.totes.map((c) => <b key={c}>{c}</b>)}</span></header>
    {order.note && <p className="said warn">{t("Note: {note}", { note: order.note })}</p>}
    {order.status === "picking" && <p className="said warn">{t("Some of this order is still being picked.")}</p>}
    {order.status === "picked" && todo.length > 0 ? <div className="two"><section className="card stack"><Scan label={t("Scan each piece into the box")} busy={busy} demoMode={demoMode} demo={next?.barcode} onScan={scan} />{wrong && <p className="said bad" role="alert">{wrong}</p>}
      <ul className="rows">{todo.map((l) => <li key={l.id} className={has(l.id) === l.left ? "full" : ""}><div><b>{l.name}</b><small>{l.sku}</small></div><span className="of">{n(has(l.id))}<small>/{n(l.left)}</small></span><button className="btn quiet" disabled={has(l.id) === l.left} aria-label={t("All of {item} are in", { item: l.name })} onClick={() => add(l.id, l.left - has(l.id))}><Check />{t("All in")}</button></li>)}</ul></section>
      <section className="card stack"><h2>{t("Box")}</h2><div className="boxes" role="radiogroup" aria-label={t("Box")}>{BOXES.map((b) => <label key={b.name}><input type="radio" name="box" checked={use.name === b.name} onChange={() => setBox(b.name)} /><b>{b.name}</b><small>{t("{n} litres", { n: b.litres })}</small></label>)}</div>{pieces > 0 && <p className="soft">{t("{box} fits best for {n} pieces.", { box: best.name, n: pieces })}</p>}
        <label className="field"><span>{t("Weight on the scale, in grams")}</span><input inputMode="numeric" value={grams} onChange={(e) => { setGrams(e.target.value); clear(); }} /></label><p className="soft">{t("It should be about {weight}.", { weight: weight(expected) })}{demoMode && <> <button className="link" onClick={() => setGrams(String(expected))}>{t("Demo: put it on the scale")}</button></>}</p>
        {result.error?.key.startsWith("The scale says") && <label className="tick"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />{t("I looked. The contents are right.")}</label>}
        <button className="btn main huge" disabled={busy || pieces === 0 || !grams} onClick={() => run("pack", { orderId: order.id, box: use.name, grams, sure, lines: order.lines.map((l) => ({ lineId: l.id, qty: has(l.id) })) }, (r) => { beep(!r.error); if (!r.error) setLast((r.data as { id: number }).id); })}>{missing > 0 ? t("Close this box, {n} pieces for the next", { n: missing }) : t("Close the box")}</button><Said result={result} /></section></div>
      : order.status !== "picking" && <section className="card act"><div><h2><CircleCheck aria-hidden />{t("This order is packed.")}</h2><p>{t("Stick the labels on and bring the parcels to the truck.")}</p></div><Link className="btn main" href="/pack">{t("Next order")}</Link></section>}
    {order.parcels.length > 0 && <section className="card"><h2>{t("Parcels")}</h2><ul className="rows">{order.parcels.map((p) => <li key={p.id} className={p.id === last ? "full" : ""}><div><b>{p.code}</b><small>{t("Box {box}", { box: p.box })}, {weight(p.grams)}</small></div><a className="btn" href={`/print/parcel/${p.id}`} target="_blank"><Printer />{t("Print the label")}</a></li>)}</ul></section>}</>;
}
