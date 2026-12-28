// HR bulk tools whose scripts draw their own controls:
//  - Leave Control Panel: hrms render_employees_datatable → frappe.DataTable with a checkbox column; the checked
//    row (rowmanager.checkMap) is what "Allocate Leave" allocates to
//  - Employee Attendance Tool: frappe.ui.form.make_control MultiCheck of unmarked employees; get_checked_options()
//    is what "Mark Attendance" marks
//  - Shift Assignment Tool: its script finds [data-fieldname="select_rows_section"] .section-head
// Only the suite's own employee is ever checked (asserted before each bulk action). Everything it creates is
// deleted at the end.
//   BASE=http://localhost:3004 OUT=/tmp/shots node e2e/hr.tools.mjs
import { start, BASE, localDate } from "./lib.mjs";

const t = await start();
const { page, check, step, shot, api } = t;
const post = (method, data) => page.request.post(`${BASE}/api/frappe/api/method/${method}`, { data, timeout: 180000 });
const failed = [];
page.on("console", (m) => /handler failed/.test(m.text()) && failed.push(m.text().split("\n")[0].slice(0, 200)));
const company = (await api("api/resource/Company?limit_page_length=1")).data?.[0]?.name;
const today = localDate(0);
const year = Number(today.slice(0, 4));
const HOLIDAY_LIST = "Crema HR Tools Probe Holidays";
const byEmp = (dt) => api(`api/resource/${encodeURIComponent(dt)}?filters=${encodeURIComponent(JSON.stringify([["employee", "=", emp]]))}&fields=["name","docstatus"]`).then((r) => r.data ?? []).catch(() => []);
let emp = null;
let assignment = null;

async function cleanup() {
  if (emp) {
    for (const dt of ["Attendance", "Leave Allocation"]) {
      for (const d of await byEmp(dt)) {
        if (d.docstatus === 1) await post("frappe.client.cancel", { doctype: dt, name: d.name });
        await post("frappe.client.delete", { doctype: dt, name: d.name });
      }
    }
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

const field = (label) => page.getByLabel(label, { exact: true }).first();
async function setDate(label, v) {
  const d = page.getByRole("textbox", { name: new RegExp(`^${label}`) }).first();
  await d.click();
  await d.fill(v);
  await d.press("Enter");
  await page.waitForTimeout(1200);
}

try {
  step("setup: an employee with a holiday list");
  await post("frappe.client.delete", { doctype: "Holiday List", name: HOLIDAY_LIST });
  let r = await post("frappe.client.insert", { doc: { doctype: "Holiday List", holiday_list_name: HOLIDAY_LIST, from_date: `${year}-01-01`, to_date: `${year}-12-31` } });
  r = await post("frappe.client.insert", { doc: { doctype: "Employee", first_name: "Crema", last_name: "Tools Probe", gender: "Female", date_of_birth: "1993-04-04", date_of_joining: `${year - 1}-01-01`, company } });
  emp = (await r.json()).message?.name;
  check(!!emp, `employee ${emp}`);
  r = await post("frappe.client.insert", { doc: { doctype: "Holiday List Assignment", applicable_for: "Employee", assigned_to: emp, holiday_list: HOLIDAY_LIST, from_date: `${year}-01-01` } });
  const hla = (await r.json()).message;
  assignment = hla?.name;
  await post("frappe.client.submit", { doc: hla });

  step("Leave Control Panel: the employees table, one row checked, Allocate Leave");
  failed.length = 0;
  await page.goto(`${BASE}/desk/leave-control-panel`, { waitUntil: "domcontentloaded" });
  await field("Dates Based On").waitFor({ timeout: 90000 });
  await page.waitForTimeout(2000);
  await field("Dates Based On").selectOption("Custom Range");
  await page.waitForTimeout(800);
  await setDate("From Date", `${year}-01-01`);
  await setDate("To Date", `${year}-12-31`);
  const policy = page.getByLabel("Allocate Based On Leave Policy", { exact: true }).first();
  if (await policy.isChecked()) await policy.uncheck();
  await page.waitForTimeout(800);
  await field("Leave Type").click();
  await field("Leave Type").fill("Casual");
  await page.getByRole("option", { name: /Casual Leave/ }).first().click();
  await page.waitForTimeout(800);
  await field("New Leaves Allocated (In Days)").fill("2");
  await page.waitForTimeout(2500);
  const table = page.locator(".crema-datatable").first();
  await table.waitFor({ timeout: 30000 });
  const row = table.getByRole("row").filter({ hasText: emp });
  await row.waitFor({ timeout: 30000 });
  check(await row.isVisible(), "the employee is listed in the DataTable");
  const width = await table.evaluate((el) => [el.getBoundingClientRect().width, el.closest("section")?.getBoundingClientRect().width ?? 0]);
  check(width[0] > width[1] * 0.8, `the table spans its section (${Math.round(width[0])} of ${Math.round(width[1])} px)`);
  await row.getByRole("checkbox").check();
  const picked = await page.evaluate(() => {
    const dt = window.cur_frm.employees_datatable;
    return dt.rowmanager.checkMap.flatMap((c, i) => (c ? [dt.datamanager.data[i].employee] : []));
  });
  check(picked.length === 1 && picked[0] === emp, `only the suite's employee is checked (${picked.join(", ")})`);
  await shot("hr_leave_control_panel");
  if (picked.length === 1 && picked[0] === emp) {
    await page.getByRole("button", { name: "Allocate Leave", exact: true }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Yes", exact: true }).click();
    await page.waitForTimeout(4000);
    for (let i = 0; i < 10 && !(await byEmp("Leave Allocation")).length; i++) await page.waitForTimeout(1500);
    const alloc = await byEmp("Leave Allocation");
    check(alloc.length === 1, `a leave allocation for the employee (${alloc.length})`);
  }
  check(!failed.length, `no failed handlers${failed.length ? ` (${failed.join(" | ")})` : ""}`);

  step("Employee Attendance Tool: the MultiCheck of unmarked employees, Mark Attendance");
  failed.length = 0;
  await page.goto(`${BASE}/desk/employee-attendance-tool`, { waitUntil: "domcontentloaded" });
  await field("Company").waitFor({ timeout: 90000 });
  await page.waitForTimeout(2000);
  // the section heading is also named "Get Employees"; the Button field comes after it
  await page.getByRole("button", { name: "Get Employees", exact: true }).last().click();
  const box = page.getByRole("checkbox", { name: new RegExp(`${emp} :`) });
  await box.waitFor({ timeout: 30000 });
  check(await page.getByRole("button", { name: "Select All" }).first().isVisible(), "MultiCheck with Select All");
  await box.check();
  await field("Status").selectOption("Present");
  await page.waitForTimeout(800);
  const marked = await page.evaluate(() => window.cur_frm.get_field("unmarked_employees_multicheck").get_checked_options());
  check(marked.length === 1 && marked[0] === emp, `get_checked_options() is the suite's employee (${marked.join(", ")})`);
  await shot("hr_attendance_tool");
  if (marked.length === 1 && marked[0] === emp) {
    await page.getByRole("button", { name: "Mark Attendance", exact: true }).click();
    for (let i = 0; i < 10 && !(await byEmp("Attendance")).length; i++) await page.waitForTimeout(1500);
    const att = await byEmp("Attendance");
    check(att.length === 1, `attendance marked for the employee (${att.length})`);
  }
  check(!failed.length, `no failed handlers${failed.length ? ` (${failed.join(" | ")})` : ""}`);

  step("Shift Assignment Tool: its script finds the section heading");
  failed.length = 0;
  await page.goto(`${BASE}/desk/shift-assignment-tool`, { waitUntil: "domcontentloaded" });
  await page.locator('[data-fieldname="select_rows_section"] .section-head').waitFor({ timeout: 90000 });
  await page.waitForTimeout(2500);
  check(!failed.length, `no failed handlers${failed.length ? ` (${failed.join(" | ")})` : ""}`);
} catch (e) {
  check(false, `suite stopped: ${String(e.message).split("\n")[0]}`);
  await shot("hr_tools_error");
} finally {
  await cleanup();
}
await t.finish();
