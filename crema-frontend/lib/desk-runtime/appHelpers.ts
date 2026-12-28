/**
 * Shared JS that apps put in their Desk bundle and that report scripts expect to find on `erpnext.*`.
 * Desk loads the whole app bundle (app_include_js); Crema can't run those bundles (they reach into Desk's DOM and
 * its build), so it loads the app's own plain source files that report scripts depend on, unchanged, from the
 * site's /assets, and runs them in the report's runtime before the report script — e.g. Balance Sheet is
 * `$.extend({}, erpnext.financial_statements)`.
 *
 * ERPNext (erpnext/public/js, imported by erpnext.bundle.js):
 *   utils.js                       erpnext.utils.get_link_options / add_dimensions / …, get_presentation_currency_list
 *   financial_statements.js        filters, formatter, tree settings, onload of Balance Sheet, P&L, Cash Flow, …
 *   sales_trends_filters.js, purchase_trends_filters.js, subcontracting_inward_report_filters.js
 *
 * Other apps (appBundleHelpers): the files their `<app>.bundle.js` imports, read from that bundle's source the way
 * Desk's build reads it — `import "./utils"` is utils/index.js, and an `.html` import becomes
 * `frappe.templates[name]` (frappe's esbuild html plugin). HRMS keeps `hrms.get_current_employee`,
 * `hrms.leave_utils` and its report filter sets there. They load only when a script names the app's namespace
 * (`hrms.`); app/api/desk/app-bundle resolves the imports.
 */
export interface HelperScript {
  label: string;
  code: string;
}

const HELPERS: Array<{ app: string; uses: RegExp; files: string[] }> = [
  {
    app: "erpnext",
    uses: /\berpnext\./,
    files: ["utils.js", "financial_statements.js", "sales_trends_filters.js", "purchase_trends_filters.js", "subcontracting_inward_report_filters.js"],
  },
];

const cache = new Map<string, Promise<string>>();

/** the file's source, or "" when the site doesn't have it (app not installed) */
function fetchAsset(path: string): Promise<string> {
  let p = cache.get(path);
  if (!p) {
    p = fetch(path, { credentials: "include" })
      .then((r) => (r.ok && !(r.headers.get("content-type") ?? "").includes("text/html") ? r.text() : ""))
      .catch(() => "");
    cache.set(path, p);
  }
  return p;
}

/** apps whose Desk bundle Crema doesn't run: Desk itself, and ERPNext (its files are picked above, and the form
 * controllers it defines are Crema's own, lib/form/compat.ts) */
const NATIVE_BUNDLES = new Set(["frappe", "erpnext"]);
const bundleCache = new Map<string, Promise<HelperScript[]>>();

/** the scripts and templates an app's bundle imports (resolved by app/api/desk/app-bundle) */
function appBundle(app: string): Promise<HelperScript[]> {
  let p = bundleCache.get(app);
  if (!p) {
    p = fetch(`/api/desk/app-bundle?app=${encodeURIComponent(app)}`, { credentials: "include" })
      .then((r) => (r.ok ? (r.json() as Promise<HelperScript[]>) : []))
      .catch(() => []);
    bundleCache.set(app, p);
  }
  return p;
}

/** the helper scripts of the apps a script names (hrms.…), from each app's `<app>.bundle.js` imports, in order */
export async function appBundleHelpers(script: string, installedApps: string[]): Promise<HelperScript[]> {
  return (await Promise.all(appsNamedBy(script, installedApps).map(appBundle))).flat();
}

/** the installed apps (with a bundle Crema runs) whose namespace the script uses: `hrms.` */
export function appsNamedBy(script: string, installedApps: string[]): string[] {
  return installedApps.filter((a) => !NATIVE_BUNDLES.has(a) && /^[a-z][a-z0-9_]*$/.test(a) && new RegExp(`\\b${a}\\.`).test(script));
}

/** the helper scripts a report script needs, in load order */
export async function reportHelpers(script: string, installedApps?: string[]): Promise<HelperScript[]> {
  const wanted = HELPERS.filter((h) => h.uses.test(script) && (!installedApps || installedApps.includes(h.app)));
  const out: HelperScript[] = [];
  for (const h of wanted) {
    const codes = await Promise.all(h.files.map((f) => fetchAsset(`/assets/${h.app}/js/${f}`)));
    h.files.forEach((f, i) => codes[i] && out.push({ label: `${h.app}/${f}`, code: codes[i] }));
  }
  if (installedApps) out.push(...(await appBundleHelpers(script, installedApps)));
  return out;
}

/** the installed apps, from frappe.boot.versions (undefined when the boot doesn't say) */
export const installedAppsOf = (boot: Record<string, unknown> | undefined): string[] | undefined => {
  const v = boot?.versions;
  return v && typeof v === "object" ? Object.keys(v) : undefined;
};
