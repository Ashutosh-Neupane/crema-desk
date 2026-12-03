// Sales Order → Create → Purchase Order (ERPNext sales_order.js make_purchase_order): the dialog opens with every
// pending item ticked (the script clicks the grid's header checkbox through dialog.wrapper), with no page error.
// Nothing is created: the dialog is closed.
//   BASE=http://localhost:3001 NEW_LAYOUT=0|1 node e2e/form.so2po.mjs
import { start, BASE } from "./lib.mjs";

const t = await start();
const { page, check, step } = t;
const q = (v) => encodeURIComponent(JSON.stringify(v));

step("a submitted Sales Order with items to buy");
const so = (await t.api(`api/resource/Sales Order?filters=${q([["docstatus", "=", 1], ["status", "in", ["To Deliver and Bill", "To Deliver", "To Bill"]], ["per_delivered", "<", 100]])}&fields=${q(["name"])}&order_by=modified desc&limit_page_length=1`))?.data?.[0]?.name;
if (!so) {
  check(true, "no open submitted Sales Order (skipped)");
  await t.finish();
  process.exit(0);
}
await page.goto(`${BASE}/desk/sales-order/${encodeURIComponent(so)}`, { waitUntil: "domcontentloaded" });
await page.getByRole("button", { name: /^Create/ }).first().waitFor({ timeout: 90000 });
await page.waitForTimeout(1500);

step("Create → Purchase Order");
const before = t.errors.length;
await page.getByRole("button", { name: /^Create/ }).first().click();
await page.getByRole("menuitem", { name: "Purchase Order" }).click();
const dialog = page.getByRole("dialog").filter({ has: page.getByRole("button", { name: "Create Purchase Order" }) });
const opened = await dialog.waitFor({ timeout: 20000 }).then(() => true, () => false);
const errs = t.errors.slice(before).filter((e) => /find|undefined/i.test(e));
check(!errs.length, `no script error${errs.length ? `: ${errs[0]}` : ""}`);
if (opened) {
  const boxes = dialog.getByRole("checkbox", { name: /^Select row / });
  const n = await boxes.count();
  const ticked = await boxes.evaluateAll((els) => els.filter((e) => e.checked).length);
  check(n > 0 && ticked === n, `dialog opened with ${ticked} of ${n} items ticked`);
  await boxes.first().uncheck();
  check(!(await boxes.first().isChecked()), "an item can be unticked");
  const vw = page.viewportSize()?.width ?? 1440;
  const w = (await dialog.boundingBox())?.width ?? 0;
  check(w >= vw * 0.6 && w <= vw * 0.97, `the dialog is ${Math.round((w / vw) * 100)}% of the screen wide`);
  if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/so2po-dialog.png` });
  await page.keyboard.press("Escape");
} else check(false, "the Purchase Order dialog opened");

await t.finish();
