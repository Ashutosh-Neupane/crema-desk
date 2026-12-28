"use client";

/** Query report page header: breadcrumb, title, report JS inner buttons and the Desk menu actions (query_report.js). */
import { BarChart3, Download, FileText, RefreshCw, Save } from "lucide-react";
import { type InnerButton, type PreparedState } from "./queryReportTypes";

const outline = "inline-flex items-center justify-center rounded-lg font-medium disabled:opacity-50 h-8 gap-1.5 border border-zinc-200 bg-white px-3 text-sm text-zinc-800 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100 dark:hover:bg-zinc-800";
const solid = "inline-flex items-center justify-center rounded-lg font-medium disabled:opacity-50 h-8 gap-1.5 bg-zinc-900 px-3 text-sm text-white hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white";

/**
 * The title (the page breadcrumb already says Reports), the module it belongs to and its help page when it has one.
 * The DocType it reads ("GL Entry") is a table name, not something the reader looks for, so it isn't shown.
 */
function Breadcrumb({ name, module, helpUrl }: { name: string; module?: string; helpUrl?: string }) {
  const help = helpUrl && /^https?:\/\//.test(helpUrl) ? helpUrl : null;
  return (
    <div className="min-w-0 basis-full sm:basis-auto sm:flex-1">
      <h1 className="text-lg font-semibold text-balance text-ink">{name}</h1>
      {(module || help) && (
        <p className="text-xs text-ink-muted">
          {module}
          {module && help && " · "}
          {help && (
            <a href={help} target="_blank" rel="noopener noreferrer" className="underline-offset-2 hover:underline">
              How to read this report
            </a>
          )}
        </p>
      )}
    </div>
  );
}

function RunButton({ prepared, running, onGenerate, onRefresh }: { prepared: PreparedState | null; running: boolean; onGenerate: () => void; onRefresh: () => void }) {
  if (prepared) {
    return (
      <button type="button" onClick={onGenerate} className={solid}>
        {prepared.name ? "Rebuild" : "Generate New Report"}
      </button>
    );
  }
  return (
    <button type="button" onClick={onRefresh} className={solid} disabled={running}>
      <RefreshCw className={`h-4 w-4 ${running ? "animate-spin" : ""}`} aria-hidden /> Refresh
    </button>
  );
}

export interface QueryReportHeaderProps {
  name: string;
  module?: string;
  helpUrl?: string;
  innerButtons: InnerButton[];
  hasChart: boolean;
  showChart: boolean;
  onToggleChart: () => void;
  hasRows: boolean;
  canSave: boolean;
  showSave: boolean;
  onExport: () => void;
  onPdf: () => void;
  onSave: () => void;
  prepared: PreparedState | null;
  running: boolean;
  onGenerate: () => void;
  onRefresh: () => void;
}

export default function QueryReportHeader(p: QueryReportHeaderProps) {
  return (
    <div className="sticky top-0 z-20 -mx-gutter flex flex-wrap items-center gap-2 border-b border-[var(--border-color)] bg-[var(--bg-color)]/95 px-gutter py-2.5 backdrop-blur">
      <Breadcrumb name={p.name} module={p.module} helpUrl={p.helpUrl} />
      {p.innerButtons.map((b) => (
        <button key={b.label} type="button" onClick={() => b.action()} className={outline}>
          {b.label}
        </button>
      ))}
      {p.hasChart && (
        <button type="button" onClick={p.onToggleChart} aria-pressed={p.showChart} className={outline}>
          <BarChart3 className="h-4 w-4" aria-hidden /> {p.showChart ? "Hide chart" : "Show chart"}
        </button>
      )}
      <button type="button" onClick={p.onExport} disabled={!p.hasRows} className={outline}>
        <Download className="h-4 w-4" aria-hidden /> Export
      </button>
      <button type="button" onClick={p.onPdf} disabled={!p.hasRows} className={outline}>
        <FileText className="h-4 w-4" aria-hidden /> PDF
      </button>
      {p.showSave && (
        <button type="button" onClick={p.onSave} disabled={!p.canSave} className={outline}>
          <Save className="h-4 w-4" aria-hidden /> Save As
        </button>
      )}
      <RunButton prepared={p.prepared} running={p.running} onGenerate={p.onGenerate} onRefresh={p.onRefresh} />
    </div>
  );
}
