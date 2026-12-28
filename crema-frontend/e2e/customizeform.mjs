// Customize Form (customize_form.js) in Crema: /desk/customize-form?doc_type=ToDo loads ToDo, the script's own
// "Update" replaces Save, its Actions menu appears, ⌘S runs Update instead of saving the Single, a label change is
// stored as a Property Setter, and standard fields can't be deleted. The Property Setter is removed at the end.
//   BASE=http://localhost:3001 NEW_LAYOUT=0|1 node e2e/customizeform.mjs
import { start, BASE } from "./lib.mjs";

const t = await start();
const { page, check, step, api } = t;
const q = (v) => encodeURIComponent(JSON.stringify(v));
const setters = async () => (await api(`api/resource/Property Setter?filters=${q([["doc_type", "=", "ToDo"], ["field_name", "=", "description"], ["property", "=", "label"]])}&fields=${q(["name", "value"])}`))?.data ?? [];
const existing = new Set((await setters()).map((s) => s.name));

try {
  step("open Customize Form for ToDo from the URL");
  const savedocs = [];
  page.on("request", (r) => r.url().includes("savedocs") && savedocs.push(r.url()));
  await page.goto(`${BASE}/desk/customize-form?doc_type=ToDo`, { waitUntil: "domcontentloaded" });
  const update = page.getByRole("button", { name: "Update", exact: true });
  check(await update.first().waitFor({ timeout: 90000 }).then(() => true, () => false), "the script's Update button is the main action");
  check(!(await page.getByRole("button", { name: "Save", exact: true }).isVisible().catch(() => false)), "no Save button (disable_save)");
  check(await page.getByText("ToDo", { exact: true }).first().isVisible().catch(() => false), "ToDo is loaded");

  step("Actions menu from the script's refresh");
  await page.getByRole("button", { name: /^Actions/ }).first().click().catch(() => {});
  check(await page.getByRole("menuitem", { name: "Reset All Customizations" }).isVisible().catch(() => false), "Reset All Customizations offered");
  await page.keyboard.press("Escape");

  step("⌘S runs Update, not a save of the Single");
  await page.keyboard.press(process.platform === "darwin" ? "Meta+s" : "Control+s");
  await page.waitForTimeout(2500);
  check(savedocs.length === 0, `no savedocs posted (${savedocs.length})`);

  step("a label change is saved as a Property Setter");
  const label = `Crema e2e ${Date.now().toString(36)}`;
  const field = page.locator("[data-builder-field='description'], [data-fieldname='description']").first();
  if (await field.isVisible().catch(() => false)) {
    await field.click();
    const input = page.getByLabel("Label", { exact: true }).first();
    await input.fill(label);
    await update.first().click();
    await page.waitForTimeout(4000);
    const now = await setters();
    check(now.some((s) => s.value === label), `Property Setter label = "${label}"`);
    step("the server's refusal is shown (Desk's msgprint), not swallowed");
    await field.click();
    const reqd = page.getByRole("checkbox", { name: /^Mandatory/ }).first();
    if (await reqd.isChecked().catch(() => false)) {
      await reqd.uncheck();
      await update.first().click();
      const said = page.getByText(/Not allowed to disable Mandatory for standard fields/);
      check(await said.first().waitFor({ timeout: 20000 }).then(() => true, () => false), "“Not allowed to disable Mandatory for standard fields” is shown");
      await page.waitForTimeout(1500);
    } else check(false, "Description is mandatory in ToDo (the field this step needs)");
    step("standard fields can't be deleted");
    await field.click();
    check(await page.getByRole("button", { name: "Delete field" }).isDisabled().catch(() => false), "Delete is disabled for a standard field");
  } else check(false, "the Description field is on the builder canvas");
} finally {
  for (const s of await setters()) if (!existing.has(s.name)) await api(`api/method/frappe.client.delete`, { data: { doctype: "Property Setter", name: s.name } }).catch(() => {});
  await api(`api/method/frappe.client.clear_cache`, { data: {} }).catch(() => {});
  await t.finish();
}
