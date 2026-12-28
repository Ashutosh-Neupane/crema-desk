/**
 * frappe.DataTable for form scripts (Desk ships frappe-datatable: frappe/public/js/frappe/ui/datatable.js re-exports
 * it). HR tools build their employee pickers with it — hrms utils render_employees_datatable (Leave Control Panel,
 * Shift Assignment Tool, Bulk Salary Structure Assignment) and Employee Attendance Tool's summary — and read the
 * selection back through its managers. This is the part of its API those scripts use, drawn as a plain table into
 * the wrapper they hand it:
 *   new DataTable(wrapper, { columns, data, checkboxColumn, serialNoColumn, noDataMessage, events: { onCheckRow } })
 *   refresh(data, columns) · getRows() · getColumns() · destroy()
 *   rowmanager.checkMap / getCheckedRows() / checkRow(i, on) / checkAll(on)
 *   datamanager.data / columns / getRows()
 *   cellmanager.updateCell(colIndex, rowIndex, value)
 * Column and row shapes follow frappe-datatable's prepareColumns / prepareRows: a column is a string or
 * { id, name, content, editable, format, align }, a row an array (by position) or an object (by column id).
 */
import { sanitizeHtml } from "@/lib/report/columns";

export interface DtColumn {
  id: string;
  name: string;
  content: string;
  colIndex: number;
  editable?: boolean;
  align?: string;
  format?: (value: unknown, row: unknown, column: DtColumn, data: unknown) => unknown;
  /** checkbox / serial number columns the table adds itself */
  internal?: boolean;
}
export interface DtCell {
  content: unknown;
  rowIndex: number;
  colIndex: number;
  column: DtColumn;
}
type RawColumn = string | (Record<string, unknown> & { id?: string; name?: string; content?: string; label?: string; fieldname?: string });
type RawRow = unknown[] | Record<string, unknown>;
interface Options {
  columns?: RawColumn[];
  data?: RawRow[];
  checkboxColumn?: boolean;
  serialNoColumn?: boolean;
  noDataMessage?: string;
  events?: { onCheckRow?: (row: DtCell[]) => void; onEdit?: (...a: unknown[]) => void };
  [key: string]: unknown;
}

const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export class DataTable {
  wrapper: HTMLElement;
  options: Options;
  private columns: DtColumn[] = [];
  private rows: DtCell[][] = [];
  datamanager: { data: RawRow[]; columns: DtColumn[]; getRows: () => DtCell[][] };
  rowmanager: { checkMap: number[]; getCheckedRows: () => string[]; checkRow: (i: number | string, on: boolean) => void; checkAll: (on: boolean) => void };
  cellmanager: { updateCell: (colIndex: number | string, rowIndex: number | string, value: unknown) => void };

  constructor(wrapper: unknown, options: Options = {}) {
    const el = wrapper && typeof wrapper === "object" && "nodeType" in (wrapper as object) ? (wrapper as HTMLElement) : null;
    this.wrapper = el ?? document.createElement("div");
    // frappe-datatable defaults
    this.options = { serialNoColumn: true, checkboxColumn: false, noDataMessage: "No Data", ...options };
    const columnsOf = () => this.columns;
    this.datamanager = {
      data: [],
      get columns() {
        return columnsOf();
      },
      getRows: () => this.rows,
    };
    this.rowmanager = {
      checkMap: [],
      getCheckedRows: () => this.rowmanager.checkMap.flatMap((c, i) => (c === 1 ? [String(i)] : [])),
      checkRow: (i, on) => this.check(Number(i), on),
      checkAll: (on) => {
        this.rows.forEach((_r, i) => (this.rowmanager.checkMap[i] = on ? 1 : 0));
        this.render();
      },
    };
    this.cellmanager = {
      updateCell: (colIndex, rowIndex, value) => {
        const cell = this.rows[Number(rowIndex)]?.[Number(colIndex)];
        if (!cell) return;
        cell.content = value;
        const raw = this.datamanager.data[Number(rowIndex)];
        if (raw && !Array.isArray(raw)) raw[cell.column.id] = value;
        this.render();
      },
    };
    this.wrapper.addEventListener("change", (e) => this.onChange(e));
    this.refresh(this.options.data ?? [], this.options.columns);
  }

  refresh(data: RawRow[] = [], columns?: RawColumn[]) {
    if (columns) this.options.columns = columns;
    this.datamanager.data = Array.isArray(data) ? data : [];
    this.rowmanager.checkMap = [];
    this.columns = this.prepareColumns(this.options.columns ?? []);
    const userCols = this.columns.filter((c) => !c.internal);
    this.rows = this.datamanager.data.map((raw, rowIndex) =>
      this.columns.map((column) => {
        if (column.internal) return { content: column.id === "_rowIndex" ? rowIndex + 1 : "", rowIndex, colIndex: column.colIndex, column };
        const pos = userCols.indexOf(column);
        const content = Array.isArray(raw) ? raw[pos] : (raw as Record<string, unknown>)?.[column.id];
        return { content, rowIndex, colIndex: column.colIndex, column };
      }),
    );
    this.render();
  }

  getRows() {
    return this.rows;
  }
  getColumns() {
    return this.columns;
  }
  destroy() {
    this.wrapper.innerHTML = "";
  }

  private prepareColumns(raw: RawColumn[]): DtColumn[] {
    const out: DtColumn[] = [];
    if (this.options.checkboxColumn) out.push({ id: "_checkbox", name: "Checkbox", content: "", colIndex: out.length, internal: true });
    if (this.options.serialNoColumn) out.push({ id: "_rowIndex", name: "Sr. No", content: "Sr. No", colIndex: out.length, internal: true });
    for (const c of raw) {
      if (typeof c === "string") {
        out.push({ id: c, name: c, content: c, colIndex: out.length });
        continue;
      }
      const content = String(c.content ?? c.label ?? c.name ?? c.id ?? "");
      const id = String(c.id ?? c.fieldname ?? c.name ?? content);
      out.push({ ...(c as object), id, name: String(c.name ?? content), content, colIndex: out.length, editable: c.editable === true } as DtColumn);
    }
    return out;
  }

  private check(rowIndex: number, on: boolean) {
    if (!this.rows[rowIndex]) return;
    this.rowmanager.checkMap[rowIndex] = on ? 1 : 0;
    this.options.events?.onCheckRow?.(this.rows[rowIndex]);
  }

  private onChange(e: Event) {
    const t = e.target as HTMLInputElement;
    if (t.dataset.dtCheckAll !== undefined) {
      this.rows.forEach((_r, i) => (this.rowmanager.checkMap[i] = t.checked ? 1 : 0));
      this.render();
      this.options.events?.onCheckRow?.(this.rows[0] ?? []);
      return;
    }
    if (t.dataset.dtRow !== undefined && t.dataset.dtCol === undefined) {
      this.check(Number(t.dataset.dtRow), t.checked);
      const all = this.wrapper.querySelector<HTMLInputElement>("[data-dt-check-all]");
      if (all) all.checked = this.rows.length > 0 && this.rows.every((_r, i) => this.rowmanager.checkMap[i] === 1);
      return;
    }
    if (t.dataset.dtRow !== undefined && t.dataset.dtCol !== undefined) {
      const cell = this.rows[Number(t.dataset.dtRow)]?.[Number(t.dataset.dtCol)];
      if (!cell) return;
      cell.content = t.value;
      const raw = this.datamanager.data[cell.rowIndex];
      if (raw && !Array.isArray(raw)) raw[cell.column.id] = t.value;
      this.options.events?.onEdit?.(cell.colIndex, cell.rowIndex, t.value, cell);
    }
  }

  private cellHtml(cell: DtCell): string {
    const { column } = cell;
    if (column.id === "_checkbox") {
      const on = this.rowmanager.checkMap[cell.rowIndex] === 1;
      return `<input type="checkbox" aria-label="Select row ${cell.rowIndex + 1}" data-dt-row="${cell.rowIndex}"${on ? " checked" : ""}>`;
    }
    if (column.editable) {
      return `<input class="h-7 w-full rounded border border-outline bg-surface-base px-1.5 text-sm text-ink" aria-label="${esc(column.content)}" data-dt-row="${cell.rowIndex}" data-dt-col="${cell.colIndex}" value="${esc(cell.content)}">`;
    }
    if (typeof column.format === "function") {
      try {
        return sanitizeHtml(String(column.format(cell.content, this.rows[cell.rowIndex], column, this.datamanager.data[cell.rowIndex]) ?? ""));
      } catch {
        return esc(cell.content);
      }
    }
    return esc(cell.content);
  }

  private render() {
    const cols = this.columns;
    const allOn = this.rows.length > 0 && this.rows.every((_r, i) => this.rowmanager.checkMap[i] === 1);
    const head = cols
      .map((c) =>
        c.id === "_checkbox"
          ? `<th class="w-8 px-2 py-1.5"><input type="checkbox" aria-label="Select all rows" data-dt-check-all${allOn ? " checked" : ""}></th>`
          : `<th class="px-2 py-1.5 text-left text-xs font-medium text-ink-muted">${esc(c.content)}</th>`,
      )
      .join("");
    const body = this.rows.length
      ? this.rows
          .map(
            (row) =>
              `<tr class="border-t border-outline hover:bg-surface-hover">${row
                .map((cell) => `<td class="px-2 py-1.5 text-sm text-ink${cell.column.align === "right" ? " text-right" : ""}">${this.cellHtml(cell)}</td>`)
                .join("")}</tr>`,
          )
          .join("")
      : `<tr><td colspan="${cols.length || 1}" class="px-2 py-6 text-center text-sm text-ink-muted">${esc(this.options.noDataMessage)}</td></tr>`;
    this.wrapper.innerHTML = `<div class="crema-datatable overflow-x-auto rounded-md border border-outline bg-surface-raised"><table class="w-full border-collapse"><thead class="bg-surface-base"><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
  }
}
