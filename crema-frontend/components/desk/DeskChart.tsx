"use client";

/**
 * Dashboard chart (Desk frappe-charts): recharts is loaded on demand, so pages without a chart don't ship it.
 * The placeholder keeps the chart's height while it loads, so the card doesn't jump.
 */
import dynamic from "next/dynamic";
import type { ChartResult } from "@/lib/hooks/useDashboardChart";

interface DeskChartProps {
  data: ChartResult;
  height?: number;
  currency?: string | null;
}

const DeskChartView = dynamic(() => import("@/components/desk/DeskChartView"), {
  ssr: false,
  loading: () => <div className="h-[260px] animate-pulse rounded-lg bg-zinc-100 dark:bg-zinc-800" />,
});

/** rows in the screen-reader table; a longer series is summarised by its first rows */
const SR_ROWS = 50;

/**
 * The drawn chart is for the eye (its SVG has no reading order); screen readers get the same numbers as a table.
 */
export default function DeskChart(props: DeskChartProps) {
  const { data } = props;
  // chart labels are an axis (dates, buckets, names): one row each, keyed by the label itself
  const labels = [...new Set(data.labels)].slice(0, SR_ROWS);
  return (
    <figure className="m-0">
      <div aria-hidden="true">
        <DeskChartView {...props} />
      </div>
      <table className="sr-only">
        <caption>{data.name ? `${data.name} chart` : "Chart"}</caption>
        <thead>
          <tr>
            <th scope="col">Label</th>
            {data.datasets.map((d) => (
              <th scope="col" key={d.name}>
                {d.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((l) => (
            <tr key={l}>
              <th scope="row">{l}</th>
              {data.datasets.map((d) => (
                <td key={d.name}>{d.values[data.labels.indexOf(l)] ?? 0}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}
