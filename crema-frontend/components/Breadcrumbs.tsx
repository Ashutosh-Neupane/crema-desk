"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Home } from "lucide-react";
import { useQuery } from "@tanstack/react-query";

/** slug → DocType / workspace name for this session (app/api/desk/route-names) */
function useRouteNames(): Record<string, string> {
  const { data } = useQuery<{ names: Record<string, string> } | null>({
    queryKey: ["desk-route-names"],
    queryFn: async () => {
      const r = await fetch("/api/desk/route-names");
      return r.ok ? r.json() : null;
    },
    staleTime: 5 * 60_000,
  });
  return data?.names ?? {};
}

const HREFS: Record<string, string> = { "/desk/query-report": "/desk/reports" };

const LABEL_OVERRIDES: Record<string, string> = {
  desk: "Desk",
  doctype: "DocTypes",
  forms: "New",
  reports: "Reports",
  "query-report": "Reports",
  calendar: "Calendar",
  tasks: "Tasks",
  settings: "Settings",
  list: "List",
  new: "New",
  edit: "Edit",
};

const DATA_ROUTES = new Set(["doctype", "print", "query-report", "workspace", "dashboard", "modules"]);
const ROUTE_WORDS = new Set(["new", "view", "edit", "builder", "report", "kanban", "tree", "calendar", "gantt", "image"]);

export default function Breadcrumbs() {
  const pathname = usePathname();
  const segments = pathname.split("/").filter(Boolean);
  const names = useRouteNames();

  const items = segments.map((segment, index) => {
    const href = "/" + segments.slice(0, index + 1).join("/");
    const isLast = index === segments.length - 1;
    let label = segment;
    try {
      label = decodeURIComponent(segment);
    } catch {
      /* keep raw */
    }
    // under data routes (/desk/doctype/<DocType>/<name>, /desk/print/…, /desk/query-report/<name>) the
    // segments are DocType and document names — show them verbatim; only route keywords are prettified
    // Desk URLs (/desk/sales-order/SAL-ORD-0001, /desk/selling/sales-order) mix slugs and names: a lowercase slug is
    // prettified ("sales-order" → "Sales Order"), anything else (a record name) is shown as it is
    const isSlug = index === 1 || /^[a-z][a-z0-9]*(-[a-z0-9]+)+$/.test(label) || ROUTE_WORDS.has(label);
    const isData = index >= 2 && ((DATA_ROUTES.has(segments[1]) && !ROUTE_WORDS.has(label)) || !isSlug);
    // a slug that names a DocType or workspace reads as that name, like Desk's breadcrumbs ("crm-lead" → "CRM Lead",
    // "bom" → "BOM"); other slugs are prettified
    const named = isSlug && !ROUTE_WORDS.has(label) && index <= 2 ? names[label] : undefined;
    const display = LABEL_OVERRIDES[label] || named || (isData ? label : label.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()));

    // /desk/query-report has no index of its own: the crumb opens the reports page
    return { href: HREFS[href] ?? href, label: display, isLast, skip: segment === "view" && index >= 2 };
  }).filter((i) => !i.skip); // "/view/" only joins a doctype and its view ("Event / Calendar"); /desk/event/view is no page

  if (items.length === 0) return null;

  return (
    <nav className="flex items-center gap-1 text-sm text-zinc-500 dark:text-zinc-400">
      <Link href="/desk" aria-label="Home" className="flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100">
        <Home className="h-4 w-4" aria-hidden="true" />
      </Link>
      {items.map((item) => (
        <span key={item.href} className="flex items-center gap-1">
          <ChevronRight className="h-4 w-4" />
          {item.isLast ? (
            <span className="font-medium text-zinc-900 dark:text-zinc-100">{item.label}</span>
          ) : (
            <Link href={item.href} className="hover:text-zinc-900 dark:hover:text-zinc-100">
              {item.label}
            </Link>
          )}
        </span>
      ))}
    </nav>
  );
}
