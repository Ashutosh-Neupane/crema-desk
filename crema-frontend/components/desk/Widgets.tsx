"use client";

/** Dashboard / workspace widgets: chart card and number card (Desk's chart & number-card widgets). */
import { useState } from "react";
import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, ExternalLink } from "lucide-react";
import DeskChart from "@/components/desk/DeskChart";
import { useDashboardChart, useNumberCard, type NumberCardResult } from "@/lib/hooks/useDashboardChart";
import { formatCompact, formatMoney, formatValue } from "@/lib/utils/formatNumber";
import { doctypeUrl } from "@/lib/navigation/deskUrl";

const TIMESPANS = ["Last Week", "Last Month", "Last Quarter", "Last Year"];

export function WidgetShell({
  title,
  action,
  children,
  className = "",
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`flex min-w-0 flex-col rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900 ${className}`}>
      <header className="mb-3 flex items-center gap-2">
        <h3 className="min-w-0 truncate text-sm font-medium text-zinc-800 dark:text-zinc-200">{title}</h3>
        <div className="ml-auto flex items-center gap-1">{action}</div>
      </header>
      {children}
    </section>
  );
}

export function ChartCard({ name, label, height = 240, className }: { name: string; label?: string; height?: number; className?: string }) {
  const [timespan, setTimespan] = useState<string | undefined>(undefined);
  const { data, isLoading, error } = useDashboardChart(name, { timespan });

  return (
    <WidgetShell
      title={label || name}
      className={className}
      action={
        data?.time_series ? (
          <select
            value={timespan ?? data.timespan ?? "Last Year"}
            onChange={(e) => setTimespan(e.target.value)}
            aria-label="Time span"
            className="rounded-md border border-zinc-200 bg-transparent px-1.5 py-0.5 text-xs text-zinc-600 dark:border-zinc-700 dark:text-zinc-300"
          >
            {[...new Set([...(data.timespan ? [data.timespan] : []), ...TIMESPANS])].map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        ) : null
      }
    >
      {isLoading ? (
        <div className="animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-800" style={{ height }} />
      ) : error ? (
        <div className="flex items-center justify-center px-4 text-center text-sm text-zinc-500" style={{ height }}>
          {(error as Error).message}
        </div>
      ) : data ? (
        <DeskChart data={data} height={height} />
      ) : null}
    </WidgetShell>
  );
}

/** The card's figure: compact, with the exact value on hover (Desk number_card.js) */
function NumberCardValue({ data }: { data?: NumberCardResult }) {
  const value = data?.value;
  let shown = "–";
  if (value != null) shown = data?.fieldtype === "Currency" ? formatMoney(value, data.currency) : formatCompact(value);
  return (
    <span
      className="text-2xl font-semibold tabular-nums text-zinc-900 dark:text-zinc-50"
      title={value != null ? formatValue(value, data?.fieldtype, data?.currency) : undefined}
    >
      {shown}
    </span>
  );
}

// Desk number_card_widget.js: the wording per stats interval
const SINCE: Record<string, string> = { Daily: "since yesterday", Weekly: "since last week", Monthly: "since last month", Yearly: "since last year" };

/** Percentage change against the previous interval; no change is gray without a caret (number_card_widget.js) */
function NumberCardChange({ change, interval }: { change: number; interval: string }) {
  const tone = change > 0 ? "text-green-700 dark:text-green-400" : change < 0 ? "text-red-600 dark:text-red-400" : "text-muted-foreground";
  return (
    <span className={`inline-flex items-center text-xs font-medium ${tone}`}>
      {change > 0 && <ArrowUpRight aria-hidden className="h-3.5 w-3.5" />}
      {change < 0 && <ArrowDownRight aria-hidden className="h-3.5 w-3.5" />}
      {Math.abs(change).toFixed(1)}%
      <span className="ml-1 font-normal text-muted-foreground">{SINCE[interval] ?? `since last ${interval.toLowerCase()}`}</span>
    </span>
  );
}

function NumberCardBody({ data, isLoading, error }: { data?: NumberCardResult; isLoading: boolean; error: unknown }) {
  if (isLoading) return <div className="mt-2 h-8 w-24 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" />;
  if (error) return <p className="mt-2 text-xs text-zinc-500">{(error as Error).message}</p>;
  return (
    <div className="mt-1.5 flex items-baseline gap-2">
      <NumberCardValue data={data} />
      {/* no prior figure (null) or no movement (0.0%) says nothing: the trend is left out (critique F27) */}
      {data?.change != null && Math.abs(data.change) >= 0.05 && <NumberCardChange change={data.change} interval={data.interval} />}
    </div>
  );
}

export function NumberCard({ name, label }: { name: string; label?: string }) {
  const { data, isLoading, error } = useNumberCard(name);
  return (
    <section className="group relative min-w-0 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-start gap-2">
        <h3 className="min-w-0 flex-1 truncate text-xs font-medium text-zinc-500 dark:text-zinc-400">{label || data?.label || name}</h3>
        {data?.doctype && (
          <Link
            href={`${doctypeUrl(data.doctype)}`}
            aria-label={`Open ${data.doctype} list`}
            className="text-zinc-300 opacity-0 transition-opacity hover:text-zinc-600 group-hover:opacity-100 dark:text-zinc-600 dark:hover:text-zinc-300"
          >
            <ExternalLink className="h-3.5 w-3.5" />
          </Link>
        )}
      </div>
      <NumberCardBody data={data} isLoading={isLoading} error={error} />
    </section>
  );
}
