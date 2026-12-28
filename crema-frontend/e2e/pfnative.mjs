// Crema's Print Format Builder (GAPS § 2.19 B): "Edit Format" opens it; Delete removes a block and its emptied
// section in one go, with Undo / Redo; fields and blocks add from the left panel; the inspector edits them;
// columns change; edits autosave to the server draft (not printing) until Save & Apply; the preview is the
// server's own rendering of the draft; the sheet stays white in dark mode; Desk's builder stays one link away.
//   BASE=http://localhost:3001 OUT=/tmp/shots node e2e/pfnative.mjs
import { start, BASE } from "./lib.mjs";

const t = await start();
const { page, check, step, shot, api } = t;
page.setDefaultTimeout(60000);
const post = async (method, data) => (await (await page.request.post(`${BASE}/api/frappe/api/method/${method}`, { data })).json()).message;
const PF = "Crema Test Native";
const getPF = async () => (await api(`api/resource/Print Format/${encodeURIComponent(PF)}`)).data;

const layout = {
  sections: [
    { label: "", columns: [{ label: "", fields: [{ label: "Customer", fieldname: "customer", fieldtype: "Link", options: "Customer" }] }] },
    { label: "", columns: [{ label: "", fields: [{ label: "Note", fieldname: "custom_html_crema2", fieldtype: "HTML", html: "<p>Hello block</p>", custom: 1 }] }] },
  ],
  header: { columns: [{ label: "", fields: [] }] },
  footer: { columns: [{ label: "", fields: [] }] },
};
await post("frappe.client.delete", { doctype: "Print Format", name: PF }).catch(() => {});
await post("frappe.client.insert", {
  doc: { doctype: "Print Format", name: PF, doc_type: "Sales Order", standard: "No", print_format_builder_beta: 1, format_data: JSON.stringify(layout) },
});

const paper = page.getByRole("document", { name: "Print layout" });
const body = paper.locator('[data-pfb-section]:not([data-pfb-section="header"]):not([data-pfb-section="footer"])');
const status = page.getByRole("status").filter({ hasText: /Saved|Draft|Unsaved|Saving|Not saved/ });

step("Edit Format → Crema's builder");
await page.goto(`${BASE}/desk/print-format/${encodeURIComponent(PF)}`, { waitUntil: "domcontentloaded", timeout: 180000 });
await page.getByRole("button", { name: "Edit Format" }).click({ timeout: 90000 });
await page.waitForURL(/\/desk\/print-format-builder\/[^?]+$/, { timeout: 30000 });
await paper.waitFor({ timeout: 90000 });
check(await page.getByRole("heading", { name: new RegExp(`Print Format Builder · ${PF}`) }).isVisible(), "one header with the format name");
check(!(await page.locator("iframe").count()), "no Desk frame");
check((await body.count()) === 2, `two body sections (${await body.count()})`);
check((await paper.getByText("Hello block").isVisible()) && !(await paper.getByText("<p>").count()), "HTML block renders, no raw tags");
await shot("pfnative_open", false);

step("HTML block: the large editor inserts fields and patterns");
await page.getByRole("option", { name: "Field Note" }).click();
check(await page.getByText("Field · HTML").isVisible(), "inspector shows the selected HTML block");
await page.getByRole("button", { name: "Open editor" }).click();
const studio = page.getByRole("dialog", { name: "Custom HTML" });
await studio.waitFor({ timeout: 10000 });
const editorBox = await studio.getByRole("textbox", { name: "Custom HTML" }).boundingBox();
check(!!editorBox && editorBox.width > 600 && editorBox.height > 350, `editor is large (${Math.round(editorBox?.width ?? 0)}×${Math.round(editorBox?.height ?? 0)})`);
await studio.getByRole("textbox", { name: "Search fields" }).fill("grand total");
await studio.getByRole("button", { name: /^Grand Total/ }).first().click();
await studio.getByRole("button", { name: "If / else" }).click();
await studio.getByRole("button", { name: "Cancel" }).click();
check(!(await paper.getByText('get_formatted("grand_total")').count()), "Cancel leaves the block as it was");
await page.getByRole("button", { name: "Open editor" }).click();
await studio.getByRole("textbox", { name: "Search fields" }).fill("grand total");
await studio.getByRole("button", { name: /^Grand Total/ }).first().click();
await shot("pfnative_html_editor", false);
await studio.getByRole("button", { name: "Apply" }).click();
await paper.getByText('get_formatted("grand_total")').first().waitFor({ timeout: 5000 });
check(await paper.getByText("Hello block").isVisible(), "field inserted at the cursor, block kept");

step("Delete removes the block and its emptied section; Undo / Redo");
await page.getByRole("option", { name: "Field Note" }).click();
await page.keyboard.press("Delete");
await page.waitForTimeout(300);
check((await body.count()) === 1, "block and its section removed");
check(await page.getByText("Field and its empty section removed").isVisible(), "toast says what happened");
await page.keyboard.press("Control+z");
await page.waitForTimeout(300);
check((await body.count()) === 2 && (await paper.getByText("Hello block").isVisible()), "Ctrl+Z brings both back");
await page.keyboard.press("Control+Shift+z");
await page.waitForTimeout(300);
check((await body.count()) === 1 && !(await paper.getByText("Hello block").count()), "Ctrl+Shift+Z removes them again");

step("add a field and a text block");
await page.getByRole("option", { name: "Field Customer" }).click();
await page.getByRole("textbox", { name: "Search fields" }).fill("delivery date");
await page.getByRole("button", { name: /^Delivery Date/ }).first().click();
check(await page.getByRole("option", { name: "Field Delivery Date" }).isVisible(), "Delivery Date added after the selected field");
await page.getByRole("tab", { name: "blocks" }).click();
await page.getByRole("button", { name: /^Text Fixed text/ }).click();
await page.getByRole("textbox", { name: "Text", exact: true }).fill("Thank you for your order");
check(await paper.getByText("Thank you for your order").isVisible(), "text block shows the typed text");

step("columns");
await body.first().click({ position: { x: 6, y: 6 } });
await page.getByRole("button", { name: "2 columns" }).click();
check((await page.getByRole("button", { name: "2 columns" }).getAttribute("aria-pressed")) === "true", "section has 2 columns");

step("duplicate (⌘D) and remove the copy");
await page.getByRole("option", { name: "Field Delivery Date" }).click();
await page.keyboard.press("Control+d");
check((await page.getByRole("option", { name: "Field Delivery Date" }).count()) === 2, "Ctrl+D duplicates the field");
await page.keyboard.press("Delete");
check((await page.getByRole("option", { name: "Field Delivery Date" }).count()) === 1, "copy removed");

step("undo clears the selection, so Delete can't remove another field");
await page.getByRole("option", { name: "Field Delivery Date" }).click();
await page.keyboard.press("Control+d");
await page.waitForTimeout(200);
await page.keyboard.press("Control+z");
await page.waitForTimeout(300);
const blocks = page.getByRole("option", { name: /^(Field|Text|HTML|Block) / });
const kept = await blocks.count();
await page.keyboard.press("Delete");
await page.waitForTimeout(300);
check((await blocks.count()) === kept && (await paper.getByText("Thank you for your order").isVisible()), `Delete after Undo removes nothing (${kept} → ${await blocks.count()})`);

step("table block: choose its columns");
await page.getByRole("tab", { name: "fields" }).click();
await page.getByRole("textbox", { name: "Search fields" }).fill("items");
await page.getByRole("button", { name: /^Items\s*Table$/ }).first().click();
const itemsCard = page.getByRole("option", { name: "Field Items" });
await itemsCard.waitFor({ timeout: 15000 });
const colList = page.getByRole("list", { name: "Table columns" });
await colList.waitFor({ timeout: 15000 });
const firstCol = (await colList.locator("li span").first().innerText()).trim();
const nCols = await colList.locator("li").count();
check(nCols > 0 && (await itemsCard.getByRole("columnheader", { name: firstCol }).count()) === 1, `Items shows ${nCols} columns, first "${firstCol}"`);
await page.getByRole("button", { name: `Remove column ${firstCol}` }).click();
check((await itemsCard.getByRole("columnheader", { name: firstCol, exact: true }).count()) === 0, `"${firstCol}" column removed from the table`);
const addCol = page.getByRole("combobox", { name: "Add column" });
const addLabel = (await addCol.locator("option").nth(1).innerText()).trim();
await addCol.selectOption({ index: 1 });
check((await itemsCard.getByRole("columnheader", { name: addLabel, exact: true }).count()) === 1, `"${addLabel}" column added`);

step("page settings");
await page.keyboard.press("Escape");
await page.getByRole("spinbutton", { name: "Margin top" }).fill("20");
const pad = await paper.evaluate((el) => parseFloat(getComputedStyle(el).paddingTop));
check(Math.abs(pad - 75.6) < 1, `top margin 20mm on the sheet (${pad}px)`);

step("autosave → draft, not printing");
await page.waitForTimeout(2500);
check(/Draft saved/.test(await status.innerText()), `status: ${await status.innerText()}`);
let pf = await getPF();
check(String(pf.draft_data).includes("Thank you for your order"), "draft_data has the edit");
check(!String(pf.format_data).includes("Thank you") && String(pf.format_data).includes("Hello block"), "format_data (what prints) unchanged");

step("dark mode keeps the sheet white");
await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
await page.waitForTimeout(400);
check((await paper.evaluate((el) => getComputedStyle(el).backgroundColor)) === "rgb(255, 255, 255)", "paper is white");
await shot("pfnative_dark", false);
await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));

step("preview = the server's rendering of the draft");
await page.getByRole("tab", { name: "Preview" }).click();
const preview = page.frameLocator('iframe[title="Print preview"]');
const hasSO = !(await page.getByText(/No Sales Order to preview/).count());
if (hasSO) {
  await preview.getByText("Thank you for your order").waitFor({ timeout: 60000 });
  check(true, "preview shows the unsaved text block");
  await shot("pfnative_preview", false);
} else check(true, "no Sales Order on this site to preview with");

step("paper, letter head, PDF");
await page.getByRole("combobox", { name: "Paper" }).selectOption("A5");
check(await page.getByRole("combobox", { name: "Sample record" }).evaluate((el) => el.options.length > 0), "sample record picker has records");
await page.getByRole("combobox", { name: "Letter head" }).selectOption("No Letterhead");
await page.waitForTimeout(1500);
if (hasSO) {
  await preview.getByText("Thank you for your order").waitFor({ timeout: 60000 });
  check(true, "preview re-renders with A5 and no letter head");
}
// PDF=1 on a bench whose Chromium works: a builder PDF always goes through the server's Chromium, and where it can't
// start (e.g. no libnss3 in the container) the request holds a worker for minutes and stalls the rest of the suite
if (hasSO && process.env.PDF === "1") {
  const dl = page.waitForEvent("download", { timeout: 120000 }).catch(() => null);
  await page.getByRole("button", { name: "PDF" }).click();
  const chromiumDown = page.getByText(/PDF renderer \(Chromium\) isn't working/);
  const file = await Promise.race([dl, chromiumDown.waitFor({ timeout: 120000 }).then(() => "down").catch(() => null)]);
  if (file === "down") {
    // builder formats always print through the server's Chromium; on a bench without its libraries that fails
    check(true, "SKIP PDF: the server's Chromium can't start; the error says so");
    t.errors.splice(0, t.errors.length, ...t.errors.filter((e) => !/download_builder_preview_pdf/.test(e)));
  } else check(!!file && /\.pdf$/.test(file.suggestedFilename()), `PDF downloaded (${file?.suggestedFilename() ?? "none"})`);
} else check(await page.getByRole("button", { name: "PDF" }).isEnabled(), "PDF button ready (PDF=1 downloads it)");
await page.getByRole("tab", { name: "Edit" }).click();
const a5 = await paper.evaluate((el) => el.getBoundingClientRect().width);
check(Math.abs(a5 - 148 * 3.7795) < 3, `sheet is A5 wide (${Math.round(a5)}px)`);
await page.getByRole("combobox", { name: "Paper" }).selectOption("A4");
await page.getByRole("combobox", { name: "Letter head" }).selectOption("");

step("Save & Apply");
await page.getByRole("button", { name: "Save & Apply" }).click();
await page.getByText("Applied: prints use this layout now").waitFor({ timeout: 30000 });
pf = await getPF();
const fd = JSON.parse(pf.format_data || "{}");
const flat = JSON.stringify(fd);
check(flat.includes("Thank you for your order") && flat.includes("delivery_date") && !flat.includes("Hello block"), "format_data has the new layout");
check(fd.sections?.[0]?.columns?.length === 2, "two columns saved");
const items = fd.sections.flatMap((x) => x.columns).flatMap((c) => c.fields).find((f) => f.fieldname === "items");
check(!!items && !items.table_columns.some((c) => c.label === firstCol) && items.table_columns.some((c) => c.label === addLabel), "table columns saved");
check(Number(pf.margin_top) === 20, `margin_top saved (${pf.margin_top})`);
check(!pf.draft_data, "draft cleared");

step("reload keeps it; Desk builder one link away");
await page.reload({ waitUntil: "domcontentloaded" });
await paper.getByText("Thank you for your order").waitFor({ timeout: 90000 });
check(/^Saved/.test(await status.innerText()), "reopened as Saved");
await page.getByRole("link", { name: /Desk builder/ }).click();
// the bench may still be busy with the failed PDF (its Chromium start-up wait)
await page.waitForURL(/ui=desk/, { timeout: 180000 });
await page.locator("iframe").first().waitFor({ timeout: 60000 });
check(true, "?ui=desk frames Desk's builder");

step("cleanup");
await post("frappe.client.delete", { doctype: "Print Format", name: PF });
await t.finish();
