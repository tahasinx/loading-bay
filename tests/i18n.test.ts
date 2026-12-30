import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { readCsv, writeCsv } from "@/lib/csv";
import { makeI18n, toLatin } from "@/lib/i18n";
import { bn } from "@/lib/i18n/bn";

/** The English sentences handed to anything that ends up on a screen. */
function sentences() {
  const keys = new Set<string>(["Your role does not allow this. Ask a manager.", "{n} g"]);
  for (const file of readdirSync("src", { recursive: true, encoding: "utf8" }).filter((f) => /\.tsx?$/.test(f) && !/lib\/i18n\/(bn|index)\.ts$|lib\/api\.ts$/.test(f))) {
    const text = readFileSync(`src/${file}`, "utf8");
    for (const call of text.matchAll(/\b(t|m|k|pageTitle|RuleError|note)\(/g)) {
      // Read the first argument, or for note() the third, and collect the sentences directly in it.
      let depth = 1, i = call.index + call[0].length, arg = 0, quote = "", at = -1;
      const wanted = call[1] === "note" ? 2 : 0;
      for (; depth > 0 && i < text.length; i++) {
        const c = text[i]!;
        if (quote) { if (c === quote && text[i - 1] !== "\\") { if (at >= 0 && depth === 1 && arg === wanted && quote === '"' && !/^\s*(===|!==)/.test(text.slice(i + 1)) && !/(===|!==)\s*$/.test(text.slice(0, at - 1))) keys.add(text.slice(at, i).replaceAll('\\"', '"')); quote = ""; } continue; }
        if (c === '"' || c === "'" || c === "`") { quote = c; at = i + 1; } else if ("([{".includes(c)) depth++; else if (")]}".includes(c)) depth--; else if (c === "," && depth === 1) arg++;
      }
    }
  }
  keys.add(/WRONG = "([^"]+)"/.exec(readFileSync("src/services/auth.ts", "utf8"))![1]!);
  return [...keys].sort();
}
const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((x) => x[1]).sort().join();

describe("Bangla", () => {
  const keys = sentences();
  if (process.env.LIST) console.log(keys.filter((x) => !bn[x]).join("\n"));
  it("has every sentence, and none too many", () => {
    expect(keys.length).toBeGreaterThan(350);
    expect(keys.filter((x) => !bn[x])).toEqual([]);
    expect(Object.keys(bn).filter((x) => !keys.includes(x))).toEqual([]);
  });
  it("fills in the same values and is written in Bangla", () => {
    for (const [en, text] of Object.entries(bn)) { expect(holes(text), en).toBe(holes(en)); expect(text).toMatch(/[ঀ-৿]|^\{/); }
  });
  it("writes numbers, dates and times for the reader", () => {
    const b = makeI18n("bn");
    expect(b.n(1234567.5)).toBe("১২,৩৪,৫৬৭.৫");
    expect(b.time(new Date("2027-01-04T08:30:00Z"))).toBe("১৪:৩০");
    expect(b.date("2026-12-30")).toMatch(/৩০.*২০২৬/);
    const e = makeI18n("en");
    expect([e.t("{n} orders wait for release", { n: 1 }), e.t("{n} pieces", { n: 21 }), e.t("{n} pieces", { n: 1 })]).toEqual(["1 order waits for release", "21 pieces", "1 piece"]);
    expect(toLatin("১২.৫")).toBe("12.5");
  });
});
describe("tables", () => {
  it("are read with quotes and any common separator", () => {
    expect(readCsv('\uFEFFa;b\r\n"x;y";"say ""hi"""\r\n\r\n')).toEqual([["a", "b"], ["x;y", 'say "hi"']]);
    expect(writeCsv([["=1+1", 'a,"b"', 3]])).toBe("\uFEFF'=1+1,\"a,\"\"b\"\"\",3");
  });
});
