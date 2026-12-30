// Photographs every page: node scripts/look.mjs http://localhost:3000 <folder|shots> [en|bn] [light|dark] [width]
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";
const [base, out, onlyLang, onlyMode, width = "1360"] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ["--no-proxy-server"] });
async function open(lang, mode, w, who, scale = 1.5) {
  const page = await (await browser.newContext({ viewport: { width: w, height: w < 600 ? 844 : 850 }, colorScheme: mode, locale: lang === "bn" ? "bn-BD" : "en-GB", deviceScaleFactor: scale })).newPage();
  page.on("pageerror", (e) => console.log("ERROR", e.message));
  await page.goto(`${base}/login`);
  if (who) { await page.locator(".demo .btn").nth({ manager: 0, floor: 1, driver: 2 }[who]).click(); await page.waitForURL((u) => !u.pathname.startsWith("/login")); }
  return page;
}
const settle = async (page) => { await page.waitForLoadState("networkidle"); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(250); };
if (out === "shots") {
  const sharp = (await import("sharp")).default;
  mkdirSync("public/shots", { recursive: true });
  for (const lang of ["en", "bn"]) for (const mode of ["light", "dark"]) {
    const save = async (page, name) => { await settle(page); await sharp(await page.screenshot()).webp({ quality: 82 }).toFile(`public/shots/${name}-${lang}-${mode}.webp`); };
    const boss = await open(lang, mode, 1360, "manager");
    for (const name of ["board", "map", "report", "pack"]) { await boss.goto(`${base}/${name}`); await save(boss, name); }
    await boss.goto(`${base}/board`); await boss.locator(".released h2 a").first().click(); await boss.waitForURL(/runs/); await save(boss, "run");
    const driver = await open(lang, mode, 390, "driver", 2); await save(driver, "drive");
    const picker = await open(lang, mode, 390, "floor", 2);
    if (await picker.locator(".huge").count() && !(await picker.locator(".picking").count())) await picker.locator(".huge").first().click();
    await picker.locator(".picking").waitFor();
    while (await picker.locator(".step").count() === 0) { const before = await picker.locator("h1").first().textContent(); await picker.locator(".scan .link").click(); await picker.waitForFunction((b) => document.querySelector(".step") || document.querySelector("h1")?.textContent !== b, before); }
    await save(picker, "pick");
    await Promise.all([boss, driver, picker].map((p) => p.context().close()));
  }
} else for (const lang of onlyLang ? [onlyLang] : ["en", "bn"]) for (const mode of onlyMode ? [onlyMode] : ["light", "dark"]) {
  mkdirSync(out, { recursive: true });
  const w = Number(width), shot = async (page, name) => { await settle(page); await page.screenshot({ path: `${out}/${name}-${lang}-${mode}-${w}.png`, fullPage: true }); const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); if (wide > 0) console.log("TOO WIDE", name, wide); };
  const page = await open(lang, mode, w, null); await shot(page, "login"); await page.goto(base); await shot(page, "landing"); await page.context().close();
  const boss = await open(lang, mode, w, "manager");
  for (const [path, name] of [["board", "board"], ["orders", "orders"], ["orders/3", "order"], ["pack", "pack"], ["tasks", "tasks"], ["receiving", "receiving"], ["receiving/1", "receipt"], ["stock", "stock"], ["stock/6", "item"], ["map", "map"], ["report", "report"], ["settings", "settings"], ["print/parcel/1", "label"], ["print/run/2", "list"], ["print/labels?aisle=1", "labels"], ["pick", "pick"]]) { await boss.goto(`${base}/${path}`); await shot(boss, name); }
  await boss.goto(`${base}/board`); await boss.locator(".released h2 a").first().click(); await boss.waitForURL(/runs/); await shot(boss, "run"); const run = boss.url().split("/").pop();
  await boss.goto(`${base}/load/${run}`); await shot(boss, "load");
  await boss.goto(`${base}/pack`); await boss.locator(".rows a").first().click(); await boss.waitForURL(/code/); await shot(boss, "packing");
  const driver = await open(lang, mode, w, "driver"); await shot(driver, "drive");
}
await browser.close();
