export type Box = { name: string; litres: number; grams: number; maxGrams: number };
export const BOXES: Box[] = [
  { name: "S", litres: 8, grams: 180, maxGrams: 8_000 }, { name: "M", litres: 24, grams: 380, maxGrams: 15_000 },
  { name: "L", litres: 48, grams: 620, maxGrams: 25_000 }, { name: "XL", litres: 96, grams: 1_050, maxGrams: 30_000 },
];
/** The smallest box that holds it, with a tenth left for packing paper. */
export const boxFor = (millilitres: number, grams: number) => BOXES.find((b) => b.litres * 900 >= millilitres && b.maxGrams >= grams) ?? BOXES.at(-1)!;
