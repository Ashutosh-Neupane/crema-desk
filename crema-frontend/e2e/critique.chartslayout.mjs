// Charts and layout (design critique F4, F17, F25–F28, F31, F33, F35, F36, F40, F43): workspace money and trends, one
// report gutter, grouped report options, the wide-table cue, a submitted form without asterisks or a repeated table
// label, the sidebar's workspace and default, app switcher items that open, and no hydration error on a phone.
// Reads only; nothing is saved.
//   BASE=http://localhost:3001 OUT=/tmp/shots node e2e/critique.chartslayout.mjs
import { start, BASE } from "./lib.mjs";

const t = await start();
const { page, check, step, shot, errors } = t;
const post = async (method, data) => (await (await page.request.post(`${BASE}/api/frappe/api/method/${method}`, { data })).json()).message;
await page.setViewportSize({ width: 1440, height: 1000 });
const h1x = () => page.evaluate(() => document.querySelector("main h1")?.getBoundingClientRect().x ?? -1);

step("workspace: money in one format, no flat trends");
await page.goto(`${BASE}/desk/accounting`, { waitUntil: "domcontentloaded" });
await page.locator("main h1").first().waitFor({ timeout: 60000 });
await page.waitForTimeout(8000);
const figures = await page.locator("main section .text-2xl").allInnerTexts();
check(!figures.some((f) => /^[A-Z]{3} /.test(f)), `cards use the currency symbol, not an ISO prefix (${figures.slice(0, 3).join(", ")})`);
check(!/\b0\.0%/.test(await page.locator("main").innerText()), "no 0.0% trend");
await shot("critique_workspace", false);

step("sidebar: the workspace is highlighted, not Home");
const current = page.locator("aside [aria-current=page]").first();
check((await current.innerText().catch(() => "")).trim() !== "Home", `highlighted: ${(await current.innerText().catch(() => "")).trim()}`);

step("one gutter on lists and reports");
await page.goto(`${BASE}/desk/sales-order`, { waitUntil: "domcontentloaded" });
await page.locator("main h1").first().waitFor({ timeout: 60000 });
const listX = await h1x();
await page.goto(`${BASE}/desk/query-report/General%20Ledger`, { waitUntil: "domcontentloaded", timeout: 180000 });
await page.getByRole("heading", { name: "General Ledger", exact: true }).waitFor({ timeout: 60000 });
const reportX = await h1x();
check(Math.abs(listX - reportX) < 1, `list and report titles line up (${listX} / ${reportX})`);

step("General Ledger: options grouped, wide table says there is more");
const more = page.getByRole("button", { name: /^More filters \(\d+\)$/ });
await more.waitFor({ timeout: 60000 });
await more.click();
const legends = await page.locator("fieldset legend").allInnerTexts();
check(legends.includes("Show and include") && legends.includes("Leave out"), `option groups (${legends.join(", ")})`);
await page.getByRole("button", { name: "Fewer filters" }).click();
await page.locator("main table").first().waitFor({ timeout: 90000 }).catch(() => {});
const cue = page.getByRole("button", { name: /More columns/ });
if (await cue.isVisible().catch(() => false)) {
  const box = page.locator("main table").first().locator("xpath=..");
  const before = await box.evaluate((el) => el.scrollLeft);
  await cue.click();
  await page.waitForTimeout(800);
  check((await box.evaluate((el) => el.scrollLeft)) > before, "More columns scrolls right");
} else check(true, "the table fits: no cue needed");

step("submitted Sales Order: no asterisks, Items said once");
const submitted = (await post("frappe.client.get_list", { doctype: "Sales Order", filters: { docstatus: 1 }, fields: ["name"], limit_page_length: 1 }))?.[0]?.name;
if (submitted) {
  await page.goto(`${BASE}/desk/sales-order/${encodeURIComponent(submitted)}`, { waitUntil: "domcontentloaded" });
  await page.locator('[data-fieldname="customer"]').first().waitFor({ timeout: 90000 });
  await page.waitForTimeout(2000);
  const stars = await page.locator("main label span.text-red-500, main [data-grid-header] span.text-red-500").count();
  check(stars === 0, `no required asterisks on a submitted order (${stars})`);
  const itemsTab = page.getByRole("tab", { name: /^Items$/ });
  if (await itemsTab.isVisible().catch(() => false)) await itemsTab.click();
  const visibleItems = await page.evaluate(() => [...document.querySelectorAll("main h2, main label")].filter((e) => e.textContent?.trim() === "Items" && !e.classList.contains("sr-only") && e.getClientRects().length).length);
  check(visibleItems <= 1, `"Items" shown once (${visibleItems})`);
} else check(true, "no submitted Sales Order on this site");

step("sidebar default and app switcher");
// the desk home is in no workspace: the sidebar falls back to its default
await page.goto(`${BASE}/desk`, { waitUntil: "domcontentloaded" });
await page.locator("main h1").first().waitFor({ timeout: 60000 });
await page.waitForFunction(() => !document.querySelector('aside a[href="/desk"]'), null, { timeout: 30000 }).catch(() => {});
const sidebarTitle = (await page.locator("aside .font-semibold").first().innerText()).trim();
check(!["Build", "Users", "Website", "Data", "Workflow", "System"].includes(sidebarTitle), `starts on a business workspace (${sidebarTitle})`);
const switcher = page.getByRole("button", { name: "Switch app" });
if (await switcher.isVisible().catch(() => false)) {
  await switcher.click();
  const items = page.getByRole("menuitem");
  check((await items.count()) > 0, `apps listed (${await items.count()})`);
  const from = page.url();
  await items.first().click();
  await page.waitForURL((u) => u.href !== from, { timeout: 30000 }).catch(() => {});
  check(page.url() !== from, `an app opens its route (${new URL(page.url()).pathname})`);
} else check(true, "no apps with a route");

step("phone /desk: no hydration error on slow loads");
await page.setViewportSize({ width: 390, height: 844 });
const cdp = await page.context().newCDPSession(page);
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 8 });
let hydration = 0;
for (let i = 0; i < 6; i++) {
  errors.length = 0;
  await page.goto(`${BASE}/desk`, { waitUntil: "load" });
  await page.waitForTimeout(5000);
  hydration += errors.filter((e) => /#418|hydrat/i.test(e)).length;
}
await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
check(hydration === 0, `no React #418 in 6 slow loads (${hydration})`);

await t.finish();
