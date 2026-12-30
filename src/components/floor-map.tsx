import { corners } from "@/lib/path";
import { depth, spot, type Hall, type Place } from "@/lib/walk";

const RACK = 0.9;
/** The racks from above, with the way through them. The packing table is at the bottom left. */
export function FloorMap({ hall, stops, label, here = true }: { hall: Hall; stops: (Place & { done?: boolean })[]; label: string; here?: boolean }) {
  const L = depth(hall), w = (hall.aisles - 1) * hall.aisleMetres, rows = Math.ceil(hall.bays / 2);
  const y = (v: number) => L - v;
  const open = stops.filter((s) => !s.done), lastDone = stops.filter((s) => s.done).at(-1);
  const path = corners(hall, here ? open : stops, here && lastDone ? spot(hall, lastDone) : undefined);
  const side = (p: Place) => (p.bay % 2 ? -1 : 1);
  const next = here ? open[0] : undefined;
  return <svg className="floor" viewBox={`-2.2 -1.2 ${w + 4.4} ${L + 3.2}`} role="img" aria-label={label}>
    {Array.from({ length: hall.aisles }, (_, a) => <g key={a} transform={`translate(${a * hall.aisleMetres} 0)`}>
      {[-1, 1].map((s) => Array.from({ length: rows }, (_, r) => <rect key={`${s}${r}`} className="rack" x={s === -1 ? -0.65 - RACK : 0.65} y={y((r + 1) * hall.bayMetres + 1) + 0.06} width={RACK} height={hall.bayMetres - 0.12} />))}
      <text x={0} y={-0.3} className="aisle">{String.fromCharCode(65 + a)}</text></g>)}
    {stops.map((p, i) => { const s = spot(hall, p); return <rect key={i} className={p.done ? "stop done" : p === next ? "stop next" : "stop"} x={s.x + (side(p) === -1 ? -0.65 - RACK : 0.65)} y={y(s.y) - hall.bayMetres / 2 + 0.06} width={RACK} height={hall.bayMetres - 0.12} />; })}
    {stops.length > 0 && <polyline className="way" points={path.map((p) => `${p.x},${y(p.y)}`).join(" ")} />}
    <rect className="table" x={-1.4} y={L + 0.5} width={2.8} height={1} />
  </svg>;
}
