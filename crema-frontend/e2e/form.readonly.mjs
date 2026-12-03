// A submitted Sales Order reads as a document: read-only values are text on a hairline (no grey box, chevron or
// calendar icon), labelled sections start with a hairline, and the activity leaves out "0 → nothing" changes.
//   BASE=http://localhost:3001 node e2e/form.readonly.mjs
import { start, BASE } from "./lib.mjs";

const t = await start();
const { page, check, step } = t;
try {
  const so = (await t.api(`api/resource/Sales Order?limit_page_length=1&fields=["name"]&filters=[["docstatus","=",1]]&order_by=modified desc`))?.data?.[0];
  if (!so) throw new Error("needs a submitted Sales Order");
  await page.goto(`${BASE}/desk/sales-order/${encodeURIComponent(so.name)}`, { waitUntil: "domcontentloaded" });
  const date = page.locator('[data-fieldtype="Date"] input:disabled').first();
  await date.waitFor({ timeout: 90000 });

  step("read-only values are text, not boxes");
  const look = async (loc) => loc.evaluate((el) => {
    const s = getComputedStyle(el);
    return { bg: s.backgroundColor, top: s.borderTopColor, bottom: s.borderBottomWidth, appearance: s.appearance };
  });
  const clear = (c) => c === "rgba(0, 0, 0, 0)" || c === "transparent";
  const d = await look(date);
  check(clear(d.bg) && clear(d.top) && d.bottom === "1px", `a read-only date has no box, only a hairline (${JSON.stringify(d)})`);
  check(!(await date.locator("~ svg").isVisible().catch(() => false)), "and no calendar icon");
  const sel = page.locator('[data-fieldtype="Select"] select:disabled').first();
  if (await sel.count()) check((await look(sel)).appearance === "none", "a read-only select has no chevron");
  const num = page.locator(".crema-ro").first();
  check(clear((await look(num)).bg), "boxed read-only values (numbers, links) lose the grey box too");

  step("labelled sections are set apart");
  const lined = await page.locator("main section[aria-label]").evaluateAll((els) => els.filter((e) => getComputedStyle(e).borderTopWidth === "1px").length);
  check(lined >= 1, `labelled sections start with a hairline (${lined})`);

  step("activity leaves out empty → empty changes");
  check(!(await page.getByText(/from 0 to ""/).count()), 'no "from 0 to \\"\\"" lines');
} catch (e) {
  check(false, String(e).split("\n")[0]);
} finally {
  await t.finish();
}
