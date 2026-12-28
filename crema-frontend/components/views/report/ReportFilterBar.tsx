"use client";

import { useState } from "react";
import FilterControl from "./FilterControl";
import { groupOptions, splitFilters } from "./reportFilters";
import type { FilterValues, ReportFilter } from "./queryReportTypes";
import { plainLabel } from "@/lib/frappe/plainWords";

const labelOf = (f: ReportFilter) => plainLabel(String(f.label ?? f.fieldname));

/**
 * The report's filters: the main ones, then the rest behind "More filters (n)". Opened, the checkboxes are grouped
 * by what they do (Show and include / Leave out / Other options) in columns under the fields, instead of one long row.
 */
export function ReportFilterBar({ visible, values, onChange }: { visible: ReportFilter[]; values: FilterValues; onChange: (f: ReportFilter, v: unknown) => void }) {
  const [more, setMore] = useState(false);
  if (!visible.length) return null;
  const split = splitFilters(visible, values);
  const shown = more ? visible : split.primary;
  const fields = more ? shown.filter((f) => f.fieldtype !== "Check") : shown;
  const groups = more ? groupOptions(shown.filter((f) => f.fieldtype === "Check"), labelOf) : [];
  const control = (f: ReportFilter) => <FilterControl key={f.fieldname} f={f} value={values[f.fieldname]} values={values} onChange={(v) => onChange(f, v)} />;
  return (
    <div className="-mx-gutter border-b border-zinc-200 bg-zinc-50/60 px-gutter py-3 dark:border-zinc-800 dark:bg-zinc-900/40">
      <div className="flex flex-wrap items-end gap-3">
        {fields.map(control)}
        {split.more.length > 0 && (
          <button
            type="button"
            aria-expanded={more}
            onClick={() => setMore((m) => !m)}
            className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-sm text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
          >
            {more ? "Fewer filters" : `More filters (${split.more.length})`}
          </button>
        )}
      </div>
      {groups.length > 0 && (
        <div className="mt-3 grid gap-x-6 gap-y-3 border-t border-zinc-200 pt-3 sm:grid-cols-2 lg:grid-cols-3 dark:border-zinc-800">
          {groups.map((g) => (
            <fieldset key={g.label || "options"} className="min-w-0">
              {g.label && <legend className="mb-1 text-xs font-medium text-zinc-600 dark:text-zinc-400">{g.label}</legend>}
              <div className="flex flex-col">{g.filters.map(control)}</div>
            </fieldset>
          ))}
        </div>
      )}
    </div>
  );
}
