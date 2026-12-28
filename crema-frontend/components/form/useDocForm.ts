"use client";

/**
 * DocForm's document state: loads the doc + docinfo, creates one FormController per form instance once meta, context
 * and the doc are known, follows realtime updates (Desk form.js doc_update / form_viewers.js) and warns before
 * leaving with unsaved changes.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { FormController, newFormDoc } from "@/lib/form/FormController";
import { attachDoctypeAdapters } from "@/lib/form/adapters";
import { DeskError, getDoc, type Doc, type DocInfo } from "@/lib/frappe/form";
import { takePrefill } from "@/lib/form/prefill";
import { defaultState, getWorkflow } from "@/lib/form/workflow";
import { addRecentDoc } from "@/lib/utils/recentDocs";
import { useDocRealtime } from "@/lib/services/realtime";
import type { DocTypeMeta } from "@/lib/frappe/types";
import type { DeskContext } from "@/app/api/desk/context/route";
import { appBundleHelpers, installedAppsOf, type HelperScript } from "@/lib/desk-runtime/appHelpers";

export type Loaded = { doc: Doc; docinfo: DocInfo };
type Metas = { meta: DocTypeMeta; children: DocTypeMeta[] };

function makeController(metas: Metas, ctx: DeskContext, base: Doc, isNew: boolean, docinfo: DocInfo | undefined, navigate: (href: string) => void, helpers: HelperScript[]) {
  // Desk set_default_state: a new doc starts in the workflow state for docstatus 0
  const wfNew = isNew ? getWorkflow(metas.meta) : null;
  const doc = wfNew && !base[wfNew.workflow_state_field] ? { ...base, [wfNew.workflow_state_field]: defaultState(wfNew, 0) ?? undefined } : base;
  const c = new FormController(metas.meta, metas.children, doc, {
    user: ctx.user,
    full_name: ctx.full_name,
    roles: ctx.roles,
    defaults: ctx.defaults,
    sysdefaults: ctx.sysdefaults,
    perms: ctx.perms,
    developer_mode: ctx.developer_mode,
    boot: ctx.boot,
    navigate,
  });
  c.setDocinfo(docinfo);
  attachDoctypeAdapters(c);
  c.loadScripts(helpers);
  return c;
}

/** Desk route_options: ?field=value on the URL is applied after load (fires field events, e.g. Customize Form ?doc_type=X) */
const routeOptionsOf = (meta: DocTypeMeta) => [...new URLSearchParams(window.location.search).entries()].filter(([k]) => meta.fields?.some((f) => f.fieldname === k));
async function applyRouteOptions(c: FormController, routeOptions: Array<[string, string]>) {
  for (const [k, v] of routeOptions) {
    // one at a time, in URL order: each set_value runs that field's events like Desk
    // react-doctor-disable-next-line async-await-in-loop
    await c.set_value(k, v);
  }
}

const noopSubscribe = () => () => {};

/** every script the form runs (its own JS, its child tables', Client Scripts): what decides the app helpers it needs */
const formScriptText = (metas: Metas) => [metas.meta, ...metas.children].map((m) => `${(m as { __js?: string }).__js ?? ""}\n${(m as { __custom_js?: string }).__custom_js ?? ""}`).join("\n");

/** the app bundle helpers (hrms.*) the form's scripts name, loaded before the scripts run (Desk: app_include_js) */
function useFormHelpers(metas: Metas | undefined, ctx: DeskContext | undefined) {
  const [loaded, setLoaded] = useState<{ key: Metas; helpers: HelperScript[] } | null>(null);
  useEffect(() => {
    if (!metas || !ctx) return;
    let cancelled = false;
    const apps = installedAppsOf(ctx.boot) ?? [];
    void appBundleHelpers(formScriptText(metas), apps)
      .catch(() => [])
      .then((helpers) => !cancelled && setLoaded({ key: metas, helpers }));
    return () => {
      cancelled = true;
    };
  }, [metas, ctx]);
  return loaded && loaded.key === metas ? loaded.helpers : null;
}

export function useDocForm(doctype: string, name: string | undefined, metas: Metas | undefined, ctx: DeskContext | undefined) {
  const router = useRouter();
  const isNew = !name;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [loadError, setLoadError] = useState<{ message: string; status?: number } | null>(null);
  const [prefill] = useState<Record<string, unknown>>(() => (name ? {} : takePrefill(doctype)));

  const load = useCallback(async () => {
    if (!name) return;
    try {
      const r = await getDoc(doctype, name);
      setLoaded(r);
      setLoadError(null);
    } catch (e) {
      setLoadError({ message: e instanceof Error ? e.message : "Failed to load document", status: e instanceof DeskError ? e.status : undefined });
    }
  }, [doctype, name]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- async fetch; state is set after the await
    void load();
  }, [load]);

  // remembered for ⌘K Recent and the home, with the title the list shows (the DocType's title field)
  useEffect(() => {
    if (!loaded || !metas) return;
    const tf = typeof metas.meta.title_field === "string" ? metas.meta.title_field : "";
    const t = tf ? loaded.doc[tf] : loaded.doc.title;
    addRecentDoc({ doctype, name: loaded.doc.name, title: typeof t === "string" && t ? t : undefined });
  }, [loaded, metas, doctype]);

  // One controller per form instance, created once meta, context and the doc are known
  const ctlRef = useRef<FormController | null>(null);
  const [ctl, setCtl] = useState<FormController | null>(null);
  const helpers = useFormHelpers(metas, ctx);
  useEffect(() => {
    if (!metas || !ctx || !helpers || ctlRef.current) return;
    if (!isNew && !loaded) return;
    const base = isNew ? newFormDoc(metas.meta, ctx, prefill) : loaded!.doc;
    const c = makeController(metas, ctx, base, isNew, loaded?.docinfo, (href) => router.push(href), helpers);
    ctlRef.current = c;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time controller creation once inputs are ready
    setCtl(c);
  }, [metas, ctx, helpers, loaded, isNew, prefill, router]);

  // Desk form.js render_form: the layout is drawn (refresh_fields) before setup / onload / refresh run, so a handler
  // can reach the form's DOM (shift_assignment_tool.js: [data-fieldname="select_rows_section"] .section-head).
  // This effect runs after the commit that first renders the controller's form.
  useEffect(() => {
    if (!ctl || !metas) return;
    const routeOptions = routeOptionsOf(metas.meta);
    void ctl.runLoadEvents(true).then(() => applyRouteOptions(ctl, routeOptions));
    // once per controller: metas is the same object for its lifetime
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctl]);

  // Later reloads (Reload / after cancel) feed the same controller
  useEffect(() => {
    const c = ctlRef.current;
    if (loaded && c && c.docname === loaded.doc.name && c.getDoc().modified !== loaded.doc.modified) {
      c.load(loaded.doc);
      void c.runLoadEvents(false);
    }
  }, [loaded]);

  // the server's per-document permissions/shares feed frm.perm
  useEffect(() => {
    ctlRef.current?.setDocinfo(loaded?.docinfo);
  }, [loaded, ctl]);

  const snap = useSyncExternalStore(ctl?.subscribe ?? noopSubscribe, () => ctl?.snapshot() ?? null, () => null);

  // Realtime: reload a clean form when someone else saves, warn on a dirty one; show who else has it open
  const [conflict, setConflict] = useState<string | null>(null);
  const [viewers, setViewers] = useState<string[]>([]);
  useDocRealtime(isNew ? undefined : doctype, isNew ? undefined : name, {
    onUpdate: (e) => {
      const c = ctlRef.current;
      if (!c || !e.modified || e.modified === c.getDoc().modified) return;
      if (c.isDirty()) setConflict(String(e.modified));
      else void load();
    },
    onViewers: (users) => setViewers(users.filter((u) => u !== ctx?.user)),
  });
  const [prevLoaded, setPrevLoaded] = useState(loaded);
  if (prevLoaded !== loaded) {
    setPrevLoaded(loaded);
    setConflict(null);
  }

  // Warn before leaving with unsaved changes (Desk does the same)
  const dirty = !!snap?.dirty;
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [dirty]);

  return { ctlRef, ctl, snap, loaded, setLoaded, load, loadError, conflict, viewers };
}
