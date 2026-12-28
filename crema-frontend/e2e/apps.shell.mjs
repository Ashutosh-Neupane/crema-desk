// Installed apps in Crema's shell and workspaces, on any site and any app set (run it against a site with CRM,
// Helpdesk, Learning … installed to see them; the suite takes the site from the server Crema runs against).
//   - App switcher (ui/sidebar/sidebar_header.js "switch-app"): lists the boot's app_data apps with their logos and
//     opens each one's landing route: a Desk app in Crema, an app with its own frontend (/crm, /lms) as a page load.
//   - Sidebar header: the app's own title from the boot, and a dock-less app's logo (get_header_logo).
//   - Breadcrumbs name a DocType by its name ("crm-lead" → "CRM Lead"), not a prettified slug.
//   - Workspace blocks (views/workspace/blocks/block.js): a chart / number card block names its row by label, and
//     header / paragraph blocks keep their links, with /app/… links opening in Crema.
// Makes a Dashboard Chart, a Number Card and a public Workspace, and deletes them afterwards.
//   BASE=http://localhost:3005 PW_CHANNEL=chrome OUT=/tmp/shots node e2e/apps.shell.mjs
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

const WS = "Crema Apps Blocks";
const CHART = "Crema Apps Chart";
const CARD = "Crema Apps Card";
let cardName = CARD;

async function cleanup() {
  await del("Workspace", WS);
  await del("Dashboard Chart", CHART);
  const cards = (await get(`resource/Number%20Card?filters=${enc(JSON.stringify([["label", "=", CARD]]))}`)).data ?? [];
  for (const c of cards) await del("Number Card", c.name);
}

const nav = await (await page.request.get(`${BASE}/api/navigation`)).json();
const apps = nav.apps ?? [];

step("app switcher lists the site's apps");
const listed = apps.filter((a) => a.on_apps_screen);
check(listed.length > 0, `navigation lists the apps on the apps screen (${listed.map((a) => a.app_title).join(", ")})`);
check(listed.every((a) => a.app_route), "every listed app has a landing route");
await page.goto(`${BASE}/desk`, { waitUntil: "domcontentloaded" });
const switcher = page.getByRole("button", { name: "Switch app" });
await switcher.waitFor({ timeout: 60000 });
await switcher.click();
// the apps arrive with the navigation, which may still be loading when the menu opens
await page.locator(`[data-app="${listed[0]?.app_name}"]`).waitFor({ timeout: 30000 }).catch(() => {});
for (const a of listed) check(await page.locator(`[data-app="${a.app_name}"]`).isVisible(), `switcher shows ${a.app_title}`);
check(await page.getByText("All apps", { exact: true }).isVisible(), "switcher ends with All apps");
await shot("apps_switcher", false);

// a Desk app opens its first module in Crema
const deskApp = listed.find((a) => a.app_route.startsWith("/desk/") && a.app_route !== "/desk");
if (deskApp) {
  await page.locator(`[data-app="${deskApp.app_name}"]`).click();
  await page.waitForURL((u) => u.pathname === deskApp.app_route, { timeout: 60000 }).catch(() => {});
  check(new URL(page.url()).pathname === deskApp.app_route, `${deskApp.app_title} opens ${deskApp.app_route} in Crema`);
  await page.getByRole("button", { name: "Switch app" }).getByText(deskApp.app_title).waitFor({ timeout: 30000 }).catch(() => {});
  check(await page.getByRole("button", { name: "Switch app" }).getByText(deskApp.app_title).isVisible(), `trigger names ${deskApp.app_title}`);
}

// an app with its own frontend (CRM, Helpdesk, Learning …) is a page load to that frontend, not a Crema route
const portalApp = listed.find((a) => a.app_route.startsWith("/") && !/^\/(desk|app)(\/|$)/.test(a.app_route));
if (portalApp) {
  await page.getByRole("button", { name: "Switch app" }).click();
  await Promise.all([
    page.waitForURL((u) => u.pathname.startsWith(portalApp.app_route), { timeout: 60000 }).catch(() => {}),
    page.locator(`[data-app="${portalApp.app_name}"]`).click(),
  ]);
  check(new URL(page.url()).pathname.startsWith(portalApp.app_route), `${portalApp.app_title} opens its own frontend at ${portalApp.app_route}`);
} else console.log("  (no app with its own frontend on this site; skipped)");

step("sidebar header names a module's app by its title");
// prefer a dock-less app's module (Helpdesk, Learning), whose header also takes the app's logo
const appSections = nav.sections.filter((s) => s.id.startsWith("module:") && s.app && !["frappe", "erpnext"].includes(s.app) && s.href);
const appSection = appSections.find((s) => apps.some((a) => a.app_name === s.app && !a.docked && a.logo)) ?? appSections[0];
if (appSection) {
  const app = apps.find((a) => a.app_name === appSection.app);
  await page.goto(`${BASE}${appSection.href}`, { waitUntil: "domcontentloaded" });
  const header = page.locator("aside, nav").getByText(app?.app_title ?? "", { exact: true }).first();
  await header.waitFor({ timeout: 60000 }).catch(() => {});
  check(app && (await header.isVisible()), `${appSection.label} shows its app as "${app?.app_title}", not "${appSection.app}"`);
  if (app && !app.docked && app.logo) {
    check(await page.locator(`img[src="${app.logo}"]`).first().isVisible(), `dock-less ${app.app_title} shows its logo in the sidebar header`);
  }
} else console.log("  (only Framework / ERPNext modules on this site; skipped)");

step("a DocType no sidebar lists opens in its canonical shell (sidebar.js canonical_shell_for)");
{
  const linked = new Set();
  const walk = (items) => items.forEach((i) => (i.type === "link" ? linked.add(i.href) : walk(i.items ?? [])));
  nav.sections.forEach((s) => walk(s.items));
  const shells = new Map(nav.sections.filter((s) => s.id.startsWith("module:")).map((s) => [s.id.slice(7), s]));
  const entries = Object.entries(nav.canonical ?? {}).filter(([path, shell]) => /^\/desk\/[^/]+$/.test(path) && !linked.has(path) && shells.has(shell) && shells.get(shell).app !== "frappe");
  const pick = entries.find(([path]) => path === "/desk/hd-ticket") ?? entries[0];
  if (pick) {
    const [path, shell] = pick;
    await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
    const label = shells.get(shell).label;
    const head = page.locator("aside, nav").getByText(label, { exact: true }).first();
    await head.waitFor({ timeout: 60000 }).catch(() => {});
    check(await head.isVisible(), `${path} shows the ${label} sidebar`);
  } else console.log("  (every doctype is listed in a sidebar; skipped)");
}

step("breadcrumbs name the DocType");
// a doctype whose name a slug cannot spell back (capitals, as in CRM Lead / HD Ticket / BOM / ToDo)
let dt = "ToDo";
for (const d of ["CRM Lead", "HD Ticket", "LMS Course", "BOM"]) {
  if ((await get(`resource/DocType/${enc(d)}`)).data) {
    dt = d;
    break;
  }
}
await page.goto(`${BASE}/desk/${slug(dt)}`, { waitUntil: "domcontentloaded" });
const crumbs = page.locator("nav").filter({ has: page.getByLabel("Home") }).first();
await crumbs.getByText(dt, { exact: true }).waitFor({ timeout: 60000 }).catch(() => {});
check(await crumbs.getByText(dt, { exact: true }).isVisible(), `breadcrumb reads "${dt}"`);

await cleanup();
try {
  step("workspace blocks: relabelled chart and number card, linked text");
  await insert({
    doctype: "Dashboard Chart", chart_name: CHART, chart_type: "Count", document_type: "ToDo", based_on: "creation",
    timespan: "Last Year", time_interval: "Monthly", timeseries: 1, type: "Line", is_public: 1, module: "Custom", filters_json: "[]",
  });
  cardName = (await insert({ doctype: "Number Card", label: CARD, type: "Document Type", document_type: "ToDo", function: "Count", is_public: 1, module: "Custom", filters_json: "[]" })).name;
  await insert({
    doctype: "Workspace", label: WS, title: WS, module: "Custom", public: 1, type: "Workspace",
    content: JSON.stringify([
      { id: "cah0000001", type: "header", data: { text: `<span class="h4"><a href="/app/todo">Open the ToDo list</a></span>`, col: 12 } },
      { id: "cap0000001", type: "paragraph", data: { text: `<a href="/lms" rel="noopener noreferrer">Visit the portal</a> <img src=x onerror="window.__wsLeak=1">`, col: 6 } },
      { id: "cac0000001", type: "chart", data: { chart_name: "Open work", col: 6 } },
      { id: "can0000001", type: "number_card", data: { number_card_name: "All to-dos", col: 4 } },
      { id: "cax0000001", type: "chart", data: { chart_name: "No such row", col: 6 } },
      { id: "cas0000001", type: "shortcut", data: { shortcut_name: "Old prefix", col: 3 } },
    ]),
    shortcuts: [{ type: "URL", url: "/app/todo", label: "Old prefix" }],
    charts: [{ chart_name: CHART, label: "Open work" }],
    number_cards: [{ number_card_name: cardName, label: "All to-dos" }],
  });

  const chartReq = page.waitForResponse((r) => r.url().includes("/api/desk/chart"), { timeout: 90000 }).catch(() => null);
  await page.goto(`${BASE}/desk/${slug(WS)}`, { waitUntil: "domcontentloaded" });
  await page.getByText("Open the ToDo list").waitFor({ timeout: 90000 });
  const chartRes = await chartReq;
  check(chartRes && chartRes.ok() && decodeURIComponent(chartRes.url().replace(/\+/g, " ")).includes(CHART), "chart block loads the Dashboard Chart its row names");
  check(await page.getByText("Open work", { exact: true }).isVisible(), "chart shows its workspace label");
  await page.getByText("All to-dos", { exact: true }).waitFor({ timeout: 30000 }).catch(() => {});
  check(await page.getByText("All to-dos", { exact: true }).isVisible(), "number card block found by its label");
  check((await page.getByText(/not found/i).count()) === 0, "no block reports a missing chart or card");
  check((await page.getByText("No such row").count()) === 0, "a block with no matching row renders nothing (as in Desk)");
  check((await page.getByRole("link", { name: "Visit the portal" }).getAttribute("href")) === "/lms", "paragraph keeps its link");
  check(!(await page.evaluate(() => window.__wsLeak)), "paragraph markup is sanitised");
  check((await page.getByRole("link", { name: /Old prefix/ }).getAttribute("href")) === "/desk/todo", "a URL shortcut to /app/… points at /desk/…");
  await shot("apps_ws_blocks");
  await page.getByRole("link", { name: "Open the ToDo list" }).click();
  await page.waitForURL((u) => u.pathname === "/desk/todo", { timeout: 60000 }).catch(() => {});
  check(new URL(page.url()).pathname === "/desk/todo", "an /app/… link opens the Desk route in Crema");
} finally {
  await cleanup();
}
check(!(await get(`resource/Workspace/${enc(WS)}`)).data, "cleaned up");
await t.finish();
