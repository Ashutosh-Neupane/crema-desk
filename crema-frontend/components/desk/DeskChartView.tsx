"use client";

/**
 * Renders a Frappe Dashboard Chart result ({ type, labels, datasets }) with
 * recharts — line / bar / donut / pie / percentage (heatmap falls back to bar).
 * Colors come from the --series-N tokens (validated light/dark steps); text uses
 * text tokens, never series colors; grid and axes stay recessive.
 * Loaded on demand through DeskChart, so recharts is not in the first page load.
 */
import { useMemo } from "react";
// react-doctor-disable-next-line prefer-dynamic-import -- this module is itself only loaded through next/dynamic (DeskChart), so recharts is already on demand
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { ChartResult } from "@/lib/hooks/useDashboardChart";
import { formatCompact, formatMoney, formatValue } from "@/lib/utils/formatNumber";

const SERIES = Array.from({ length: 8 }, (_, i) => `var(--series-${i + 1})`);

const axisProps = {
  stroke: "var(--chart-grid)",
  tick: { fill: "var(--chart-axis)", fontSize: 11 },
  tickLine: false,
  axisLine: false,
} as const;

function ChartTooltip({
  active,
  payload,
  label,
  fieldtype,
  currency,
}: {
  active?: boolean;
  payload?: Array<{ dataKey?: string | number; name?: string; value?: number; color?: string; payload?: Record<string, unknown> }>;
  label?: string;
  fieldtype?: string;
  currency?: string | null;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
      {label != null && <div className="mb-1 font-medium text-zinc-900 dark:text-zinc-100">{label}</div>}
      {payload.map((p) => (
        // one entry per series: its dataKey (s0, s1 … or "value" for a pie slice) is unique within the tooltip
        <div key={`${String(p.dataKey)}-${p.name}`} className="flex items-center gap-2 text-muted-foreground">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
          <span>{p.name}</span>
          <span className="ml-auto pl-4 font-medium tabular-nums text-zinc-900 dark:text-zinc-100">
            {formatValue(p.value ?? 0, fieldtype, currency)}
          </span>
        </div>
      ))}
    </div>
  );
}

export default function DeskChartView({
  data,
  height = 260,
  currency: pageCurrency,
}: {
  data: ChartResult;
  height?: number;
  currency?: string | null;
}) {
  // the chart's own currency (Dashboard Chart) unless the page gives one (a report's company currency)
  const currency = pageCurrency ?? data.currency;
  const money = data.fieldtype === "Currency";
  const rows = useMemo(
    () =>
      data.labels.map((label, i) => {
        const row: Record<string, string | number> = { label };
        data.datasets.forEach((d, j) => (row[`s${j}`] = d.values[i] ?? 0));
        return row;
      }),
    [data],
  );

  const empty = !data.labels.length || !data.datasets.length || data.datasets.every((d) => d.values.every((v) => !v));
  if (empty) {
    return (
      <div className="flex items-center justify-center text-sm text-zinc-500" style={{ height }}>
        No data for this period
      </div>
    );
  }

  const multi = data.datasets.length > 1;
  const type = data.type;

  if (type === "donut" || type === "pie" || type === "percentage") {
    // frappe-charts AggregationChart: each label's slice is the sum over every dataset (ERPNext's Accounts
    // Receivable sends one dataset per party), not just the first one
    const values = data.labels.map((_, i) => data.datasets.reduce((sum, d) => sum + (Number(d.values[i]) || 0), 0));
    const slices = data.labels.map((l, i) => ({ name: l, value: values[i] ?? 0 })).filter((s) => s.value > 0); // a slice can't be negative
    const total = slices.reduce((a, s) => a + s.value, 0);
    // two slices or fewer read better as one split bar than as a ring (critique F27)
    if (type === "percentage" || slices.length <= 2) {
      return (
        <div data-chart="split" className="flex flex-col justify-center gap-3" style={{ minHeight: height / 2 }}>
          <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full">
            {slices.map((s, i) => (
              <div key={s.name} title={`${s.name}: ${formatValue(s.value, data.fieldtype, currency)}`} style={{ width: `${(s.value / total) * 100}%`, background: SERIES[i % 8] }} />
            ))}
          </div>
          {/* each share sits right after its label, so the eye doesn't travel across a column (critique F28) */}
          <ul className="flex flex-wrap gap-x-6 gap-y-1.5 text-xs">
            {slices.map((s, i) => (
              <li key={s.name} className="flex min-w-0 max-w-full items-center gap-1.5 text-muted-foreground">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: SERIES[i % 8] }} />
                <span className="truncate">{s.name}</span>
                <span className="shrink-0 font-medium tabular-nums text-zinc-900 dark:text-zinc-100">{Math.round((s.value / total) * 100)}%</span>
                {money && <span className="shrink-0 tabular-nums">· {formatMoney(s.value, currency)}</span>}
              </li>
            ))}
          </ul>
        </div>
      );
    }
    return (
      <div className="flex items-center gap-6" style={{ height }}>
        <ResponsiveContainer width="55%" height="100%">
          <PieChart>
            <Pie data={slices} dataKey="value" nameKey="name" innerRadius={type === "donut" ? "58%" : 0} outerRadius="88%" paddingAngle={slices.length > 1 ? 1.5 : 0} stroke="var(--chart-surface)" strokeWidth={2}>
              {slices.map((s, i) => (
                <Cell key={s.name} fill={SERIES[i % 8]} />
              ))}
            </Pie>
            <Tooltip content={<ChartTooltip fieldtype={data.fieldtype} currency={currency} />} />
          </PieChart>
        </ResponsiveContainer>
        <ul className="min-w-0 flex-1 space-y-1.5 text-xs">
          {slices.slice(0, 8).map((s, i) => (
            <li key={s.name} className="flex items-center gap-2 text-muted-foreground">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: SERIES[i % 8] }} />
              <span className="truncate">{s.name}</span>
              <span className="ml-auto pl-2 tabular-nums text-zinc-900 dark:text-zinc-100">{money ? formatMoney(s.value, currency) : formatCompact(s.value)}</span>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  const common = (
    <>
      <CartesianGrid vertical={false} stroke="var(--chart-grid)" />
      <XAxis dataKey="label" {...axisProps} minTickGap={24} tickMargin={8} />
      <YAxis {...axisProps} width={money ? 64 : 48} tickFormatter={(v: number) => (money ? formatMoney(v, currency) : formatCompact(v))} />
      <Tooltip cursor={{ stroke: "var(--chart-axis)", strokeDasharray: "3 3", fill: "transparent" }} content={<ChartTooltip fieldtype={data.fieldtype} currency={currency} />} />
      {multi && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: "var(--chart-text)" }} />}
    </>
  );

  if (type === "line") {
    return (
      <ResponsiveContainer width="100%" height={height}>
        <AreaChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <defs>
            {data.datasets.map((_, j) => (
              <linearGradient key={j} id={`fill-${j}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={SERIES[j % 8]} stopOpacity={multi ? 0 : 0.18} />
                <stop offset="100%" stopColor={SERIES[j % 8]} stopOpacity={0} />
              </linearGradient>
            ))}
          </defs>
          {common}
          {data.datasets.map((d, j) => (
            <Area key={j} type="monotone" dataKey={`s${j}`} name={d.name} stroke={SERIES[j % 8]} strokeWidth={2} fill={`url(#fill-${j})`} dot={rows.length <= 12 ? { r: 3, strokeWidth: 2, fill: "var(--chart-surface)" } : false} activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--chart-surface)" }} />
          ))}
        </AreaChart>
      </ResponsiveContainer>
    );
  }

  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2} barCategoryGap="28%">
        {common}
        {data.datasets.map((d, j) => (
          <Bar key={j} dataKey={`s${j}`} name={d.name} fill={SERIES[j % 8]} radius={[4, 4, 0, 0]} maxBarSize={36} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
}
