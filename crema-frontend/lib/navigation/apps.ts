/**
 * Installed apps for the app switcher and the sidebar header, read from the Desk boot's `app_data` the way Desk's
 * sidebar does (frappe/public/js/frappe/ui/sidebar/sidebar_header.js "switch-app", sidebar.js app_landing_route).
 * Works for any app: an app with its own frontend (CRM's `/crm`, Helpdesk's `/helpdesk`, Learning's `/lms`) opens
 * that, a Desk app opens its first docked module.
 */
import type { AppData } from "@/lib/frappe/deskBoot";
import { dashboardUrl, doctypeUrl, pageUrl, reportUrl } from "@/lib/navigation/deskUrl";
import type { InstalledApp } from "@/lib/frappe/types";
import type { NavLinkItem, NavSection } from "@/lib/navigation";

/** sidebar.js is_desk_route: `/app` is the desk's old prefix, which still redirects to `/desk` */
export function isDeskRoute(route: string): boolean {
  const [root] = route.replace(/^\//, "").split("/");
  return root === "desk" || root === "app";
}

/** `/app/…` → `/desk/…` (router.js), so a Desk route opens in Crema rather than in the legacy frame */
export const toDeskRoute = (route: string) => route.replace(/^\/app(\/|$)/, "/desk$1");

/**
 * sidebar.js app_landing_route: an app's own UI outside the desk when it has one, else the first docked module
 * that stays in the desk, else its app_route, else its first module.
 */
function landingRoute(app: AppData, sections: NavSection[]): string {
  if (app.app_route && !isDeskRoute(app.app_route)) return app.app_route;
  const moduleHref = (name: string) => sections.find((s) => s.id === `module:${name}`)?.href;
  for (const entry of app.dock ?? []) {
    if (entry.link_type !== "Sidebar") continue;
    const href = moduleHref(entry.link_to);
    if (href) return href;
  }
  if (app.app_route) return toDeskRoute(app.app_route);
  return sections.find((s) => s.app === app.app_name && s.href)?.href ?? "/desk";
}

const logoOf = (app: AppData) => {
  const logo = app.app_logo_url as unknown;
  return typeof logo === "string" ? logo : Array.isArray(logo) && typeof logo[0] === "string" ? logo[0] : "";
};

/** boot.app_data → the switcher's apps, in Desk's order (sequence_id) */
export function appsFromBoot(appData: AppData[], sections: NavSection[]): InstalledApp[] {
  return [...appData]
    .sort((a, b) => (Number(a.sequence_id ?? 100) || 100) - (Number(b.sequence_id ?? 100) || 100))
    .map((app) => ({
      app_name: app.app_name,
      app_title: app.app_title || app.app_name,
      app_version: "",
      app_route: landingRoute(app, sections),
      logo: logoOf(app),
      on_apps_screen: Boolean(app.on_apps_screen),
      docked: (app.dock ?? []).length > 0,
    }));
}

function isActive(pathname: string, href: string): boolean {
  const path = decodeURIComponent(pathname);
  const target = decodeURIComponent(href.split("?")[0]);
  return path === target || path.startsWith(target + "/");
}

export function sectionLinks(section: NavSection): NavLinkItem[] {
  return section.items.flatMap((i) => (i.type === "link" ? [i] : sectionLinks(i)));
}

/**
 * boot.canonical_shell ({ DocType: { "HD Ticket": "Helpdesk" }, Report: …, Page: …, Dashboard: … }, sidebar.py
 * build_canonical_shells) → { "<Crema path>": "<shell>" }: where an entity opens when no sidebar lists it.
 */
export function canonicalPaths(map: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  const kinds = (map ?? {}) as Record<string, Record<string, string> | undefined>;
  const urls: Record<string, (name: string) => string> = { DocType: (n) => doctypeUrl(n), Report: reportUrl, Page: pageUrl, Dashboard: dashboardUrl };
  for (const [kind, toUrl] of Object.entries(urls)) {
    for (const [name, shell] of Object.entries(kinds[kind] ?? {})) if (typeof shell === "string") out[toUrl(name)] = shell;
  }
  return out;
}

/**
 * The module the sidebar shows for a path: the one whose links best match it (longest href wins), else the entity's
 * canonical shell (ui/sidebar/sidebar.js shell_for_route → canonical_shell_for). HD Ticket is listed under "more not
 * shown" in no sidebar's links, yet Desk opens it in Helpdesk.
 */
export function moduleForPath(sections: NavSection[], pathname: string, canonical?: Record<string, string>): NavSection | undefined {
  let best: { s: NavSection; len: number } | undefined;
  for (const s of sections) {
    for (const l of [...sectionLinks(s), ...(s.href ? [{ href: s.href } as NavLinkItem] : [])]) {
      if (isActive(pathname, l.href) && (!best || l.href.length > best.len)) best = { s, len: l.href.length };
    }
  }
  if (best || !canonical) return best?.s;
  let shell: { name: string; len: number } | undefined;
  for (const [path, name] of Object.entries(canonical)) {
    if (isActive(pathname, path) && (!shell || path.length > shell.len)) shell = { name, len: path.length };
  }
  return shell ? sections.find((s) => s.id === `module:${shell.name}`) : undefined;
}

/**
 * The module the sidebar shows when the route names none (the desk home, a page no workspace links to): the first
 * business module (an app's), not a framework one like Build (critique F40).
 */
export function defaultModule(sections: NavSection[]): NavSection | undefined {
  const modules = sections.filter((s) => s.id.startsWith("module:"));
  return modules.find((m) => m.app && m.app !== "frappe" && (m.href || sectionLinks(m).length)) ?? modules[0];
}
