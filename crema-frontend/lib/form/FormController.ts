/**
 * FormController — Crema's frappe.ui.form.Form: holds the live document
 * (children included) and runs everything that reacts to it, so the React
 * view is a pure render of `snapshot()`.
 *
 *  - set_value / child set_value → `fetch_from` (frappe.client.validate_link),
 *    client-script events (`fieldname`, child `fieldname(frm, cdt, cdn)`),
 *    registered field watchers (ERPNext transaction adapter, …)
 *  - add_child / remove → `<table>_add` / `<table>_remove`
 *  - trigger(event): awaits async handlers; frappe.throw or
 *    frappe.validated = false inside validate/before_save aborts the save
 *  - df overrides (set_df_property / toggle_*), set_query, custom buttons,
 *    dashboard (headlines / intro, indicators, progress, sections) — read by the view
 *  - mandatory validation incl. child rows ("Row #2: Item Code")
 *  - `frm` object handed to scripts (Desk's API surface)
 */
import { toast } from "sonner";
import { FormDashboard, type DashboardState } from "@/lib/form/dashboard";
import { getFormatSettings } from "@/lib/frappe/format";
import { createRuntime, flt, lenient, type Runtime, type RuntimeContext, NOOP } from "@/lib/desk-runtime";
import { showServerMessages } from "@/lib/desk-runtime/serverMessages";
import { deskCall, isNewDoc, type Doc } from "@/lib/frappe/form";
import { getNewDoc } from "@/lib/crema-form/newDoc";
import { evalDependsOn } from "@/lib/crema-form/dependsOn";
import type { DocField, DocTypeMeta } from "@/lib/frappe/types";
import { installFormCompat } from "./compat";
import { doctypeUrl } from "@/lib/navigation/deskUrl";
import { asksForName } from "./newName";
import { UndoManager, type Change } from "./undoManager";
import { fieldPermStatus, getPerm, hasPerm, readOnlyPerm, type FieldStatus, type Perm, type PermContext, type PermDocInfo } from "./perm";

export type Row = Record<string, unknown> & { name: string; doctype: string; idx: number; parentfield?: string };
export interface CustomButton {
  label: string;
  group?: string;
  action: () => unknown;
  primary?: boolean;
}
export type QueryFn = (doc: Record<string, unknown>, cdt?: string, cdn?: string) => { filters?: unknown; query?: string; params?: Record<string, unknown> } | undefined;
export type Watcher = (ctx: { fieldname: string; value: unknown; cdt?: string; cdn?: string; table?: string }) => unknown;

/** A row in the form sidebar's user actions (form_sidebar.js add_user_action): frm.add_web_link's "See on Website" */
export interface UserAction {
  label: string;
  href?: string;
  /** a link opens in a new tab, as Desk's web link does */
  newTab?: boolean;
  onClick?: () => unknown;
}

export interface FormSnapshot {
  doc: Doc;
  /** sidebar user actions (frm.add_web_link, frm.sidebar.add_user_action) */
  userActions: UserAction[];
  dirty: boolean;
  overrides: Record<string, Record<string, unknown>>;
  buttons: CustomButton[];
  /** frm.dashboard / set_intro / layout.show_message output */
  dashboard: DashboardState;
  errors: Record<string, string>;
  /** page.set_primary_action: a script's own main button, which replaces Save (Customize Form's "Update") */
  pagePrimary: { label: string; action: () => unknown } | null;
  /** page.set_title */
  pageTitle: string | null;
  version: number;
}

const TABLE_TYPES = new Set(["Table", "Table MultiSelect"]);
const NO_VALUE = new Set(["Section Break", "Column Break", "Tab Break", "Fold", "HTML", "Button", "Heading", "Image"]);
let rowSeq = 0;

/** Object whose missing members are no-op functions (Desk UI APIs we don't model) */
function lenientObject<T extends object>(o: T): T {
  return new Proxy(o, {
    get(target, prop, receiver) {
      if (typeof prop === "symbol" || prop in target) return Reflect.get(target, prop, receiver);
      return () => undefined;
    },
  });
}

/** each field's Tab Break (fields before the first one have none) */
function tabsOfFields(fields: DocField[]): Map<string, DocField> {
  const out = new Map<string, DocField>();
  let tab: DocField | null = null;
  for (const f of fields) {
    if (f.fieldtype === "Tab Break") tab = f;
    else if (tab) out.set(f.fieldname, tab);
  }
  return out;
}

/**
 * The members of Desk's Form (frappe/public/js/frappe/form/form.js: its methods and the properties it sets, plus the
 * UI parts form scripts reach into). One Crema doesn't model is a no-op; any other name is the script's own.
 */
const DESK_FORM_MEMBERS = new Set(
  (
    "__linked_docs action_perm_type_map body cscript cur_grid custom_buttons dashboard dashboard_data debounced_reload_doc doc docname doctype " +
    "doctype_layout doctype_layout_name events fetch_dict fields fields_dict footer footer_tab footnote_area form_wrapper grids hidden in_form " +
    "layout layout_main linked_with meta opendocs page parent perm read_only refresh_if_stale_for save_disabled script_manager scroll_set " +
    "sections selected_doc selected_workflow_action set_dirty setup_done sidebar state_fieldname states toolbar tour undo_manager viewers " +
    "web_link wrapper $wrapper msgbox timeline attachments assign_to shared tags comment_box print_preview " +
    "_cancel _cancel_all _cancel_all_in_background _cancel_with_linked_docs _delete _delete_all _delete_all_in_background _delete_with_linked_docs " +
    "_discard _linked_docs_list_html add_child add_custom_button add_fetch add_form_keyboard_shortcuts add_web_link amend_doc call can_create " +
    "change_custom_button_type check_doctype_conflict check_reload cleanup_refresh clear_custom_buttons clear_table configure_breadcrumb_width " +
    "copy_doc dirty disable_form disable_save discard email_doc enable_save execute_action fetch_permissions field_map focus_on_first_input " +
    "get_active_tab get_active_tab_hash get_doc get_docfield get_docinfo get_field get_files get_formatted get_involved_users get_perm " +
    "get_selected get_sum get_title handle_save_fail has_perm has_read_permission initialize_new_doc is_dirty is_form_builder is_new make_new " +
    "mark_mask_fields_readonly navigate_records onload_post_render open_grid_row print_doc refresh refresh_field refresh_fields refresh_header " +
    "reload_doc remove_custom_button rename_doc rename_notify render_form reset_currency_labels run_after_load_hook save save_or_update " +
    "savecancel savesubmit savetrash scroll_to_element scroll_to_field set_active_tab set_currency_labels set_df_property set_footnote " +
    "set_indicator_formatter set_intro set_link_field set_query set_read_only set_value setup setup_docinfo_change_listener setup_doctype_actions " +
    "setup_file_drop setup_image_autocompletions_in_markdown setup_meta setup_notify_on_rename setup_std_layout share_doc show_conflict_message " +
    "show_report_bug_link show_submission_queue_banner show_submit_message show_success_action show_web_link show_workflow_read_only_banner " +
    "switch_doc toggle_display toggle_enable toggle_reqd trigger trigger_link_fields trigger_onload update_in_all_rows validate_and_save " +
    "validate_form_action watch_model_updates"
  ).split(" "),
);

export class FormController {
  meta: DocTypeMeta;
  metas: Record<string, DocTypeMeta>;
  runtime: Runtime;
  private ctx: RuntimeContext;
  private doc: Doc;
  private dirty = false;
  /** the user's edits, for Ctrl+Z / Ctrl+Y (Desk frm.undo_manager); cleared on every load like Desk refresh() */
  readonly undoManager = new UndoManager();
  private overrides: Record<string, Record<string, unknown>> = {};
  private buttons: CustomButton[] = [];
  private userActions: UserAction[] = [];
  private pagePrimary: FormSnapshot["pagePrimary"] = null;
  private pageTitle: string | null = null;
  private refreshing = false;
  /** frm.dashboard (lib/form/dashboard.ts) */
  readonly dash: FormDashboard = new FormDashboard(
    () => this.emit(),
    (el?: unknown) => (this.runtime.globals.$ as (el?: unknown) => unknown)(el),
  );
  private introHandle: { remove: () => void } | undefined;
  private errors: Record<string, string> = {};
  private version = 0;
  private listeners = new Set<() => void>();
  private snap: FormSnapshot | null = null;
  private queries: Record<string, QueryFn> = {};
  /** frm.add_fetch(link, source, target[, table]) mappings */
  private extraFetch: Array<{ link: string; source: string; target: string; table?: string }> = [];
  private watchers: Watcher[] = [];
  private depth = 0;
  frm: Record<string, unknown>;
  /** getdoc's docinfo (permissions, shared) feeding frm.perm */
  private docinfo: PermDocInfo | undefined;
  /** form.js set_read_only: frm.perm reduced to the viewing rights */
  private permReadOnly = false;

  constructor(meta: DocTypeMeta, childMetas: DocTypeMeta[], doc: Doc, ctx: RuntimeContext) {
    this.meta = meta;
    this.metas = Object.fromEntries([meta, ...childMetas].map((m) => [m.name, m]));
    this.ctx = {
      ...ctx,
      metas: this.metas,
      // frappe.call({ doc: frm.doc, … }) returns this doc updated by the server method → show it (Desk syncs locals)
      onDocs: (docs) => {
        const updated = docs.find((d) => d.doctype === this.meta.name && d.name === this.doc.name);
        if (!updated) return;
        // the server changed values the user hasn't saved: the form stays (or becomes) unsaved
        const changed = this.dirty || JSON.stringify(this.normalize(updated as Doc)) !== JSON.stringify(this.doc);
        this.load(updated as Doc);
        if (changed) {
          this.dirty = true;
          this.emit();
        }
      },
    };
    this.doc = this.normalize(doc);
    this.runtime = createRuntime(this.ctx);
    // Desk create_mandatory_children: a new doc gets one empty row in each mandatory table
    if (isNewDoc(this.doc) && !this.meta.istable) {
      for (const t of this.tableFields()) {
        if (t.reqd && !((this.doc[t.fieldname] as Row[]) ?? []).length) {
          this.doc = { ...this.doc, [t.fieldname]: [{ ...this.makeRow(t.fieldname), idx: 1 }] };
        }
      }
    }
    this.frm = this.buildFrm();
    installFormCompat(this.runtime, { frm: this.frm, navigate: ctx.navigate });
    this.syncLocals();
  }

  // ── store ───────────────────────────────────────────────────────────────
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  snapshot = (): FormSnapshot => {
    if (!this.snap) {
      this.snap = { doc: this.doc, userActions: this.userActions, dirty: this.dirty, overrides: this.overrides, buttons: this.buttons, dashboard: this.dash.state, errors: this.errors, pagePrimary: this.pagePrimary, pageTitle: this.pageTitle, version: this.version };
    }
    return this.snap;
  };
  private emit() {
    this.version++;
    this.snap = null;
    this.syncLocals();
    this.listeners.forEach((l) => l());
  }

  get docname() {
    return this.doc.name;
  }
  getDoc(): Doc {
    return this.doc;
  }
  isDirty() {
    return this.dirty;
  }

  /** Replace the document (after load/save) — clears dirty and errors */
  load(doc: Doc) {
    this.doc = this.normalize(doc);
    this.permReadOnly = false; // Desk refresh() re-fetches the permissions
    this.dirty = false;
    this.errors = {};
    this.undoManager.erase();
    this.emit();
  }

  /** a value the user entered (Desk base_control validate_and_set_in_model): recorded for undo, then set */
  edit(fieldname: string, value: unknown): Promise<void> {
    if (!TABLE_TYPES.has(this.field(fieldname)?.fieldtype ?? "")) this.undoManager.record({ fieldname, old_value: this.doc[fieldname] ?? null, new_value: value ?? null });
    return this.set_value(fieldname, value);
  }

  /** a child-row value the user entered */
  editChild(cdt: string, cdn: string, fieldname: string, value: unknown): Promise<void> {
    const hit = this.findRow(cdn);
    if (hit) this.undoManager.record({ fieldname, old_value: hit.row[fieldname] ?? null, new_value: value ?? null, cdt, cdn });
    return this.set_child_value(cdt, cdn, fieldname, value);
  }

  /** Ctrl+Z / Ctrl+Y: apply the step and bring its field into view; false when there is nothing to undo / redo */
  async undo(): Promise<boolean> {
    return this.applyStep(this.undoManager.undo());
  }
  async redo(): Promise<boolean> {
    return this.applyStep(this.undoManager.redo());
  }
  private async applyStep(c: Change | null): Promise<boolean> {
    if (!c) return false;
    if (c.cdn && c.cdt) await this.set_child_value(c.cdt, c.cdn, c.fieldname, c.old_value);
    else await this.set_value(c.fieldname, c.old_value);
    if (!c.cdn && typeof document !== "undefined") document.querySelector(`[data-fieldname="${CSS.escape(c.fieldname)}"]`)?.scrollIntoView({ block: "nearest" });
    return true;
  }

  /** frappe.model.docinfo for this doc (the server's per-document permissions and shares) */
  setDocinfo(docinfo: PermDocInfo | undefined) {
    this.docinfo = docinfo;
    this.emit();
  }

  private permCtx(): PermContext {
    const boot = this.ctx.boot as { doctype_ptype_map?: Record<string, string[]> } | undefined;
    return { user: this.ctx.user, roles: this.ctx.roles ?? [], lists: this.ctx.perms, ptypeMap: boot?.doctype_ptype_map };
  }

  /** frappe.perm.get_perm(doctype, doc) */
  getPerm(doctype = this.meta.name): Perm {
    if (doctype !== this.meta.name) return getPerm(this.metas[doctype], this.permCtx());
    const perm = getPerm(this.meta, this.permCtx(), isNewDoc(this.doc) ? undefined : this.doc, this.docinfo);
    return this.permReadOnly ? readOnlyPerm(perm) : perm;
  }

  /** the permlevel layer of frappe.perm.get_field_display_status */
  fieldStatus = (df: DocField): FieldStatus => fieldPermStatus(df, this.getPerm());

  private normalize(doc: Doc): Doc {
    const d: Doc = { ...doc };
    for (const f of this.meta.fields ?? []) {
      if (TABLE_TYPES.has(f.fieldtype)) {
        const rows = Array.isArray(d[f.fieldname]) ? (d[f.fieldname] as Row[]) : [];
        d[f.fieldname] = rows.map((r, i) => {
          // rows copied by Duplicate/Amend/mapping arrive without a name: give them a local one
          const cdt = r.doctype ?? String(f.options);
          const named = r.name ? r : { ...r, name: `new-${cdt.toLowerCase().replace(/\s+/g, "-")}-${++rowSeq}${Date.now().toString(36)}`, __islocal: 1 };
          return { ...named, idx: i + 1, parentfield: f.fieldname, doctype: cdt };
        });
      }
    }
    return d;
  }

  /** locals[doctype][name] like Desk, so scripts can do locals[cdt][cdn] */
  /** Desk's `locals`: this doc + its child rows, kept beside docs scripts cached (frappe.model.with_doc) and the
   *  boot docs Desk puts there (":Company", ":Currency" — read by frappe.get_doc(":Company", name)) */
  private syncLocals() {
    const prev = (this.runtime.globals.locals ?? {}) as Record<string, Record<string, unknown>>;
    const locals: Record<string, Record<string, unknown>> = { ...prev };
    for (const [dt, docs] of Object.entries(getFormatSettings().docs ?? {})) locals[`:${dt}`] ??= docs;
    locals[this.meta.name] = { ...(prev[this.meta.name] ?? {}), [this.doc.name]: this.doc };
    const childTypes = new Set(this.tableFields().map((f) => String(f.options)));
    for (const dt of childTypes) locals[dt] = {};
    for (const f of this.tableFields()) {
      for (const r of (this.doc[f.fieldname] as Row[]) ?? []) {
        (locals[r.doctype] ??= {})[r.name] = r;
      }
    }
    this.runtime.globals.locals = locals;
  }

  tableFields(): DocField[] {
    return (this.meta.fields ?? []).filter((f) => TABLE_TYPES.has(f.fieldtype));
  }
  field(fieldname: string, doctype = this.meta.name): DocField | undefined {
    return this.metas[doctype]?.fields?.find((f) => f.fieldname === fieldname);
  }
  private tableFor(cdt: string): DocField | undefined {
    return this.tableFields().find((f) => f.options === cdt);
  }
  findRow(cdn: string): { table: string; row: Row; index: number } | null {
    for (const f of this.tableFields()) {
      const rows = (this.doc[f.fieldname] as Row[]) ?? [];
      const index = rows.findIndex((r) => r.name === cdn);
      if (index >= 0) return { table: f.fieldname, row: rows[index], index };
    }
    return null;
  }

  // ── values ──────────────────────────────────────────────────────────────
  async set_value(fieldname: string | Record<string, unknown>, value?: unknown): Promise<void> {
    if (typeof fieldname === "object") {
      // in order on purpose: each change may trigger events that depend on the previous one (Desk semantics)
      // react-doctor-disable-next-line async-await-in-loop
      for (const [k, v] of Object.entries(fieldname)) await this.set_value(k, v);
      return;
    }
    const df = this.field(fieldname);
    if (TABLE_TYPES.has(df?.fieldtype ?? "")) {
      this.setRows(fieldname, ((value as Row[]) ?? []).map((r) => this.makeRow(fieldname, r)));
      return;
    }
    const v = this.coerce(df, value);
    if (this.same(this.doc[fieldname], v)) return;
    this.doc = { ...this.doc, [fieldname]: v };
    this.dirty = true;
    delete this.errors[fieldname];
    this.emit();
    await this.afterChange({ fieldname, value: v });
  }

  async set_child_value(cdt: string, cdn: string, fieldname: string | Record<string, unknown>, value?: unknown): Promise<void> {
    if (typeof fieldname === "object") {
      // in order on purpose: each change may trigger events that depend on the previous one (Desk semantics)
      // react-doctor-disable-next-line async-await-in-loop
      for (const [k, v] of Object.entries(fieldname)) await this.set_child_value(cdt, cdn, k, v);
      return;
    }
    const hit = this.findRow(cdn);
    if (!hit) return;
    const df = this.field(fieldname, hit.row.doctype);
    const v = this.coerce(df, value);
    if (this.same(hit.row[fieldname], v)) return;
    const rows = [...((this.doc[hit.table] as Row[]) ?? [])];
    const row: Row = { ...hit.row, [fieldname]: v };
    delete row.__unedited;
    rows[hit.index] = row;
    this.doc = { ...this.doc, [hit.table]: rows };
    this.dirty = true;
    delete this.errors[`${hit.table}.${hit.index}.${fieldname}`];
    this.emit();
    await this.afterChange({ fieldname, value: v, cdt: hit.row.doctype, cdn, table: hit.table });
  }

  private coerce(df: DocField | undefined, v: unknown): unknown {
    if (!df) return v;
    if (["Int", "Check"].includes(df.fieldtype)) return v === "" || v == null ? (df.fieldtype === "Check" ? 0 : null) : Math.trunc(flt(v));
    if (["Float", "Currency", "Percent"].includes(df.fieldtype)) return v === "" || v == null ? null : flt(v);
    return v === "" ? null : v;
  }
  private same(a: unknown, b: unknown) {
    return (a ?? null) === (b ?? null) || (typeof a === "object" && JSON.stringify(a) === JSON.stringify(b));
  }

  /** Desk Link control: a value that isn't an existing record is rejected (cleared with a message) */
  private async validateLink(c: { fieldname: string; value: unknown; cdt?: string; cdn?: string }): Promise<boolean> {
    const df = this.field(c.fieldname, c.cdt ?? this.meta.name);
    if (!df || df.fieldtype !== "Link" || !c.value || typeof c.value !== "string") return true;
    try {
      const { env } = await deskCall("frappe.client.validate_link_and_fetch", { doctype: df.options, docname: c.value, fields_to_fetch: "[]" });
      const found = (env.message as { name?: string } | undefined)?.name;
      if (found) {
        // server may correct case ("rice-25" → "RICE-25")
        if (found !== c.value) await this.setFor(c, c.fieldname, found);
        return true;
      }
    } catch {
      return true; // older benches without validate_link_and_fetch: let the server validate on save
    }
    toast.error(`${df.label ?? c.fieldname}: ${c.value} does not exist`);
    await this.setFor(c, c.fieldname, null);
    return false;
  }

  private async afterChange(c: { fieldname: string; value: unknown; cdt?: string; cdn?: string; table?: string }) {
    if (this.depth > 20) return; // runaway script guard
    this.depth++;
    try {
      if (!(await this.validateLink(c))) return;
      await this.fetchFrom(c);
      // in order on purpose: each change may trigger events that depend on the previous one (Desk semantics)
      // react-doctor-disable-next-line async-await-in-loop
      for (const w of this.watchers) await w(c);
      if (c.cdt && c.cdn) await this.trigger(c.fieldname, c.cdt, c.cdn);
      else await this.trigger(c.fieldname);
    } finally {
      this.depth--;
    }
  }

  /** Link changed → fill dependent `fetch_from` fields (Desk: frappe.client.validate_link) */
  private async fetchFrom(c: { fieldname: string; value: unknown; cdt?: string; cdn?: string }) {
    const doctype = c.cdt ?? this.meta.name;
    const df = this.field(c.fieldname, doctype);
    if (!df || df.fieldtype !== "Link") return;
    const table = c.cdn ? this.findRow(c.cdn)?.table : undefined;
    const added = this.extraFetch
      .filter((x) => x.link === c.fieldname && (x.table ?? undefined) === table)
      .map((x) => ({ fieldname: x.target, fetch_from: `${x.link}.${x.source}` }) as DocField);
    const dependents = [
      ...(this.metas[doctype]?.fields ?? []).filter((f) => typeof f.fetch_from === "string" && f.fetch_from.split(".")[0] === c.fieldname),
      ...added,
    ];
    if (!dependents.length) return;
    const current: Record<string, unknown> = c.cdn ? this.findRow(c.cdn)?.row ?? {} : this.doc;
    const targets = dependents.filter((f) => !f.fetch_if_empty || !current[f.fieldname]);
    if (!c.value) {
      // in order on purpose: each change may trigger events that depend on the previous one (Desk semantics)
      // react-doctor-disable-next-line async-await-in-loop
      for (const f of targets) await this.setFor(c, f.fieldname, null);
      return;
    }
    const fields = targets.map((f) => String(f.fetch_from).split(".")[1]);
    let msg: Record<string, unknown> = {};
    try {
      // v16: validate_link_and_fetch; v15: validate_link
      const { env } = await deskCall("frappe.client.validate_link_and_fetch", { doctype: df.options, docname: c.value, fields_to_fetch: JSON.stringify(fields) });
      msg = (env.message ?? {}) as Record<string, unknown>;
    } catch {
      try {
        const { env } = await deskCall("frappe.client.validate_link", { doctype: df.options, docname: c.value, fields: JSON.stringify(fields) });
        msg = (env.message ?? {}) as Record<string, unknown>;
      } catch {
        return; // invalid link — server rejects on save
      }
    }
    for (const f of targets) {
      const src = String(f.fetch_from).split(".")[1];
      // react-doctor-disable-next-line async-await-in-loop
      if (src in msg) await this.setFor(c, f.fieldname, msg[src]);
    }
  }
  private setFor(c: { cdt?: string; cdn?: string }, fieldname: string, v: unknown) {
    return c.cdt && c.cdn ? this.set_child_value(c.cdt, c.cdn, fieldname, v) : this.set_value(fieldname, v);
  }

  /**
   * Write computed values (totals, server-fetched details) in one go without
   * firing change events — like Desk assigning to locals then refresh_fields.
   * `rows` maps table → row name → partial row.
   */
  applyComputed(parent: Record<string, unknown>, rows: Record<string, Record<string, Record<string, unknown>>> = {}) {
    const next: Doc = { ...this.doc };
    let changed = false;
    for (const [k, v] of Object.entries(parent)) {
      if (!this.same(next[k], v)) {
        next[k] = v;
        changed = true;
      }
    }
    for (const [table, patches] of Object.entries(rows)) {
      const list = ((next[table] as Row[]) ?? []).map((r) => {
        const p = patches[r.name];
        if (!p) return r;
        const merged = { ...r };
        for (const [k, v] of Object.entries(p)) {
          if (!this.same(merged[k], v)) {
            merged[k] = v;
            changed = true;
          }
        }
        return merged;
      });
      next[table] = list;
    }
    if (!changed) return;
    this.doc = next;
    this.dirty = true;
    this.emit();
  }

  // ── child rows ──────────────────────────────────────────────────────────
  makeRow(table: string, values: Record<string, unknown> = {}): Row {
    const df = this.field(table);
    const cdt = String(df?.options ?? "");
    const cmeta = this.metas[cdt];
    const base = cmeta ? getNewDoc(cmeta, { user: this.ctx.user, full_name: this.ctx.full_name, defaults: this.ctx.defaults }) : {};
    delete base.owner;
    return {
      ...base,
      ...values,
      doctype: cdt,
      name: typeof values.name === "string" && values.name ? values.name : `new-${cdt.toLowerCase().replace(/\s+/g, "-")}-${++rowSeq}${Date.now().toString(36)}`,
      __islocal: values.name ? values.__islocal : 1,
      // Desk grid add_new_row: a row added with no values is "unedited" until the first set_value
      ...(Object.keys(values).length ? {} : { __unedited: 1 }),
      parentfield: table,
      parenttype: this.meta.name,
      idx: 0,
    } as Row;
  }

  /** Desk grid.delete_all_rows: empty the table, then `<table>_delete` once with the child doctype */
  async delete_all_rows(table: string) {
    const childType = String(this.meta.fields?.find((f) => f.fieldname === table)?.options ?? "");
    this.setRows(table, []);
    await this.trigger(`${table}_delete`, childType || undefined);
  }

  private setRows(table: string, rows: Row[]) {
    this.doc = { ...this.doc, [table]: rows.map((r, i) => ({ ...r, idx: i + 1 })) };
    this.dirty = true;
    this.emit();
  }

  async add_child(table: string, values: Record<string, unknown> = {}, at?: number): Promise<Row> {
    const row = this.makeRow(table, values);
    const rows = [...((this.doc[table] as Row[]) ?? [])];
    rows.splice(at ?? rows.length, 0, row);
    this.setRows(table, rows);
    await this.trigger(`${table}_add`, row.doctype, row.name);
    return (this.doc[table] as Row[]).find((r) => r.name === row.name)!;
  }

  async remove_rows(table: string, names: string[]) {
    const drop = new Set(names);
    const removed = ((this.doc[table] as Row[]) ?? []).filter((r) => drop.has(r.name));
    // Desk grid_row.remove: before_<table>_remove (cdt, cdn) per row, then clear_doc, then <table>_remove (cdt, cdn)
    for (const r of removed) {
      // in order on purpose (Desk run_serially)
      // react-doctor-disable-next-line async-await-in-loop
      await this.trigger(`before_${table}_remove`, r.doctype, r.name);
    }
    const rows = ((this.doc[table] as Row[]) ?? []).filter((r) => !drop.has(r.name));
    this.setRows(table, rows);
    // Desk triggers only with the child doctype (script_manager.get_handlers: that doctype's handlers + cscript),
    // so handlers on the child doctype and frm.cscript.<table>_remove run once per removed row
    for (const r of removed) {
      // react-doctor-disable-next-line async-await-in-loop
      await this.trigger(`${table}_remove`, r.doctype, r.name);
    }
    // in order on purpose: each change may trigger events that depend on the previous one (Desk semantics)
    // react-doctor-disable-next-line async-await-in-loop
    for (const w of this.watchers) await w({ fieldname: table, value: rows, table });
  }

  move_row(table: string, name: string, delta: number) {
    const rows = [...((this.doc[table] as Row[]) ?? [])];
    const i = rows.findIndex((r) => r.name === name);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= rows.length) return;
    [rows[i], rows[j]] = [rows[j], rows[i]];
    this.setRows(table, rows);
    void this.trigger(`${table}_move`);
  }

  /** Drag-and-drop reorder (Desk: grid sortable → idx renumbered, `<table>_move` fired) */
  reorder_row(table: string, name: string, toIndex: number) {
    const rows = [...((this.doc[table] as Row[]) ?? [])];
    const i = rows.findIndex((r) => r.name === name);
    if (i < 0 || toIndex < 0 || toIndex >= rows.length || i === toIndex) return;
    const [row] = rows.splice(i, 1);
    rows.splice(toIndex, 0, row);
    this.setRows(table, rows);
    void this.trigger(`${table}_move`);
  }

  // ── events ──────────────────────────────────────────────────────────────
  watch(w: Watcher) {
    this.watchers.push(w);
  }

  /**
   * Run handlers for `event` registered via frappe.ui.form.on. Parent events get
   * (frm); child events (registered on the child doctype) get (frm, cdt, cdn).
   * Returns false if a handler aborted (frappe.throw / validated = false).
   */
  /**
   * A Button field was clicked (Desk button.js onclick): the form event named after the field when a script handles
   * it, else the method in the field's `options` on this document (run_server_script → run_doc_method), then the
   * form refreshes from the returned doc.
   */
  async clickButton(fieldname: string, cdt?: string, cdn?: string): Promise<void> {
    const doctype = cdt ?? this.meta.name;
    const handled =
      (this.runtime.frappe.ui.form.handlers.get(doctype)?.get(fieldname)?.length ?? 0) > 0 ||
      (doctype === this.meta.name && typeof (this.frm.cscript as Record<string, unknown>)[fieldname] === "function");
    if (handled) {
      await this.trigger(fieldname, cdt, cdn);
      return;
    }
    const method = this.metas[doctype]?.fields?.find((f) => f.fieldname === fieldname)?.options;
    if (typeof method === "string" && method.trim()) {
      try {
        await (this.frm.call as (o: { method: string; doc: Doc }) => Promise<unknown>)({ method: method.trim(), doc: this.doc as Doc });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : String(err), { duration: 8000 });
      }
    }
  }

  async trigger(event: string, cdt?: string, cdn?: string): Promise<boolean> {
    const doctype = cdt ?? this.meta.name;
    const handlers = this.runtime.frappe.ui.form.handlers.get(doctype)?.get(event) ?? [];
    const f = this.runtime.frappe as unknown as { validated?: boolean };
    for (const h of handlers) {
      try {
        f.validated = true;
        // handlers run in registration order and may depend on each other (Desk semantics)
        // react-doctor-disable-next-line async-await-in-loop
        await h(this.frm, cdt ?? this.meta.name, cdn ?? this.doc.name);
        // a handler may set frappe.validated = false to abort (Desk semantics)
        if ((f.validated as boolean | undefined) === false) return false;
      } catch (err) {
        if (["validate", "before_save", "before_submit", "before_cancel"].includes(event)) return false;
        console.warn(`[form] ${doctype}.${event} handler failed:`, err);
      }
    }
    // Desk also calls frm.cscript[event] (controller classes via extend_cscript)
    const cs = this.frm.cscript as Record<string, unknown>;
    if (typeof cs[event] === "function") {
      try {
        f.validated = true;
        await (cs[event] as (...a: unknown[]) => unknown).call(cs, this.doc, cdt ?? this.meta.name, cdn ?? this.doc.name);
        if ((f.validated as boolean | undefined) === false) return false;
      } catch (err) {
        if (["validate", "before_save", "before_submit", "before_cancel"].includes(event)) return false;
        console.warn(`[form] cscript.${event} failed:`, err);
      }
    }
    return true;
  }

  // ── validation ──────────────────────────────────────────────────────────
  /** Desk's mandatory check (frappe.ui.form.save → check_mandatory) */
  validateMandatory(): string[] {
    const errors: Record<string, string> = {};
    const missing: string[] = [];
    const isEmpty = (v: unknown) => v === null || v === undefined || v === "" || (Array.isArray(v) && v.length === 0);
    const reqd = (df: DocField, doc: Record<string, unknown>, key: string) => {
      const o = this.overrides[key] ?? {};
      if (o.hidden || df.hidden) return false;
      if (df.depends_on && !evalDependsOn(String(df.depends_on), doc)) return false;
      return !!(o.reqd ?? df.reqd) || (!!df.mandatory_depends_on && evalDependsOn(String(df.mandatory_depends_on), doc));
    };
    for (const df of this.meta.fields ?? []) {
      if (NO_VALUE.has(df.fieldtype) || !reqd(df, this.doc, df.fieldname)) continue;
      if (isEmpty(this.doc[df.fieldname])) {
        errors[df.fieldname] = "Required";
        missing.push(df.label ?? df.fieldname);
      }
    }
    if (isNewDoc(this.doc) && asksForName(this.meta) && isEmpty(this.doc.__newname)) {
      errors.__newname = "Required";
      missing.unshift("Name");
    }
    for (const t of this.tableFields()) {
      const cmeta = this.metas[String(t.options)];
      ((this.doc[t.fieldname] as Row[]) ?? []).forEach((row, i) => {
        for (const df of cmeta?.fields ?? []) {
          if (NO_VALUE.has(df.fieldtype) || !reqd(df, { ...row, parent: this.doc }, `${t.fieldname}.${df.fieldname}`)) continue;
          if (isEmpty(row[df.fieldname])) {
            errors[`${t.fieldname}.${i}.${df.fieldname}`] = "Required";
            missing.push(`${t.label ?? t.fieldname} Row #${i + 1}: ${df.label ?? df.fieldname}`);
          }
        }
      });
    }
    this.errors = errors;
    this.emit();
    return missing;
  }

  // ── script-facing overrides ─────────────────────────────────────────────
  setDf(key: string, prop: string, value: unknown) {
    this.overrides = { ...this.overrides, [key]: { ...(this.overrides[key] ?? {}), [prop]: value } };
    this.emit();
  }
  getQuery(fieldname: string, table?: string): QueryFn | undefined {
    return this.queries[table ? `${table}.${fieldname}` : fieldname];
  }
  clearButtons() {
    this.buttons = [];
    this.emit();
  }

  // ── HTML field DOM (docs/GAPS.md L2) ─────────────────────────────────────
  private htmlEls = new Map<string, HTMLDivElement>();
  /** The DOM node behind an HTML field — created on first use, mounted into the form by HtmlHost */
  htmlWrapper(fieldname: string): HTMLDivElement | null {
    if (typeof document === "undefined") return null;
    let el = this.htmlEls.get(fieldname);
    if (!el) {
      el = document.createElement("div");
      el.className = "frappe-control";
      el.dataset.fieldname = fieldname;
      this.htmlEls.set(fieldname, el);
    }
    return el;
  }

  /** Desk's Tab object (form/tab.js): df (writes go through set_df_property), toggle(show), set_active() */
  private tabShim(tab: DocField) {
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    const df = new Proxy(tab, {
      get: (t, prop) => (typeof prop === "string" && self.overrides[tab.fieldname] && prop in self.overrides[tab.fieldname] ? self.overrides[tab.fieldname][prop] : Reflect.get(t, prop)),
      set: (_t, prop, value) => {
        if (typeof prop === "string") self.setDf(tab.fieldname, prop, value);
        return true;
      },
    });
    return lenientObject({
      df,
      label: tab.label,
      fieldname: tab.fieldname,
      toggle: (show: boolean) => self.setDf(tab.fieldname, "hidden", show ? 0 : 1),
      hide: () => self.setDf(tab.fieldname, "hidden", 1),
      show: () => self.setDf(tab.fieldname, "hidden", 0),
      // FormBody opens the tab with the newest stamp
      set_active: () => self.setDf(tab.fieldname, "__activate", Date.now()),
      is_active: () => false,
    });
  }

  // ── frm (what scripts see) ──────────────────────────────────────────────
  private buildFrm(): Record<string, unknown> {
    // getters on frm must read the controller's current doc, not a snapshot
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    const fieldsDict: Record<string, unknown> = {};
    const tabOf = tabsOfFields(this.meta.fields ?? []);
    for (const f of this.meta.fields ?? []) {
      fieldsDict[f.fieldname] = {
        df: f,
        // Desk layout.js: field.tab is the Tab it sits in (scripts show / hide / open it, e.g. ERPNext's Proforma tab)
        tab: tabOf.has(f.fieldname) ? this.tabShim(tabOf.get(f.fieldname)!) : undefined,
        get value() {
          return self.doc[f.fieldname];
        },
        set_value: (v: unknown) => self.set_value(f.fieldname, v),
        refresh: () => {},
        toggle: (show: boolean) => self.setDf(f.fieldname, "hidden", show ? 0 : 1),
        set_query: (fn: QueryFn) => (self.queries[f.fieldname] = fn),
        // HTML fields get a real DOM node (rendered by HtmlHost) so scripts' markup shows up; other fields
        // get an empty jQuery set — calls on it are harmless no-ops
        // other fields (section breaks, controls) get an empty jQuery set: `.find()`, `.data()`, `.on()` are harmless
        get wrapper() {
          return f.fieldtype === "HTML" ? (self.htmlWrapper(f.fieldname) ?? {}) : (self.runtime.globals.$ as () => unknown)();
        },
        get $wrapper() {
          const $ = self.runtime.globals.$ as (el?: unknown) => unknown;
          return f.fieldtype === "HTML" && self.htmlWrapper(f.fieldname) ? $(self.htmlWrapper(f.fieldname)) : $();
        },
        $input: (self.runtime.globals.$ as () => unknown)(),
        set_description: (d: unknown) => self.setDf(f.fieldname, "description", d),
        set_focus: () => {},
        // Autocomplete / Select options from scripts (Desk: control.set_data)
        set_data: (data: unknown) => self.setDf(f.fieldname, "options", Array.isArray(data) ? data.map((x) => (x && typeof x === "object" ? (x as { value?: unknown }).value : x)).join("\n") : data),
        get_query: undefined as unknown,
        // grid API for tables; Desk grid methods Crema doesn't model (toggle_checkboxes, …) are no-ops
        grid: TABLE_TYPES.has(f.fieldtype)
          ? lenient({
              doctype: String(f.options ?? ""),
              get_field: (child: string) => ({
                set get_query(fn: QueryFn) {
                  self.queries[`${f.fieldname}.${child}`] = fn;
                },
              }),
              toggle_enable: (child: string, enable: boolean) => self.setDf(`${f.fieldname}.${child}`, "read_only", enable ? 0 : 1),
              toggle_reqd: (child: string, reqd: boolean) => self.setDf(`${f.fieldname}.${child}`, "reqd", reqd ? 1 : 0),
              toggle_display: (child: string, show: boolean) => self.setDf(`${f.fieldname}.${child}`, "hidden", show ? 0 : 1),
              update_docfield_property: (child: string, prop: string, value: unknown) => self.setDf(`${f.fieldname}.${child}`, prop, value),
              /** Desk grid.set_column_disp(fieldname | fieldnames, show) */
              set_column_disp: (child: string | string[], show: boolean) => {
                for (const c of Array.isArray(child) ? child : [child]) self.setDf(`${f.fieldname}.${c}`, "hidden", show ? 0 : 1);
              },
              /** Desk grid.set_multiple_add(link, qty): the grid shows "Add Multiple" (components/form/AddMultipleDialog) */
              set_multiple_add: (link: string, qty?: string) => {
                const cur = self.overrides[f.fieldname]?.multiple_add as { link?: string; qty?: string } | undefined;
                if (cur?.link !== link || cur?.qty !== qty) self.setDf(f.fieldname, "multiple_add", { link, qty });
              },
              add_custom_button: () => {},
              refresh: () => {},
              /** grid.js get_selected(): names of the checked rows (sales_order.js make_delivery_note reads it) */
              get_selected: () => [...(self.gridSelection[f.fieldname] ?? [])],
              /** grid.js get_selected_children(): the checked rows themselves */
              get_selected_children: () => {
                const names = new Set(self.gridSelection[f.fieldname] ?? []);
                return ((self.doc[f.fieldname] as Row[] | undefined) ?? []).filter((r) => names.has(String(r.name)));
              },
              cannot_add_rows: false,
            }, false)
          : undefined,
      };
      Object.defineProperty(fieldsDict[f.fieldname], "get_query", {
        set(fn: QueryFn) {
          self.queries[f.fieldname] = fn;
        },
        get() {
          return self.queries[f.fieldname];
        },
      });
      // control methods Crema doesn't model (set_label, set_formatted_input, …) are no-ops, not crashes
      fieldsDict[f.fieldname] = lenient(fieldsDict[f.fieldname] as Record<string, unknown>, false);
    }

    const frm: Record<string, unknown> = {
      get doc() {
        return self.doc;
      },
      doctype: this.meta.name,
      get docname() {
        return self.doc.name;
      },
      meta: this.meta,
      fields_dict: fieldsDict,
      cscript: {},
      page: lenientObject({
        set_primary_action: (label: string, action: () => unknown) => {
          self.pagePrimary = {
            label: String(label ?? ""),
            action: () => {
              try {
                return action?.();
              } catch (err) {
                toast.error(err instanceof Error ? err.message : String(err));
              }
            },
          };
          self.emit();
        },
        set_title: (title: string) => {
          self.pageTitle = title ? String(title) : null;
          self.emit();
        },
        set_secondary_action: () => {},
        add_menu_item: (label: string, action: () => unknown) => self.addButton({ label, action, group: "Menu" }),
        add_inner_button: () => {},
        clear_primary_action: () => {
          self.pagePrimary = null;
          self.emit();
        },
        set_indicator: () => {},
        btn_primary: { removeClass() {}, addClass() {}, html() {} },
        wrapper: { find: () => ({ length: 0 }) },
      }),
      dashboard: lenient(self.dash.api(), false),
      timeline: { insert_comment() {} },
      sidebar: lenient({ add_user_action: (label: string, click?: () => unknown) => self.addUserAction({ label, onClick: click }) }, false),
      // form.js add_web_link(path, label): a "See on Website" row in the sidebar, opening in a new tab
      add_web_link: (path?: string, label?: string) => self.addUserAction({ label: label || "See on Website", href: path || `/${String(self.doc.route ?? "")}`, newTab: true }),
      set_value: (f: string | Record<string, unknown>, v?: unknown) => self.set_value(f, v),
      get_value: (f: string) => self.doc[f],
      refresh_field: () => {},
      refresh_fields: () => {},
      // form.js make_new: Connections' "+" and scripts make a new linked document
      make_new: (doctype: string, fieldname?: string) => {
        const url = self.makeNew(doctype, fieldname);
        if (url) self.ctx.navigate?.(url);
      },
      // Desk frm.refresh(): the refresh handlers run again (Customize Form adds its buttons and Update that way)
      refresh: () => self.refresh(),
      reload_doc: () => (self.onReload?.() ?? Promise.resolve()),
      save: (action?: string) => self.onSave?.(action),
      savesubmit: () => self.onSave?.("Submit"),
      savecancel: () => self.onSave?.("Cancel"),
      is_new: () => isNewDoc(self.doc),
      is_dirty: () => self.dirty,
      dirty: () => {
        self.dirty = true;
        self.emit();
      },
      /** frappe.model.sync of a server-mapped copy of this doc (map_docs) — keeps it unsaved */
      __sync: (doc: Doc) => {
        self.doc = self.normalize({ ...doc, __islocal: self.doc.__islocal, __unsaved: 1 });
        self.dirty = true;
        self.emit();
      },
      set_df_property: (f: string, prop: string, v: unknown, _docname?: string, table?: string) =>
        self.setDf(table ? `${table}.${f}` : f, prop, v),
      toggle_display: (f: string | string[], show: boolean) => (Array.isArray(f) ? f : [f]).forEach((x) => self.setDf(x, "hidden", show ? 0 : 1)),
      toggle_reqd: (f: string | string[], reqd: boolean) => (Array.isArray(f) ? f : [f]).forEach((x) => self.setDf(x, "reqd", reqd ? 1 : 0)),
      toggle_enable: (f: string | string[], enable: boolean) => (Array.isArray(f) ? f : [f]).forEach((x) => self.setDf(x, "read_only", enable ? 0 : 1)),
      set_query: (f: string, tableOrFn: string | QueryFn, fn?: QueryFn) => {
        if (typeof tableOrFn === "function") self.queries[f] = tableOrFn;
        else if (fn) self.queries[`${tableOrFn}.${f}`] = fn;
      },
      add_custom_button: (label: string, action: () => unknown, group?: string) => self.addButton({ label, action, group }),
      remove_custom_button: (label: string, group?: string) => {
        self.buttons = self.buttons.filter((b) => !(b.label === label && (b.group ?? "") === (group ?? "")));
        self.emit();
      },
      clear_custom_buttons: () => self.clearButtons(),
      change_custom_button_type: () => {},
      // Desk: replaces the intro this form set before (other headlines stay)
      set_intro: (msg: string, color?: string) => {
        self.introHandle?.remove();
        self.introHandle = msg ? (self.dash.api().set_headline_alert as (t: string, c?: string) => { remove: () => void })(msg, color) : undefined;
      },
      add_child: (table: string, values?: Record<string, unknown>) => {
        const row = self.makeRow(table, values);
        const rows = [...((self.doc[table] as Row[]) ?? []), row];
        self.setRows(table, rows);
        return row;
      },
      clear_table: (table: string) => self.setRows(table, []),
      /**
       * Desk frm.call: frm.call("method", args) and {doc} run a controller method on the document (run_doc_method);
       * {method} without doc is a plain frappe.call (module path prefixed when there's no dot), and a plain-object
       * reply is applied to opts.child or to the doc.
       */
      call: async (
        method: string | { method: string; args?: Record<string, unknown>; callback?: (r: unknown) => void; doc?: Doc; child?: Row },
        args?: Record<string, unknown>,
        callback?: (r: unknown) => void,
      ) => {
        const o = typeof method === "string" ? { method, args, callback, doc: self.doc as Doc } : method;
        // request.js: a failed call shows the server's message and the chain stops (a failed deferred), never an
        // unhandled rejection (Leave Control Panel: "New Leaves Allocated (In Days) is required")
        const stop = (err: unknown) => {
          toast.error(err instanceof Error ? err.message : String(err), { duration: 8000 });
          return new Promise<never>(() => {});
        };
        if (o.doc) {
          const res = await deskCall("frappe.handler.run_doc_method", {
            docs: JSON.stringify(o.doc),
            method: o.method,
            args: JSON.stringify(o.args ?? {}),
          }).catch((err: unknown) => err as Error);
          if (res instanceof Error) return stop(res);
          const { env } = res;
          const updated = (env.docs as Doc[] | undefined)?.[0];
          if (updated && updated.doctype === self.meta.name) self.load(updated);
          showServerMessages(env._server_messages);
          o.callback?.(env);
          return env;
        }
        let m = o.method;
        if (!m.includes(".")) {
          const scrub = (x: unknown) => String(x ?? "").toLowerCase().replace(/[ -]/g, "_");
          const mod = scrub(self.meta.module);
          const app = (self.ctx.boot?.module_app as Record<string, string> | undefined)?.[mod] ?? "frappe";
          m = `${app}.${mod}.doctype.${scrub(self.meta.name)}.${scrub(self.meta.name)}.${m}`;
        }
        const res = await deskCall(m, o.args ?? {}).catch((err: unknown) => err as Error);
        if (res instanceof Error) return stop(res);
        const { env } = res;
        showServerMessages(env._server_messages);
        const msg = env.message;
        if (msg && typeof msg === "object" && !Array.isArray(msg)) {
          if (o.child) {
            // Desk skips the standard + child-table fields when updating the row
            const skip = new Set(["doctype", "name", "owner", "creation", "modified", "modified_by", "docstatus", "idx", "parent", "parentfield", "parenttype"]);
            const patch = Object.fromEntries(Object.entries(msg as Record<string, unknown>).filter(([k]) => !skip.has(k)));
            await self.set_child_value(String(o.child.doctype), o.child.name, patch);
          }
          else await self.set_value(msg as Record<string, unknown>);
        }
        o.callback?.(env);
        return env;
      },
      trigger: (event: string, cdt?: string, cdn?: string) => self.trigger(event, cdt, cdn),
      script_manager: {
        trigger: (event: string, cdt?: string, cdn?: string) => self.trigger(event, cdt, cdn),
        /** Desk script_manager.make(ControllerClass): frm.cscript = extend_cscript(frm.cscript, new Class({ frm })) */
        make: (ControllerClass: new (o: Record<string, unknown>) => Record<string, unknown>) => {
          const extend = self.runtime.globals.extend_cscript as ((c: unknown, o: unknown) => Record<string, unknown>) | undefined;
          const ctl = new ControllerClass({ frm: self.frm });
          self.frm.cscript = extend ? extend(self.frm.cscript, ctl) : Object.assign((self.frm.cscript ?? {}) as object, ctl);
        },
        has_handlers: (event: string, doctype?: string) => (self.runtime.frappe.ui.form.handlers.get(doctype ?? self.meta.name)?.get(event)?.length ?? 0) > 0,
        /** copy fields from the table's first row into `row` when empty (Desk grid helper) */
        copy_from_first_row: (table: string, row: Row, fields: string[]) => {
          const first = ((self.doc[table] as Row[]) ?? [])[0];
          if (!first || !row || first.name === row.name) return;
          const patch: Record<string, unknown> = {};
          for (const f of fields ?? []) if (!row[f] && first[f]) patch[f] = first[f];
          self.applyComputed({}, { [table]: { [row.name]: patch } });
        },
      },
      add_fetch: (link: string, source: string, target: string, table?: string) => self.extraFetch.push({ link, source, target, table }),
      enable_save: () => {},
      disable_save: () => self.setDf("__form", "disable_save", 1),
      disable_form: () => {
        self.permReadOnly = true;
        self.setDf("__form", "read_only", 1);
      },
      // form.js set_currency_labels: "Grand Total" → "Grand Total (NPR)"; on a child table's columns with parentfield
      set_currency_labels: (fields: string[], currency: string, parentfield?: string) => {
        if (!currency) return;
        const dt = parentfield ? String(self.field(parentfield)?.options ?? "") : self.meta.name;
        for (const fn of fields ?? []) {
          const df = parentfield ? self.field(fn, dt) : self.field(fn);
          if (!df) continue;
          const label = `${String(df.label ?? "").replace(/\([^)]*\)/g, "").trim()} (${currency})`;
          self.setDf(parentfield ? `${parentfield}.${fn}` : fn, "label", label);
        }
      },
      get_field: (f: string) => fieldsDict[f],
      get_docfield: (table: string, f?: string) => (f ? self.field(f, String(self.field(table)?.options)) : self.field(table)),
      has_perm: (ptype: string) => hasPerm(self.getPerm(), 0, ptype),
      get_perm: (permlevel: number, accessType: string) => self.getPerm()[permlevel]?.[accessType] ?? null,
      email_doc: () => {},
      print_doc: () => {},
      layout: { refresh_sections() {}, show_message: (html?: string, color?: string, permanent?: boolean) => self.dash.showMessage(html, color, permanent) },
      get perm() {
        return self.getPerm();
      },
      toolbar: { refresh() {} },
      // Desk: frm.events[name] is the last handler registered for this doctype (frappe.ui.form.on), so scripts
      // call their own helpers as frm.events.show_bom_custom_button(frm)
      events: new Proxy({} as Record<string, unknown>, {
        get: (own, k) => (typeof k !== "string" ? undefined : k in own ? own[k] : self.runtime.frappe.ui.form.handlers.get(self.meta.name)?.get(k)?.at(-1)),
        has: (own, k) => typeof k === "string" && (k in own || !!self.runtime.frappe.ui.form.handlers.get(self.meta.name)?.get(k)?.length),
      }),
    };
    // frappe.model.set_value(cdt, cdn, field, value) is the child-row setter scripts use most
    const fr = this.runtime.frappe as Record<string, unknown>;
    fr.perm = {
      ...((fr.perm as object | undefined) ?? {}),
      get_perm: (doctype: string) => self.getPerm(doctype),
      has_perm: (doctype: string, permlevel = 0, ptype = "read") => hasPerm(self.getPerm(doctype), permlevel, ptype),
      get_field_display_status: (df: DocField) => fieldPermStatus(df, self.getPerm()),
    };
    const model = this.runtime.frappe.model as Record<string, unknown>;
    model.set_value = (cdt: string, cdn: string, f: string | Record<string, unknown>, v?: unknown) =>
      cdt === self.meta.name ? self.set_value(f, v) : self.set_child_value(cdt, cdn, f, v);
    model.get_value = (cdt: string, cdn: string, f: string) => (cdt === self.meta.name ? self.doc[f] : self.findRow(cdn)?.row[f]);
    // model.js get_doc: locals[doctype][name] — the open doc and its rows, else what scripts cached (with_doc)
    model.get_doc = (cdt: string, cdn: string) => {
      if (cdt === self.meta.name && (cdn === undefined || cdn === self.doc.name)) return self.doc;
      return self.findRow(cdn)?.row ?? ((self.runtime.globals.locals as Record<string, Record<string, unknown>> | undefined)?.[cdt]?.[cdn]);
    };
    model.add_child = (doc: unknown, cdtOrTable: string, table?: string) => {
      const t = table ?? this.tableFor(cdtOrTable)?.fieldname ?? cdtOrTable;
      return (frm.add_child as (t: string) => Row)(t);
    };
    model.clear_table = (_doc: unknown, table: string) => self.setRows(table, []);
    model.with_doc = async (dt: string, dn: string, cb?: (name: string, r: unknown) => unknown) => {
      const { env } = await deskCall("frappe.desk.form.load.getdoc", { doctype: dt, name: dn }, { get: true });
      const d = (env.docs as Doc[] | undefined)?.[0];
      // model.js with_doc syncs the doc into locals, where the callback reads it back (frappe.model.get_doc)
      if (d) {
        const locals = (self.runtime.globals.locals ??= {}) as Record<string, Record<string, unknown>>;
        (locals[dt] ??= {})[dn] = d;
      }
      cb?.(dn, d);
      return d;
    };
    model.round_floats_in = (doc: Record<string, unknown>, fields?: string[]) => {
      for (const f of fields ?? Object.keys(doc)) if (typeof doc[f] === "number") doc[f] = flt(doc[f], 9);
    };
    model.get_new_doc = (dt: string) => (this.metas[dt] ? getNewDoc(this.metas[dt], { user: this.ctx.user }) : { doctype: dt });
    (this.runtime.frappe as Record<string, unknown>).validated = true;
    // Desk UI-only frm APIs we don't model (set_indicator_formatter, …) resolve to no-ops
    return new Proxy(frm, {
      get(target, prop, receiver) {
        if (typeof prop === "symbol" || prop in target) return Reflect.get(target, prop, receiver);
        // Desk UI members we don't model (frm.msgbox.$wrapper.is(...), frm.timeline.refresh()) resolve to
        // a chainable no-op instead of throwing. Anything else is the script's own state on the form and starts
        // undefined, as in Desk: leave_control_panel.js sends `frm.advanced_filters || []`, and hrms
        // render_employees_datatable builds its table only `if (!frm.employees_datatable)`.
        return DESK_FORM_MEMBERS.has(prop) ? NOOP : undefined;
      },
    });
  }

  onSave?: (action?: string) => Promise<unknown>;
  onReload?: () => Promise<unknown>;

  /** rows checked in each table's grid (Grid reports them) — Desk grid.get_selected() */
  private gridSelection: Record<string, string[]> = {};
  setGridSelection(table: string, names: string[]) {
    this.gridSelection[table] = names;
  }

  /**
   * Desk's frm.add_custom_button returns the button's jQuery element, and scripts chain on it
   * (`.addClass("btn-primary").css(...)`). Crema returns a stand-in: every jQuery method chains, and
   * adding / removing `btn-primary` makes the button primary or not; the rest has no visual effect.
   */
  private buttonHandle(label: string, group?: string): unknown {
    const setPrimary = (primary: boolean) => {
      this.buttons = this.buttons.map((x) => (x.label === label && (x.group ?? "") === (group ?? "") ? { ...x, primary } : x));
      this.emit();
    };
    const handle: unknown = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === "length") return 1;
        // not a promise, and prints as nothing
        if (typeof prop === "symbol" || prop === "then") return undefined;
        if (prop === "toString") return () => "";
        // getters read as empty; setters chain
        if (prop === "text" || prop === "val" || prop === "html" || prop === "attr") return (...args: unknown[]) => (args.length > (prop === "attr" ? 1 : 0) ? handle : "");
        if (prop === "addClass" || prop === "removeClass" || prop === "toggleClass") {
          return (cls?: unknown, on?: boolean) => {
            if (typeof cls === "string" && cls.split(/\s+/).includes("btn-primary")) setPrimary(prop === "toggleClass" ? on !== false : prop === "addClass");
            return handle;
          };
        }
        return () => handle;
      },
    });
    return handle;
  }

  /**
   * form_sidebar.js add_user_action: returns the row's jQuery link, which scripts chain on (`.attr("href", path)
   * .attr("target", "_blank")`, form.js add_web_link) — `attr` sets the link, `remove` drops the row.
   */
  private addUserAction(a: UserAction): unknown {
    const same = (x: UserAction) => x.label === a.label && x.href === a.href;
    if (!this.userActions.some(same)) {
      this.userActions = [...this.userActions, a];
      this.emit();
    }
    let row = this.userActions.find(same) ?? a;
    const update = (patch: Partial<UserAction>) => {
      const next = { ...row, ...patch };
      this.userActions = this.userActions.map((x) => (x === row ? next : x));
      row = next;
      this.emit();
    };
    const handle: unknown = new Proxy(function () {}, {
      get: (_t, prop) => {
        if (prop === "length") return 1;
        if (typeof prop === "symbol" || prop === "then") return undefined;
        if (prop === "attr") {
          return (name: unknown, value?: unknown) => {
            if (value === undefined) return name === "href" ? row.href ?? "" : "";
            if (name === "href") update({ href: String(value) });
            if (name === "target") update({ newTab: value === "_blank" });
            return handle;
          };
        }
        if (prop === "remove") {
          return () => {
            this.userActions = this.userActions.filter((x) => x !== row);
            this.emit();
            return handle;
          };
        }
        return () => handle;
      },
    });
    return handle;
  }

  /** form.js show_web_link: a published website generator links to its page */
  private showWebLink() {
    const onload = (this.doc as { __onload?: { is_website_generator?: unknown; published?: unknown } }).__onload;
    if (isNewDoc(this.doc) || !onload?.is_website_generator || !onload.published) return;
    this.addUserAction({ label: "See on Website", href: `/${String(this.doc.route ?? "")}`, newTab: true });
  }

  private addButton(b: CustomButton): unknown {
    if (this.buttons.some((x) => x.label === b.label && (x.group ?? "") === (b.group ?? ""))) return this.buttonHandle(b.label, b.group);
    const action = b.action;
    this.buttons = [
      ...this.buttons,
      {
        ...b,
        action: () => {
          try {
            return action?.();
          } catch (err) {
            toast.error(err instanceof Error ? err.message : String(err));
          }
        },
      },
    ];
    this.emit();
    return this.buttonHandle(b.label, b.group);
  }

  /** Evaluate the app bundle helpers, then the DocType's app JS + Client Scripts so their handlers register */
  loadScripts(helpers: Array<{ label: string; code: string }> = []) {
    for (const h of helpers) this.runtime.evalScript(h.code, h.label);
    // model.js sync: a DocType's .html templates come with its meta (__templates) into frappe.templates
    const templates = (this.runtime.frappe as unknown as { templates?: Record<string, string> }).templates;
    for (const m of [this.meta, ...Object.values(this.metas)]) {
      const t = (m as { __templates?: Record<string, string> | null }).__templates;
      if (templates && t && typeof t === "object") Object.assign(templates, t);
    }
    const meta = this.meta as DocTypeMeta & { __js?: string; __custom_js?: string };
    this.runtime.evalScript(String(meta.__js ?? ""), `${meta.name} form js`);
    for (const m of Object.values(this.metas)) {
      if (m === this.meta) continue;
      this.runtime.evalScript(String((m as { __js?: string }).__js ?? ""), `${m.name} child js`);
    }
    this.runtime.evalScript(String(meta.__custom_js ?? ""), `${meta.name} client scripts`);
  }

  /**
   * Desk form.js cleanup_refresh (run by refresh_fields, before the refresh handlers): Amended From and Trash Reason
   * only when set, and once saved the fields the name came from are hidden (naming_series, or the autoname field).
   */
  private cleanupRefresh() {
    const has = (fn: string) => this.meta.fields?.some((f) => f.fieldname === fn);
    const show = (fn: string, on: boolean) => has(fn) && this.setDf(fn, "hidden", on ? 0 : 1);
    const d = this.doc;
    if (has("amended_from")) {
      show("amended_from", !!d.amended_from);
      show("amendment_date", !!d.amended_from);
    }
    if (has("trash_reason")) show("trash_reason", !!d.trash_reason && d.docstatus === 2);
    const autoname = String(this.meta.autoname ?? "");
    if (d.__islocal) return;
    if (autoname.startsWith("field:")) {
      const fn = autoname.slice(6);
      if (d[fn]) show(fn, false);
    }
    if (autoname === "naming_series:") show("naming_series", false);
  }

  /**
   * form.js make_new(doctype, fieldname): a new `doctype` made from this document. A script's make method for it, or
   * its Create button for it (frm.custom_make_buttons: ERPNext maps Sales Order → Sales Invoice that way), else a new
   * form with the link back to this document filled in. Returns the URL to open, or null when a script took over.
   */
  makeNew(doctype: string, linkField?: string): string | null {
    // frm answers every unknown property with a no-op (lenient), so only what a script really set counts
    const own = <T,>(o: unknown, k: string): T | undefined => (o && typeof o === "object" && Object.hasOwn(o, k) ? (o as Record<string, T>)[k] : undefined);
    const frm = { make_methods: own<Record<string, unknown>>(this.frm, "make_methods"), custom_make_buttons: own<Record<string, string>>(this.frm, "custom_make_buttons") };
    const method = own<unknown>(frm.make_methods, doctype);
    if (typeof method === "function") {
      (method as (f: unknown) => unknown)(this.frm);
      return null;
    }
    const label = own<string>(frm.custom_make_buttons, doctype);
    const button = label ? this.buttons.find((b) => b.label === label) : undefined;
    if (button) {
      void button.action();
      return null;
    }
    const q = linkField ? `?${new URLSearchParams({ [linkField]: String(this.doc.name) })}` : "";
    return `${doctypeUrl(doctype)}/new${q}`;
  }

  /** frm.refresh(): run the refresh handlers again; a call from inside one is ignored rather than looping */
  async refresh() {
    if (this.refreshing) return this.emit();
    await this.runLoadEvents(false);
  }

  /** Desk's load sequence: setup → onload → refresh → onload_post_render */
  async runLoadEvents(first: boolean) {
    this.refreshing = true;
    try {
      await this.loadEvents(first);
    } finally {
      this.refreshing = false;
    }
  }

  private async loadEvents(first: boolean) {
    this.buttons = [];
    // the refresh handlers add their sidebar rows again (lms_course.js add_web_link runs on every refresh)
    this.userActions = [];
    this.pagePrimary = null;
    // Desk refresh_header: layout.show_message() + dashboard.refresh() before the refresh handlers
    this.dash.reset();
    this.dash.clearHeadlines();
    this.introHandle = undefined;
    if (first) {
      await this.trigger("setup");
      await this.trigger("onload");
    }
    this.cleanupRefresh();
    this.showWebLink();
    await this.trigger("refresh");
    if (first) await this.trigger("onload_post_render");
    this.emit();
  }
}

/** New document for a meta, with child tables made into rows */
export function newFormDoc(meta: DocTypeMeta, ctx: RuntimeContext, prefill: Record<string, unknown> = {}): Doc {
  return { ...getNewDoc(meta, { user: ctx.user, full_name: ctx.full_name, defaults: ctx.defaults }), ...prefill } as Doc;
}
