/** What a query report shows of its filters and chart before the user asks for more (design critique F16). */
import { isEmpty, type FilterValues, type ReportFilter, type RunResult } from "./queryReportTypes";

/** the labels with a non-zero value in some dataset: a chart with one such point is a single bar or a full ring */
export function chartPoints(chart: RunResult["chart"] | undefined): number {
  if (!chart) return 0;
  return (chart.labels ?? []).filter((_, i) => chart.datasets?.some((d) => Number(d.values?.[i] ?? 0) !== 0)).length;
}

/** how many filters a report shows before "More filters": Company, a date range, the main link fields */
const PRIMARY_FILTERS = 6;

/**
 * The filters shown before "More filters (n)": required ones, any with a value (a ticked checkbox, a set link),
 * and the first PRIMARY_FILTERS non-checkbox fields. The rest (mostly unticked options) wait behind the toggle,
 * in the report's own order, so the table isn't pushed below a wall of controls.
 */
export function splitFilters(visible: ReportFilter[], values: FilterValues): { primary: ReportFilter[]; more: ReportFilter[] } {
  let fields = 0;
  const primary: ReportFilter[] = [];
  const more: ReportFilter[] = [];
  for (const f of visible) {
    const isCheck = f.fieldtype === "Check";
    const set = isCheck ? !!Number(values[f.fieldname] ?? 0) : !isEmpty(values[f.fieldname]);
    const early = !isCheck && fields < PRIMARY_FILTERS;
    if (!isCheck) fields++;
    (f.reqd || set || early ? primary : more).push(f);
  }
  return { primary, more };
}

/** what a report option's first word says it does: shows more, or leaves something out */
const OPTION_GROUPS: Array<{ label: string; verbs: RegExp }> = [
  { label: "Show and include", verbs: /^(show|include|add|consider|group)\b/i },
  { label: "Leave out", verbs: /^(ignore|exclude|disable|hide|skip|without)\b/i },
];
const OTHER_OPTIONS = "Other options";

/**
 * A long run of checkboxes, grouped by what they do (critique F31), in the report's order within each group. Fewer
 * than MIN_GROUPED checkboxes stay one plain group.
 */
const MIN_GROUPED = 5;
export function groupOptions(checks: ReportFilter[], labelOf: (f: ReportFilter) => string): Array<{ label: string; filters: ReportFilter[] }> {
  if (checks.length < MIN_GROUPED) return checks.length ? [{ label: "", filters: checks }] : [];
  const groups = new Map<string, ReportFilter[]>();
  for (const f of checks) {
    const label = OPTION_GROUPS.find((g) => g.verbs.test(labelOf(f).trim()))?.label ?? OTHER_OPTIONS;
    groups.set(label, [...(groups.get(label) ?? []), f]);
  }
  return [...OPTION_GROUPS.map((g) => g.label), OTHER_OPTIONS].filter((l) => groups.has(l)).map((label) => ({ label, filters: groups.get(label)! }));
}
