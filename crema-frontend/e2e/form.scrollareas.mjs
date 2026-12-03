// The form page has three scroll areas: the navigation, the form, and the side column (assigned, attachments, tags,
// shared). Scrolling a long form keeps the side column in view under the form header instead of leaving an empty strip.
//   BASE=http://localhost:3001 node e2e/form.scrollareas.mjs
import { start, BASE } from "./lib.mjs";

const t = await start();
const { page, check, step } = t;
try {
  await page.setViewportSize({ width: 1440, height: 900 });
  const so = (await t.api(`api/resource/Sales Order?limit_page_length=1&fields=["name"]&filters=[["docstatus","=",1]]&order_by=modified desc`))?.data?.[0];
  if (!so) throw new Error("needs a submitted Sales Order");
  await page.goto(`${BASE}/desk/sales-order/${encodeURIComponent(so.name)}`, { waitUntil: "domcontentloaded" });
  const side = page.getByRole("complementary", { name: "Document sidebar" });
  await side.waitFor({ timeout: 90000 });
  const header = page.locator("main .sticky.top-12").first();

  step("the side column stays beside the form while it scrolls");
  const before = await side.boundingBox();
  await page.mouse.move(700, 600);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(0, 600);
  await page.waitForTimeout(600);
  const scrolled = await page.evaluate(() => Math.max(window.scrollY, document.querySelector("main")?.scrollTop ?? 0, document.scrollingElement?.scrollTop ?? 0));
  const after = await side.boundingBox();
  const hb = await header.boundingBox();
  check(scrolled > 300, `the form scrolled (${scrolled}px)`);
  check(after && after.y >= (hb ? hb.y + hb.height - 2 : 0) && after.y < 200, `the side column is still in view under the form header (top ${Math.round(after?.y ?? -1)}, header ends ${Math.round((hb?.y ?? 0) + (hb?.height ?? 0))}, was ${Math.round(before?.y ?? -1)})`);

  step("it scrolls by itself, never past the screen");
  const col = page.locator(".crema-form-side");
  const s = await col.evaluate((el) => ({ pos: getComputedStyle(el).position, overflow: getComputedStyle(el).overflowY, bottom: el.getBoundingClientRect().bottom, vh: innerHeight }));
  check(s.pos === "sticky" && s.overflow === "auto" && s.bottom <= s.vh + 1, `sticky, own scrollbar, inside the screen (${JSON.stringify(s)})`);
  if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/form-scrollareas.png` });
} catch (e) {
  check(false, String(e).split("\n")[0]);
} finally {
  await t.finish();
}
