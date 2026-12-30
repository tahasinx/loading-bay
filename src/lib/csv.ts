/** Reads comma, semicolon or tab separated text, with quotes. */
export function readCsv(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, ""), head = clean.split(/\r?\n/, 1)[0] ?? "";
  const sep = [",", ";", "\t"].map((s) => ({ s, n: head.split(s).length })).sort((a, b) => b.n - a.n)[0]!.s;
  const rows: string[][] = [[]];
  let cell = "", quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i]!;
    if (quoted) { if (c !== '"') cell += c; else if (clean[i + 1] === '"') { cell += '"'; i++; } else quoted = false; continue; }
    if (c === '"' && cell === "") quoted = true;
    else if (c === sep) { rows.at(-1)!.push(cell.trim()); cell = ""; }
    else if (c === "\n") { rows.at(-1)!.push(cell.trim()); cell = ""; rows.push([]); }
    else if (c !== "\r") cell += c;
  }
  rows.at(-1)!.push(cell.trim());
  return rows.filter((r) => r.some((x) => x !== ""));
}
/** Text that begins like a formula is quoted, so that a spreadsheet does not run it. */
export const writeCsv = (rows: (string | number)[][]) => "\uFEFF" + rows.map((r) => r.map((v) => { const s = typeof v === "string" && /^[=+\-@\t]/.test(v) ? `'${v}` : String(v); return /[",\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s; }).join(",")).join("\r\n");
