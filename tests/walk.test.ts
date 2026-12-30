import { describe, expect, it } from "vitest";
import { ean13, bars, codes } from "@/lib/barcode";
import { DOCK, between, length, shortest, snake, spot, type Hall, type Place } from "@/lib/walk";

const hall: Hall = { aisles: 6, bays: 20, bayMetres: 1.4, aisleMetres: 3.6 };
function random(seed: number) { return () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; }; }
/** Held and Karp: slow, but certainly right. */
function certain(places: Place[]) {
  const s = places.map((p) => spot(hall, p)), n = s.length;
  const best = Array.from({ length: 1 << n }, () => new Float64Array(n).fill(Infinity));
  for (let i = 0; i < n; i++) best[1 << i]![i] = between(hall, DOCK, s[i]!);
  for (let set = 1; set < 1 << n; set++) for (let i = 0; i < n; i++) if (best[set]![i]! < Infinity) for (let j = 0; j < n; j++) if (!(set & (1 << j))) best[set | (1 << j)]![j] = Math.min(best[set | (1 << j)]![j]!, best[set]![i]! + between(hall, s[i]!, s[j]!));
  return Math.min(...s.map((p, i) => best[(1 << n) - 1]![i]! + between(hall, p, DOCK)));
}

describe("the shortest walk", () => {
  it("is as short as trying every order, for 400 random carts", () => {
    const next = random(7);
    for (let n = 0; n < 400; n++) {
      const places = Array.from({ length: 1 + Math.floor(next() * 9) }, () => ({ aisle: 1 + Math.floor(next() * hall.aisles), bay: 1 + Math.floor(next() * hall.bays) }));
      const { order, metres } = shortest(hall, places);
      expect([...order].sort((a, b) => a - b)).toEqual(places.map((_, i) => i));
      expect(metres).toBeCloseTo(certain(places), 6);
      expect(length(hall, order.map((i) => spot(hall, places[i]!)))).toBeCloseTo(metres, 6);
      expect(metres).toBeLessThanOrEqual(snake(hall, places) + 1e-9);
    }
  });
  it("needs no longer for sixty places", () => {
    const next = random(3), places = Array.from({ length: 60 }, () => ({ aisle: 1 + Math.floor(next() * 6), bay: 1 + Math.floor(next() * 20) }));
    const start = performance.now();
    expect(shortest(hall, places).metres).toBeLessThanOrEqual(snake(hall, places) + 1e-9);
    expect(performance.now() - start).toBeLessThan(50);
  });
  it("stays at the table when there is nothing to fetch", () => expect(shortest(hall, [])).toEqual({ order: [], metres: 0 }));
});

describe("labels", () => {
  it("carry the right check sign", () => {
    // 104 + 48·1 + 42·2 + 42·3 + 17·4 + 18·5 + 19·6 + 35·7 = 879, and 879 mod 103 = 55
    expect(codes("PJJ123C")).toEqual([104, 48, 42, 42, 17, 18, 19, 35, 55, 106]);
    expect(bars("A-03-2").width).toBe(20 + 11 * 8 + 13);
    expect(() => bars("ঢাকা")).toThrow();
    expect(ean13("400638133393")).toBe("4006381333931");
  });
});
