// HTML from the server is shown without anything that runs: an Address whose lines carry script payloads shows on
// its Customer with no handler or javascript: link left; and the BFF proxy reaches only Frappe's APIs.
// Creates one Address and deletes it.
//   BASE=http://localhost:3001 node e2e/security.html.mjs
import { start, BASE } from "./lib.mjs";

const t = await start();
const { page, check, step } = t;
const post = (method, data) => page.request.post(`${BASE}/api/frappe/api/method/${method}`, { data });
let address;
try {
  step("the proxy reaches only Frappe's APIs");
  for (const p of ["desk", "app/todo", "api/method/../../desk", "api/method/%2e%2e/%2e%2e/desk"]) {
    const r = await page.request.get(`${BASE}/api/frappe/${p}`, { maxRedirects: 0 });
    check(r.status() === 404, `/api/frappe/${p} → ${r.status()}`);
  }
  const ok = await page.request.get(`${BASE}/api/frappe/api/method/frappe.auth.get_logged_user`);
  check(ok.status() === 200, "an API call still goes through");

  step("an address with script payloads shows inert");
  const customer = (await t.api(`api/resource/Customer?limit_page_length=1&fields=["name"]`))?.data?.[0]?.name;
  if (!customer) throw new Error("needs a Customer");
  const res = await (await post("frappe.client.insert", { doc: {
    doctype: "Address", address_title: "ZZ Crema XSS check", address_type: "Billing", city: "Test",
    address_line1: `<img src=x onerror="window.__xss=1">Line one`,
    address_line2: `<a href="java&#9;script:window.__xss=2">click</a><svg><a><animate attributeName=href values="javascript:window.__xss=3"/><text y=20>svg</text></a></svg>`,
    links: [{ link_doctype: "Customer", link_name: customer }],
  } })).json();
  address = res?.message?.name;
  check(!!address, `made the test Address (${address ?? res?.exc_type})`);
  await page.goto(`${BASE}/desk/customer/${encodeURIComponent(customer)}`, { waitUntil: "domcontentloaded" });
  const shown = page.locator(".address-display").filter({ hasText: "Line one" }).first();
  const found = await shown.waitFor({ timeout: 60000 }).then(() => true).catch(() => false);
  if (!found) {
    // the Address & Contacts block may sit on another tab
    for (const name of ["Address & Contact", "Contact & Address", "Address and Contact"]) {
      const tab = page.getByRole("tab", { name });
      if (await tab.count()) { await tab.first().click(); break; }
    }
    await shown.waitFor({ timeout: 30000 });
  }
  await page.waitForTimeout(800);
  const bad = await shown.evaluate((el) => ({
    handlers: [...el.querySelectorAll("*")].filter((n) => [...n.attributes].some((a) => /^on/i.test(a.name))).length,
    jsLinks: [...el.querySelectorAll("[href]")].filter((n) => /script:/i.test(n.getAttribute("href").replace(/\s/g, ""))).length,
    animate: el.querySelectorAll("animate,set").length,
  }));
  check(!bad.handlers && !bad.jsLinks && !bad.animate, `no handlers, javascript: links or <animate> left (${JSON.stringify(bad)})`);
  check(!(await page.evaluate(() => window.__xss)), "nothing ran");
} catch (e) {
  check(false, String(e).split("\n")[0]);
} finally {
  if (address) {
    const del = await post("frappe.client.delete", { doctype: "Address", name: address });
    check(del.ok(), "removed the test Address");
  }
  await t.finish();
}
