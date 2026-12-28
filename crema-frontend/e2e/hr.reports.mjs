// HR reports and the attendance workspace:
//  - Monthly Attendance Sheet: onload fills the Year filter's options (get_filter → df.options → refresh, as in
//    query_report.js), so the report runs, and the attended day shows for the suite's employee
//  - Employee Leave Balance runs once From / To Date are set
//  - the Shift & Attendance workspace's "Attendance Count" chart (a Report chart whose dynamic filters are
//    month / year of today) answers instead of "Please select month and year"
// It creates an employee, a holiday list assignment and one attendance, and deletes them at the end.
//   BASE=http://localhost:3004 OUT=/tmp/shots node e2e/hr.reports.mjs
import { start, BASE, localDate } from "./lib.mjs";

const t = await start();
const { page, check, step, shot, api } = t;
const post = (method, data) => page.request.post(`${BASE}/api/frappe/api/method/${method}`, { data, timeout: 180000 });
const company = (await api("api/resource/Company?limit_page_length=1")).data?.[0]?.name;
const today = localDate(0);
const year = Number(today.slice(0, 4));
const HOLIDAY_LIST = "Crema HR Report Probe Holidays";
let emp = null;
let assignment = null;
let attendance = null;

async function cleanup() {
  if (attendance) {
    await post("frappe.client.cancel", { doctype: "Attendance", name: attendance });
    await post("frappe.client.delete", { doctype: "Attendance", name: attendance });
  }
  if (assignment) {
    await post("frappe.client.cancel", { doctype: "Holiday List Assignment", name: assignment });
    await post("frappe.client.delete", { doctype: "Holiday List Assignment", name: assignment });
  }
  if (emp) {
    const r = await post("frappe.client.delete", { doctype: "Employee", name: emp });
    check(r.ok(), `cleanup: test employee deleted (${r.status()})`);
  }
  await post("frappe.client.delete", { doctype: "Holiday List", name: HOLIDAY_LIST });
}

try {
  step("setup: an employee present today");
  await post("frappe.client.delete", { doctype: "Holiday List", name: HOLIDAY_LIST });
  let r = await post("frappe.client.insert", { doc: { doctype: "Holiday List", holiday_list_name: HOLIDAY_LIST, from_date: `${year}-01-01`, to_date: `${year}-12-31` } });
  check(r.ok(), `holiday list (${r.status()})`);
  r = await post("frappe.client.insert", { doc: { doctype: "Employee", first_name: "Crema", last_name: "Report Probe", gender: "Male", date_of_birth: "1991-03-03", date_of_joining: `${year - 1}-01-01`, company } });
  emp = (await r.json()).message?.name;
  check(!!emp, `employee ${emp}`);
  r = await post("frappe.client.insert", { doc: { doctype: "Holiday List Assignment", applicable_for: "Employee", assigned_to: emp, holiday_list: HOLIDAY_LIST, from_date: `${year}-01-01` } });
  const hla = (await r.json()).message;
  assignment = hla?.name;
  await post("frappe.client.submit", { doc: hla });
  r = await post("frappe.client.insert", { doc: { doctype: "Attendance", employee: emp, attendance_date: today, status: "Present", company } });
  const att = (await r.json()).message;
  attendance = att?.name;
  r = await post("frappe.client.submit", { doc: att });
  check(r.ok(), `attendance ${attendance} submitted (${r.status()})`);

  step("Monthly Attendance Sheet: Year options from onload, the day shows P");
  await page.goto(`${BASE}/desk/query-report/Monthly%20Attendance%20Sheet?employee=${encodeURIComponent(emp)}`, { waitUntil: "domcontentloaded" });
  const yearSel = page.locator("#qr-filter-year");
  await yearSel.waitFor({ timeout: 90000 });
  await page.waitForFunction(() => document.querySelector("#qr-filter-year")?.value, null, { timeout: 30000 }).catch(() => {});
  const options = await yearSel.locator("option").allTextContents();
  check(options.includes(String(year)), `Year has the attendance years (${options.join(", ")})`);
  check((await yearSel.inputValue()) === String(year), `Year defaults to ${year} (${await yearSel.inputValue()})`);
  const row = page.getByRole("row").filter({ hasText: emp }).first();
  await row.waitFor({ timeout: 60000 }).catch(() => {});
  check(await row.isVisible().catch(() => false), "the employee's row is in the sheet");
  check(/\bP\b/.test(await row.innerText().catch(() => "")), "today's attendance shows P");
  await shot("hr_monthly_attendance");

  step("Employee Leave Balance runs once the dates are set");
  await page.goto(`${BASE}/desk/query-report/Employee%20Leave%20Balance?from_date=${year}-01-01&to_date=${year}-12-31`, { waitUntil: "domcontentloaded" });
  await page.getByText("Consolidate Leave Types").waitFor({ timeout: 90000 });
  const run = await page.waitForResponse((res) => res.url().includes("query_report.run"), { timeout: 60000 }).catch(() => null);
  check(run?.ok(), `report ran (${run?.status()})`);
  check(!(await page.getByText(/Cannot read properties/).count()), "no script error toast");

  step("Shift & Attendance workspace: the Attendance Count chart");
  const chart = page.waitForResponse((res) => res.url().includes("/api/desk/chart") && res.url().includes("Attendance"), { timeout: 90000 });
  await page.goto(`${BASE}/desk/shift-%26-attendance`, { waitUntil: "domcontentloaded" });
  const c = await chart.catch(() => null);
  check(c?.ok(), `chart answered (${c?.status()}${c && !c.ok() ? ` ${(await c.text()).slice(0, 120)}` : ""})`);
  await page.getByText("Attendance Count").first().waitFor({ timeout: 30000 });
  await page.waitForTimeout(1500);
  await shot("hr_attendance_workspace");
} catch (e) {
  check(false, `suite stopped: ${String(e.message).split("\n")[0]}`);
  await shot("hr_reports_error");
} finally {
  await cleanup();
}
await t.finish();
