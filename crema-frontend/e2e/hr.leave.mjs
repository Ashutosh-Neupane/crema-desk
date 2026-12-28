// HR leave flow (HRMS): a Leave Application the way Desk runs it.
//  - the app bundle helpers load (hrms.get_current_employee, hrms.leave_utils): no handler fails
//  - make_dashboard's `async: false` call and frappe.render_template: the "Allocated Leaves" table, shown once
//    however often the dates change ($("div").remove(".form-dashboard-section.custom") clears the old one)
//  - leave days and balance; save, approve, submit; "View Ledger" (hrms.leave_utils) after submit
//  - the list indicator from leave_application_list.js; Employee Leave Balance shows no error toast
// It creates its own employee and leave allocation and deletes everything at the end.
//   BASE=http://localhost:3004 OUT=/tmp/shots node e2e/hr.leave.mjs
import { start, BASE, localDate } from "./lib.mjs";

const t = await start();
const { page, check, step, shot, api } = t;
// cancelling an approved leave also cancels its attendance and ledger entries: allow it time
const post = (method, data) => page.request.post(`${BASE}/api/frappe/api/method/${method}`, { data, timeout: 180000 });
const warnings = [];
page.on("console", (m) => m.type() === "warning" && /handler failed|failed:/.test(m.text()) && warnings.push(m.text().split("\n")[0]));

const company = (await api("api/resource/Company?limit_page_length=1")).data?.[0]?.name;
// the suite's own holiday list (no holidays) and allocation span this year and next, so the dates ahead fit
const year = Number(localDate(0).slice(0, 4));
const HOLIDAY_LIST = "Crema HR Probe Holidays";
let emp = null;
let allocation = null;
let assignment = null;

async function cleanup() {
  if (!emp) return;
  const las = await api(`api/resource/Leave%20Application?filters=${encodeURIComponent(JSON.stringify([["employee", "=", emp]]))}&fields=["name","docstatus"]`).catch(() => null);
  for (const d of las?.data ?? []) if (d.docstatus === 1) await post("frappe.client.cancel", { doctype: "Leave Application", name: d.name });
  // an approved leave marks Attendance "On Leave"; those link to it
  const att = await api(`api/resource/Attendance?filters=${encodeURIComponent(JSON.stringify([["employee", "=", emp]]))}&fields=["name","docstatus"]`).catch(() => null);
  for (const a of att?.data ?? []) {
    if (a.docstatus === 1) await post("frappe.client.cancel", { doctype: "Attendance", name: a.name });
    await post("frappe.client.delete", { doctype: "Attendance", name: a.name });
  }
  for (const d of las?.data ?? []) await post("frappe.client.delete", { doctype: "Leave Application", name: d.name });
  if (allocation) {
    await post("frappe.client.cancel", { doctype: "Leave Allocation", name: allocation });
    await post("frappe.client.delete", { doctype: "Leave Allocation", name: allocation });
  }
  if (assignment) {
    await post("frappe.client.cancel", { doctype: "Holiday List Assignment", name: assignment });
    await post("frappe.client.delete", { doctype: "Holiday List Assignment", name: assignment });
  }
  const r = await post("frappe.client.delete", { doctype: "Employee", name: emp });
  check(r.ok(), `cleanup: test employee deleted (${r.status()})`);
  await post("frappe.client.delete", { doctype: "Holiday List", name: HOLIDAY_LIST });
}

try {
  step("setup: an employee with a holiday list, 10 days of Casual Leave");
  await post("frappe.client.delete", { doctype: "Holiday List", name: HOLIDAY_LIST });
  let r = await post("frappe.client.insert", { doc: { doctype: "Holiday List", holiday_list_name: HOLIDAY_LIST, from_date: `${year}-01-01`, to_date: `${year + 1}-12-31` } });
  check(r.ok(), `holiday list (${r.status()})`);
  r = await post("frappe.client.insert", {
    doc: { doctype: "Employee", first_name: "Crema", last_name: "Leave Probe", gender: "Female", date_of_birth: "1992-02-02", date_of_joining: `${year - 1}-01-01`, company, leave_approver: "Administrator" },
  });
  emp = (await r.json()).message?.name;
  check(!!emp, `employee ${emp}`);
  // HRMS 16 finds an employee's holidays through a Holiday List Assignment
  r = await post("frappe.client.insert", { doc: { doctype: "Holiday List Assignment", applicable_for: "Employee", assigned_to: emp, holiday_list: HOLIDAY_LIST, from_date: `${year}-01-01` } });
  const hla = (await r.json()).message;
  assignment = hla?.name;
  r = await post("frappe.client.submit", { doc: hla });
  check(r.ok(), `holiday list assignment ${assignment} submitted (${r.status()})`);
  r = await post("frappe.client.insert", { doc: { doctype: "Leave Allocation", employee: emp, leave_type: "Casual Leave", from_date: `${year}-01-01`, to_date: `${year + 1}-12-31`, new_leaves_allocated: 10 } });
  const la = (await r.json()).message;
  allocation = la?.name;
  r = await post("frappe.client.submit", { doc: la });
  check(r.ok(), `leave allocation ${allocation} submitted`);

  step("new Leave Application: the HRMS form script runs without failing handlers");
  await page.goto(`${BASE}/desk/leave-application/new`, { waitUntil: "domcontentloaded" });
  const field = (label) => page.getByLabel(label, { exact: true }).first();
  await field("Employee").waitFor({ timeout: 90000 });
  await page.waitForTimeout(2500);
  check(!warnings.length, `no failed handlers on load${warnings.length ? ` (${warnings.join(" | ")})` : ""}`);

  await field("Employee").click();
  await field("Employee").fill(emp);
  await page.getByRole("option", { name: new RegExp(emp) }).first().click();
  const dash = page.getByRole("region", { name: "Dashboard" });
  await dash.getByText("Allocated Leaves", { exact: true }).waitFor({ timeout: 20000 });
  await dash.getByRole("cell", { name: "Casual Leave" }).waitFor({ timeout: 20000 });
  check(true, "Allocated Leaves table rendered from the doctype's template (async:false call + render_template)");

  await field("Leave Type").click();
  await field("Leave Type").fill("Casual");
  await page.getByRole("option", { name: /Casual Leave/ }).first().click();
  // two working days: tomorrow and the day after, unless they're holidays (then the day count says so)
  for (const [label, v] of [["From Date", localDate(1)], ["To Date", localDate(2)], ["To Date", localDate(1)], ["To Date", localDate(2)]]) {
    const d = page.getByRole("textbox", { name: new RegExp(`^${label}`) }).first();
    await d.click();
    await d.fill(v);
    await d.press("Enter");
    await page.waitForTimeout(1200);
  }
  await page.waitForTimeout(1500);
  check((await dash.getByText("Allocated Leaves", { exact: true }).count()) === 1, `one Allocated Leaves section after four date changes (${await dash.getByText("Allocated Leaves", { exact: true }).count()})`);
  const balance = await page.evaluate(() => window.cur_frm?.doc?.leave_balance);
  check(Number(balance) === 10, `leave balance before application (${balance})`);
  const days = await page.evaluate(() => window.cur_frm?.doc?.total_leave_days);
  check(Number(days) >= 0 && Number(days) <= 2, `total leave days computed (${days})`);
  await shot("hr_leave_new");

  step("save, approve, submit");
  await page.getByRole("button", { name: /^Save$/ }).click();
  await page.waitForURL(/leave-application\/(?!new)/, { timeout: 30000 });
  const name = decodeURIComponent(page.url().split("/").pop());
  check(/HR-LAP-/.test(name), `saved as ${name}`);
  await page.waitForTimeout(2000);
  // no notification mail to the approver from the test
  const follow = page.getByLabel("Follow via Email", { exact: true }).first();
  if (await follow.isChecked().catch(() => false)) await follow.uncheck();
  await field("Status").selectOption("Approved");
  await page.waitForTimeout(500);
  await page.getByRole("button", { name: /^Save$/ }).click();
  await page.waitForTimeout(2500);
  await page.getByRole("button", { name: /^Submit$/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Submit", exact: true }).click();
  await page.getByRole("button", { name: /^Cancel$/ }).waitFor({ timeout: 30000 });
  const doc = (await api(`api/resource/Leave%20Application/${encodeURIComponent(name)}`)).data;
  check(doc?.docstatus === 1 && doc?.status === "Approved", `submitted and approved on the server (docstatus ${doc?.docstatus}, ${doc?.status})`);
  await page.getByRole("button", { name: "View Ledger" }).waitFor({ timeout: 15000 }).catch(() => {});
  check(await page.getByRole("button", { name: "View Ledger" }).isVisible().catch(() => false), "View Ledger button (hrms.leave_utils.add_view_ledger_button)");
  check(!warnings.length, `no failed handlers after submit${warnings.length ? ` (${warnings.join(" | ")})` : ""}`);
  await shot("hr_leave_submitted");

  step("list: the status indicator from leave_application_list.js");
  await page.goto(`${BASE}/desk/leave-application?employee=${encodeURIComponent(emp)}`, { waitUntil: "domcontentloaded" });
  // (the Status filter's <option>s say Approved too; the row's pill is the visible one)
  const pill = page.getByText("Approved", { exact: true }).locator("visible=true").first();
  await pill.waitFor({ timeout: 60000 });
  const color = await pill.evaluate((el) => getComputedStyle(el).color);
  check(true, `row shows Approved (${color})`);

  step("Employee Leave Balance: onload's empty Leave Period reply is logged, not toasted");
  await page.goto(`${BASE}/desk/query-report/Employee%20Leave%20Balance`, { waitUntil: "domcontentloaded" });
  await page.getByText("Consolidate Leave Types").waitFor({ timeout: 60000 });
  await page.waitForTimeout(3000);
  check(!(await page.getByText(/Cannot read properties/).count()), "no script error toast");
} catch (e) {
  check(false, `suite stopped: ${String(e.message).split("\n")[0]}`);
  await shot("hr_leave_error");
} finally {
  await cleanup();
}
await t.finish();
