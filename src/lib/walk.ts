/**
 * The shortest walk through a warehouse of parallel aisles with a cross aisle at the front and one at the back.
 *
 * Ratliff and Rosenthal showed in 1983 that this case of the travelling salesman problem can be solved exactly,
 * aisle by aisle from left to right. All that has to be remembered between two aisles is whether an odd or even
 * number of paths meet at each end of the aisle, and whether the paths so far hang together. That leaves seven
 * states, however many places there are to visit.
 */
export type Hall = { aisles: number; bays: number; bayMetres: number; aisleMetres: number };
export type Place = { aisle: number; bay: number };
export type Spot = { x: number; y: number };

/** Bays are numbered along both sides of an aisle: 1 and 2 face each other at its front. */
export const spot = (hall: Hall, p: Place): Spot => ({ x: (p.aisle - 1) * hall.aisleMetres, y: (Math.ceil(p.bay / 2) - 0.5) * hall.bayMetres + 1 });
export const depth = (hall: Hall) => Math.ceil(hall.bays / 2) * hall.bayMetres + 2;

export function between(hall: Hall, a: Spot, b: Spot) {
  if (a.x === b.x) return Math.abs(a.y - b.y);
  return Math.abs(a.x - b.x) + Math.min(a.y + b.y, 2 * depth(hall) - a.y - b.y);
}
export function length(hall: Hall, order: Spot[]) {
  const all = [DOCK, ...order, DOCK];
  return all.slice(1).reduce((sum, p, i) => sum + between(hall, all[i]!, p), 0);
}
/** Every walk starts and ends at the packing table, at the front of the first aisle. */
export const DOCK: Spot = { x: 0, y: 0 };

type Parity = 0 | 1 | 2; // no path, an odd number, an even number
type State = { front: Parity; back: Parity; parts: number };
const name = (s: State) => `${s.front}${s.back}${s.parts}`;
type Way = "none" | "through" | "front" | "back" | "gap" | "double";
type Step = { cost: number; state: State; before?: Step; way?: Way; cross?: [number, number] };

const add = (p: Parity, n: 1 | 2): Parity => (n === 2 ? (p === 0 ? 2 : p) : p === 1 ? 2 : 1);
function walkAisle(s: State, way: Way): State | null {
  if (way === "none") return s;
  if (s.parts === 1 && s.front === 0 && s.back === 0) return null; // the walk is already closed
  if (way === "through") return { front: add(s.front, 1), back: add(s.back, 1), parts: 1 };
  if (way === "double") return { front: add(s.front, 2), back: add(s.back, 2), parts: 1 };
  const front = way === "back" ? s.front : add(s.front, 2), back = way === "front" ? s.back : add(s.back, 2);
  return { front, back, parts: s.parts + (front && !s.front ? 1 : 0) + (back && !s.back ? 1 : 0) };
}
function cross(s: State, f: number, b: number): State | null {
  if ((s.front === 1) !== (f === 1) || (s.back === 1) !== (b === 1)) return null; // every place left behind needs an even number
  if (s.parts === 0) return f || b ? null : s;
  if (!f && !b) return s.parts === 1 ? { front: 0, back: 0, parts: 1 } : null;
  if (!(f && s.front) && !(b && s.back)) return null; // nothing would lead back to what was walked before
  if (s.parts === 2 && !(f && b)) return null; // one part would be cut off
  const fresh = (f && !s.front ? 1 : 0) + (b && !s.back ? 1 : 0);
  return { front: f as Parity, back: b as Parity, parts: s.parts + fresh };
}

export function shortest(hall: Hall, stops: Place[]): { order: number[]; metres: number } {
  if (stops.length === 0) return { order: [], metres: 0 };
  const L = depth(hall);
  const spots = stops.map((p) => spot(hall, p));
  const last = Math.max(...stops.map((p) => p.aisle));
  const inAisle = Array.from({ length: last }, (_, j) => [...(j === 0 ? [0] : []), ...spots.filter((_, i) => stops[i]!.aisle === j + 1).map((s) => s.y)].sort((a, b) => a - b));

  let states = new Map<string, Step>([["000", { cost: 0, state: { front: 0, back: 0, parts: 0 } }]]);
  const keep = (map: Map<string, Step>, step: Step) => { const old = map.get(name(step.state)); if (!old || step.cost < old.cost - 1e-9) map.set(name(step.state), step); };
  for (let j = 0; j < last; j++) {
    const ys = inAisle[j]!;
    const next = new Map<string, Step>();
    const costs: Partial<Record<Way, number>> = ys.length === 0 ? { none: 0, through: L, double: 2 * L } : { through: L, front: 2 * ys.at(-1)!, back: 2 * (L - ys[0]!), double: 2 * L };
    if (ys.length > 1) costs.gap = 2 * (L - gap(ys)[0]);
    for (const before of states.values()) for (const [way, cost] of Object.entries(costs) as [Way, number][]) {
      const state = walkAisle(before.state, way);
      if (state) keep(next, { cost: before.cost + cost, state, before, way });
    }
    if (j < last - 1) {
      states = new Map();
      for (const before of next.values()) for (const [f, b] of [[0, 0], [1, 1], [2, 0], [0, 2], [2, 2]] as const) {
        const state = cross(before.state, f, b);
        if (state) keep(states, { cost: before.cost + (f + b) * hall.aisleMetres, state, before, cross: [f, b] });
      }
    } else states = next;
  }
  const best = [...states.values()].filter((s) => s.state.parts === 1 && s.state.front !== 1 && s.state.back !== 1).sort((a, b) => a.cost - b.cost)[0]!;
  return { order: follow(best, inAisle, spots, L, hall), metres: best.cost };
}
/** The widest stretch of an aisle with nothing to fetch, and where it begins. */
function gap(ys: number[]): [number, number] {
  let best: [number, number] = [0, 0];
  for (let i = 1; i < ys.length; i++) if (ys[i]! - ys[i - 1]! > best[0]) best = [ys[i]! - ys[i - 1]!, i];
  return best;
}

/** Turns the chosen pieces into one round trip (Hierholzer), and lists the places in the order they are met. */
function follow(end: Step, inAisle: number[][], spots: Spot[], L: number, hall: Hall) {
  const edges = new Map<string, string[]>();
  const link = (a: string, b: string) => { (edges.get(a) ?? edges.set(a, []).get(a)!).push(b); (edges.get(b) ?? edges.set(b, []).get(b)!).push(a); };
  const steps: Step[] = [];
  for (let s: Step | undefined = end; s?.before; s = s.before) steps.unshift(s);
  let j = 0;
  const at = (aisle: number, y: number) => `${aisle}|${y}`;
  for (const s of steps) {
    if (s.cross) {
      for (let n = 0; n < s.cross[0]; n++) link(at(j, 0), at(j + 1, 0));
      for (let n = 0; n < s.cross[1]; n++) link(at(j, L), at(j + 1, L));
      j++;
      continue;
    }
    const ys = [...new Set(inAisle[j]!)];
    const chain = (points: number[], times: number) => { for (let n = 0; n < times; n++) for (let i = 1; i < points.length; i++) if (points[i] !== points[i - 1]) link(at(j, points[i - 1]!), at(j, points[i]!)); };
    if (s.way === "through") chain([0, ...ys, L], 1);
    if (s.way === "double") chain([0, ...ys, L], 2);
    if (s.way === "front") chain([0, ...ys], 2);
    if (s.way === "back") chain([...ys, L], 2);
    if (s.way === "gap") { const i = gap(ys)[1]; chain([0, ...ys.slice(0, i)], 2); chain([...ys.slice(i), L], 2); }
  }
  const stack = [at(0, 0)], tour: string[] = [];
  while (stack.length) {
    const here = stack.at(-1)!, out = edges.get(here);
    if (!out?.length) { tour.push(stack.pop()!); continue; }
    const there = out.pop()!;
    const back = edges.get(there)!;
    back.splice(back.indexOf(here), 1);
    stack.push(there);
  }
  const met = new Map<string, number>();
  tour.forEach((k, i) => { if (!met.has(k)) met.set(k, i); });
  const key = (s: Spot) => at(Math.round(s.x / hall.aisleMetres), s.y);
  return spots.map((s, i) => ({ i, at: met.get(key(s))! })).sort((a, b) => a.at - b.at || a.i - b.i).map((s) => s.i);
}

/** What most people do without help: up one aisle, down the next. The app compares itself with this. */
export function snake(hall: Hall, stops: Place[]) {
  const L = depth(hall), aisles = [...new Set(stops.map((s) => s.aisle))].sort((a, b) => a - b);
  let metres = 0, x = 0, front = true;
  for (const [n, aisle] of aisles.entries()) {
    const here = (aisle - 1) * hall.aisleMetres;
    metres += here - x; x = here;
    // In the last aisle one turns back when it was entered from the front.
    if (n === aisles.length - 1 && front) metres += 2 * Math.max(...stops.filter((s) => s.aisle === aisle).map((s) => spot(hall, s).y));
    else { metres += L; front = !front; }
  }
  return metres + x;
}
