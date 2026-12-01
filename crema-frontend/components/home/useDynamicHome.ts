"use client";

/**
 * The dynamic home's card list (docs/PHASE2_DESIGN.md § 4.1): signals → ranked DocTypes (lib/home/rank.ts) →
 * cards. Nothing is configured: which cards appear, and in what order, comes from the user's permissions and what
 * they actually do. "Needs you" always comes first; Workspaces always last.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { frappeMethod } from "@/lib/frappe/client";
import { chartIsEmpty, dashboardChartQuery, numberCardQuery } from "@/lib/hooks/useDashboardChart";
import { rankDoctypes, type Ranked, type UsageEvent } from "@/lib/home/rank";
import { orderNow, type SavedOrder } from "@/lib/home/stableOrder";
import { fetchCharts, fetchEvents, fetchNumberCards, fetchStatusCounts, type CardRef, type EventItem, type StatusCount } from "./homeApi";
import { useMyWork } from "./useMyWork";
import { docHref, parseFrappeDate, type Shortcut, type WorkItem } from "./data";

export type CardSize = 2 | 4 | 6 | 12;

export type HomeCard =
  | { id: "needs-you"; type: "needs-you"; title: string; size: CardSize; score: number; items: WorkItem[] }
  | { id: "quick-create"; type: "quick-create"; title: string; size: CardSize; score: number; doctypes: string[] }
  | { id: "continue"; type: "continue"; title: string; size: CardSize; score: number; items: WorkItem[] }
  | { id: string; type: "kpi"; title: string; size: CardSize; score: number; card: CardRef }
  | { id: string; type: "status"; title: string; size: CardSize; score: number; doctype: string; counts: StatusCount[] }
  | { id: string; type: "chart"; title: string; size: CardSize; score: number; card: CardRef }
  | { id: "today"; type: "today"; title: string; size: CardSize; score: number; events: EventItem[] }
  | { id: "recent"; type: "recent"; title: string; size: CardSize; score: number; items: WorkItem[] };

/**
 * stored in user_settings "Crema Home" (§ 4.1.8). `shown` / `unpinned` undo a role default's hide / pin for this user.
 */
export interface HomeLayout {
  pinned: string[];
  hidden: string[];
  shown?: string[];
  unpinned?: string[];
}
const LAYOUT_KEY = "Crema Home";
const EMPTY_LAYOUT: HomeLayout = { pinned: [], hidden: [] };

/** what the Crema Frappe app learns on the server (crema.api.home.get_profile); null without the app */
export interface HomeProfile {
  usage: { doctypes: Record<string, number>; reports: Record<string, number>; events: number };
  prior: Record<string, number>;
  role_default: { role: string; pinned: string[]; hidden: string[] } | null;
  claude_drafts: Array<{ doctype: string; name: string; title: string; created: string }>;
  can_publish: boolean;
}

export function useHomeProfile(user: string) {
  return useQuery({
    queryKey: ["home", "profile", user],
    enabled: !!user,
    staleTime: 60_000,
    retry: false,
    // a site without the Crema app answers 404 / "not whitelisted": the home works without it
    queryFn: () => frappeMethod<HomeProfile>("crema.api.home.get_profile").catch(() => null),
  });
}

/** precedence (§ 4.1.8): the user's own pins and hides, then the role default, then the learned order */
export function effectiveLayout(own: HomeLayout, role: HomeProfile["role_default"]): HomeLayout {
  const shown = new Set(own.shown ?? []);
  const unpinned = new Set(own.unpinned ?? []);
  const ownHidden = new Set(own.hidden);
  const ownPinned = new Set(own.pinned);
  const pinned = [...own.pinned, ...(role?.pinned ?? []).filter((id) => !ownPinned.has(id) && !ownHidden.has(id) && !unpinned.has(id))];
  const hidden = [...own.hidden, ...(role?.hidden ?? []).filter((id) => !ownHidden.has(id) && !ownPinned.has(id) && !shown.has(id))];
  return { pinned, hidden };
}

const ORDER_KEY = (user: string) => `crema:home-order:${user}`;
function readOrder(user: string): SavedOrder | null {
  try {
    const raw = window.localStorage.getItem(ORDER_KEY(user));
    const p = raw ? (JSON.parse(raw) as SavedOrder) : null;
    return p && Array.isArray(p.ids) && typeof p.at === "number" ? p : null;
  } catch {
    return null;
  }
}

const WEEK = 7 * 86_400_000;
const MAX_KPIS = 4;
const MAX_CHARTS = 2;
const MAX_STATUS = 2;

function usageEvents(waiting: WorkItem[], drafts: WorkItem[], recent: WorkItem[], visited: Array<{ doctype?: string; count?: number }>): UsageEvent[] {
  const events: UsageEvent[] = [];
  for (const w of waiting) events.push({ doctype: w.doctype, kind: "workflow", at: w.at });
  for (const d of drafts) events.push({ doctype: d.doctype, kind: "created", at: d.at });
  for (const r of recent) events.push({ doctype: r.doctype, kind: r.kind === "edited" ? "edited" : "opened", at: r.at });
  // Desk's route history: one event per visit, capped so one busy list doesn't drown the rest
  for (const v of visited) for (let i = 0; i < Math.min(5, v.count ?? 1); i++) if (v.doctype) events.push({ doctype: v.doctype, kind: "visited" });
  return events;
}

/** creatable DocTypes for Quick create: by score, then workspace "New" shortcuts, then submittable ones */
function quickCreate(ranked: Ranked[], canCreate: ReadonlySet<string>, shortcuts: Shortcut[], canSubmit: ReadonlySet<string>, max = 6): string[] {
  const out: string[] = [];
  const add = (dt?: string) => dt && canCreate.has(dt) && !out.includes(dt) && out.length < max && out.push(dt);
  ranked.forEach((r) => add(r.doctype));
  shortcuts.forEach((s) => add(s.doctype));
  [...canSubmit].sort().forEach(add);
  return out;
}

export function useHomeLayout(user: string, role: HomeProfile["role_default"] = null) {
  const qc = useQueryClient();
  const key = useMemo(() => ["home-layout", user], [user]);
  const { data } = useQuery({
    queryKey: key,
    enabled: !!user,
    staleTime: Infinity,
    queryFn: async (): Promise<HomeLayout> => {
      const raw = await frappeMethod<unknown>("frappe.model.utils.user_settings.get", { doctype: LAYOUT_KEY });
      try {
        const p = typeof raw === "string" ? (JSON.parse(raw) as Partial<HomeLayout>) : ((raw ?? {}) as Partial<HomeLayout>);
        const arr = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
        return { pinned: arr(p.pinned), hidden: arr(p.hidden), shown: arr(p.shown), unpinned: arr(p.unpinned) };
      } catch {
        return EMPTY_LAYOUT;
      }
    },
  });
  const layout = data ?? EMPTY_LAYOUT;
  const save = useCallback(
    (next: HomeLayout) => {
      // cards glide to their new places where the browser has View Transitions (and the user allows motion)
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (document.startViewTransition && !calm) {
        // the "after" snapshot is taken when the callback's promise settles. Frames are paused during the update,
        // so wait on a timer: React's scheduler (a message channel) commits the new order before it fires
        document.startViewTransition(() => {
          qc.setQueryData(key, next);
          return new Promise<void>((done) => setTimeout(done, 20));
        });
      } else qc.setQueryData(key, next);
      void frappeMethod("frappe.model.utils.user_settings.save", { doctype: LAYOUT_KEY, user_settings: JSON.stringify(next) }).catch(() => undefined);
    },
    [qc, key],
  );
  const effective = useMemo(() => effectiveLayout(layout, role), [layout, role]);
  const without = (list: string[] | undefined, id: string) => (list ?? []).filter((x) => x !== id);
  const rolePins = new Set(role?.pinned ?? []);
  const roleHides = new Set(role?.hidden ?? []);
  return {
    /** what to show: own pins and hides over the role default */
    layout: effective,
    /** the user's own choices, which "Publish for role" publishes */
    own: layout,
    togglePin: (id: string) =>
      effective.pinned.includes(id)
        ? save({ ...layout, pinned: without(layout.pinned, id), unpinned: rolePins.has(id) ? [...without(layout.unpinned, id), id] : layout.unpinned })
        : save({ ...layout, pinned: [...layout.pinned, id], unpinned: without(layout.unpinned, id) }),
    hide: (id: string) => save({ ...layout, pinned: without(layout.pinned, id), hidden: [...without(layout.hidden, id), id], shown: without(layout.shown, id) }),
    restore: (id: string) => save({ ...layout, hidden: without(layout.hidden, id), shown: roleHides.has(id) ? [...without(layout.shown, id), id] : layout.shown }),
    reset: () => save(EMPTY_LAYOUT),
  };
}

export function useDynamicHome() {
  const work = useMyWork();
  const { session, waiting, drafts, recent, shortcuts } = work;
  const { user, canRead, canCreate, canSubmit, visited } = session;
  const [now] = useState(() => Date.now());
  const profile = useHomeProfile(user);

  const ranked = useMemo(() => {
    if (!user || waiting.isPending || profile.isPending) return null;
    const p = profile.data;
    return rankDoctypes({
      server: p ? { usage: p.usage.doctypes, events: p.usage.events } : null,
      rolePrior: p?.prior,
      events: usageEvents(waiting.data ?? [], drafts, recent, visited),
      canRead,
      canSubmit,
      shortcuts: (shortcuts.data?.shortcuts ?? []).map((s) => s.doctype ?? ""),
      now,
    });
  }, [user, waiting.isPending, profile.isPending, profile.data, waiting.data, drafts, recent, visited, canRead, canSubmit, shortcuts.data, now]);

  const top = useMemo(() => (ranked ?? []).slice(0, 8).map((r) => r.doctype), [ranked]);
  const scoreOf = useMemo(() => new Map((ranked ?? []).map((r) => [r.doctype, r.score])), [ranked]);

  const qcl = useQueryClient();
  // KPI values and chart data are fetched before the grid paints (into the cache NumberCard / ChartCard read), so
  // cards don't arrive one by one and push each other around, and charts with nothing to draw are left out
  const kpis = useQuery({
    queryKey: ["home", "kpis", user, top],
    enabled: !!ranked,
    staleTime: 60_000,
    queryFn: async () => {
      const cards = (await fetchNumberCards(user, top)).slice(0, MAX_KPIS);
      await Promise.all(cards.map((c) => qcl.prefetchQuery(numberCardQuery(c.name))));
      return cards;
    },
  });
  const charts = useQuery({
    queryKey: ["home", "charts", user, top],
    enabled: !!ranked,
    staleTime: 60_000,
    queryFn: async () => {
      const candidates = (await fetchCharts(user, top)).slice(0, MAX_CHARTS * 2);
      const withData = await Promise.all(candidates.map((c) => qcl.fetchQuery(dashboardChartQuery(c.name)).then((d) => (chartIsEmpty(d) ? null : c), () => null)));
      return withData.filter((c): c is CardRef => !!c).slice(0, MAX_CHARTS);
    },
  });
  // status counts for the top DocTypes that have no Number Card of their own
  const statusDoctypes = useMemo(() => {
    if (!kpis.data) return null;
    const withCard = new Set(kpis.data.map((k) => k.doctype));
    return top.slice(0, 4).filter((d) => !withCard.has(d));
  }, [kpis.data, top]);
  const status = useQuery({
    queryKey: ["home", "status", user, statusDoctypes],
    enabled: !!statusDoctypes,
    staleTime: 60_000,
    queryFn: async () => {
      const all = await Promise.all((statusDoctypes ?? []).map(async (doctype) => ({ doctype, counts: await fetchStatusCounts(doctype).catch(() => null) })));
      return all.filter((s): s is { doctype: string; counts: StatusCount[] } => !!s.counts?.length).slice(0, MAX_STATUS);
    },
  });
  const events = useQuery({ queryKey: ["home", "events", user], enabled: !!user && canRead.has("Event"), staleTime: 60_000, queryFn: () => fetchEvents() });

  const learned = useMemo<HomeCard[]>(() => {
    const out: HomeCard[] = [];
    const dtScore = (dt: string) => 0.3 + 0.6 * (scoreOf.get(dt) ?? 0);
    const qc = ranked ? quickCreate(ranked, canCreate, shortcuts.data?.shortcuts ?? [], canSubmit) : [];
    if (qc.length) out.push({ id: "quick-create", type: "quick-create", title: "Quick create", size: 4, score: 0.95, doctypes: qc });
    const cont = [...drafts, ...recent.filter((r) => r.kind === "edited" && (r.at ?? 0) > now - WEEK)];
    const seen = new Set<string>();
    const contItems = cont.filter((i) => !seen.has(`${i.doctype}/${i.name}`) && seen.add(`${i.doctype}/${i.name}`)).slice(0, 6);
    if (contItems.length) out.push({ id: "continue", type: "continue", title: "Continue", size: 4, score: 0.9, items: contItems });
    for (const k of (kpis.data ?? []).slice(0, MAX_KPIS)) out.push({ id: `kpi:${k.name}`, type: "kpi", title: k.label, size: 2, score: dtScore(k.doctype), card: k });
    for (const s of status.data ?? []) out.push({ id: `status:${s.doctype}`, type: "status", title: s.doctype, size: 2, score: dtScore(s.doctype), doctype: s.doctype, counts: s.counts });
    for (const c of (charts.data ?? []).slice(0, MAX_CHARTS)) out.push({ id: `chart:${c.name}`, type: "chart", title: c.label, size: 6, score: dtScore(c.doctype) - 0.05, card: c });
    const ev = events.data ?? [];
    if (ev.length) {
      out.push({ id: "today", type: "today", title: "Today and this week", size: 4, score: ev.some((e) => e.isToday) ? 0.88 : 0.4, events: ev });
    }
    const rec = recent.slice(0, 8);
    if (rec.length) out.push({ id: "recent", type: "recent", title: "Recent", size: 4, score: 0.5, items: rec });
    out.sort((a, b) => b.score - a.score);
    return out;
  }, [ranked, canCreate, canSubmit, shortcuts.data, drafts, recent, now, kpis.data, status.data, charts.data, events.data, scoreOf]);

  // drafts Claude made for the user wait for them like approvals do (they review and submit in Crema)
  const needsYou = useMemo<WorkItem[]>(() => {
    const fromClaude: WorkItem[] = (profile.data?.claude_drafts ?? []).map((d) => ({
      key: `claude:${d.doctype}:${d.name}`,
      kind: "draft",
      doctype: d.doctype,
      name: d.name,
      title: d.title || d.name,
      href: docHref(d.doctype, d.name),
      status: "Draft from Claude",
      detail: `${d.doctype} · review and submit`,
      at: parseFrappeDate(d.created),
    }));
    const seen = new Set(fromClaude.map((d) => `${d.doctype}/${d.name}`));
    return [...(waiting.data ?? []).filter((w) => !seen.has(`${w.doctype}/${w.name}`)), ...fromClaude];
  }, [profile.data, waiting.data]);

  // one paint for the first screen: wait for every card source (each settles even on error)
  const pending = (q: { isPending: boolean; fetchStatus: string }) => q.isPending && q.fetchStatus !== "idle";
  const loading = !ranked || pending(kpis) || pending(charts) || pending(status) || pending(events) || !statusDoctypes;

  // the learned order holds for 10 minutes, and a card moves only by 2 places or more (lib/home/stableOrder.ts)
  const [savedOrder] = useState(() => (typeof window === "undefined" || !user ? null : readOrder(user)));
  // only once every source is in, so a half-loaded list is never what gets remembered
  const order = useMemo(() => (loading || !learned.length ? null : orderNow(savedOrder, learned.map((c) => c.id), now)), [loading, learned, savedOrder, now]);
  useEffect(() => {
    if (!order || !user) return;
    try {
      window.localStorage.setItem(ORDER_KEY(user), JSON.stringify(order));
    } catch {
      // private window: the order just isn't remembered
    }
  }, [order, user]);
  const cards = useMemo<HomeCard[]>(() => {
    const byId = new Map(learned.map((c) => [c.id, c]));
    const sorted = order ? order.ids.map((id) => byId.get(id)).filter((c): c is HomeCard => !!c) : learned;
    // obligations before habits: Needs you is always first, even when empty ("All clear")
    return [{ id: "needs-you", type: "needs-you", title: "Needs you", size: 4, score: 1, items: needsYou }, ...sorted];
  }, [learned, order, needsYou]);

  return { work, cards, ranked, loading, profile: profile.data ?? null };
}
