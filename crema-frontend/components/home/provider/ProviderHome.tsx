"use client";

/**
 * The desk home an installed app supplies (useProviderHome), as a work queue: a greeting with what waits today and
 * Create buttons, then "Needs your attention" (AttentionPanel: approvals, tasks, waiting documents) as the main
 * column, with Recent, Coming up and the user's workspaces beside it. KPI cards and charts live on the workspaces.
 */
import { useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ChevronDown, LayoutGrid, Plus, RefreshCw } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/shadcn/dropdown-menu";
import { useDeskContext } from "@/lib/hooks/useDeskContext";
import { newDocUrl, workspaceUrl } from "@/lib/navigation/deskUrl";
import { timeAgo } from "@/lib/list/format";
import { useRouter } from "next/navigation";
import { AttentionPanel, ComingUp } from "./AttentionPanel";
import { createList, headline, orderedGroups, recentHref } from "./homeModel";
import { useProviderHome, type HomeApi, type HomeData, type KpiGroup } from "./useProviderHome";

const noSubscribe = () => () => {};
const CARD = "rounded-xl border border-[var(--outline-default)] bg-[var(--surface-raised)]";

function greeting(): string {
  const h = new Date().getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function CreateButtons({ own, other }: { own: string[]; other: string[] }) {
  const router = useRouter();
  const inline = [...own, ...other].slice(0, 2);
  if (!inline.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {inline.map((dt) => (
        <Link key={dt} href={newDocUrl(dt)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--outline-default)] bg-[var(--surface-raised)] px-3 text-sm text-[var(--ink-default)] hover:bg-[var(--surface-hover)]">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> {dt}
        </Link>
      ))}
      <DropdownMenu>
        <DropdownMenuTrigger className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3 text-sm font-medium text-[var(--accent-fg)] hover:opacity-90">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> New <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="max-h-[60vh] w-56 overflow-y-auto">
          {own.length > 0 && <DropdownMenuLabel>This module</DropdownMenuLabel>}
          {own.map((dt) => (
            <DropdownMenuItem key={dt} onClick={() => router.push(newDocUrl(dt))}>
              {dt}
            </DropdownMenuItem>
          ))}
          {own.length > 0 && other.length > 0 && <DropdownMenuSeparator />}
          {other.map((dt) => (
            <DropdownMenuItem key={dt} onClick={() => router.push(newDocUrl(dt))}>
              {dt}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function Greeting({ data, group }: { data: HomeData; group?: KpiGroup }) {
  const { data: ctx } = useDeskContext();
  const hydrated = useSyncExternalStore(noSubscribe, () => true, () => false);
  const canCreate = new Set(ctx?.perms?.can_create ?? []);
  const { own, other } = createList(data, group, canCreate);
  const first = ctx?.full_name?.split(" ")[0];
  return (
    <header className="flex flex-col gap-4 pt-2 sm:flex-row sm:flex-wrap sm:items-end">
      <div className="min-w-0 sm:flex-1">
        <h1 className="text-xl font-semibold text-[var(--ink-default)] sm:text-2xl">
          {hydrated ? greeting() : "Welcome"}
          {hydrated && first ? `, ${first}` : ""}
        </h1>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">{headline(data)}</p>
      </div>
      <CreateButtons own={own} other={other} />
    </header>
  );
}

const WORKSPACES_SHOWN = 5;

/** the workspaces of the modules the user works in, most used first, with the module's waiting count */
function Workspaces({ groups, data }: { groups: KpiGroup[]; data: HomeData }) {
  const [all, setAll] = useState(false);
  const rows = groups.filter((g) => g.workspace);
  if (!rows.length) return null;
  const waiting = new Map<string, number>();
  for (const c of data.cues?.items ?? []) waiting.set(c.module, (waiting.get(c.module) ?? 0) + (c.count ?? 0));
  const shown = all ? rows : rows.slice(0, WORKSPACES_SHOWN);
  return (
    <section aria-label="Workspaces" className="space-y-2">
      <h2 className="text-sm font-medium text-[var(--ink-muted)]">Workspaces</h2>
      <ul className={`${CARD} py-1`}>
        {shown.map((g) => (
          <li key={g.module}>
            <Link href={workspaceUrl(g.workspace!)} className="flex h-9 items-center gap-3 px-4 hover:bg-[var(--surface-hover)]">
              <LayoutGrid className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate text-sm text-[var(--ink-default)]">{g.workspace}</span>
              {waiting.get(g.module) ? <span className="tabular text-xs text-[var(--ink-muted)]">{waiting.get(g.module)} waiting</span> : null}
            </Link>
          </li>
        ))}
        {rows.length > WORKSPACES_SHOWN && (
          <li>
            <button type="button" aria-expanded={all} onClick={() => setAll((a) => !a)} className="flex h-9 w-full items-center gap-1 px-4 text-sm text-[var(--ink-link)] hover:bg-[var(--surface-hover)]">
              {all ? "Show less" : `${rows.length - WORKSPACES_SHOWN} more`}
              <ChevronDown className={`h-3.5 w-3.5 transition-transform ${all ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}

/** what the user opened or changed lately: one line each */
function Recent({ data }: { data: HomeData }) {
  const rows = (data.recent ?? []).map((r) => ({ r, href: recentHref(r) })).filter((x) => x.href);
  if (!rows.length) return null;
  return (
    <section aria-label="Recent" className="space-y-2">
      <h2 className="text-sm font-medium text-[var(--ink-muted)]">Recent</h2>
      <ul className={`${CARD} py-1`}>
        {rows.map(({ r, href }) => (
          <li key={r.key}>
            <Link href={href!} title={[r.action, r.subtitle].filter(Boolean).join(" · ")} className="flex h-9 items-center gap-2 px-4 hover:bg-[var(--surface-hover)]">
              <span className="min-w-0 flex-1 truncate text-sm text-[var(--ink-default)]">{r.title}</span>
              {r.action === "Cancelled" || r.action === "Submitted" ? (
                <span className={`shrink-0 text-xs ${r.action === "Cancelled" ? "text-[var(--status-danger-fg)]" : "text-[var(--status-success-fg)]"}`}>{r.action}</span>
              ) : null}
              <span className="tabular shrink-0 text-xs text-[var(--ink-muted)]">{timeAgo(r.when)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Skeleton() {
  return (
    <div className="space-y-6" role="status" aria-label="Loading home">
      <div className="h-16 w-1/2 animate-pulse rounded-xl bg-[var(--surface-sunken)]" />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="h-96 animate-pulse rounded-xl bg-[var(--surface-sunken)]" />
        <div className="h-96 animate-pulse rounded-xl bg-[var(--surface-sunken)]" />
      </div>
    </div>
  );
}

export default function ProviderHome({ api, fallback }: { api: HomeApi; fallback: React.ReactNode }) {
  const { data, isLoading, error, refresh } = useProviderHome(api);
  if (error) return <>{fallback}</>;
  if (isLoading || !data) return <Skeleton />;
  const groups = orderedGroups(data);
  return (
    <div className="mx-auto max-w-[96rem] space-y-6 pb-12">
      <Greeting data={data} group={groups[0]} />
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="min-w-0">
          <AttentionPanel data={data} onChanged={refresh} />
          <button type="button" onClick={refresh} className="mt-3 inline-flex items-center gap-1.5 text-xs text-[var(--ink-muted)] hover:text-[var(--ink-default)]">
            <RefreshCw className="h-3 w-3" aria-hidden="true" /> Refresh
          </button>
        </div>
        <div className="min-w-0 space-y-6">
          <ComingUp events={data.events ?? []} />
          <Recent data={data} />
          <Workspaces groups={groups} data={data} />
        </div>
      </div>
    </div>
  );
}
