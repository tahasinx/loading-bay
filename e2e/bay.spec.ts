import { expect, test, type Page } from "@playwright/test";

test.beforeEach(({ page }) => { page.on("pageerror", (e) => { throw e; }); });
async function enter(page: Page, who: "Manager" | "Warehouse" | "Driver") {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.locator(".demo").getByRole("button", { name: who }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}
const demo = (page: Page) => page.getByRole("button", { name: /^Demo: scan/ }).click();

test("an order goes from the desk to the signature", async ({ page }) => {
  await enter(page, "Manager");
  await page.getByRole("button", { name: "Add run" }).click();
  await page.getByLabel("Where it goes").fill("Test tour");
  await page.getByLabel("Leaves at").fill("00:01"); // leaves before all others, so its walk comes first
  await page.getByLabel("Number plate").fill("DM 77");
  await page.getByLabel("Driver").selectOption({ label: "Rafiq Mia" });
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Test tour");
  const run = page.url().split("/").pop()!;

  await page.goto("/orders");
  await page.getByRole("button", { name: "New order" }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Customer").selectOption({ label: "Somebody new" });
  await form.getByLabel("Name", { exact: true }).fill("Test shop");
  await form.getByLabel("Address").fill("1 Test road");
  await page.getByLabel("Item", { exact: true }).selectOption({ label: "Candles, 12 pack (CAN-12)" });
  await page.getByLabel("Quantity").fill("২"); // Bangla digits are fine
  await page.getByRole("dialog").getByLabel("Truck").selectOption(run);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^SO-/);
  const order = (await page.getByRole("heading", { level: 1 }).textContent())!;
  await page.goto(`/runs/${run}`);
  await page.getByRole("button", { name: "Release" }).click();
  await expect(page.locator(".walks li")).toHaveCount(1);

  await enter(page, "Warehouse");
  await page.getByRole("button", { name: "Start the next walk" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Put a tote on place 1");
  await demo(page);
  await expect(page.getByText("Scan the rack label")).toBeVisible();
  await page.getByLabel("Scan the rack label").fill("F-20-1");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "Wrong place." })).toBeVisible();
  await demo(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Candles, 12 pack");
  await demo(page);
  await page.getByRole("button", { name: "2 are in the tote" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Pick");

  await page.goto(`/pack?code=${order}`);
  await demo(page); await demo(page);
  await expect(page.locator(".of").first()).toHaveText("2/2");
  await page.getByLabel("Weight on the scale, in grams").fill("300");
  await page.getByRole("button", { name: "Close the box" }).click();
  await expect(page.getByText(/The scale says 300 g, but it should be about 1,140 g/)).toBeVisible();
  await page.getByRole("button", { name: "Demo: put it on the scale" }).click();
  await page.getByRole("button", { name: "Close the box" }).click();
  await expect(page.getByText("This order is packed.")).toBeVisible();
  const label = await page.getByRole("link", { name: "Print the label" }).getAttribute("href");
  await page.goto(label!);
  await expect(page.getByRole("heading", { name: "Test shop" })).toBeVisible();
  await expect(page.locator(".barcode")).toBeVisible();

  await page.goto(`/load/${run}`);
  await demo(page);
  await expect(page.getByText("Everything is on the truck.")).toBeVisible();
  await page.getByRole("button", { name: "The truck leaves" }).click();
  await expect(page.getByText("This truck has left.")).toBeVisible();

  await enter(page, "Driver");
  const card = page.locator(".card", { hasText: "Test tour" });
  await card.getByRole("button", { name: "Hand over" }).click();
  await card.getByLabel("Who receives it?").fill("Ms Test");
  await expect(card.getByRole("button", { name: "Delivered" })).toBeDisabled();
  const pad = (await card.locator(".pad").boundingBox())!;
  await page.mouse.move(pad.x + 20, pad.y + 20); await page.mouse.down(); await page.mouse.move(pad.x + 90, pad.y + 60, { steps: 5 }); await page.mouse.move(pad.x + 160, pad.y + 25, { steps: 5 }); await page.mouse.up();
  await card.getByRole("button", { name: "Delivered" }).click();
  await expect(card).toHaveCount(0);
  await enter(page, "Manager");
  await page.goto(`/orders?show=all&q=${order}`);
  await page.getByRole("link", { name: order }).click();
  await expect(page.getByRole("heading", { name: "Received by Ms Test" })).toBeVisible();
});

test("goods come in, go to a rack, and are counted", async ({ page }) => {
  await enter(page, "Manager");
  await page.goto("/receiving");
  await page.getByRole("button", { name: "Announce a delivery" }).click();
  await page.getByLabel("Supplier").fill("Test supplier");
  await page.getByLabel("Item", { exact: true }).selectOption({ label: "Broom (BRO-01)" });
  await page.getByLabel("Quantity").fill("70");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Test supplier");
  await page.getByRole("button", { name: "Take in" }).click();
  await page.getByRole("button", { name: "Close the delivery" }).click();
  await expect(page.getByRole("button", { name: "Close the delivery" })).toHaveCount(0);
  await page.goto("/tasks");
  const row = page.locator(".tasks > li", { hasText: "Broom" }).filter({ hasText: "DOCK" });
  const to = await row.locator(".route b").last().textContent();
  await row.getByRole("button", { name: "Carry" }).click();
  await demo(page);
  await expect(row).toHaveCount(0);
  await page.goto("/map");
  await page.getByRole("button", { name: `${to}: Broom` }).click();
  await expect(page.locator(".map aside")).toContainText(/Broom.*\d+ pieces/);
});

test("a table and another system bring orders", async ({ page, request }) => {
  await enter(page, "Manager");
  await page.goto("/orders?show=loose");
  const take = (text: string) => page.locator("input[type=file]").setInputFiles({ name: "orders.csv", mimeType: "text/csv", buffer: Buffer.from(text) });
  await take("reference,customer,address,phone,sku,quantity\nT-1,Shop A,Road 1,,TEA-04,3\nT-1,Shop A,Road 1,,NOPE,1\n");
  await expect(page.getByText("There is no item NOPE.")).toBeVisible();
  await take("reference;customer;address;phone;sku;quantity\nT-1;Shop A;Road 1;;TEA-04;3\nT-1;Shop A;Road 1;;SAL-01;1\nT-2;Shop B;Road 2;;SAL-01;2\n");
  await expect(page.getByText("Orders taken in: 2")).toBeVisible();
  await page.goto("/settings");
  await page.getByLabel("What is it for?").fill("Web shop");
  await page.getByRole("button", { name: "Make key" }).click();
  const headers = { authorization: `Bearer ${await page.getByLabel("New key").inputValue()}` };
  const body = { reference: "API-1", customer: { name: "Shop C", address: "Road 3" }, lines: [{ sku: "sal-01", quantity: 2 }] };
  expect((await request.post("/api/v1/orders", { data: body })).status()).toBe(401);
  const made = await request.post("/api/v1/orders", { data: body, headers });
  expect(made.status()).toBe(201);
  expect((await request.post("/api/v1/orders", { data: body, headers })).status()).toBe(422);
  expect((await request.post("/api/v1/orders", { data: { ...body, lines: [] }, headers })).status()).toBe(400);
  expect(await (await request.get("/api/v1/orders/API-1", { headers })).json()).toMatchObject({ number: (await made.json()).number, status: "new", lines: [{ sku: "SAL-01", quantity: 2 }] });
  expect((await (await request.get("/api/v1/stock", { headers })).json()).length).toBe(36);
});

test("each role sees only its own work", async ({ page }) => {
  await enter(page, "Driver");
  for (const path of ["/orders", "/pack", "/stock", "/report", "/board"]) { await page.goto(path); await expect(page).toHaveURL(/\/drive$/); }
  await enter(page, "Warehouse");
  await page.goto("/orders");
  await expect(page).toHaveURL(/\/pick$/);
  await page.goto("/board");
  await expect(page.getByRole("button", { name: "Add run" })).toHaveCount(0);
  expect((await page.request.get("/api/export/stock")).headers()["content-type"]).toContain("text/csv");
});

test("every page fits a phone in Bangla", async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 375, height: 760 }, locale: "bn-BD" })).newPage();
  const problems: string[] = [];
  page.on("console", (x) => { if (x.type() === "error") problems.push(x.text()); });
  await page.goto("/login");
  await page.locator(".demo").getByRole("button", { name: "ম্যানেজার" }).click();
  await page.waitForURL(/board/);
  for (const path of ["/", "/board", "/runs/24", "/orders", "/orders/1", "/pick", "/pack", "/load/24", "/tasks", "/receiving", "/receiving/1", "/stock", "/stock/6", "/map", "/drive", "/report", "/settings"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("main").first()).toContainText(/[\u0980-\u09ff]/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
  }
  expect(problems).toEqual([]);
});
