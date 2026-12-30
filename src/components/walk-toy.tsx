"use client";
import { Shuffle } from "lucide-react";
import { useState } from "react";
import { shortest, snake, type Hall, type Place } from "@/lib/walk";
import { FloorMap } from "./floor-map";
import { useI18n } from "./i18n";

const hall: Hall = { aisles: 6, bays: 20, bayMetres: 1.4, aisleMetres: 3.6 };
const first: Place[] = [[1, 3], [1, 18], [2, 2], [3, 19], [3, 20], [4, 1], [5, 9], [5, 12], [6, 4], [6, 17]].map(([aisle, bay]) => ({ aisle: aisle!, bay: bay! }));
/** The real solver, in the visitor's browser. */
export function WalkToy() {
  const { t, n } = useI18n();
  const [stops, setStops] = useState(first);
  const walk = shortest(hall, stops), usual = snake(hall, stops);
  return <figure className="toy"><FloorMap hall={hall} stops={walk.order.map((i) => stops[i]!)} here={false} label={t("The shortest walk past {n} places", { n: stops.length })} />
    <figcaption><p><strong>{t("{n} metres", { n: Math.round(walk.metres) })}</strong><span>{t("Up and down every aisle: {n} metres", { n: Math.round(usual) })}</span></p><button className="btn" onClick={() => setStops(Array.from({ length: 10 }, () => ({ aisle: 1 + Math.floor(Math.random() * 6), bay: 1 + Math.floor(Math.random() * 20) })))}><Shuffle />{t("Another cart")}</button></figcaption></figure>;
}
