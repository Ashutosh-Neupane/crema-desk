// Screenshots for the README, against a live ERPNext site.
//   BASE=http://localhost:3001 OUT=../docs/screenshots REDACT="Real Co=Demo Company;- RC=- DC" node e2e/readme-shots.mjs
// Shots: home, workspace, list, form, connections, dialog, print, builder, report, awesomebar.
// REDACT replaces text (and input values) before each shot, e.g. to keep a real company name out of the images.
import { start, BASE } from "./lib.mjs";

const t = await start();
const { page } = t;
const pairs = (process.env.REDACT ?? "").split(";").filter(Boolean).map((p) => p.split("="));
const redactIn = (frame) => frame.evaluate((pairs) => {
  const fix = (s) => pairs.reduce((a, [f, r]) => a.split(f).join(r), s);
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode()); ) n.nodeValue = fix(n.nodeValue);
  for (const i of document.querySelectorAll("input")) i.value = fix(i.value);
  document.querySelectorAll("nextjs-portal").forEach((e) => (e.style.display = "none"));
}, pairs).catch(() => {});
const shot = async (n) => {
  for (const f of page.frames()) await redactIn(f);
  await page.screenshot({ path: `${process.env.OUT}/${n}.png` });
};
const settle = () => page.waitForLoadState("networkidle", { timeout: 60000 }).catch(() => {});
const open = async (path, ready) => {
  await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 180000 });
  await ready().catch((e) => console.log(`  (${path}: ${e.message.split("\n")[0]})`));
  await settle();
  await page.waitForTimeout(1500);
};

const q = (v) => encodeURIComponent(JSON.stringify(v));
// a demo customer's order (not one named after a person), open for delivery when there is one
const pickSo = async (filters) => (await t.api(`api/resource/Sales Order?filters=${q(filters)}&fields=${q(["name"])}&order_by=modified desc&limit_page_length=1`))?.data?.[0]?.name;
const demo = ["customer", "in", ["West View Software Ltd.", "Grant Plastics Ltd.", "Palmer Productions Ltd.", "Annapurna Engineering College", "Himal Coffee House", "Sagarmatha Traders"]];

await open("/desk", () => page.locator("#main-content").getByRole("heading").first().waitFor({ timeout: 90000 }));
await shot("home");

await open("/desk/selling", () => page.locator("#main-content").getByText(/Sales Order/).first().waitFor({ timeout: 90000 }));
await shot("workspace");

await open("/desk/sales-order", () => page.getByLabel("List settings").waitFor({ timeout: 90000 }));
await shot("list");

// ERPNext's demo customers first, in this order (their orders have real items)
let so;
for (const c of demo[2]) {
  so = (await pickSo([["docstatus", "=", 1], ["customer", "=", c], ["per_delivered", "<", 100]])) ?? (await pickSo([["docstatus", "=", 1], ["customer", "=", c]]));
  if (so) break;
}
if (so) {
  const url = `/desk/sales-order/${encodeURIComponent(so)}`;
  await open(url, () => page.getByRole("region", { name: "Activity" }).waitFor({ timeout: 90000 }));
  await shot("form");

  // Connections: counts per related DocType, the name opens the list, + makes a new one
  await page.getByRole("tab", { name: "Connections" }).click().catch(() => {});
  await page.locator("[data-connection-count]").first().waitFor({ timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(800);
  await shot("connections");

  // Create → Purchase Order: the dialog sized to the screen and its table
  await open(url, () => page.getByRole("button", { name: /^Create/ }).first().waitFor({ timeout: 90000 }));
  await page.getByRole("button", { name: /^Create/ }).first().click();
  const po = page.getByRole("menuitem", { name: "Purchase Order" });
  if (await po.count()) {
    await po.click();
    await page.getByRole("button", { name: "Create Purchase Order" }).waitFor({ timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(1000);
    await shot("dialog");
    await page.keyboard.press("Escape");
  } else await page.keyboard.press("Escape");

  await open(`/desk/print/Sales%20Order/${encodeURIComponent(so)}`, () => page.locator("iframe").first().waitFor({ timeout: 90000 }));
  await page.waitForTimeout(3000);
  await shot("print");
}

// Customize Form in the builder: three panes, a field selected
await open("/desk/customize-form?doc_type=ToDo", () => page.locator("[data-builder-field]").first().waitFor({ timeout: 90000 }));
await page.locator('[data-builder-field="description"]').first().click().catch(() => {});
await page.waitForTimeout(800);
await shot("builder");

await open("/desk/query-report/Stock%20Ledger", () => page.locator("#main-content table, #main-content canvas, #main-content svg").first().waitFor({ timeout: 90000 }));
await shot("report");

await open("/desk/sales-order", () => page.getByLabel("List settings").waitFor({ timeout: 90000 }));
await page.keyboard.press("Meta+k");
await page.keyboard.type("new sales", { delay: 40 });
await page.waitForTimeout(1500);
await shot("awesomebar");

await t.finish();
