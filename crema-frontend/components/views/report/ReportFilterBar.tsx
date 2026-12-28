"use client";

import { useState } from "react";
import FilterControl from "./FilterControl";
import { splitFilters } from "./reportFilters";
import type { FilterValues, ReportFilter } from "./queryReportTypes";

/** the report's filters: the main ones, then the rest behind "More filters (n)" */
export function ReportFilterBar({ visible, values, onChange }: { visible: ReportFilter[]; values: FilterValues; onChange: (f: ReportFilter, v: unknown) => void }) {
  const [more, setMore] = useState(false);
  if (!visible.length) return null;
  const split = splitFilters(visible, values);
  return (
    <div className="flex flex-wrap items-end gap-3 border-b border-zinc-200 bg-zinc-50/60 px-4 py-3 dark:border-zinc-800 dark:bg-zinc-900/40">
      {(more ? visible : split.primary).map((f) => (
        <FilterControl key={f.fieldname} f={f} value={values[f.fieldname]} values={values} onChange={(v) => onChange(f, v)} />
      ))}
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
  );
}
