"use client";

/**
 * The list's filter row (list_view.js + ui/filters/filter_area.js): ID / title search, inline standard filters,
 * the filter editor, group-by counts, sidebar stats and sort; then the removable filter chips.
 */
import { useState, type ReactNode } from "react";
import {
  ArrowDownNarrowWide,
  ArrowUpNarrowWide,
  Filter as FilterIcon,
  Layers,
  ListFilter,
  Search,
  X,
} from "lucide-react";
import type { Filter } from "@/lib/list/api";
import type { DocField, DocTypeMeta } from "@/lib/frappe/types";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/shadcn/popover";
import LinkInput from "@/components/list/LinkInput";
import FilterEditor from "@/components/list/FilterEditor";
import GroupBy from "@/components/list/GroupBy";
import ListSidebar from "@/components/list/ListSidebar";
import DatePicker from "@/components/form/DatePicker";
import { OPERATORS, chipValue, fieldLabel } from "@/components/list/filterModel";
import { sortableFields, type Sort } from "@/components/list/listModel";

const controlCls =
  "h-8 rounded-md border border-outline-strong bg-surface-raised text-sm text-zinc-700 dark:text-zinc-200";
const triggerCls =
  "inline-flex h-8 items-center gap-1.5 rounded-md border border-outline-strong px-2.5 text-sm text-zinc-700 hover:bg-surface-hover dark:text-zinc-200";

/** one in_standard_filter field shown inline (an equality filter) */
/** once a standard filter holds a value its placeholder is gone, so its label sits on the outline (a notch) */
function Notched({ label, filled, children }: { label: string; filled: boolean; children: ReactNode }) {
  return (
    <div className="relative">
      {children}
      {filled && (
        <span aria-hidden="true" className="pointer-events-none absolute -top-1.5 left-2 max-w-[calc(100%-1rem)] truncate bg-surface-raised px-1 text-[10px] leading-3 text-ink-muted">
          {label}
        </span>
      )}
    </div>
  );
}

function StandardFilter({
  f,
  value,
  onChange,
}: {
  f: DocField;
  value: string;
  onChange: (v: string) => void;
}) {
  const label = f.label ?? f.fieldname;
  if (f.fieldtype === "Link")
    return (
      <Notched label={label} filled={!!value}>
        <LinkInput doctype={String(f.options)} value={value} onChange={onChange} placeholder={label} className="w-40" />
      </Notched>
    );
  if (f.fieldtype === "Select")
    return (
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-40 px-2 ${controlCls}`}
      >
        <option value="">{f.label}</option>
        {String(f.options ?? "")
          .split("\n")
          .filter(Boolean)
          .map((o) => (
            <option key={o} value={o}>
              {o === value ? `${label}: ${o}` : o}
            </option>
          ))}
      </select>
    );
  if (f.fieldtype === "Check")
    return (
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-36 px-2 ${controlCls}`}
      >
        <option value="">{f.label}</option>
        <option value="1">{value === "1" ? `${label}: Yes` : "Yes"}</option>
        <option value="0">{value === "0" ? `${label}: No` : "No"}</option>
      </select>
    );
  if (f.fieldtype === "Date")
    return (
      <Notched label={label} filled={!!value}>
        <div className="w-40">
        <DatePicker
          compact
          outlined
          placeholder={label}
          value={value || null}
          onChange={(v) => onChange(v ?? "")}
          ariaLabel={label}
        />
        </div>
      </Notched>
    );
  return (
    <Notched label={label} filled={!!value}>
    <input
      type="text"
      defaultValue={value}
      title={label}
      aria-label={label}
      onBlur={(e) => onChange(e.target.value)}
      onKeyDown={(e) => e.key === "Enter" && onChange((e.target as HTMLInputElement).value)}
      placeholder={label}
      className="h-8 w-40 rounded-md border border-outline-strong bg-surface-raised px-2.5 text-sm dark:text-zinc-100"
    />
    </Notched>
  );
}

/** sort field + order; lives in the list's title row (ListHeader) so it doesn't wrap onto a row of its own */
export function SortControl({
  meta,
  sort,
  setSort,
}: {
  meta: DocTypeMeta;
  sort: Sort;
  setSort: (s: Sort) => void;
}) {
  return (
    <div className="flex items-center gap-1">
      {/* the word says what the bare field name ("ID", "Last Updated On") in the select is for */}
      <span aria-hidden="true" className="text-xs text-ink-muted">
        Sort
      </span>
      <select
        value={sort.field}
        onChange={(e) => setSort({ field: e.target.value, order: sort.order })}
        aria-label="Sort by"
        className={`max-w-[11rem] px-2 ${controlCls}`}
      >
        {sortableFields(meta).map((s) => (
          <option key={s.fieldname} value={s.fieldname}>
            {s.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={() => setSort({ field: sort.field, order: sort.order === "asc" ? "desc" : "asc" })}
        aria-label={sort.order === "asc" ? "Ascending" : "Descending"}
        title={sort.order === "asc" ? "Ascending: click to sort descending" : "Descending: click to sort ascending"}
        className="rounded-md border border-outline-strong p-1.5 text-ink-muted hover:bg-surface-hover"
      >
        {sort.order === "asc" ? (
          <ArrowUpNarrowWide className="h-4 w-4" />
        ) : (
          <ArrowDownNarrowWide className="h-4 w-4" />
        )}
      </button>
    </div>
  );
}

/** an "=" filter on a field shown as an inline standard filter */
function isInline(f: Filter, standard: Pick<DocField, "fieldname">[]) {
  return f[2] === "=" && standard.some((d) => d.fieldname === f[1]);
}

export function ListFilterBar({
  doctype,
  meta,
  user,
  phone,
  standardFilters,
  showSidebar,
  search,
  setSearch,
  subjectLabel,
  filters,
  allFilters,
  setFilters,
  addFilter,
  facetsPane = false,
}: {
  doctype: string;
  meta: DocTypeMeta;
  user: string;
  phone: boolean;
  standardFilters: DocField[];
  showSidebar: boolean;
  search: string;
  setSearch: (v: string) => void;
  subjectLabel: string;
  filters: Filter[];
  allFilters: Filter[];
  setFilters: (f: Filter[]) => void;
  addFilter: (f: Filter) => void;
  /** the filters pane is open: it already shows Assigned To, Created By and Tags, so the bar doesn't repeat them */
  facetsPane?: boolean;
}) {
  // phones: standard filters, Group by and sidebar stats fold behind "More filters"
  const [moreFilters, setMoreFilters] = useState(false);
  const expanded = !phone || moreFilters;
  const setStandard = (fieldname: string, v: string) =>
    setFilters(
      v
        ? [...filters.filter((x) => x[1] !== fieldname), [doctype, fieldname, "=", v]]
        : filters.filter((x) => x[1] !== fieldname)
    );
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-56">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={`Search ${subjectLabel}`}
          className="h-8 w-full rounded-md border border-outline-strong bg-surface-raised pl-8 pr-2.5 text-sm text-ink placeholder:text-zinc-500 focus:border-zinc-400 focus:outline-none"
        />
      </div>
      {phone && (standardFilters.length > 0 || showSidebar) && (
        <button
          type="button"
          onClick={() => setMoreFilters((v) => !v)}
          aria-expanded={moreFilters}
          className={triggerCls}
        >
          <ListFilter className="h-3.5 w-3.5" /> {moreFilters ? "Fewer filters" : "More filters"}
        </button>
      )}
      {expanded &&
        standardFilters.map((f) => {
          const current = filters.find((x) => x[1] === f.fieldname && x[2] === "=");
          return (
            <StandardFilter
              key={f.fieldname}
              f={f}
              value={current ? String(current[3]) : ""}
              onChange={(v) => setStandard(f.fieldname, v)}
            />
          );
        })}

      <Popover>
        <PopoverTrigger className={triggerCls}>
          <FilterIcon className="h-3.5 w-3.5" /> Filter
          {filters.length > 0 && (
            <span className="rounded-full bg-zinc-900 px-1.5 text-[10px] font-medium text-white dark:bg-zinc-100 dark:text-zinc-900">
              {filters.length}
            </span>
          )}
        </PopoverTrigger>
        <PopoverContent align="start" className="w-96 max-w-[calc(100vw-1.5rem)]">
          <FilterEditor meta={meta} onAdd={addFilter} filters={filters} setFilters={setFilters} />
        </PopoverContent>
      </Popover>

      {expanded && (
        <Popover>
          <PopoverTrigger className={triggerCls}>
            <Layers className="h-3.5 w-3.5" /> Group by
          </PopoverTrigger>
          <PopoverContent className="w-72">
            <GroupBy meta={meta} filters={allFilters} onPick={addFilter} />
          </PopoverContent>
        </Popover>
      )}

      {expanded && showSidebar && !facetsPane && (
        <ListSidebar meta={meta} filters={filters} setFilters={setFilters} user={user} />
      )}

      {/* every filter sits in an inline field (no chip row below): Clear all lives here instead */}
      {filters.length > 0 && !phone && filters.every((f) => isInline(f, standardFilters)) && (
        <button type="button" onClick={() => setFilters([])} className="text-xs text-ink-muted hover:text-zinc-800 dark:hover:text-zinc-200">
          Clear all
        </button>
      )}

    </div>
  );
}

export function ActiveFilters({
  meta,
  filters,
  setFilters,
  inline = [],
  fromLastVisit = false,
}: {
  meta: DocTypeMeta;
  filters: Filter[];
  setFilters: (f: Filter[]) => void;
  /** fields shown as inline standard filters: their "=" filter is already visible there, so no chip */
  inline?: string[];
  /** the filters were restored from the user's last visit: say so, so an emptier list isn't a surprise */
  fromLastVisit?: boolean;
}) {
  const shown = filters.map((f, i) => ({ f, i })).filter(({ f }) => !isInline(f, inline.map((fieldname) => ({ fieldname }))));
  if (!shown.length && !fromLastVisit) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {fromLastVisit && <span className="text-xs text-ink-muted">Filters from your last visit</span>}
      {shown.map(({ f, i }) => (
        <span
          key={`${f[1]}|${f[2]}|${JSON.stringify(f[3])}`}
          className="inline-flex items-center gap-1 rounded-full border border-outline-strong bg-zinc-50 py-0.5 pl-2.5 pr-1 text-xs text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200"
        >
          <ListFilter className="h-3 w-3 text-ink-muted" />
          <span className="font-medium">{fieldLabel(meta, f[1])}</span>
          <span className="text-ink-muted">
            {OPERATORS.find((o) => o.op === f[2])?.label ?? f[2]}
          </span>
          <span>{chipValue(meta, f[1], f[3]).replace(/^%|%$/g, "")}</span>
          <button
            type="button"
            onClick={() => setFilters(filters.filter((_, j) => j !== i))}
            aria-label={`Remove ${fieldLabel(meta, f[1])} filter`}
            className="rounded-full p-0.5 hover:bg-zinc-200 dark:hover:bg-zinc-700"
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={() => setFilters([])}
        className="text-xs text-ink-muted hover:text-zinc-800 dark:hover:text-zinc-200"
      >
        Clear all
      </button>
    </div>
  );
}
