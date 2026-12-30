import { DOCK, depth, spot, type Hall, type Place, type Spot } from "./walk";
/** The corners of a walk, for drawing it. */
export function corners(hall: Hall, stops: Place[], from: Spot = DOCK, back = true): Spot[] {
  const L = depth(hall), out: Spot[] = [from];
  for (const next of [...stops.map((s) => spot(hall, s)), ...(back ? [DOCK] : [])]) {
    const here = out.at(-1)!;
    if (here.x !== next.x) { const y = here.y + next.y <= 2 * L - here.y - next.y ? 0 : L; out.push({ x: here.x, y }, { x: next.x, y }); }
    out.push(next);
  }
  return out.filter((p, i) => i === 0 || p.x !== out[i - 1]!.x || p.y !== out[i - 1]!.y);
}
