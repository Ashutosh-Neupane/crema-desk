"use client";

/**
 * The print builder's large code editor: a Custom HTML block or the page CSS edited in a near-fullscreen window.
 * Fields of the DocType and common Jinja patterns insert at the cursor (HTML), CSS patterns for print (CSS).
 * Edits stay in the window until Apply, so one Apply is one undo step in the builder.
 */
import { useMemo, useRef, useState } from "react";
import CodeMirror, { EditorView, type ReactCodeMirrorRef } from "@uiw/react-codemirror";
import { Braces, Maximize2, Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/shadcn/dialog";
import { languageFor } from "@/lib/crema-form/controls/codeEditor";
import { useResolvedTheme } from "@/lib/hooks/useResolvedTheme";
import { fetchDoctypeMetaClient } from "@/lib/frappe/doctype";
import type { DocField, DocTypeMeta } from "@/lib/frappe/types";

type Mode = "html" | "css";
interface Snippet {
  label: string;
  code: string;
}

/** Jinja patterns print formats use (Frappe's print context: doc, frappe, _ , letter_head) */
const HTML_SNIPPETS: Snippet[] = [
  { label: "Formatted value", code: '{{ doc.get_formatted("grand_total") }}' },
  { label: "If / else", code: '{% if doc.status == "Paid" %}\n  <span>Paid</span>\n{% else %}\n  <span>Due</span>\n{% endif %}' },
  { label: "Show when set", code: "{% if doc.remarks %}<p>{{ doc.remarks }}</p>{% endif %}" },
  { label: "Date", code: "{{ frappe.utils.formatdate(doc.posting_date) }}" },
  { label: "Amount in words", code: "{{ doc.in_words }}" },
  { label: "Translate", code: '{{ _("Thank you for your business") }}' },
  { label: "Page break", code: '<div class="page-break"></div>' },
  { label: "Two columns", code: '<div class="row">\n  <div class="col-xs-6"></div>\n  <div class="col-xs-6 text-right"></div>\n</div>' },
];

const CSS_SNIPPETS: Snippet[] = [
  { label: "Bordered table", code: ".print-format table td, .print-format table th { border: 1px solid #d1d5db; padding: 6px 8px; }" },
  { label: "Keep rows together", code: ".print-format tr { page-break-inside: avoid; }" },
  { label: "Page break before", code: ".page-break { page-break-before: always; }" },
  { label: "Body font", code: ".print-format { font-family: Inter, sans-serif; font-size: 12px; }" },
  { label: "Heading colour", code: ".print-format h1, .print-format h2 { color: #111827; }" },
  { label: "Hide when printing", code: "@media print { .no-print { display: none; } }" },
];

const SKIP = new Set(["Section Break", "Column Break", "Tab Break", "HTML", "Button", "Fold", "Heading"]);
const TABLES = new Set(["Table", "Table MultiSelect"]);

/** what inserting a field writes: a formatted value, or a loop over a table's rows */
function fieldCode(df: DocField, childMeta?: DocTypeMeta | null): string {
  if (!TABLES.has(df.fieldtype)) return `{{ doc.get_formatted("${df.fieldname}") }}`;
  const cols = (childMeta?.fields ?? []).filter((f) => f.in_list_view && !SKIP.has(f.fieldtype)).slice(0, 5);
  const use = cols.length ? cols : [{ fieldname: "idx", label: "No." } as DocField];
  const head = use.map((c) => `      <th>{{ _("${c.label ?? c.fieldname}") }}</th>`).join("\n");
  const cells = use.map((c) => `      <td>{{ row.get_formatted("${c.fieldname}", doc) }}</td>`).join("\n");
  return `<table class="table">\n  <thead>\n    <tr>\n${head}\n    </tr>\n  </thead>\n  <tbody>\n    {% for row in doc.${df.fieldname} %}\n    <tr>\n${cells}\n    </tr>\n    {% endfor %}\n  </tbody>\n</table>`;
}

function StudioDialog({ mode, title, initial, meta, onApply, onClose }: {
  mode: Mode;
  title: string;
  initial: string;
  meta?: DocTypeMeta | null;
  onApply: (v: string) => void;
  onClose: () => void;
}) {
  const theme = useResolvedTheme();
  const [text, setText] = useState(initial);
  const [q, setQ] = useState("");
  const cm = useRef<ReactCodeMirrorRef>(null);
  // the editable area carries the name (CodeMirror's wrapper isn't what screen readers focus)
  const extensions = useMemo(
    () => [...languageFor(mode === "html" ? "HTML" : "CSS"), EditorView.lineWrapping, EditorView.contentAttributes.of({ "aria-label": title })],
    [mode, title],
  );
  const fields = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (meta?.fields ?? []).filter((f) => !SKIP.has(f.fieldtype) && (!needle || `${f.label ?? ""} ${f.fieldname}`.toLowerCase().includes(needle)));
  }, [meta, q]);

  /** insert at the cursor (replacing a selection), then put the cursor after it */
  const insert = (code: string) => {
    const view = cm.current?.view;
    if (!view) {
      setText((t) => `${t}${t && !t.endsWith("\n") ? "\n" : ""}${code}`);
      return;
    }
    const { from, to } = view.state.selection.main;
    view.dispatch({ changes: { from, to, insert: code }, selection: { anchor: from + code.length } });
    view.focus();
  };
  /** a table field inserts a loop with the child table's list-view columns */
  const insertField = (f: DocField) => {
    if (!TABLES.has(f.fieldtype) || !f.options) return insert(fieldCode(f));
    void fetchDoctypeMetaClient(String(f.options))
      .then((child) => insert(fieldCode(f, child)))
      .catch(() => insert(fieldCode(f)));
  };
  const snippets = mode === "html" ? HTML_SNIPPETS : CSS_SNIPPETS;
  const pill = "rounded-md border border-zinc-200 px-2 py-1 text-left text-xs text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800";

  return (
    <DialogContent className="max-w-[min(1400px,96vw)]">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {mode === "html" ? (
              <>
                Jinja and HTML. <code>doc</code> is the document being printed; click a field or a pattern to insert it at the cursor.
              </>
            ) : (
              "CSS for the whole format. Click a pattern to insert it at the cursor."
            )}
          </DialogDescription>
        </div>
      </div>
      <div className="mt-4 grid h-[68vh] grid-cols-1 gap-3 md:grid-cols-[16rem_minmax(0,1fr)]">
        <aside aria-label="Insert" className="flex min-h-0 flex-col gap-3 overflow-hidden rounded-lg border border-zinc-200 p-3 dark:border-zinc-700">
          <div>
            <h3 className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-zinc-500 uppercase">
              <Braces className="h-3.5 w-3.5" aria-hidden="true" /> Patterns
            </h3>
            <div className="flex flex-wrap gap-1.5">
              {snippets.map((s) => (
                <button key={s.label} type="button" title={s.code} onClick={() => insert(s.code)} className={pill}>
                  {s.label}
                </button>
              ))}
            </div>
          </div>
          {mode === "html" && meta && (
            <div className="flex min-h-0 flex-1 flex-col">
              <h3 className="mb-1.5 text-xs font-semibold tracking-wide text-zinc-500 uppercase">Fields of {meta.name}</h3>
              <label className="relative mb-2 block">
                <span className="sr-only">Search fields</span>
                <Search className="pointer-events-none absolute top-1/2 left-2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" aria-hidden="true" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search fields" className="h-8 w-full rounded-md border border-zinc-200 bg-transparent pr-2 pl-7 text-sm dark:border-zinc-700" />
              </label>
              <ul className="-mx-1 min-h-0 flex-1 overflow-y-auto overscroll-contain">
                {fields.map((f) => (
                  <li key={f.fieldname}>
                    <button
                      type="button"
                      onClick={() => insertField(f)}
                      title={TABLES.has(f.fieldtype) ? "Insert a table looping over the rows" : `Insert {{ doc.get_formatted("${f.fieldname}") }}`}
                      className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
                    >
                      {/* the fieldname tells same-label fields apart (Grand Total / base_grand_total) */}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-zinc-800 dark:text-zinc-100">{f.label || f.fieldname}</span>
                        <span className="block truncate font-mono text-[11px] text-zinc-400">{f.fieldname}</span>
                      </span>
                      <span className="shrink-0 text-[11px] text-zinc-400">{TABLES.has(f.fieldtype) ? "rows" : f.fieldtype}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </aside>
        <div className="min-h-0 overflow-hidden rounded-lg border border-zinc-200 dark:border-zinc-700">
          <CodeMirror
            ref={cm}
            value={text}
            onChange={setText}
            extensions={extensions}
            theme={theme}
            height="100%"
            className="h-full text-[13px]"
            basicSetup={{ lineNumbers: true, foldGutter: true, highlightActiveLine: true, autocompletion: true, tabSize: 2 }}
          />
        </div>
      </div>
      <div className="mt-4 flex items-center justify-end gap-2">
        <button type="button" onClick={onClose} className="h-9 rounded-md border border-zinc-200 px-4 text-sm text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800">
          Cancel
        </button>
        <button
          type="button"
          onClick={() => {
            onApply(text);
            onClose();
          }}
          className="h-9 rounded-md bg-zinc-900 px-4 text-sm font-medium text-white hover:opacity-90 dark:bg-zinc-100 dark:text-zinc-900"
        >
          Apply
        </button>
      </div>
    </DialogContent>
  );
}

/** "Open editor" button plus its window */
export function CodeStudio(props: { mode: Mode; title: string; value: string; meta?: DocTypeMeta | null; onApply: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 px-2.5 py-1 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800">
        <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" /> Open editor
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open && <StudioDialog {...props} initial={props.value} onClose={() => setOpen(false)} />}
      </Dialog>
    </>
  );
}
