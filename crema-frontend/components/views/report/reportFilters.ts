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
