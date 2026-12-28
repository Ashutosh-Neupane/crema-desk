// How much of Desk's script API Crema runs (docs/FRAPPE_API.md). For every frappe.* / frm.* call made by the form
// scripts of ERPNext, HRMS and Frappe (e2e/data-desk-api-usage.json: API → number of calls), checks on the same Sales
// Order whether classic Desk and Crema have it as a real function (Crema's catch-all no-op doesn't count).
//   BASE=http://localhost:3000 DESK=http://<site>:8000 node e2e/apicoverage.mjs
// Regenerate the usage file from a bench's apps folder:
//   for a in erpnext hrms frappe; do find $a/$a -name "*.js" -path "*doctype*" -not -path "*/test*" \
//     -not -name "*_list.js" -not -name "*_tree.js" -not -name "*_calendar.js" -not -name "*_dashboard.js"; done \
//     | xargs cat | grep -oE "\b(frappe|frm)\.[a-z_]+(\.[a-z_]+)*\(" | sed "s/($//" | sort | uniq -c
//   (then drop frm.doc.*, frappe.boot.*, frm.cscript.*, and fold frm.fields_dict.<field>.* onto one field)
import fs from "fs";
import { chromium } from "playwright";
import { BASE } from "./lib.mjs";

const DESK = process.env.DESK ?? "http://localhost:8000";
const usage = JSON.parse(fs.readFileSync(new URL("./data-desk-api-usage.json", import.meta.url), "utf8"));
const check = (paths) => {
  const res = {};
  for (const p of paths) {
    const segs = p.split(".");
    let cur = segs[0] === "frm" ? window.cur_frm : window.frappe;
    let ok = !!cur;
    for (const s of segs.slice(1)) {
      if (!ok) break;
      try {
        ok = cur != null && (typeof cur === "object" || typeof cur === "function") && s in cur;
        cur = ok ? cur[s] : undefined;
      } catch {
        ok = false;
      }
    }
    res[p] = ok && typeof cur === "function";
  }
  return res;
};

const browser = await chromium.launch(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {});
const ctx = await browser.newContext();
const desk = await ctx.newPage();
await desk.request.post(`${DESK}/api/method/login`, { form: { usr: process.env.CREMA_USER ?? "Administrator", pwd: process.env.CREMA_PASS ?? "admin" } });
const so = (await (await desk.request.get(`${DESK}/api/resource/Sales%20Order?limit_page_length=1`)).json()).data[0].name;
await desk.goto(`${DESK}/desk/sales-order/${so}?classic=1`);
await desk.waitForFunction(() => window.cur_frm?.doc?.name, null, { timeout: 90000 });
const inDesk = await desk.evaluate(check, Object.keys(usage));

const crema = await ctx.newPage();
await crema.goto(`${BASE}/login`);
await crema.fill("input:not([type=password])", process.env.CREMA_USER ?? "Administrator");
await crema.fill("input[type=password]", process.env.CREMA_PASS ?? "admin");
await crema.click("button[type=submit]");
await crema.waitForURL(/\/desk/);
await crema.goto(`${BASE}/desk/sales-order/${so}`);
await crema.getByRole("tab", { name: "Details" }).first().waitFor({ timeout: 90000 });
await crema.waitForTimeout(3000);
const inCrema = await crema.evaluate(check, Object.keys(usage));
await browser.close();

const real = Object.keys(usage).filter((p) => inDesk[p]);
const calls = real.reduce((n, p) => n + usage[p], 0);
const have = real.filter((p) => inCrema[p]);
const covered = have.reduce((n, p) => n + usage[p], 0);
console.log(`Desk APIs the form scripts call: ${real.length} (${calls} calls)`);
console.log(`Crema implements ${have.length} (${Math.round((100 * have.length) / real.length)} %), covering ${covered} calls (${((100 * covered) / calls).toFixed(1)} %)`);
const missing = real.filter((p) => !inCrema[p]).sort((a, b) => usage[b] - usage[a]);
console.log("most-called missing:", missing.slice(0, 20).map((p) => `${p} (${usage[p]})`).join(", "));
