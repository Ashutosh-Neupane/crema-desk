/**
 * Pure helpers for the app-supplied home (useProviderHome): links, ordering, the headline and the create list.
 * Rules follow the Desk home they mirror: most-used first, waiting work before the rest.
 */
import { docUrl, doctypeUrl, reportUrl } from "@/lib/navigation/deskUrl";
import type { Cue, HomeData, KpiGroup, RecentRow } from "./useProviderHome";

/** documents worth a Create button when the site configured none (common business documents) */
const QUICK_CREATE = ["Sales Invoice", "Sales Order", "Quotation", "Customer", "Item", "Purchase Order", "Payment Entry", "Lead", "Purchase Invoice", "Supplier", "Journal Entry", "Stock Entry", "Delivery Note", "Purchase Receipt", "Material Request", "Work Order", "BOM", "Project", "Task", "Timesheet", "Issue", "Opportunity", "Asset", "Quality Inspection", "ToDo", "Event", "Note"];
/** documents the system makes, never created by hand */
const MADE_BY_SYSTEM = new Set(["Serial and Batch Bundle", "Stock Ledger Entry", "GL Entry", "Repost Item Valuation", "Bin"]);
/** a DocType joins Create once the user worked with it this much (an edit counts 3, an open 2, a list visit 1) */
const FREQUENT_MIN = 6;
const CREATE_MAX = 8;

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function recentHref(r: RecentRow): string | null {
  if (r.type === "Form" && r.doctype && r.name) return docUrl(r.doctype, r.name);
  if (r.type === "List" && r.doctype) return doctypeUrl(r.doctype);
  if (r.type === "Report" && r.name) return reportUrl(r.name);
  return null;
}

export const cueHref = (c: Cue) => `${doctypeUrl(c.doctype)}${c.filters?.length ? `?filters=${encodeURIComponent(JSON.stringify(c.filters))}` : ""}`;

/**
 * Home amounts in one style: the currency's symbol (Rs, $, €), as the server's fmt_money gives a document's amount.
 * Totals are compact ("Rs 44.38L"); a single document's amount stays exact.
 */
const FORMATS = new Map<string, Intl.NumberFormat>();
function formatter(compact: boolean, currency?: string): Intl.NumberFormat {
  const key = `${compact}:${currency ?? ""}`;
  let f = FORMATS.get(key);
  if (!f) {
    const opts: Intl.NumberFormatOptions = compact ? { notation: "compact", maximumFractionDigits: 2 } : { maximumFractionDigits: 2, minimumFractionDigits: 2 };
    try {
      f = new Intl.NumberFormat("en-IN", currency ? { ...opts, style: "currency", currency, currencyDisplay: "narrowSymbol" } : opts);
    } catch {
      f = new Intl.NumberFormat("en-IN", opts); // not an ISO code: money() prefixes it as given
    }
    FORMATS.set(key, f);
  }
  return f;
}

export function money(v: number | undefined, currency?: string, compact = true): string {
  if (!v) return "";
  const f = formatter(compact, currency);
  const n = f.format(v);
  return currency && f.resolvedOptions().style !== "currency" ? `${currency} ${n}` : n;
}

/** the modules the user works in most first */
export function orderedGroups(data: HomeData): KpiGroup[] {
  const used = data.usage?.modules ?? {};
  return (data.kpis ?? []).map((g, i) => ({ g, i })).sort((a, b) => (used[b.g.module] ?? 0) - (used[a.g.module] ?? 0) || a.i - b.i).map((x) => x.g);
}

/** one sentence under the greeting: what waits today */
export function headline(data: HomeData): string {
  const parts: string[] = [];
  const approvals = data.approvals?.total ?? data.approvals?.items.length ?? 0;
  const tasks = data.assigned?.items ?? [];
  const overdue = tasks.filter((t) => t.date && t.date < today()).length;
  if (approvals) parts.push(`${approvals} waiting for your approval`);
  if (overdue) parts.push(overdue === 1 ? "1 overdue task" : `${overdue} overdue tasks`);
  else if (data.assigned?.total) parts.push(`${data.assigned.total} assigned to you`);
  if (data.approvals?.mine_total) parts.push(`${data.approvals.mine_total} of your documents to move on`);
  const urgent = (data.cues?.items ?? []).filter((c) => c.tone === "danger" || c.tone === "warning");
  for (const c of urgent.slice(0, Math.max(0, 2 - parts.length))) parts.push(`${c.label}: ${c.more ? `${c.count}+` : c.count}`);
  return parts.length ? parts.join(" · ") : "You're all caught up.";
}

/** what the user may create, most used first */
function creatable(doctypes: string[], canCreate: Set<string>, used: Record<string, number>): string[] {
  return [...new Set(doctypes)]
    .filter((dt) => dt && canCreate.has(dt) && !MADE_BY_SYSTEM.has(dt))
    .map((dt, i) => ({ dt, i, use: used[dt] ?? 0 }))
    .sort((a, b) => b.use - a.use || a.i - b.i)
    .map((x) => x.dt);
}

/** Create buttons: the selected module's documents first, then the general list (the site's choice, else common ones) */
export function createList(data: HomeData, group: KpiGroup | undefined, canCreate: Set<string>): { own: string[]; other: string[] } {
  const used = data.usage?.doctypes ?? {};
  const config = data.create_config ?? [];
  const general = config.length
    ? creatable(config.map((r) => r.doctype), canCreate, used)
    : creatable([...(data.custom ?? []).filter((c) => c.can_create).slice(0, 3).map((c) => c.doctype), ...QUICK_CREATE, ...Object.keys(used).filter((dt) => used[dt] >= FREQUENT_MIN)], canCreate, used);
  const configured = group ? config.filter((r) => r.module === group.module).map((r) => r.doctype) : [];
  const own = creatable(configured.length ? configured : (group?.doctypes ?? []), canCreate, used).slice(0, CREATE_MAX);
  const mine = new Set(own);
  return { own, other: general.filter((dt) => !mine.has(dt)).slice(0, CREATE_MAX) };
}
