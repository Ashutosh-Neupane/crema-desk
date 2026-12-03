// Connections tab on a submitted Sales Order: the related DocType opens its list filtered to this order, and the
// separate "+" makes a new one from this order (frm.make_new → Sales Order's own "Sales Invoice" Create button, so
// the new invoice comes with the order's items). Nothing is saved.
//   BASE=http://localhost:3001 node e2e/form.connections.mjs
import { start, BASE } from "./lib.mjs";

const t = await start();
const { page, check, step } = t;
try {
  const so = (await t.api(`api/resource/Sales Order?limit_page_length=1&fields=["name","customer"]&filters=[["docstatus","=",1],["per_billed","<",100],["status","not in",["Closed","On Hold"]]]&order_by=modified desc`))?.data?.[0];
  if (!so) throw new Error("needs an open submitted Sales Order");
  await page.goto(`${BASE}/desk/sales-order/${encodeURIComponent(so.name)}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: "Connections" }).click({ timeout: 90000 });

  step("the name opens the filtered list");
  const link = page.locator(`main a[href*="sales_order="]`).filter({ hasText: "Sales Invoice" }).first();
  check((await link.getAttribute("href"))?.includes(`sales_order=${encodeURIComponent(so.name)}`), "Sales Invoice links to its list for this order");

  step("each related DocType shows how many are linked");
  const items = ["Sales Invoice", "Delivery Note", "Material Request", "Purchase Order"];
  const res = await t.api(`api/method/frappe.desk.notifications.get_open_count?doctype=Sales Order&name=${encodeURIComponent(so.name)}&items=${encodeURIComponent(JSON.stringify(items))}`);
  const want = {};
  for (const f of [...(res?.message?.count?.external_links_found ?? []), ...(res?.message?.count?.internal_links_found ?? [])]) want[f.doctype] = (want[f.doctype] ?? 0) + (f.count ?? 0);
  await page.waitForTimeout(1500);
  for (const dt of items) {
    const badge = page.locator(`[data-connection-count="${dt}"]`);
    const shown = (await badge.count()) ? Number(await badge.innerText()) : 0;
    check(shown === (want[dt] ?? 0), `${dt}: ${shown} shown, ${want[dt] ?? 0} linked`);
  }

  step("a count opens the list of exactly those documents (their link is on the item rows)");
  for (const dt of ["Sales Invoice", "Delivery Note"]) {
    if (!want[dt]) continue;
    await page.goto(`${BASE}/desk/sales-order/${encodeURIComponent(so.name)}`, { waitUntil: "domcontentloaded" });
    await page.getByRole("tab", { name: "Connections" }).click({ timeout: 90000 });
    await page.locator(`[data-connection-count="${dt}"]`).waitFor({ timeout: 30000 });
    await page.locator(`[data-connection-count="${dt}"]`).click();
    await page.waitForURL(new RegExp(`/desk/${dt.toLowerCase().replace(/ /g, "-")}`), { timeout: 60000 });
    const rows = page.locator("tbody tr");
    await rows.first().waitFor({ timeout: 30000 }).catch(() => {});
    await page.waitForTimeout(1500);
    const n = await rows.count();
    check(n === want[dt], `${dt}: the list shows ${n} of ${want[dt]} linked`);
    check(!(await page.getByText(/Field not permitted|not found in/i).count()), `${dt}: no filter error`);
  }
  await page.goto(`${BASE}/desk/sales-order/${encodeURIComponent(so.name)}`, { waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: "Connections" }).click({ timeout: 90000 });

  step("+ makes a Sales Invoice from this order");
  await page.getByRole("button", { name: `New Sales Invoice from this Sales Order` }).click();
  await page.waitForURL(/\/desk\/sales-invoice\/new/, { timeout: 60000 });
  await page.waitForTimeout(4000);
  const customer = await page.getByLabel("Customer", { exact: true }).first().inputValue().catch(() => "");
  check(customer === so.customer, `the new invoice is for ${so.customer} (${customer})`);
  check((await page.getByRole("checkbox", { name: /^Select row/ }).count()) > 0 || (await page.getByRole("row").count()) > 1, "with the order's items");
  if (process.env.OUT) await page.screenshot({ path: `${process.env.OUT}/connections-new-si.png` });
} catch (e) {
  check(false, String(e).split("\n")[0]);
} finally {
  await t.finish();
}
