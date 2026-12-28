// Form behaviour installed apps rely on, checked on any site; the app checks run when the app is installed.
//   - frm.add_web_link / frm.sidebar.add_user_action (form.js, form/sidebar/form_sidebar.js): sidebar links such as
//     Learning's "See on Website" and CRM's "Open in Portal"; a published website generator links to its page.
//   - App form scripts: CRM's "Enrich from Website" (doctype_js hook), Learning's course web link.
// Makes a Client Script on ToDo, a ToDo, a published Web Page and (with CRM) a CRM Lead, and deletes them afterwards.
//   BASE=http://localhost:3005 PW_CHANNEL=chrome OUT=/tmp/shots node e2e/apps.forms.mjs
import { start, BASE, slug } from "./lib.mjs";

const t = await start();
const { page, check, step, shot } = t;
const enc = encodeURIComponent;
const API = `${BASE}/api/frappe/api`;
const get = async (path) => (await (await page.request.get(`${API}/${path}`)).json());
const insert = async (doc) => {
  const r = await (await page.request.post(`${API}/resource/${enc(doc.doctype)}`, { data: doc })).json();
  if (!r.data) throw new Error(`insert ${doc.doctype} failed: ${JSON.stringify(r).slice(0, 300)}`);
  return r.data;
};
const del = (doctype, name) => page.request.delete(`${API}/resource/${enc(doctype)}/${enc(name)}`);
const exists = async (doctype) => !!(await get(`resource/DocType/${enc(doctype)}`)).data;
const sidebar = () => page.getByRole("complementary", { name: "Document sidebar" });
const sideLink = (name) => sidebar().getByRole("link", { name });

const SCRIPT = "Crema Apps Web Link";
const ROUTE = "crema-apps-web-page";
const made = [];

async function cleanup() {
  await del("Client Script", SCRIPT);
  for (const [dt, name] of made.reverse()) await del(dt, name);
  const pages = (await get(`resource/Web%20Page?filters=${enc(JSON.stringify([["route", "=", ROUTE]]))}`)).data ?? [];
  for (const p of pages) await del("Web Page", p.name);
}

await cleanup();
try {
  step("frm.add_web_link and frm.sidebar.add_user_action (Client Script on ToDo)");
  await insert({
    doctype: "Client Script", name: SCRIPT, dt: "ToDo", view: "Form", enabled: 1,
    script: `frappe.ui.form.on("ToDo", { refresh(frm) {
      if (frm.is_new()) return;
      frm.add_web_link("/crema-apps/" + frm.doc.name, "Crema web link");
      frm.sidebar.add_user_action("Crema user action").attr("href", "/desk/todo").attr("target", "_blank");
    } });`,
  });
  const todo = await insert({ doctype: "ToDo", description: "Crema apps web link" });
  made.push(["ToDo", todo.name]);
  await page.goto(`${BASE}/desk/todo/${enc(todo.name)}`, { waitUntil: "domcontentloaded" });
  await sideLink("Crema web link").waitFor({ timeout: 90000 }).catch(() => {});
  check((await sideLink("Crema web link").getAttribute("href").catch(() => null)) === `/crema-apps/${todo.name}`, "add_web_link adds a sidebar link to its path");
  check((await sideLink("Crema web link").getAttribute("target").catch(() => null)) === "_blank", "the web link opens in a new tab");
  check((await sideLink("Crema user action").getAttribute("href").catch(() => null)) === "/desk/todo", "add_user_action(...).attr('href') sets the row's link");
  check((await sideLink("Crema web link").count()) === 1, "a refresh does not add the row twice");
  await shot("apps_forms_weblink");
  // datetimes are in the site's time zone, which need not be this browser's (utils/pretty_date.js prettyDate)
  const created = await sidebar().getByText(/^Created by/).innerText().catch(() => "");
  check(/· (now|\d+ m)$/.test(created.trim()), `a document made just now reads "now", in any time zone (${created.trim()})`);

  step("a published website generator links to its page (form.js show_web_link)");
  const wp = await insert({ doctype: "Web Page", title: "Crema apps page", route: ROUTE, published: 1, content_type: "Rich Text", main_section: "<p>Crema</p>" });
  await page.goto(`${BASE}/desk/web-page/${enc(wp.name)}`, { waitUntil: "domcontentloaded" });
  await sideLink("See on Website").waitFor({ timeout: 90000 }).catch(() => {});
  check((await sideLink("See on Website").getAttribute("href").catch(() => null)) === `/${ROUTE}`, `Web Page shows "See on Website" → /${ROUTE}`);

  if (await exists("LMS Course")) {
    step("Learning: a course links to its page on the portal (lms_course.js)");
    const course = (await get("resource/LMS%20Course?limit_page_length=1")).data?.[0];
    if (course) {
      await page.goto(`${BASE}/desk/${slug("LMS Course")}/${enc(course.name)}`, { waitUntil: "domcontentloaded" });
      await sideLink("See on Website").waitFor({ timeout: 90000 }).catch(() => {});
      const href = await sideLink("See on Website").getAttribute("href").catch(() => null);
      check(href === `/lms/courses/${course.name}`, `LMS Course "See on Website" → ${href}`);
    } else console.log("  (no LMS Course; skipped)");
  }

  if (await exists("CRM Lead")) {
    step("CRM: the doctype_js button on CRM Lead (domain_enrichment.js)");
    const lead = await insert({ doctype: "CRM Lead", first_name: "Crema", last_name: "Apps Lead" });
    made.push(["CRM Lead", lead.name]);
    await page.goto(`${BASE}/desk/${slug("CRM Lead")}/${enc(lead.name)}`, { waitUntil: "domcontentloaded" });
    const enrich = page.getByRole("button", { name: "Enrich from Website" });
    await enrich.waitFor({ timeout: 90000 }).catch(() => {});
    check(await enrich.isVisible(), "CRM Lead shows Enrich from Website");
    await enrich.click();
    // frappe.msgprint is an alert dialog (components/desk/DialogHost)
    const dlg = page.locator("body");
    await dlg.getByText("Set a Website on this record before enriching.").waitFor({ timeout: 30000 }).catch(() => {});
    await shot("apps_forms_enrich");
    check(await dlg.getByText("Set a Website on this record before enriching.").isVisible(), "without a website it explains why (frappe.msgprint)");
    await page.keyboard.press("Escape");
  }
} finally {
  await cleanup();
}
check(!(await get(`resource/Client%20Script/${enc(SCRIPT)}`)).data, "cleaned up");
await t.finish();
