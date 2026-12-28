"use client";

/**
 * ⌘K awesomebar — mirrors Frappe Desk's search bar:
 *  - DocTypes the user can read → "<DocType> List" / open Single, and "New <DocType>" (after "new")
 *  - "<text> in <DocType>" → that list filtered by the text
 *  - Calculator: "3*7+2" → "3*7+2 = 23" (copies the result)
 *  - Reports (allowed_reports) and module workspaces
 *  - Full-text document search (frappe.utils.global_search) for 2+ chars
 * Opens on ⌘K / Ctrl+K (CremaShell dispatches `crema:command-palette`) or the trigger button.
 */
import { useState, useCallback, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Command } from "cmdk";
import { Search, FileText, Plus, List, BarChart3, LayoutGrid, Settings2, Moon, Sun, Monitor, Calculator, Sparkles, Inbox, UserCog, ArrowRight, History } from "lucide-react";
import { useGlobalSearch } from "@/lib/hooks/useSearch";
import { frappeMethod } from "@/lib/frappe/client";
import { getRecentDocs, type RecentDoc } from "@/lib/utils/recentDocs";
import { useDeskContext } from "@/lib/hooks/useDeskContext";
import { useUIStore } from "@/lib/stores/ui.store";
import type { AwesomebarIndex } from "@/app/api/awesomebar/route";
import { calculate } from "@/lib/search/calculator";
import { contentHint } from "@/lib/search/contentHint";
import { newDoctypeQuery, score, searchInQuery } from "@/lib/search/awesomebar";
import { doctypeUrl, workspaceUrl } from "@/lib/navigation/deskUrl";

const MAX_PER_GROUP = 8;

interface Entry {
  id: string;
  label: string;
  hint?: string;
  href: string;
  icon: typeof FileText;
  /** text matched against the query */
  key: string;
}

function rank(entries: Entry[], q: string): Entry[] {
  return entries
    .map((e) => ({ e, s: score(e.key, q) }))
    .filter((x): x is { e: Entry; s: number } => x.s !== null)
    .sort((a, b) => a.s - b.s || a.e.key.length - b.e.key.length)
    .slice(0, MAX_PER_GROUP)
    .map((x) => x.e);
}

const enc = encodeURIComponent;

/** Crema's own pages; Connect Claude needs the crema Frappe app (boot.versions.crema) */
function pageEntries(cremaApp: boolean): Entry[] {
  const pages: Entry[] = [
    { id: "page:my-work", label: "My work", hint: "Waiting on me, my drafts, recent", href: "/desk/my-work", icon: Inbox, key: "My work inbox tasks" },
    { id: "page:settings", label: "My settings", hint: "Language, time zone", href: "/desk/settings", icon: UserCog, key: "My settings preferences" },
  ];
  if (cremaApp)
    pages.unshift({ id: "page:connect-claude", label: "Connect Claude", hint: "Claude on the web, Claude Code, Desktop", href: "/desk/connect-claude", icon: Sparkles, key: "Connect Claude AI MCP connector" });
  return pages;
}

const GROUP_CLASS =
  "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:pt-2 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:text-zinc-500";
const ITEM_CLASS =
  "flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm text-zinc-800 data-[selected=true]:bg-zinc-100 dark:text-zinc-200 dark:data-[selected=true]:bg-zinc-800";

interface Groups {
  lists: Entry[];
  creates: Entry[];
  finds: Entry[];
  reports: Entry[];
  workspaces: Entry[];
}

interface DocResult {
  doctype?: string;
  name?: string;
  content?: string;
  title?: string;
}

const EMPTY_INDEX: AwesomebarIndex = { doctypes: [], reports: [], workspaces: [] };

function doctypeEntries(index: AwesomebarIndex | undefined, canCreate: Set<string>) {
  const lists: Entry[] = [];
  const creates: Entry[] = [];
  for (const d of index?.doctypes ?? []) {
    lists.push({
      id: `list:${d.name}`,
      label: d.single ? d.name : `${d.name} List`,
      href: d.single ? `${doctypeUrl(d.name)}/${enc(d.name)}` : `${doctypeUrl(d.name)}`,
      icon: d.single ? Settings2 : List,
      key: d.name,
    });
    // Desk get_creatables: "new" + text → New <DocType> for each doctype in boot.user.can_create
    if (!d.single && canCreate.has(d.name)) {
      creates.push({ id: `new:${d.name}`, label: `New ${d.name}`, href: `${doctypeUrl(d.name)}/new`, icon: Plus, key: d.name });
    }
  }
  return { lists, creates };
}

function findEntries(index: AwesomebarIndex | undefined, search: string): Entry[] {
  // Desk get_search_in_list: "<text> in <DocType>" → the doctype's list with ?q=<text>
  const inQuery = searchInQuery(search);
  if (!inQuery) return [];
  const entries = (index?.doctypes ?? [])
    .filter((d) => !d.single)
    .map((d) => ({ id: `find:${d.name}`, label: `Find ${inQuery.text} in ${d.name}`, href: `${doctypeUrl(d.name)}?q=${enc(inQuery.text)}`, icon: Search, key: d.name }));
  return rank(entries, inQuery.target.toLowerCase());
}

function creatableEntries(creates: Entry[], search: string): Entry[] {
  // Desk get_creatables: a bare "new" lists every creatable doctype, "new <text>" fuzzy-matches them
  const newQuery = newDoctypeQuery(search);
  if (newQuery === null) return [];
  return newQuery === "" ? creates.slice(0, MAX_PER_GROUP) : rank(creates, newQuery);
}

function buildGroups(index: AwesomebarIndex | undefined, canCreate: Set<string>, q: string, search: string): Groups {
  const { lists, creates } = doctypeEntries(index, canCreate);
  const reportEntries: Entry[] = (index?.reports ?? []).map((r) => ({
    id: `report:${r.name}`,
    label: r.name,
    hint: r.ref_doctype, // the DocType it reports on; "Script Report" / "Query Report" is how it was built, not what it shows
    href: `/desk/query-report/${enc(r.name)}`,
    icon: BarChart3,
    key: r.name,
  }));
  const wsEntries: Entry[] = (index?.workspaces ?? []).map((w) => ({
    id: `ws:${w.name}`,
    label: w.name,
    hint: w.module,
    href: `${workspaceUrl(w.name)}`,
    icon: LayoutGrid,
    key: w.name,
  }));
  if (!q) return { lists: [], creates: [], finds: [], reports: [], workspaces: wsEntries.slice(0, MAX_PER_GROUP) };

  return {
    lists: rank(lists, q),
    creates: creatableEntries(creates, search),
    finds: findEntries(index, search),
    reports: rank(reportEntries, q),
    workspaces: rank(wsEntries, q),
  };
}

function groupsEmpty(g: Groups) {
  return !g.lists.length && !g.creates.length && !g.finds.length && !g.reports.length && !g.workspaces.length;
}

/** awesomebar index (doctypes / reports / workspaces); fetched when the palette opens, cached 5 min */
function useAwesomebarIndex() {
  return useQuery<AwesomebarIndex>({
    queryKey: ["awesomebar-index"],
    queryFn: async () => {
      const res = await fetch("/api/awesomebar", { credentials: "include" });
      return res.ok ? res.json() : EMPTY_INDEX;
    },
    staleTime: 5 * 60 * 1000,
  }).data;
}

/** an ID as Frappe names documents: a letter first, a digit somewhere, no spaces (SAL-ORD-2026-00010) */
const ID_SHAPE = /^[A-Za-z][\w./-]*\d[\w./-]*$/;

interface NamedDoc {
  doctype: string;
  name: string;
  title?: string;
}

/**
 * The document with exactly this ID (the Crema app's crema.api.search.find_by_name): Frappe's full-text search
 * splits an ID on its hyphens and finds documents that mention it instead. Sites without the method get nothing.
 */
function useIdLookup(search: string, enabled: boolean) {
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 200);
    return () => clearTimeout(t);
  }, [search]);
  return (
    useQuery<NamedDoc[]>({
      queryKey: ["find_by_name", debounced],
      queryFn: () => frappeMethod<NamedDoc[]>("crema.api.search.find_by_name", { name: debounced }).catch(() => []),
      enabled: enabled && ID_SHAPE.test(debounced),
      staleTime: 30 * 1000,
    }).data ?? []
  );
}

/** full-text document search, debounced so typing doesn't fire a request per keystroke */
function useDocumentSearch(search: string) {
  const [debounced, setDebounced] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);
  const { data, isFetching } = useGlobalSearch(debounced);
  const docs = (Array.isArray(data) ? data : []) as DocResult[];
  return { docs, searching: isFetching };
}

function EntryGroup({ heading, entries, onGo }: { heading: string; entries: Entry[]; onGo: (href: string) => void }) {
  if (entries.length === 0) return null;
  return (
    <Command.Group heading={heading} className={GROUP_CLASS}>
      {entries.map((e) => (
        <Command.Item key={e.id} value={e.id} onSelect={() => onGo(e.href)} className={ITEM_CLASS}>
          <e.icon className="h-4 w-4 shrink-0 text-zinc-500" />
          <span className="truncate">{e.label}</span>
          {e.hint && <span className="ml-auto truncate text-xs text-zinc-500">{e.hint}</span>}
        </Command.Item>
      ))}
    </Command.Group>
  );
}

function CalcGroup({ calc, onDone }: { calc: NonNullable<ReturnType<typeof calculate>>; onDone: () => void }) {
  return (
    <Command.Group>
      <Command.Item
        value={`calc:${calc.expr}`}
        onSelect={() => {
          void navigator.clipboard?.writeText(calc.text).catch(() => {});
          onDone();
        }}
        className={ITEM_CLASS}
      >
        <Calculator className="h-4 w-4 shrink-0 text-zinc-500" />
        <span className="truncate">
          {calc.expr} = <span className="font-semibold">{calc.text}</span>
        </span>
        <span className="ml-auto truncate text-xs text-zinc-500">Copy result</span>
      </Command.Item>
    </Command.Group>
  );
}

function DocsGroup({ docs, search, onGo }: { docs: DocResult[]; search: string; onGo: (href: string) => void }) {
  return (
    <Command.Group heading={`Documents matching “${search.trim()}”`} className={GROUP_CLASS}>
      {docs.slice(0, MAX_PER_GROUP).map((r) => (
        <Command.Item
          key={`doc:${r.doctype}:${r.name}`}
          value={`doc:${r.doctype}:${r.name}`}
          onSelect={() => r.doctype && r.name && onGo(`${doctypeUrl(r.doctype)}/${enc(r.name)}`)}
          className="flex cursor-pointer items-start gap-3 rounded-md px-3 py-2 text-sm data-[selected=true]:bg-zinc-100 dark:data-[selected=true]:bg-zinc-800"
        >
          <FileText className="mt-0.5 h-4 w-4 shrink-0 text-zinc-500" />
          <div className="min-w-0">
            <div className="truncate text-zinc-800 dark:text-zinc-200">{r.title || r.name}</div>
            <div className="truncate text-xs text-zinc-500">
              {r.doctype}
              {r.content ? ` · ${contentHint(r.content).slice(0, 90)}` : ""}
            </div>
          </div>
        </Command.Item>
      ))}
    </Command.Group>
  );
}

/** documents opened by exact ID, first: typing an order number goes straight to the order */
function OpenGroup({ docs, onGo }: { docs: NamedDoc[]; onGo: (href: string) => void }) {
  if (!docs.length) return null;
  return (
    <Command.Group heading="Open" className={GROUP_CLASS}>
      {docs.map((d) => (
        <Command.Item key={`open:${d.doctype}:${d.name}`} value={`open:${d.doctype}:${d.name}`} onSelect={() => onGo(`${doctypeUrl(d.doctype)}/${enc(d.name)}`)} className={ITEM_CLASS}>
          <ArrowRight className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
          <span className="min-w-0 truncate">
            Open {d.name}
            {d.title && d.title !== d.name ? <span className="text-zinc-500"> · {d.title}</span> : null}
          </span>
          <span className="ml-auto shrink-0 text-xs text-zinc-500">{d.doctype}</span>
        </Command.Item>
      ))}
    </Command.Group>
  );
}

/** what the palette offers before anything is typed: the documents last opened in this browser */
function RecentGroup({ docs, onGo }: { docs: RecentDoc[]; onGo: (href: string) => void }) {
  if (!docs.length) return null;
  return (
    <Command.Group heading="Recent" className={GROUP_CLASS}>
      {docs.map((d) => (
        <Command.Item key={`recent:${d.doctype}:${d.name}`} value={`recent:${d.doctype}:${d.name}`} onSelect={() => onGo(`${doctypeUrl(d.doctype)}/${enc(d.name)}`)} className={ITEM_CLASS}>
          <History className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
          <span className="min-w-0 truncate">
            {d.title && d.title !== d.name ? `${d.title} · ` : ""}
            <span className="tabular-nums">{d.name}</span>
          </span>
          <span className="ml-auto shrink-0 text-xs text-zinc-500">{d.doctype}</span>
        </Command.Item>
      ))}
    </Command.Group>
  );
}

const RECENT_SHOWN = 5;

/** hands what was typed to the Claude button in the top bar (components/ai/AskClaude.tsx) */
function AskClaudeGroup({ search, onDone }: { search: string; onDone: () => void }) {
  const question = search.trim();
  return (
    <Command.Group heading="Claude" className={GROUP_CLASS}>
      <Command.Item
        value="ask-claude"
        onSelect={() => {
          onDone();
          document.dispatchEvent(new CustomEvent("crema:ask-claude", { detail: { question } }));
        }}
        className={ITEM_CLASS}
      >
        <Sparkles className="h-4 w-4 shrink-0 text-zinc-500" aria-hidden="true" />
        <span className="truncate">{question ? <>Ask Claude: “{question}”</> : "Ask in Claude"}</span>
        <kbd className="ml-auto hidden text-xs text-zinc-500 sm:inline">⌘I</kbd>
      </Command.Item>
    </Command.Group>
  );
}

const THEMES = [
  ["light", "Light", Sun],
  ["dark", "Dark", Moon],
  ["system", "System", Monitor],
] as const;

function ThemeGroup({ onDone }: { onDone: () => void }) {
  const setTheme = useUIStore((s) => s.setTheme);
  return (
    <Command.Group heading="Theme" className={GROUP_CLASS}>
      {THEMES.map(([value, label, Icon]) => (
        <Command.Item
          key={value}
          value={`theme:${value}`}
          onSelect={() => {
            setTheme(value);
            onDone();
          }}
          className="flex cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-sm data-[selected=true]:bg-zinc-100 dark:data-[selected=true]:bg-zinc-800"
        >
          <Icon className="h-4 w-4 text-zinc-500" />
          <span>{label} theme</span>
        </Command.Item>
      ))}
    </Command.Group>
  );
}

function PaletteTrigger({ onOpen }: { onOpen: () => void }) {
  return (
    <button
      onClick={onOpen}
      aria-label="Search or type a command"
      className="flex items-center gap-2 rounded-md bg-zinc-100 p-1.5 sm:w-[clamp(14rem,30vw,28rem)] sm:px-3 text-sm text-zinc-500 transition-colors hover:bg-zinc-200/70 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-700"
    >
      <Search className="h-4 w-4" />
      <span className="hidden truncate sm:inline">Search or type a command</span>
      <kbd className="ml-auto hidden rounded border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] font-medium dark:border-zinc-700 dark:bg-zinc-900 sm:inline">
        ⌘K
      </kbd>
    </button>
  );
}

/** the palette's result list; mounted only while the palette is open */
/** everything the result list shows for what was typed */
function usePaletteData(search: string) {
  const q = search.trim().toLowerCase();
  const { data: ctx } = useDeskContext();
  const canCreate = useMemo(() => new Set(ctx?.perms?.can_create ?? []), [ctx]);
  const calc = useMemo(() => calculate(search), [search]);
  const index = useAwesomebarIndex();
  const { docs, searching } = useDocumentSearch(search);
  const groups = useMemo(() => buildGroups(index, canCreate, q, search), [index, q, search, canCreate]);
  const cremaApp = "crema" in ((ctx?.boot?.versions ?? {}) as Record<string, unknown>);
  const pages = useMemo(() => (q ? rank(pageEntries(cremaApp), q) : []), [q, cremaApp]);
  const byId = useIdLookup(search, cremaApp);
  // read once per opening (the palette mounts this list only while it is open)
  const [recent] = useState(() => getRecentDocs().slice(0, RECENT_SHOWN));
  const found = !!calc || !groupsEmpty(groups) || docs.length > 0 || pages.length > 0 || byId.length > 0;
  return { q, calc, docs, groups, cremaApp, pages, byId, recent, nothing: !!q && !found && !searching };
}

/** the palette's result list; mounted only while the palette is open */
function PaletteResults({ search, onGo, onClose }: { search: string; onGo: (href: string) => void; onClose: () => void }) {
  const { q, calc, docs, groups, cremaApp, pages, byId, recent, nothing } = usePaletteData(search);

  return (
    <Command.List className="max-h-[60vh] overflow-y-auto overscroll-contain p-2">
      {calc && <CalcGroup calc={calc} onDone={onClose} />}
      {q && <OpenGroup docs={byId} onGo={onGo} />}
      {!q && <RecentGroup docs={recent} onGo={onGo} />}
      <EntryGroup heading="Pages" entries={pages} onGo={onGo} />
      <EntryGroup heading="Lists" entries={groups.lists} onGo={onGo} />
      <EntryGroup heading="Create" entries={groups.creates} onGo={onGo} />
      <EntryGroup heading="Find in list" entries={groups.finds} onGo={onGo} />
      <EntryGroup heading="Reports" entries={groups.reports} onGo={onGo} />
      <EntryGroup heading={q ? "Workspaces" : "Go to workspace"} entries={groups.workspaces} onGo={onGo} />
      {q.length >= 2 && docs.length > 0 && <DocsGroup docs={docs} search={search} onGo={onGo} />}
      {cremaApp && <AskClaudeGroup search={search} onDone={onClose} />}
      {!q && <ThemeGroup onDone={onClose} />}
      {nothing && <div className="px-3 py-8 text-center text-sm text-zinc-500">No results for “{search.trim()}”</div>}
    </Command.List>
  );
}

export default function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const router = useRouter();

  const close = useCallback(() => {
    setOpen(false);
    setSearch("");
  }, []);

  useEffect(() => {
    const onToggle = () => setOpen((o) => !o);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("crema:command-palette", onToggle);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("crema:command-palette", onToggle);
      document.removeEventListener("keydown", onKey);
    };
  }, [close]);

  const go = useCallback(
    (href: string) => {
      close();
      router.push(href);
    },
    [close, router],
  );

  return (
    <>
      <PaletteTrigger onOpen={() => setOpen(true)} />

      {open && (
        <div
          role="presentation"
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 px-4 backdrop-blur-[2px]"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div className="mt-[12vh] w-full max-w-xl overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-2xl dark:border-zinc-700 dark:bg-zinc-900">
            <Command shouldFilter={false} loop className="flex flex-col">
              <div className="flex items-center gap-3 border-b border-zinc-200 px-4 dark:border-zinc-700">
                <Search className="h-4 w-4 shrink-0 text-zinc-500" />
                <Command.Input
                  autoFocus
                  value={search}
                  onValueChange={setSearch}
                  placeholder="Search for anything — e.g. Sales Order, new customer, a document name"
                  className="h-12 w-full bg-transparent text-sm text-zinc-900 outline-none placeholder:text-zinc-500 dark:text-zinc-100"
                />
                <kbd className="rounded border border-zinc-200 px-1.5 py-0.5 text-[10px] text-zinc-500 dark:border-zinc-700">ESC</kbd>
              </div>

              <PaletteResults search={search} onGo={go} onClose={close} />

              <div className="flex items-center gap-4 border-t border-zinc-200 px-4 py-2 text-[11px] text-zinc-500 dark:border-zinc-700">
                <span>↑↓ navigate</span>
                <span>↵ open</span>
                <span>esc close</span>
              </div>
            </Command>
          </div>
        </div>
      )}
    </>
  );
}
