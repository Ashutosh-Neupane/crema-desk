// HRMS form scripts load and run in Crema without failing handlers: the app's bundle helpers (hrms.*), Desk's
// script_helpers.js globals (hide_field, set_field_options), and script state kept on frm starting undefined
// (Leave Control Panel sends `frm.advanced_filters || []`). Read-only: it opens new, unsaved forms only.
//   BASE=http://localhost:3004 OUT=/tmp/shots node e2e/hr.forms.mjs
import { start, BASE } from "./lib.mjs";

const t = await start();
const { page, check, step, errors } = t;
const failed = [];
page.on("console", (m) => /handler failed|frappe\.call callback failed|\[desk-runtime\].*failed/.test(m.text()) && failed.push(m.text().split("\n")[0].slice(0, 200)));

const FORMS = [
  "leave-application",
  "leave-allocation",
  "attendance",
  "employee-checkin",
  "expense-claim",
  "salary-structure",
  "salary-slip",
  "payroll-entry",
  "salary-structure-assignment",
  "employee-advance",
  "shift-assignment",
  "attendance-request",
];

for (const dt of FORMS) {
  failed.length = 0;
  const before = errors.length;
  await page.goto(`${BASE}/desk/${dt}/new`, { waitUntil: "domcontentloaded" });
  await page.getByRole("button", { name: /^Save$/ }).first().waitFor({ timeout: 90000 });
  await page.waitForTimeout(2500);
  const http = errors.slice(before).filter((e) => /HTTP 5\d\d|pageerror/.test(e));
  check(!failed.length && !http.length, `${dt}: script ran clean${failed.length || http.length ? ` (${[...failed, ...http].join(" | ")})` : ""}`);
}

step("Leave Control Panel: get_employees runs with the script's own (empty) advanced filters");
failed.length = 0;
const resp = page.waitForResponse((r) => r.url().includes("run_doc_method") && (r.request().postData() ?? "").includes("get_employees"), { timeout: 60000 });
await page.goto(`${BASE}/desk/leave-control-panel`, { waitUntil: "domcontentloaded" });
const r = await resp.catch(() => null);
check(r?.ok(), `get_employees answered (${r?.status()})`);
await page.waitForTimeout(1500);
check(!failed.length, `no failed handlers${failed.length ? ` (${failed.join(" | ")})` : ""}`);

await t.finish();
