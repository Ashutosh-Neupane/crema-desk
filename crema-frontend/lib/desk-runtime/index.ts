/**
 * Desk runtime — a `frappe` compatibility layer for running the apps' own
 * client JavaScript (DocType __list_js / __js, Client Scripts) in Crema, the
 * same code Desk runs. Scripts are evaluated inside a scope that provides
 * `frappe`, `__`, `flt`, `cint`, `cstr`, `locals`, `erpnext.*` (via
 * frappe.provide) and a no-op jQuery; unknown globals resolve to the real
 * global or `undefined`, so one bad script can't take the page down.
 *
 * What's covered grows as views need it; anything DOM-specific is a no-op.
 */
import { markdownToHtml } from "@/lib/frappe/markdown";
import { toast } from "sonner";
import { deskCall, deskCallSync } from "@/lib/frappe/form";
import { showServerMessages } from "./serverMessages";
import { fetchDoctypeMetaClient } from "@/lib/frappe/doctype";
import type { DocTypeMeta, DocField } from "@/lib/frappe/types";
import { MultiSelectDialog } from "./multiSelect";
import { makeLenientJQuery } from "./jquery";
import { makeMicrotemplate } from "./microtemplate";
import { DataTable } from "./dataTable";
import { makeControlFactory } from "./makeControl";
import { deskRouteToUrl, deskSlug } from "@/lib/navigation/deskRoute";
import { DeskDialog, confirm as deskConfirm, prompt as deskPrompt } from "./dialogs";
import * as fmt from "@/lib/frappe/format";
import { PREFILL_KEY } from "@/lib/form/prefill";
import { doctypeUrl } from "@/lib/navigation/deskUrl";

export interface RuntimeContext {
  user: string;
  full_name?: string;
  roles?: string[];
  defaults?: Record<string, unknown>;
  sysdefaults?: Record<string, unknown>;
  /** extra frappe.boot keys (party_account_types, current_fiscal_year, …) */
  boot?: Record<string, unknown>;
  /** boot.user permission lists (can_create, in_create, …) */
  perms?: Record<string, string[]>;
  /** boot.docs the context keeps ({ Currency: { INR: {…} }, Company: {…} }) → frappe.boot.docs as Desk has it */
  docs?: Record<string, Record<string, Record<string, unknown>>>;
  developer_mode?: boolean;
  /** metas known to the page (parent + children) for frappe.meta.* */
  metas?: Record<string, DocTypeMeta>;
  navigate?: (href: string) => void;
  /** docs a frappe.call({ doc }) returned (request.js syncs them into locals; the open form reloads its own) */
  onDocs?: (docs: Array<Record<string, unknown>>) => void;
}

type Handler = (...args: unknown[]) => unknown;

/** frappe.boot.docs: a flat list with doctype ":Currency" / ":Company" (erpnext.get_presentation_currency_list reads it) */
function bootDocs(docs: RuntimeContext["docs"]): Array<Record<string, unknown>> {
  return Object.entries(docs ?? {}).flatMap(([dt, byName]) => Object.values(byName).map((d) => ({ ...d, doctype: `:${dt}` })));
}
/** the boot docs as Desk's locals hold them: { ":Company": { "<name>": {…} }, … } */
function bootLocals(docs: RuntimeContext["docs"]): Record<string, Record<string, Record<string, unknown>>> {
  return Object.fromEntries(Object.entries(docs ?? {}).map(([dt, byName]) => [`:${dt}`, Object.fromEntries(Object.entries(byName).map(([n, d]) => [n, { ...d, doctype: `:${dt}` }]))]));
}
export type FormHandlers = Map<string, Map<string, Handler[]>>;

// ── numbers / strings (frappe/public/js/frappe/utils/number_format.js) ──────
/** Desk's flt: strips the site's number groups, rounds with System Settings' rounding method */
export function flt(v: unknown, precision?: number | null, numberFormat?: string, roundingMethod?: string): number {
  return fmt.flt(v, precision, numberFormat, roundingMethod);
}
export const cint = (v: unknown) => Math.trunc(flt(v)) || 0;
export const cstr = (v: unknown) => (v == null ? "" : String(v));
export const in_list = (list: unknown[], item: unknown) => Array.isArray(list) && list.includes(item);

export function __(text: unknown, replace?: unknown[]): string {
  let s = cstr(text);
  if (Array.isArray(replace)) replace.forEach((r, i) => (s = s.replaceAll(`{${i}}`, cstr(r))));
  return s;
}

// ── dates (frappe.datetime) ─────────────────────────────────────────────────
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toDate = (v: unknown) => (v instanceof Date ? v : new Date(String(v ?? "").replace(" ", "T").slice(0, 19) || Date.now()));

function makeDatetime(_ctx: RuntimeContext) {
  const dt = {
    get_today: () => ymd(new Date()),
    nowdate: () => ymd(new Date()),
    now_date: () => ymd(new Date()),
    now_time: () => new Date().toTimeString().slice(0, 8),
    now_datetime: () => `${ymd(new Date())} ${new Date().toTimeString().slice(0, 8)}`,
    system_datetime: () => `${ymd(new Date())} ${new Date().toTimeString().slice(0, 8)}`,
    str_to_obj: (s: unknown) => toDate(s),
    obj_to_str: (d: unknown) => ymd(toDate(d)),
    get_datetime_as_string: (d: unknown) => `${ymd(toDate(d))} ${toDate(d).toTimeString().slice(0, 8)}`,
    /** days between d1 and d2 (default today) — frappe.datetime.get_diff */
    get_diff: (d1: unknown, d2?: unknown) => {
      const a = new Date(ymd(toDate(d1)));
      const b = new Date(ymd(d2 ? toDate(d2) : new Date()));
      return Math.round((a.getTime() - b.getTime()) / 86400000);
    },
    get_day_diff: (d1: unknown, d2: unknown) => dt.get_diff(d1, d2),
    add_days: (d: unknown, n: number) => {
      const x = toDate(d);
      x.setDate(x.getDate() + cint(n));
      return ymd(x);
    },
    add_months: (d: unknown, n: number) => {
      const x = toDate(d);
      x.setMonth(x.getMonth() + cint(n));
      return ymd(x);
    },
    month_start: () => ymd(new Date(new Date().getFullYear(), new Date().getMonth(), 1)),
    month_end: () => ymd(new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0)),
    year_start: () => `${new Date().getFullYear()}-01-01`,
    year_end: () => `${new Date().getFullYear()}-12-31`,
    str_to_user: (s: unknown, onlyTime?: boolean, onlyDate?: boolean) => fmt.strToUser(s, onlyTime, onlyDate),
    user_to_str: (s: unknown, onlyTime?: boolean) => fmt.userToStr(s, onlyTime),
    convert_to_user_tz: (s: unknown) => fmt.convertToUserTz(s),
    convert_to_system_tz: (s: unknown) => fmt.convertToSystemTz(s),
    get_user_date_fmt: () => fmt.userDateFormat(),
    get_user_time_fmt: () => fmt.userTimeFormat(),
    comment_when: (s: unknown) => cstr(s),
  };
  return dt;
}

// ── guess_style (frappe.utils.guess_style) ──────────────────────────────────
const hasWord = (words: string[], text: string) => words.some((w) => new RegExp(`\\b${w}\\b`, "i").test(text));
export function guessColour(text: unknown): string {
  const t = cstr(text);
  if (!t) return "gray";
  if (hasWord(["Pending", "Review", "Medium", "Not Approved"], t)) return "amber";
  if (hasWord(["Open", "Urgent", "High", "Failed", "Rejected", "Error"], t)) return "red";
  if (hasWord(["Closed", "Finished", "Converted", "Completed", "Complete", "Confirmed", "Approved", "Yes", "Active", "Available", "Paid", "Success"], t)) return "green";
  if (hasWord(["Submitted"], t)) return "blue";
  return "gray";
}

/** Chainable no-op stand-in for jQuery so DOM-oriented scripts don't throw. */
function makeJQueryStub(): unknown {
  const chain: unknown = new Proxy(function () {}, {
    get: (_t, p) => {
      if (p === "length") return 0;
      if (p === Symbol.iterator) return function* () {};
      if (p === "then") return undefined;
      return chain;
    },
    apply: () => chain,
  });
  const $ = Object.assign((..._args: unknown[]) => chain, {
    extend: (...objs: Record<string, unknown>[]) => {
      const deep = typeof objs[0] === "boolean";
      const list = (deep ? objs.slice(1) : objs) as Record<string, unknown>[];
      return Object.assign(list[0] ?? {}, ...list.slice(1));
    },
    each: (obj: unknown, fn: (k: unknown, v: unknown) => unknown) => {
      if (Array.isArray(obj)) obj.forEach((v, i) => fn(i, v));
      else if (obj && typeof obj === "object") Object.entries(obj).forEach(([k, v]) => fn(k, v));
    },
    map: (arr: unknown[], fn: (v: unknown, i: number) => unknown) => (arr ?? []).map(fn).filter((x) => x != null),
    isEmptyObject: (o: unknown) => !o || Object.keys(o as object).length === 0,
    isArray: Array.isArray,
    isPlainObject: (o: unknown) => !!o && typeof o === "object" && !Array.isArray(o),
    inArray: (v: unknown, arr: unknown[]) => (arr ?? []).indexOf(v),
    trim: (s: unknown) => cstr(s).trim(),
    when: (...p: unknown[]) => Promise.all(p),
    Deferred: () => {
      let resolve!: (v?: unknown) => void;
      const promise = new Promise((r) => (resolve = r));
      return Object.assign(promise, { resolve, promise: () => promise });
    },
  });
  return $;
}

/** Chainable no-op: callable, constructible, any property → itself */
export const NOOP: unknown = new Proxy(function () {}, {
  get: (_t, p) => (p === "prototype" ? {} : p === Symbol.toPrimitive ? () => "" : p === "then" || p === Symbol.iterator ? undefined : NOOP),
  apply: () => undefined,
  // `new frappe.RoleEditor(...)` → an object whose methods are no-ops too
  construct: () => NOOP as object,
});

/**
 * Namespace proxy: real members as-is, missing ones → NOOP. `deep` also wraps
 * nested namespaces (erpnext.utils.*); frappe is shallow so data maps like
 * frappe.listview_settings[dt] still return undefined for missing keys.
 */
export function lenient(obj: Record<string, unknown>, deep = true): Record<string, unknown> {
  return new Proxy(obj, {
    get(target, prop) {
      if (typeof prop === "symbol") return (target as Record<symbol, unknown>)[prop];
      if (!(prop in target)) return NOOP;
      const v = target[prop];
      // only plain namespaces are wrapped: class instances, DOM nodes, Maps keep their own `this`
      const plain = !!v && typeof v === "object" && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
      return deep && plain ? lenient(v as Record<string, unknown>) : v;
    },
  });
}

export interface Runtime {
  frappe: Record<string, unknown> & {
    listview_settings: Record<string, Record<string, unknown>>;
    ui: { form: { handlers: FormHandlers } };
  };
  globals: Record<string, unknown>;
  /** Evaluate app/client JS; errors are caught and reported, never thrown */
  evalScript: (code: string, label: string) => boolean;
  /** Evaluate a JS expression in the runtime scope (Desk: frappe.utils.eval); `eval:` prefix allowed. Errors → undefined */
  evalExpr: (expr: string, label?: string) => unknown;
  /** resolves once no frappe.call of this runtime is in flight (Desk frappe.after_ajax) */
  afterAjax: () => Promise<void>;
}

export function createRuntime(ctx: RuntimeContext): Runtime {
  const handlers: FormHandlers = new Map();
  const globals: Record<string, unknown> = {};
  const datetime = makeDatetime(ctx);
  const metas = ctx.metas ?? {};
  const getField = (dt: string, fn: string): DocField | undefined => metas[dt]?.fields?.find((f) => f.fieldname === fn);

  const provide = (ns: string) => {
    let obj = globals;
    for (const part of ns.split(".")) {
      if (!(part in obj) || obj[part] == null) obj[part] = {};
      obj = obj[part] as Record<string, unknown>;
    }
    return obj;
  };

  // calls in flight, for frappe.after_ajax (query_report.js reads a report's filters only after the calls its
  // script started — erpnext.utils.add_dimensions adds the accounting dimension filters in a callback)
  const inflight = new Set<Promise<unknown>>();
  const afterAjax = async () => {
    while (inflight.size) await Promise.allSettled([...inflight]);
  };
  // request.js: a callback that throws is logged ("Unable to handle success response"), not shown to the user;
  // employee_leave_balance.js reads data.message[0] of an empty reply when the site has no Leave Period
  const runCallback = (cb: ((r: unknown) => void) | undefined, env: unknown) => {
    try {
      cb?.(env);
    } catch (e) {
      console.error("[desk-runtime] frappe.call callback failed", e);
    }
  };
  const failed = (err: unknown) => {
    // Desk's frappe.call shows the server message and the chain simply stops
    // (a failed jQuery deferred) — never an unhandled rejection that crashes the page
    toast.error(err instanceof Error ? err.message : String(err), { duration: 8000 });
    return new Promise<never>(() => {});
  };
  const call = async (opts: string | { method: string; args?: Record<string, unknown>; callback?: (r: unknown) => void; freeze?: boolean; doc?: Record<string, unknown>; async?: boolean }, args?: Record<string, unknown>) => {
    const o = typeof opts === "string" ? { method: opts, args } : opts;
    // request.js: `async: false` blocks until the reply is in and its callback has run (before any await here)
    if (o.async === false && !o.doc && typeof XMLHttpRequest !== "undefined") {
      let res: ReturnType<typeof deskCallSync>;
      try {
        res = deskCallSync(o.method, o.args ?? {});
      } catch (err) {
        return failed(err);
      }
      showServerMessages(res.env._server_messages);
      runCallback(o.callback, res.env);
      return res.env;
    }
    // request.js: frappe.call({ doc, method }) runs a method of that document (cmd run_doc_method); the docs it
    // returns are synced back (stock_entry.js get_item_details fills the row this way)
    const req = o.doc
      ? deskCall("frappe.handler.run_doc_method", { docs: JSON.stringify(o.doc), method: o.method, args: JSON.stringify(o.args ?? {}) }).then((res) => {
          const docs = (res.env as { docs?: Array<Record<string, unknown>> }).docs;
          if (Array.isArray(docs) && docs.length) ctx.onDocs?.(docs);
          return res;
        })
      : deskCall(o.method, o.args ?? {});
    inflight.add(req);
    try {
      const { env } = await req;
      // request.js: messages a successful call printed are shown too (Customize Form's "Not allowed to disable
      // Mandatory for standard fields" comes back with a 200 and the property quietly put back)
      showServerMessages(env._server_messages);
      runCallback(o.callback, env);
      return env;
    } catch (err) {
      return failed(err);
    } finally {
      inflight.delete(req);
    }
  };

  const frappe = {
    // tools.js frappe.markdown: showdown + Desk's sanitizer
    markdown: (txt: unknown) => markdownToHtml(txt),
    // registries app JS assigns into directly (Desk predefines them)
    listview_settings: {} as Record<string, Record<string, unknown>>,
    treeview_settings: {} as Record<string, Record<string, unknown>>,
    query_reports: {} as Record<string, Record<string, unknown>>,
    views: {} as Record<string, unknown>,
    flags: {} as Record<string, unknown>,
    // frappe-datatable (Desk: frappe/ui/datatable.js): HR tools pick employees with it
    DataTable,
    // formatters.js: apps register link titles here (erpnext utils.js: Item → "code: item_name"); reports apply them
    form: { link_formatters: {} as Record<string, (value: unknown, doc: unknown, df: unknown) => unknown> },
    ui: {
      form: {
        handlers,
        on(doctype: string, eventsOrField: string | Record<string, Handler>, fn?: Handler) {
          if (!handlers.has(doctype)) handlers.set(doctype, new Map());
          const m = handlers.get(doctype)!;
          const add = (event: string, h: Handler) => {
            if (!m.has(event)) m.set(event, []);
            m.get(event)!.push(h);
          };
          if (typeof eventsOrField === "string" && typeof fn === "function") add(eventsOrField, fn);
          else if (eventsOrField && typeof eventsOrField === "object") {
            for (const [ev, h] of Object.entries(eventsOrField)) if (typeof h === "function") add(ev, h);
          }
        },
        // class bases some app scripts extend; behaviour comes from Crema's own form
        Controller: class {},
        MultiSelectDialog,
        // controls/control.js make_control: a control a script draws into its own HTML (MultiCheck, inputs)
        make_control: (o: Parameters<ReturnType<typeof makeControlFactory>>[0]) => makeControlFactory(globals.$ as (el?: unknown) => unknown)(o),
      },
      Dialog: DeskDialog,
      toolbar: {},
      // frappe/public/js/frappe/utils/user.js
      show_change_password_dialog(user: string, onSuccess?: () => unknown) {
        const d = new DeskDialog({
          title: __("Change Password"),
          fields: [
            { label: __("Set New Password"), fieldtype: "Password", fieldname: "new_password", reqd: 1 },
            { label: __("Logout From All Devices After Changing Password"), fieldtype: "Check", fieldname: "logout_all_sessions", default: 1 },
          ],
          primary_action_label: __("Change Password"),
          primary_action: async (values) => {
            await call({ method: "frappe.core.doctype.user.user.change_password", args: { user, new_password: values.new_password, logout_all_sessions: values.logout_all_sessions } });
            d.hide();
            toast.success(__("Password changed"));
            onSuccess?.();
          },
        });
        d.show();
        return d;
      },
    },
    provide,
    session: { user: ctx.user, user_fullname: ctx.full_name ?? ctx.user },
    user: {
      name: ctx.user,
      has_role: (r: string | string[]) => {
        const roles = new Set(ctx.roles ?? []);
        return (Array.isArray(r) ? r : [r]).some((x) => roles.has(x));
      },
      is_report_manager: () => {
        const roles = new Set(ctx.roles ?? []);
        return ["Administrator", "System Manager", "Report Manager"].some((x) => roles.has(x));
      },
      full_name: (u?: string) => (!u || u === ctx.user ? (ctx.full_name ?? ctx.user) : u),
    },
    user_roles: ctx.roles ?? [],
    boot: { ...(ctx.boot ?? {}), docs: bootDocs(ctx.docs), developer_mode: ctx.developer_mode ? 1 : 0, sysdefaults: ctx.sysdefaults ?? {}, user: { defaults: ctx.defaults ?? {}, roles: ctx.roles ?? [], in_create: [], can_create: [], can_read: [], ...(ctx.perms ?? {}) } },
    sys_defaults: ctx.sysdefaults ?? {},
    defaults: {
      get_user_default: (k: string) => {
        const hit = Object.entries(ctx.defaults ?? {}).find(([key]) => key.toLowerCase() === String(k).toLowerCase());
        return Array.isArray(hit?.[1]) ? (hit![1] as unknown[])[0] : hit?.[1];
      },
      get_default: (k: string) => frappe.defaults.get_user_default(k) ?? ctx.sysdefaults?.[k],
      get_global_default: (k: string) => ctx.sysdefaults?.[k],
      get_user_defaults: (k: string) => {
        const v = frappe.defaults.get_user_default(k);
        return v == null ? [] : [v];
      },
      is_enabled: (k: string) => !!cint(frappe.defaults.get_default(k)),
    },
    tools: {
      /** CSV download of rows (Desk: frappe.tools.downloadify(data, roles, title)) */
      downloadify(data: unknown[][], _roles: unknown, title = "export") {
        const csv = (data ?? []).map((r) => r.map((c) => `"${cstr(c).replace(/"/g, '""')}"`).join(",")).join("\n");
        const a = document.createElement("a");
        const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
        a.href = url;
        a.download = `${title}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      },
    },
    datetime,
    utils: {
      guess_colour: guessColour,
      guess_style: (t: unknown) => ({ green: "success", red: "danger", amber: "warning", blue: "info" })[guessColour(t)] ?? "default",
      escape_html: (s: unknown) => cstr(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`),
      is_url: (s: unknown) => /^https?:\/\//.test(cstr(s)),
      get_random: (n = 8) => Math.random().toString(36).slice(2, 2 + n),
      sum: (arr: unknown[]) => (arr ?? []).reduce<number>((a, b) => a + flt(b), 0),
      unique: (arr: unknown[]) => [...new Set(arr ?? [])],
      copy_to_clipboard: async (text: unknown) => {
        try {
          await navigator.clipboard.writeText(cstr(text));
          toast.success(__("Copied to clipboard."));
        } catch {
          toast.error(__("Could not copy to clipboard"));
        }
      },
      icon: () => "",
    },
    meta: {
      get_docfield: (dt: string, fn: string) => getField(dt, fn),
      has_field: (dt: string, fn: string) => !!getField(dt, fn),
      get_field_precision: (df?: DocField, doc?: Record<string, unknown>) => fmt.getFieldPrecision(df ?? {}, doc),
      get_field_currency: (df?: DocField, doc?: Record<string, unknown>) => fmt.getFieldCurrency(df ?? {}, doc),
      get_label: (dt: string, fn: string) => getField(dt, fn)?.label ?? fn,
      // meta.js get_docfields: the DocType's fields (ERPNext's set_currency_labels_from_options filters them)
      get_docfields: (dt: string) => metas[dt]?.fields ?? [],
      get_meta: (dt: string) => metas[dt],
    },
    model: {
      /**
       * model.js with_doctype: load a DocType's meta (so frappe.get_meta answers), then run the callback; returns a
       * promise, which scripts chain on (customize_form.js refresh)
       */
      with_doctype: async (dt: string, callback?: () => unknown) => {
        if (dt && !metas[dt]) {
          const meta = await fetchDoctypeMetaClient(dt);
          if (!meta) throw new Error(`DocType ${dt} not found`);
          metas[dt] = meta;
        }
        await callback?.();
      },
      round_floats_in: () => {},
      is_submittable: (dt: string) => !!metas[dt]?.is_submittable,
      get_value: () => undefined,
      /** locals cache filled by with_doc (Desk: frappe.model.with_doc → locals[dt][dn]) */
      get_doc: (dt: string, dn: string) => ((globals.locals as Record<string, Record<string, unknown>> | undefined)?.[dt] ?? {})[dn],
      /**
       * model/sync.js sync(r): docs from a response go into locals; one without a name is an unsaved local doc
       * (add_to_locals: name "new-<doctype>-…", __islocal). ERPNext then routes to it — make_mapped_payment_entry
       * does sync(r.message) + set_route("Form", dt, name), which set_route turns into a pre-filled new form.
       */
      sync: (r: unknown) => {
        const box = (r && typeof r === "object" && !Array.isArray(r) && ("docs" in r || "docinfo" in r) ? (r as { docs?: unknown }).docs : r) ?? [];
        const docs = (Array.isArray(box) ? box : [box]).filter((d): d is Record<string, unknown> => !!d && typeof d === "object" && !!(d as { doctype?: unknown }).doctype);
        const locals = (globals.locals ??= {}) as Record<string, Record<string, unknown>>;
        for (const d of docs) {
          if (!d.name) {
            d.name = `new-${deskSlug(String(d.doctype))}-${Math.random().toString(36).slice(2, 12)}`;
            d.__islocal = 1;
          }
          (locals[String(d.doctype)] ??= {})[String(d.name)] = d;
        }
        return docs;
      },
      with_doc: async (dt: string, dn: string, cb?: (name: string, r: unknown) => unknown) => {
        const d = (await call({ method: "frappe.client.get", args: { doctype: dt, name: dn } })).message as Record<string, unknown>;
        const locals = (globals.locals ??= {}) as Record<string, Record<string, unknown>>;
        (locals[dt] ??= {})[dn] = d;
        cb?.(dn, d);
        return d;
      },
    },
    call,
    xcall: async (method: string, args?: Record<string, unknown>) => (await call({ method, args })).message,
    after_ajax: (fn?: () => unknown) => afterAjax().then(() => (typeof fn === "function" ? fn() : undefined)),
    db: {
      get_single_value: async (doctype: string, field: string) =>
        (await call({ method: "frappe.client.get_single_value", args: { doctype, field } })).message,
      get_value: (doctype: string, filters: unknown, fieldname: unknown) =>
        call({ method: "frappe.client.get_value", args: { doctype, filters, fieldname } }),
      get_list: async (doctype: string, args: Record<string, unknown> = {}) =>
        (await call({ method: "frappe.client.get_list", args: { doctype, ...args } })).message,
      exists: async (doctype: string, name: string) =>
        !!(await call({ method: "frappe.client.get_value", args: { doctype, filters: { name }, fieldname: "name" } })).message,
      count: async (doctype: string, args: { filters?: unknown } = {}) =>
        (await call({ method: "frappe.client.get_count", args: { doctype, filters: args.filters } })).message,
      insert: async (doc: Record<string, unknown>) => (await call({ method: "frappe.client.insert", args: { doc } })).message,
      set_value: async (doctype: string, name: string, fieldname: unknown, value?: unknown) =>
        (await call({ method: "frappe.client.set_value", args: { doctype, name, fieldname, value } })).message,
      get_doc: async (doctype: string, name: string) => (await call({ method: "frappe.client.get", args: { doctype, name } })).message,
      /** MultiSelectList options: [{ value, description }] */
      get_link_options: async (doctype: string, txt = "", filters: unknown = {}) =>
        (await call({ method: "frappe.desk.search.search_link", args: { doctype, txt, filters, page_length: 20 } })).message ?? [],
    },
    prompt: deskPrompt,
    confirm: deskConfirm,
    msgprint: (m: unknown) => {
      const text = typeof m === "object" && m ? cstr((m as { message?: unknown }).message) : cstr(m);
      toast.info(text.replace(/<[^>]+>/g, ""));
    },
    show_alert: (m: unknown) => {
      const text = typeof m === "object" && m ? cstr((m as { message?: unknown }).message) : cstr(m);
      toast(text.replace(/<[^>]+>/g, ""));
    },
    throw: (m: unknown) => {
      const text = typeof m === "object" && m ? cstr((m as { message?: unknown }).message) : cstr(m);
      toast.error(text.replace(/<[^>]+>/g, ""));
      throw new Error(text);
    },
    /** frappe.format(value, df, options, doc) — text, from the site's formats */
    format: (v: unknown, df?: DocField, options?: Record<string, unknown>, doc?: Record<string, unknown>) =>
      fmt.formatValue(v, df ?? { fieldtype: "Data" }, doc ?? {}, { always_show_decimals: !!options?.always_show_decimals }),
    get_meta: (dt: string) => metas[dt],
    get_doc: (dt: string, name: string) => ((globals.locals as Record<string, Record<string, unknown>>)?.[dt] ?? {})[name],
    get_list: (dt: string) => Object.values(((globals.locals as Record<string, Record<string, unknown>>)?.[dt] ?? {})),
    route_options: null as unknown,
    set_route: (...parts: unknown[]) => {
      // set_route("Form", dt, name) / ("List", dt, "Report") / ("query-report", r) / ("permission-manager", dt) /
      // ("/app/x/y"); pending frappe.route_options become ?field=value (list filters, new-form values)
      const last = parts[parts.length - 1];
      const trailing = last && typeof last === "object" && !Array.isArray(last) ? (last as Record<string, unknown>) : null;
      if (trailing) frappe.route_options = { ...((frappe.route_options as Record<string, unknown>) ?? {}), ...trailing };
      const flat = (trailing ? parts.slice(0, -1) : parts).flat().map(cstr);
      const p = flat.length === 1 && flat[0].includes("/") ? flat[0].replace(/^\/?(app|desk)\//, "").split("/").map(decodeURIComponent) : flat;
      const options = frappe.route_options as Record<string, unknown> | null;
      frappe.route_options = null;
      // ("Form", dt, <an unsaved local doc>) → the new form, pre-filled with that doc (Desk opens the local doc)
      const local = p[0] === "Form" && p[1] && p[2] ? ((globals.locals as Record<string, Record<string, Record<string, unknown>>> | undefined)?.[p[1]]?.[p[2]]) : undefined;
      if (local?.__islocal && typeof sessionStorage !== "undefined") {
        const values = Object.fromEntries(Object.entries(local).filter(([k]) => k !== "name" && k !== "__islocal"));
        sessionStorage.setItem(PREFILL_KEY(p[1]), JSON.stringify(values));
        ctx.navigate?.(deskRouteToUrl(["Form", p[1]], options) ?? `${doctypeUrl(p[1])}/new`);
        return Promise.resolve();
      }
      const url = deskRouteToUrl(p, options);
      if (url) ctx.navigate?.(url);
      return Promise.resolve();
    },
    new_doc: (dt: string) => ctx.navigate?.(`${doctypeUrl(dt)}/new`),
    get_route: () => [],
    // frappe.router.slug: listview_settings.get_form_link (Workflow Action) builds Desk paths with it
    router: { slug: (name: unknown) => deskSlug(cstr(name)) },
    realtime: { on() {}, off() {} },
    /** frappe.require(files, callback): bundles are Crema's own, so it resolves at once — and calls the callback (item.js builds its dashboard there) */
    require: (_files?: unknown, callback?: () => unknown) => {
      const p = Promise.resolve();
      if (typeof callback === "function") void p.then(() => callback());
      return p;
    },
    _: __,
  };

  // Desk namespaces are large: helpers Crema hasn't shimmed are no-ops instead of TypeErrors that abort the
  // rest of a script (frappe.ui.form stays separate so its handlers Map is never proxied)
  const ns = frappe as unknown as Record<string, Record<string, unknown>>;
  ns.ui.form = lenient(ns.ui.form as Record<string, unknown>, false);
  for (const k of ["ui", "form", "utils", "db", "defaults", "model", "meta", "user", "tools", "datetime"]) if (ns[k]) ns[k] = lenient(ns[k], false);

  Object.assign(globals, {
    // Desk's API is large: unknown frappe.* helpers become no-ops rather than aborting app scripts
    frappe: lenient(frappe as unknown as Record<string, unknown>, false),
    __,
    flt,
    cint,
    cstr,
    in_list,
    has_common: (a: unknown[], b: unknown[]) => {
      const other = new Set(b ?? []);
      return (a ?? []).some((x) => other.has(x));
    },
    // Desk boot syncs frappe.boot.docs into locals (frappe.model.sync): locals[":Company"], locals[":Currency"], …
    // ERPNext reads them (hide_company hides Company on a one-company site, is_perpetual_inventory_enabled)
    locals: bootLocals(ctx.docs) as Record<string, unknown>,
    cur_frm: undefined,
    // Desk globals some scripts still call
    refresh_field: () => {},
    refresh_many: () => {},
    msgprint: (m: unknown) => (frappe.msgprint as (m: unknown) => void)(m),
    show_alert: (m: unknown) => (frappe.show_alert as (m: unknown) => void)(m),
    $: makeLenientJQuery(makeJQueryStub, NOOP),
    jQuery: undefined,
    format_currency: (v: unknown, currency?: string, decimals?: number) => fmt.formatCurrency(v, currency, decimals),
    fmt_money: (v: unknown, currency?: string) => fmt.formatCurrency(v, currency),
    format_number: (v: unknown, format?: string, decimals?: number) => fmt.formatNumber(v, format, decimals),
    get_currency_symbol: (currency?: string) => fmt.getCurrencySymbol(currency),
    get_number_format: (currency?: string) => fmt.getNumberFormat(currency),
    get_number_format_info: (format?: string) => fmt.getNumberFormatInfo(format),
    _round: (n: number, p?: number, m?: string) => fmt.round(n, p, m),
    roundNumber: (n: number, p?: number) => fmt.round(n, p),
    strip_number_groups: (v: unknown) => fmt.flt(v),
    // precision(fieldname, doc) — Desk looks the field up on cur_frm's doctype
    precision: (fieldname: string, doc?: Record<string, unknown>) => {
      const d = (doc ?? ((globals.cur_frm as { doc?: Record<string, unknown> } | undefined)?.doc ?? {})) as Record<string, unknown>;
      const df = getField(cstr(d.doctype), fieldname);
      return df ? fmt.getFieldPrecision(df, d) : cint(ctx.sysdefaults?.float_precision) || 3;
    },
  });
  globals.jQuery = globals.$;
  // App scripts call ERPNext bundle helpers (erpnext.utils.get_tree_options, …) we don't ship:
  // a lenient namespace turns missing ones into no-ops instead of aborting the script
  const erpnextUtils = provide("erpnext.utils");
  // erpnext.utils.get_fiscal_year from boot (Desk falls back to a sync ajax call we can't make)
  erpnextUtils.get_fiscal_year = (date?: string, withDates = false) => {
    const fy = ctx.boot?.current_fiscal_year as [string, string, string] | undefined;
    const d = date || datetime.get_today();
    if (!fy || d < fy[1] || d > fy[2]) return withDates ? ["", "", ""] : "";
    return withDates ? fy : fy[0];
  };
  globals.erpnext = lenient(provide("erpnext") as Record<string, unknown>);

  // Inside `with (scope)` a bare call `setTimeout(fn)` runs with `this` = the scope, which the browser's own
  // functions refuse ("Illegal invocation"): hand them out bound to the window. Only lower-case names (setTimeout,
  // fetch, alert, …): constructors and namespaces (Date, Promise, Object) keep their statics unbound.
  const bound = new Map<string | symbol, unknown>();
  const scope = new Proxy(globals, {
    has: () => true,
    get(target, prop) {
      if (prop === Symbol.unscopables) return undefined;
      if (prop in target) return target[prop as string];
      const v = (globalThis as Record<string | symbol, unknown>)[prop];
      if (typeof v !== "function" || typeof prop !== "string" || !/^[a-z]/.test(prop)) return v;
      if (!bound.has(prop)) bound.set(prop, (v as (...a: unknown[]) => unknown).bind(globalThis));
      return bound.get(prop);
    },
    set(target, prop, value) {
      target[prop as string] = value;
      return true;
    },
  });

  const evalScript = (code: string, label: string) => {
    if (!code?.trim()) return true;
    try {
      // `with` resolves every free identifier through the scope proxy (sloppy-mode Function body).
      // Running the site's own app/client JS is the point here — Desk evals the same code.
      // eslint-disable-next-line no-new-func
      const fn = new Function("__scope", `with (__scope) {\n${code}\n}`); // react-doctor-disable-line no-eval
      fn(scope);
      return true;
    } catch (err) {
      console.warn(`[desk-runtime] ${label} failed:`, err);
      return false;
    }
  };

  const evalExpr = (expr: string, label = "expression") => {
    const code = String(expr ?? "").replace(/^\s*eval:\s*/, "").trim();
    if (!code) return undefined;
    try {
      // Desk utils.js eval: `let out = …; return out`, so a trailing `;` is allowed
      // eslint-disable-next-line no-new-func
      return new Function("__scope", `with (__scope) { let out = ${code}\n; return out; }`)(scope); // react-doctor-disable-line no-eval
    } catch (err) {
      console.warn(`[desk-runtime] ${label} failed:`, err);
      return undefined;
    }
  };
  (frappe.utils as Record<string, unknown>).eval = (code: string) => evalExpr(code, "frappe.utils.eval");
  // microtemplate.js: frappe.templates (filled by the meta's __js and app bundles), frappe.render_template
  const tpl = makeMicrotemplate(scope, (m) => (frappe.throw as (m: unknown) => never)(m));
  Object.assign(frappe, { template: tpl.template, templates: tpl.templates, render: tpl.render, render_template: tpl.render_template });

  return { frappe: globals.frappe as Runtime["frappe"], globals, evalScript, evalExpr, afterAjax };
}
