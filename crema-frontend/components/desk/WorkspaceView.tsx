"use client";

/**
 * Frappe Workspace renderer (Desk: frappe/public/js/frappe/views/workspace/).
 * The Workspace doc's `content` is an ordered list of blocks with a 12-col
 * width; blocks reference child rows by name (shortcuts, links grouped by
 * "Card Break", charts, number_cards, quick_lists).
 */
import Link from "next/link";
import { useMemo, type MouseEvent } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, FileText, BarChart3, LayoutGrid, Link2 } from "lucide-react";
import { ChartCard, NumberCard, WidgetShell } from "@/components/desk/Widgets";
import { SidebarIcon } from "@/components/DeskSidebar";
import { isCremaRoute, sidebarItemHref } from "@/lib/navigation";
import { sanitizeHtml } from "@/lib/report/columns";
import OnboardingWidget, { type OnboardingData } from "@/components/desk/OnboardingWidget";
import CustomBlock from "@/components/desk/CustomBlock";
import { objectKey } from "@/components/desk/objectKey";
import { doctypeUrl } from "@/lib/navigation/deskUrl";

interface Block {
  id?: string;
  type: "header" | "paragraph" | "spacer" | "shortcut" | "card" | "chart" | "number_card" | "quick_list" | "onboarding" | "custom_block" | string;
  data: Record<string, unknown> & { col?: number };
}

interface LinkRow {
  type: "Card Break" | "Link";
  label: string;
  link_type?: "DocType" | "Report" | "Page" | "URL";
  link_to?: string;
  url?: string;
  is_query_report?: 0 | 1;
  onboard?: 0 | 1;
  icon?: string;
  description?: string;
}

interface WorkspaceDoc {
  name: string;
  public?: 0 | 1;
  title?: string;
  label?: string;
  icon?: string;
  module?: string;
  content?: string;
  shortcuts?: Array<{ label: string; type: string; link_to?: string; url?: string; color?: string; icon?: string; stats_filter?: string; format?: string; doc_view?: string }>;
  links?: LinkRow[];
  charts?: Array<{ chart_name: string; label?: string }>;
  number_cards?: Array<{ number_card_name: string; label?: string }>;
  quick_lists?: Array<{ document_type: string; label?: string; quick_list_filter?: string }>;
}

const enc = encodeURIComponent;

/** Desk's col (1–12) → responsive grid span */
function span(col: unknown): string {
  const c = Number(col) || 12;
  if (c >= 12) return "col-span-12";
  if (c >= 8) return "col-span-12 lg:col-span-8";
  if (c >= 6) return "col-span-12 md:col-span-6";
  if (c >= 4) return "col-span-12 sm:col-span-6 lg:col-span-4";
  return "col-span-6 lg:col-span-3";
}

const unescapeHtml = (s: string) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'");

/**
 * Header and paragraph blocks keep their markup, links included (views/workspace/blocks/header.js, paragraph.js
 * render `data.text` as HTML): app workspaces use them for "Visit LMS Portal", "Visit Helpdesk" and setup links.
 * The text is sanitised; `/app/…` links are Desk's old prefix for `/desk/…` (router.js), and links Crema renders
 * itself navigate client-side, while another app's frontend (`/lms`, `/helpdesk`) is a page load.
 */
function WorkspaceText({ as: Tag, html, className }: { as: "h2" | "p"; html: unknown; className: string }) {
  const router = useRouter();
  const __html = useMemo(() => {
    const clean = sanitizeHtml(String(html ?? ""));
    return clean.replace(/(<a\b[^>]*\bhref=")\/app(\/|")/g, "$1/desk$2");
  }, [html]);
  const onClick = (e: MouseEvent<HTMLElement>) => {
    const a = (e.target as HTMLElement).closest("a");
    const href = a?.getAttribute("href");
    if (!a || !href || a.target === "_blank" || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0 || !isCremaRoute(href)) return;
    e.preventDefault();
    router.push(href);
  };
  // the markup is sanitised above (lib/report/columns.ts sanitizeHtml); the click handler only routes its links
  return <Tag className={`${className} [&_a]:underline [&_a]:underline-offset-2 [&_a:hover]:text-ink`} onClick={onClick} dangerouslySetInnerHTML={{ __html }} />;
}

function linkHref(l: { link_type?: string; type?: string; link_to?: string; url?: string; is_query_report?: 0 | 1; doc_view?: string }): string | null {
  const t = (l.link_type ?? l.type) as "DocType" | "Report" | "Page" | "URL" | "Dashboard";
  if (t === "DocType" && l.doc_view === "New") return `${doctypeUrl(l.link_to ?? "")}/new`;
  const href = sidebarItemHref({ link_type: t, link_to: l.link_to ?? null, url: l.url ?? null });
  // a URL shortcut or link to `/app/…` is Desk's old prefix for `/desk/…` (router.js)
  return href ? href.replace(/^\/app(\/|$)/, "/desk$1") : null;
}

/**
 * A workspace link: Crema's own routes navigate client-side; another app's frontend (a URL shortcut to `/crm`,
 * `/lms`) is a page load, as Desk renders a URL item as a plain link (widgets/shortcut_widget.js); an absolute URL
 * opens in a new tab.
 */
function WsLink({ href, className, children }: { href: string; className: string; children: React.ReactNode }) {
  if (/^https?:/.test(href)) return <a href={href} target="_blank" rel="noreferrer" className={className}>{children}</a>;
  if (!isCremaRoute(href)) return <a href={href} className={className}>{children}</a>;
  return <Link href={href} className={className}>{children}</Link>;
}

function Shortcut({ s }: { s: NonNullable<WorkspaceDoc["shortcuts"]>[number] }) {
  const href = linkHref(s);
  const { data: count } = useQuery({
    queryKey: ["shortcut-count", s.link_to, s.stats_filter],
    enabled: s.type === "DocType" && !!s.stats_filter && s.stats_filter !== "[]",
    queryFn: async () => {
      const params = new URLSearchParams({ doctype: s.link_to ?? "", filters: s.stats_filter ?? "[]" });
      const res = await fetch(`/api/frappe/api/method/frappe.client.get_count?${params}`, { credentials: "include" });
      return res.ok ? Number(((await res.json()) as { message?: number }).message ?? 0) : null;
    },
    staleTime: 60_000,
  });
  const Icon = s.type === "Report" ? BarChart3 : s.type === "URL" ? Link2 : s.type === "Dashboard" ? LayoutGrid : FileText;
  const body = (
    <>
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
        {s.icon ? <SidebarIcon name={s.icon} /> : <Icon className="h-4 w-4" />}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-medium text-zinc-800 dark:text-zinc-100">{s.label}</span>
      {count != null && count > 0 && (
        <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium tabular-nums text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
          {s.format ? s.format.replace("{}", String(count)) : count}
        </span>
      )}
      <ArrowUpRight className="h-3.5 w-3.5 text-zinc-300 transition-colors group-hover:text-zinc-500 dark:text-zinc-600" />
    </>
  );
  const cls = "group flex h-full items-center gap-3 rounded-xl border border-zinc-200 bg-white px-3 py-2.5 transition-colors hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-zinc-700 dark:hover:bg-zinc-800/60";
  if (!href) return <div className={cls}>{body}</div>;
  return <WsLink href={href} className={cls}>{body}</WsLink>;
}

function LinkCard({ title, links }: { title: string; links: LinkRow[] }) {
  return (
    <WidgetShell title={title} className="h-full">
      <ul className="-mx-2 flex flex-col">
        {links.map((l) => {
          const href = linkHref(l);
          return (
            <li key={`${l.link_type}-${l.link_to}-${l.label}`}>
              {href ? (
                <WsLink href={href} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-[13px] text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100">
                  <span className={l.onboard ? "font-medium text-zinc-900 dark:text-zinc-100" : ""}>{l.label}</span>
                </WsLink>
              ) : (
                <span className="block px-2 py-1.5 text-[13px] text-zinc-500">{l.label}</span>
              )}
            </li>
          );
        })}
      </ul>
    </WidgetShell>
  );
}

function QuickList({ q }: { q: NonNullable<WorkspaceDoc["quick_lists"]>[number] }) {
  const { data } = useQuery<Array<{ name: string; modified?: string }>>({
    queryKey: ["quick-list", q.document_type, q.quick_list_filter],
    queryFn: async () => {
      const params = new URLSearchParams({
        fields: JSON.stringify(["name", "modified"]),
        filters: q.quick_list_filter || "[]",
        limit_page_length: "5",
        order_by: "modified desc",
      });
      const res = await fetch(`/api/frappe/api/resource/${enc(q.document_type)}?${params}`, { credentials: "include" });
      return res.ok ? ((await res.json()) as { data: [] }).data : [];
    },
    staleTime: 60_000,
  });
  return (
    <WidgetShell
      title={q.label || q.document_type}
      className="h-full"
      action={<Link href={`${doctypeUrl(q.document_type)}`} className="text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200">View all</Link>}
    >
      {data?.length ? (
        <ul className="-mx-2">
          {data.map((d) => (
            <li key={d.name}>
              <Link href={`${doctypeUrl(q.document_type)}/${enc(d.name)}`} className="flex items-center rounded-md px-2 py-1.5 text-[13px] text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800">
                <span className="truncate">{d.name}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-zinc-500">Nothing here yet</p>
      )}
    </WidgetShell>
  );
}

/** frappe.desk.desktop.get_desktop_page: what Desk's blocks read for onboardings (enabled, role-checked, not complete) and permitted custom blocks. */
interface DesktopPage {
  onboardings?: { items: OnboardingData[] };
  custom_blocks?: { items: Array<{ custom_block_name: string }> };
}

/** The Workspace doc's `content`: its ordered blocks (bad JSON renders an empty workspace, like Desk) */
function parseBlocks(content: string | undefined): Block[] {
  try {
    const parsed: unknown = JSON.parse(content || "[]");
    return Array.isArray(parsed) ? (parsed as Block[]) : [];
  } catch {
    return [];
  }
}

/** links come flat: a "Card Break" row followed by its Link rows */
function groupCards(links: LinkRow[] | undefined): Map<string, LinkRow[]> {
  const cards = new Map<string, LinkRow[]>();
  let current: LinkRow[] | null = null;
  for (const l of links ?? []) {
    if (l.type === "Card Break") {
      current = [];
      cards.set(l.label, current);
    } else if (current) current.push(l);
  }
  return cards;
}

interface BlockProps {
  d: Block["data"];
  ws: WorkspaceDoc;
  cards: Map<string, LinkRow[]>;
  page?: DesktopPage;
}

function ShortcutBlock({ d, ws }: BlockProps) {
  const s = ws.shortcuts?.find((x) => x.label === d.shortcut_name);
  return s ? <div className={span(d.col ?? 3)}><Shortcut s={s} /></div> : null;
}

function CardBlock({ d, cards }: BlockProps) {
  const links = cards.get(String(d.card_name)) ?? [];
  return links.length ? <div className={span(d.col)}><LinkCard title={String(d.card_name)} links={links} /></div> : null;
}

/**
 * A chart / number card block names its workspace row by **label**, and the row names the Dashboard Chart / Number
 * Card (views/workspace/blocks/block.js `make`: `page_data[block + "s"].items.find(obj => obj.label == block_name)`).
 * The two differ when a workspace relabels a chart (Learning: label "Signups" → chart "New Signups"). Desk renders
 * nothing when no row matches; the chart_name fallback keeps workspaces saved without a label working.
 */
const byLabel = <T extends { label?: string }>(rows: T[] | undefined, key: (r: T) => string, name: unknown) =>
  rows?.find((r) => unescapeHtml(r.label ?? "") === unescapeHtml(String(name ?? ""))) ?? rows?.find((r) => key(r) === name);

function ChartBlock({ d, ws }: BlockProps) {
  const c = byLabel(ws.charts, (x) => x.chart_name, d.chart_name);
  return c ? <div className={span(d.col)}><ChartCard name={c.chart_name} label={c.label} /></div> : null;
}

function NumberCardBlock({ d, ws }: BlockProps) {
  const c = byLabel(ws.number_cards, (x) => x.number_card_name, d.number_card_name);
  return c ? <div className={span(d.col ?? 4)}><NumberCard name={c.number_card_name} label={c.label} /></div> : null;
}

function QuickListBlock({ d, ws }: BlockProps) {
  const q = ws.quick_lists?.find((x) => (x.label || x.document_type) === d.quick_list_name);
  return q ? <div className={span(d.col)}><QuickList q={q} /></div> : null;
}

function OnboardingBlock({ d, page }: BlockProps) {
  const ob = page?.onboardings?.items.find((x) => x.label === d.onboarding_name);
  return ob ? <div className="col-span-12"><OnboardingWidget key={ob.items.map((x) => `${x.name}:${x.is_complete}${x.is_skipped}`).join()} data={ob} /></div> : null;
}

function CustomBlockBlock({ d, page }: BlockProps) {
  const allowed = page?.custom_blocks?.items.some((x) => x.custom_block_name === d.custom_block_name);
  return allowed ? <div className={span(d.col)}><CustomBlock name={String(d.custom_block_name)} /></div> : null;
}

const wsTitle = (ws: { title?: string; label?: string; name: string }) => ws.title || ws.label || ws.name;

/** the workspace's icon, title, its module when that differs, and Edit */
function WorkspaceTitle({ ws }: { ws: { title?: string; label?: string; name: string; icon?: string; module?: string } }) {
  const title = wsTitle(ws);
  return (
    <div className="flex items-center gap-3">
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
        <SidebarIcon name={ws.icon} />
      </span>
      <div>
        <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-100">{title}</h1>
        {ws.module && ws.module !== title && <p className="text-xs text-zinc-500">{ws.module}</p>}
      </div>
      <Link href={`/desk/workspace/${enc(ws.name)}`} className="ml-auto rounded-lg border border-zinc-200 px-3 py-1.5 text-sm text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800">
        Edit
      </Link>
    </div>
  );
}

/** One content block (Desk workspace.js block types), placed on the 12-column grid; unknown types render nothing */
function WorkspaceBlock({ b, ...rest }: Omit<BlockProps, "d"> & { b: Block }) {
  const p: BlockProps = { d: b.data ?? {}, ...rest };
  const { d } = p;
  switch (b.type) {
    case "header":
      return <WorkspaceText as="h2" html={d.text} className="col-span-12 mt-2 text-base font-semibold text-ink first:mt-0" />;
    case "paragraph":
      return <WorkspaceText as="p" html={d.text} className={`${span(d.col)} text-sm text-ink-muted`} />;
    case "spacer":
      return <div className={`${span(d.col)} h-2`} />;
    case "shortcut":
      return <ShortcutBlock {...p} />;
    case "card":
      return <CardBlock {...p} />;
    case "chart":
      return <ChartBlock {...p} />;
    case "number_card":
      return <NumberCardBlock {...p} />;
    case "quick_list":
      return <QuickListBlock {...p} />;
    case "onboarding":
      return <OnboardingBlock {...p} />;
    case "custom_block":
      return <CustomBlockBlock {...p} />;
    default:
      return null;
  }
}

export default function WorkspaceView({ name }: { name: string }) {
  const { data: ws, isLoading, error } = useQuery<WorkspaceDoc>({
    queryKey: ["workspace", name],
    queryFn: async () => {
      const res = await fetch(`/api/frappe/api/resource/Workspace/${enc(name)}`, { credentials: "include" });
      if (!res.ok) throw new Error(res.status === 404 ? `Workspace "${name}" not found` : "Failed to load workspace");
      return ((await res.json()) as { data: WorkspaceDoc }).data;
    },
    staleTime: 60_000,
  });

  const blocks = useMemo(() => parseBlocks(ws?.content), [ws?.content]);
  const cards = useMemo(() => groupCards(ws?.links), [ws?.links]);

  const hasDynamic = !!ws?.content && /"type":\s*"(onboarding|custom_block)"/.test(ws.content);
  const { data: page } = useQuery<DesktopPage>({
    queryKey: ["desktop-page", name],
    enabled: hasDynamic,
    queryFn: async () => {
      // a read (@frappe.read_only): GET, like any whitelisted getter
      const params = new URLSearchParams({ page: JSON.stringify({ name, title: ws?.title ?? name, public: ws?.public ?? 1 }) });
      const res = await fetch(`/api/frappe/api/method/frappe.desk.desktop.get_desktop_page?${params}`, { credentials: "include" });
      return res.ok ? ((await res.json()) as { message?: DesktopPage }).message ?? {} : {};
    },
    staleTime: 0,
  });

  if (isLoading) {
    return (
      <div className="grid grid-cols-12 gap-4">
        <div className="col-span-12 h-8 w-56 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" />
        {[0, 1, 2].map((i) => <div key={i} className="col-span-12 h-28 animate-pulse rounded-xl bg-zinc-100 sm:col-span-4 dark:bg-zinc-800" />)}
      </div>
    );
  }
  if (error || !ws) return <p className="p-6 text-sm text-red-600">{(error as Error)?.message}</p>;

  return (
    <div className="space-y-5">
      <WorkspaceTitle ws={ws} />
      <div className="grid grid-cols-12 gap-4">
        {/* card titles are h3: when the workspace opens with cards rather than a Heading block, give them an h2 */}
        {blocks[0] && blocks[0].type !== "header" && <h2 className="sr-only">{wsTitle(ws)} overview</h2>}
        {blocks.map((b) => (
          // Desk blocks carry an editor id; older content without one keys by the parsed block object
          <WorkspaceBlock key={b.id ?? objectKey(b)} b={b} ws={ws} cards={cards} page={page} />
        ))}
      </div>
      {!blocks.length && <p className="text-sm text-zinc-500">This workspace is empty.</p>}
    </div>
  );
}
