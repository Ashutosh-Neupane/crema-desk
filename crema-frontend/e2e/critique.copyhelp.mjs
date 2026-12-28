// Copy and help (design critique F10, F22, F29, F30): a naming series reads as the name it gives, "FB" is spelled
// out, a new form can be discarded, the shortcut sheet opens with ? and from Help, field descriptions show under the
// field, and the Claude popover says whether Claude is connected. Nothing is saved.
//   BASE=http://localhost:3001 OUT=/tmp/shots node e2e/critique.copyhelp.mjs
import { start, BASE } from "./lib.mjs";

const t = await start();
const { page, check, step, shot } = t;
await page.setViewportSize({ width: 1440, height: 1000 });

step("new Sales Order: the naming series shows an example name");
await page.goto(`${BASE}/desk/sales-order/new`, { waitUntil: "domcontentloaded" });
const series = page.locator('[data-fieldname="naming_series"] select');
await series.waitFor({ timeout: 90000 });
const options = (await series.locator("option").allInnerTexts()).filter((o) => o !== "--" && o !== "Select…");
check(options.length > 0 && options.every((o) => !/\.YYYY\.|\.#/.test(o)), `options read as names (${options.slice(0, 2).join(", ")})`);
check(options.some((o) => new RegExp(`${new Date().getFullYear()}-0+1$`).test(o)), "an option shows this year and the first number");

step("new form: Discard");
await page.goto(`${BASE}/desk/todo/new`, { waitUntil: "domcontentloaded" });
const discard = page.getByRole("button", { name: "Discard", exact: true });
await discard.waitFor({ timeout: 60000 });
await page.waitForTimeout(1500);
const desc = page.locator('[data-fieldname="description"] textarea, [data-fieldname="description"] [contenteditable=true]').first();
await desc.click();
await page.keyboard.type("discard me");
await page.waitForTimeout(500);
await discard.click();
const dlg = page.getByRole("dialog", { name: /Discard this new document/ });
await dlg.waitFor({ timeout: 5000 });
check(await dlg.getByRole("button", { name: "Keep editing" }).isVisible(), "a filled form asks first (Keep editing)");
await dlg.getByRole("button", { name: "Keep editing" }).click();
check(page.url().endsWith("/new"), "Keep editing stays on the form");
await discard.click();
await page.getByRole("dialog", { name: /Discard this new document/ }).getByRole("button", { name: "Discard", exact: true }).click();
await page.waitForURL((u) => !u.pathname.endsWith("/new"), { timeout: 15000 });
check(/\/desk\/todo$/.test(new URL(page.url()).pathname), `Discard goes back to the list (${new URL(page.url()).pathname})`);
await page.goto(`${BASE}/desk/todo/new`, { waitUntil: "domcontentloaded" });
await discard.waitFor({ timeout: 60000 });
await page.waitForTimeout(1000);
await discard.click();
await page.waitForURL((u) => !u.pathname.endsWith("/new"), { timeout: 15000 });
check(true, "an untouched form discards without asking");

step("? opens the shortcut sheet; Help lists it too");
await page.locator("body").click({ position: { x: 5, y: 400 } });
await page.keyboard.press("Shift+?");
const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
await sheet.waitFor({ timeout: 10000 });
const sheetText = await sheet.innerText();
check(/Open awesomebar/.test(sheetText) && /Show keyboard shortcuts/.test(sheetText), "the sheet lists the registered shortcuts");
await page.keyboard.press("Escape");
await page.getByLabel("User menu").click();
await page.getByRole("menuitem", { name: /Keyboard shortcuts/ }).click();
await sheet.waitFor({ timeout: 10000 });
check(await sheet.isVisible(), "Help → Keyboard shortcuts opens it");
await page.keyboard.press("Escape");

step("field descriptions show under the field");
await page.goto(`${BASE}/desk/customer/new`, { waitUntil: "domcontentloaded" });
await page.locator('[data-fieldname="customer_name"]').waitFor({ timeout: 60000 });
const described = await page.evaluate(() => [...document.querySelectorAll("[data-fieldname] > span.text-xs")].filter((s) => s.textContent?.trim()).length);
check(described > 0, `descriptions shown (${described})`);

step("General Ledger: FB spelled out");
await page.goto(`${BASE}/desk/query-report/General%20Ledger`, { waitUntil: "domcontentloaded", timeout: 180000 });
const more = page.getByRole("button", { name: /^More filters \(\d+\)$/ });
await more.waitFor({ timeout: 60000 });
await more.click();
const bar = await page.locator("main").innerText();
check(!/\bFB\b/.test(bar), "no FB in the filters");
check(/Finance Book/.test(bar), "Finance Book shown");

step("Claude popover says whether Claude is connected");
const ask = page.getByRole("button", { name: "Ask in Claude" });
if (await ask.isVisible().catch(() => false)) {
  await ask.click();
  const status = page.locator("[data-state][role=status]").filter({ hasText: /Connected|Not connected|Couldn't check|Checking/ });
  await status.first().waitFor({ timeout: 10000 });
  await page.waitForFunction(() => document.querySelector("[role=status][data-state]")?.getAttribute("data-state") !== "checking", null, { timeout: 15000 }).catch(() => {});
  const state = await status.first().getAttribute("data-state");
  check(["connected", "not-connected", "error"].includes(state ?? ""), `an explicit state (${state})`);
  if (state === "not-connected") check(await page.getByRole("link", { name: "Connect Claude" }).isVisible(), "not connected offers Connect Claude");
  await shot("critique_claude_popover", false);
  await page.keyboard.press("Escape");
} else check(true, "no crema app on this site: no Claude button");

await t.finish();
