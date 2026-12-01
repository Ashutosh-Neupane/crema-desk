/**
 * Route History like Desk's (frappe/public/js/frappe/router_history.js): each useful screen the user opens is
 * queued as a Desk route string ("List/Sales Order/List", "query-report/Stock Balance") and sent in batches to
 * `route_history.deferred_insert`, so Desk's "frequently visited" and the Crema app's home learning see work done in
 * Crema too. Forms are skipped, as in Desk (routes_to_skip), and so is a bare list route without its view.
 */
import { frappeMethod } from "@/lib/frappe/client";

const VIEW_NAMES: Record<string, string> = { report: "Report", calendar: "Calendar", gantt: "Gantt", kanban: "Kanban", image: "Image", dashboard: "Dashboard" };

const decode = (s: string) => {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
};

/**
 * Crema's internal route segments (below /desk: `doctype/<DocType>/view/report`, `query-report/<name>`,
 * `workspace/<name>`) → the Desk route string Desk would store, or null when Desk wouldn't store one.
 */
export function deskRouteString(segments: string[]): string | null {
  const [kind, a, b, c, d] = segments.map(decode);
  if (!a) return null;
  if (kind === "doctype") {
    if (!b) return `List/${a}/List`;
    if (b !== "view" || !c) return null; // a form, a new form or the builder
    if (c === "tree") return `Tree/${a}`;
    const view = VIEW_NAMES[c];
    if (!view) return null;
    return d ? `List/${a}/${view}/${d}` : `List/${a}/${view}`;
  }
  if (kind === "query-report") return `query-report/${a}`;
  if (kind === "workspace") return `Workspaces/${a}`;
  if (kind === "dashboard") return `dashboard-view/${a}`;
  // a Desk Page ("point-of-sale") has no route[1], which Desk doesn't store; a page with an argument it does
  if (kind === "page") return b ? [a, b, c, d].filter(Boolean).join("/") : null;
  return null;
}

let queue: Array<{ route: string }> = [];
let timer: ReturnType<typeof setTimeout> | undefined;

function flush() {
  clearTimeout(timer);
  timer = undefined;
  if (!queue.length) return;
  const routes = queue;
  queue = [];
  // the time is set on insert (the server's clock, in the site's time zone)
  void frappeMethod("frappe.desk.doctype.route_history.route_history.deferred_insert", { routes }).catch(() => {
    queue = routes.concat(queue);
  });
}

/** queue a route; sent 10 s after the last one (Desk's debounce), or when the tab is hidden */
export function recordRoute(route: string | null) {
  if (!route) return;
  if (queue.at(-1)?.route === route) return;
  queue.push({ route });
  clearTimeout(timer);
  timer = setTimeout(flush, 10_000);
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flush();
  });
}
