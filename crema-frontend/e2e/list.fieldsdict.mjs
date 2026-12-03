// A listview_settings hook that fills a standard filter's options (Module Def's module_def_list.js sets App Name's
// options from get_installed_apps through list_view.page.fields_dict.app_name): the options show and filter the list.
//   BASE=http://localhost:3001 node e2e/list.fieldsdict.mjs
import { start } from "./lib.mjs";

const { page, check, finish } = await start("list-fieldsdict");
await page.goto(process.env.BASE + "/desk/module-def");
const app = page.getByLabel("App Name");
await page.waitForFunction(() => document.querySelectorAll('select[aria-label="App Name"] option').length > 2, null, { timeout: 15000 });
const opts = await app.locator("option").allTextContents();
check(opts.includes("frappe") && opts.includes("crema"), `App Name lists the installed apps (${opts.slice(1).join(", ")})`);
check(!(await page.getByText("reading 'app_name'").count()), "the list's hook runs without an error");
await app.selectOption("crema");
await page.waitForURL(/app_name=crema/, { timeout: 10000 }).catch(() => {});
await page.waitForTimeout(1500);
const cells = await page.locator("main [role=row], main tr").allInnerTexts();
const body = cells.filter((t) => /crema|hrms|erpnext|frappe/.test(t) && !/App Name/.test(t));
check(body.length > 0 && body.every((t) => /\bcrema\b/.test(t)), `filtering by crema shows only crema modules (${body.length})`);
await finish();
