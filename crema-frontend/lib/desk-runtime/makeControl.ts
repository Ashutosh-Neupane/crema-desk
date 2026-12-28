/**
 * frappe.ui.form.make_control({ parent, df, render_input }) for scripts that draw a control into their own HTML
 * (Desk: frappe/public/js/frappe/form/controls/control.js make_control). HRMS Employee Attendance Tool lists the
 * employees to mark as a MultiCheck (controls/multicheck.js) and reads them back with get_checked_options().
 * MultiCheck is ported; Check, Select and the text-like types get a plain input with the control API scripts use
 * (get_value, set_value, set_input, refresh, refresh_input, $input, $wrapper, df).
 */

type Jq = (el?: unknown) => unknown;
interface Df {
  fieldname?: string;
  fieldtype?: string;
  label?: string;
  options?: unknown;
  default?: unknown;
  select_all?: boolean;
  columns?: number | string;
  get_data?: () => Array<{ label?: string; value: string; checked?: unknown; description?: string }>;
  onchange?: () => unknown;
  change?: () => unknown;
  [key: string]: unknown;
}
interface Opts {
  parent?: unknown;
  df?: Df;
  render_input?: boolean;
  frm?: unknown;
}

const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

/** a jQuery object, a DOM node, or a selector → the DOM node */
function nodeOf(parent: unknown): HTMLElement | null {
  if (!parent) return null;
  if (typeof parent === "object" && "nodeType" in (parent as object)) return parent as HTMLElement;
  const first = (parent as { get?: (i: number) => unknown })?.get?.(0);
  return first && typeof first === "object" && "nodeType" in (first as object) ? (first as HTMLElement) : null;
}

const inputCls = "h-8 w-full rounded-md border border-outline bg-surface-base px-2 text-sm text-ink";

export function makeControlFactory($: Jq) {
  return function make_control(opts: Opts = {}) {
    const df: Df = { ...(opts.df ?? {}) };
    const parent = nodeOf(opts.parent);
    const wrapper = document.createElement("div");
    wrapper.className = "frappe-control crema-control mb-3";
    wrapper.dataset.fieldtype = String(df.fieldtype ?? "Data");
    if (df.fieldname) wrapper.dataset.fieldname = df.fieldname;
    parent?.appendChild(wrapper);
    const changed = () => {
      (df.onchange ?? df.change)?.();
    };
    return df.fieldtype === "MultiCheck" ? multiCheck(df, wrapper, $, changed) : plain(df, wrapper, $, changed);
  };
}

/** controls/multicheck.js: checkboxes from df.options or df.get_data(), optional Select All / Unselect All */
function multiCheck(df: Df, wrapper: HTMLElement, $: Jq, changed: () => void) {
  let options: Array<{ label: string; value: string; checked: boolean; description?: string }> = [];
  const load = () => {
    const raw = typeof df.get_data === "function" ? df.get_data() : Array.isArray(df.options) ? df.options : String(df.options ?? "").split("\n").filter(Boolean);
    options = (raw as Array<string | { label?: string; value: string; checked?: unknown; description?: string }>).map((o) =>
      typeof o === "string" ? { label: o, value: o, checked: false } : { label: String(o.label ?? o.value), value: String(o.value), checked: !!Number(o.checked ?? 0) || o.checked === true, description: o.description },
    );
  };
  const cols = typeof df.columns === "number" ? df.columns : parseInt(String(df.columns ?? ""), 10) || 0;
  const render = () => {
    const label = df.label ? `<div class="mb-1 text-xs font-medium text-ink-muted">${esc(df.label)}</div>` : "";
    const buttons = df.select_all
      ? `<div class="mb-2 flex gap-2"><button type="button" data-mc="all" class="rounded-md border border-outline px-2 py-1 text-xs text-ink hover:bg-surface-hover">Select All</button><button type="button" data-mc="none" class="rounded-md border border-outline px-2 py-1 text-xs text-ink hover:bg-surface-hover">Unselect All</button></div>`
      : "";
    const grid = cols ? ` style="display:grid;grid-template-columns:repeat(${cols},minmax(0,1fr));gap:0.25rem 1rem"` : ` class="space-y-1"`;
    const boxes = options
      .map(
        (o, i) =>
          `<label class="flex items-center gap-2 text-sm text-ink"><input type="checkbox" data-mc-i="${i}"${o.checked ? " checked" : ""}> <span>${esc(o.label)}</span></label>`,
      )
      .join("");
    wrapper.innerHTML = `${label}${buttons}<div class="checkbox-options"${grid}>${boxes}</div>`;
  };
  wrapper.addEventListener("click", (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("[data-mc]");
    if (!b) return;
    const on = b.dataset.mc === "all";
    options.forEach((o) => (o.checked = on));
    render();
    changed();
  });
  wrapper.addEventListener("change", (e) => {
    const i = (e.target as HTMLElement).dataset.mcI;
    if (i === undefined) return;
    options[Number(i)].checked = (e.target as HTMLInputElement).checked;
    changed();
  });
  const control = {
    df,
    wrapper,
    $wrapper: $(wrapper),
    get $input() {
      return $(wrapper.querySelectorAll("input[type=checkbox]"));
    },
    refresh: () => {
      load();
      render();
    },
    refresh_input: () => {
      load();
      render();
    },
    get_value: () => options.filter((o) => o.checked).map((o) => o.value),
    get_checked_options: () => options.filter((o) => o.checked).map((o) => o.value),
    get_unchecked_options: () => options.filter((o) => !o.checked).map((o) => o.value),
    select_options: (values: string[]) => {
      const set = new Set(values ?? []);
      options.forEach((o) => (o.checked = set.has(o.value)));
      render();
    },
    select_all: (deselect = false) => {
      options.forEach((o) => (o.checked = !deselect));
      render();
      changed();
    },
    set_value: (values: string[]) => {
      control.select_options(values);
      return Promise.resolve();
    },
  };
  load();
  render();
  return control;
}

function plain(df: Df, wrapper: HTMLElement, $: Jq, changed: () => void) {
  const id = `crema-ctl-${df.fieldname ?? Math.random().toString(36).slice(2)}`;
  const label = df.label ? `<label for="${id}" class="mb-1 block text-xs font-medium text-ink-muted">${esc(df.label)}</label>` : "";
  const t = String(df.fieldtype ?? "Data");
  let input: HTMLInputElement | HTMLSelectElement;
  if (t === "Select") {
    const opts = Array.isArray(df.options) ? df.options.map(String) : String(df.options ?? "").split("\n");
    wrapper.innerHTML = `${label}<select id="${id}" class="${inputCls}">${opts.map((o) => `<option value="${esc(o)}">${esc(o)}</option>`).join("")}</select>`;
    input = wrapper.querySelector("select")!;
  } else if (t === "Check") {
    wrapper.innerHTML = `<label class="flex items-center gap-2 text-sm text-ink"><input id="${id}" type="checkbox"> ${esc(df.label ?? "")}</label>`;
    input = wrapper.querySelector("input")!;
  } else {
    const type = t === "Date" ? "date" : ["Int", "Float", "Currency", "Percent"].includes(t) ? "number" : "text";
    wrapper.innerHTML = `${label}<input id="${id}" type="${type}" class="${inputCls}">`;
    input = wrapper.querySelector("input")!;
  }
  const read = () => (input instanceof HTMLInputElement && input.type === "checkbox" ? (input.checked ? 1 : 0) : input.value);
  const write = (v: unknown) => {
    if (input instanceof HTMLInputElement && input.type === "checkbox") input.checked = !!Number(v);
    else input.value = String(v ?? "");
  };
  if (df.default !== undefined) write(df.default);
  input.addEventListener("change", changed);
  return {
    df,
    wrapper,
    $wrapper: $(wrapper),
    $input: $(input),
    input,
    get_value: read,
    get_input_value: read,
    set_value: (v: unknown) => {
      write(v);
      changed();
      return Promise.resolve();
    },
    set_input: write,
    refresh: () => {},
    refresh_input: () => {},
  };
}
