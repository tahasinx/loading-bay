"use client";
import Link from "next/link";
import { useState } from "react";
import type { racks } from "@/services/queries";
import { useI18n } from "./i18n";

type Bin = Awaited<ReturnType<typeof racks>>[number];
/** Every rack seen from the front, one drawing for each side of an aisle. */
export function RackMap({ bins, aisles, levels, today, soon }: { bins: Bin[]; aisles: number; levels: number; today: string; soon: string }) {
  const { t, n, date } = useI18n();
  const [id, setId] = useState<number | null>(null);
  const tone = (b: Bin) => (!b.qty ? (b.kind === "face" && b.max ? "low" : "free") : b.soon && b.soon <= today ? "gone" : b.soon && b.soon <= soon ? "soon" : b.kind === "face" && b.qty < b.min ? "low" : "full");
  const word = { free: t("Empty"), full: t("In use"), low: t("Runs low"), soon: t("Expires within 30 days"), gone: t("Expired") };
  const chosen = bins.find((b) => b.id === id);
  return <div className="map"><ul className="legend">{(Object.keys(word) as (keyof typeof word)[]).map((w) => <li key={w}><i className={w} />{word[w]}</li>)}</ul>
    <div className="racks">{Array.from({ length: aisles }, (_, a) => <section key={a}><h2>{String.fromCharCode(65 + a)}</h2>{[1, 0].map((side) => { const mine = bins.filter((b) => b.aisle === a + 1 && b.bay % 2 === side); const bays = [...new Set(mine.map((b) => b.bay))].sort((x, y) => x - y); return <div key={side} className="rack" style={{ gridTemplateColumns: `repeat(${bays.length}, 1fr)` }}>{Array.from({ length: levels }, (_, l) => levels - l).flatMap((level) => bays.map((bay) => { const b = mine.find((x) => x.bay === bay && x.level === level)!; return <button key={b.id} className={tone(b)} aria-pressed={b.id === id} aria-label={`${b.code}: ${b.qty ? `${b.item}, ${n(b.qty)}, ` : ""}${word[tone(b)]}`} onClick={() => setId(b.id)}>{b.kind === "face" && b.max > 0 && <i style={{ height: `${Math.min(100, (b.qty / b.max) * 100)}%` }} />}</button>; }))}</div>; })}</section>)}</div>
    <aside className="card" aria-live="polite">{chosen ? <><h2>{chosen.code}</h2><p>{chosen.item ? <Link href={`/stock/${chosen.itemId}`}>{chosen.item}</Link> : t("Empty")}</p><p className="soft">{chosen.kind === "face" ? t("Face") : t("Bulk")}{chosen.qty > 0 && `, ${t("{n} pieces", { n: chosen.qty })}`}{chosen.soon && <>, {t("best before {date}", { date: date(chosen.soon) })}</>}</p></> : <p className="soft">{t("Choose a place.")}</p>}</aside></div>;
}
