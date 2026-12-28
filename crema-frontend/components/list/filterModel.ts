/** Shared Desk filter model for list-like views: operators, field labels, URL ⇄ filter tuples. */
import type { Filter } from "@/lib/list/api";
import type { DocField, DocTypeMeta } from "@/lib/frappe/types";
// relative, not "@/": the node unit tests (npm run test:unit) import this file and do not resolve the alias
import { strToUser } from "../../lib/frappe/format.ts";

export const NO_VALUE = new Set([
  "Section Break",
  "Column Break",
  "Tab Break",
  "Fold",
  "HTML",
  "Button",
  "Heading",
  "Image",
  "Table",
  "Table MultiSelect",
  "Attach Image",
  "Signature",
  "Code",
  "Text Editor",
  "HTML Editor",
  "Markdown Editor",
  "Password",
  "JSON",
  "Geolocation",
]);
export const OPERATORS: Array<{ op: string; label: string }> = [
  { op: "=", label: "equals" },
  { op: "!=", label: "not equals" },
  { op: "like", label: "like" },
  { op: "not like", label: "not like" },
  { op: ">", label: ">" },
  { op: "<", label: "<" },
  { op: ">=", label: ">=" },
  { op: "<=", label: "<=" },
  { op: "is", label: "is" },
];
export const STD_FIELD_LABELS: Record<string, string> = {
  name: "ID",
  owner: "Created By",
  modified: "Last Updated On",
  creation: "Created On",
  docstatus: "Document Status",
  _assign: "Assigned To",
  modified_by: "Last Updated By",
};

export function filterableFields(meta: DocTypeMeta): DocField[] {
  return (meta.fields ?? []).filter((f) => !NO_VALUE.has(f.fieldtype) && !f.hidden);
}

export function fieldLabel(meta: DocTypeMeta, fieldname: string): string {
  return (
    STD_FIELD_LABELS[fieldname] ??
    meta.fields?.find((f) => f.fieldname === fieldname)?.label ??
    // a child table's field (Sales Invoice Item's sales_order): its name, readable
    fieldname.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

/** a JSON array in a route value ('["in", ["A","B"]]'), else null */
function jsonArray(v: string): unknown[] | null {
  if (!v.startsWith("[") || !v.endsWith("]")) return null;
  try {
    const a = JSON.parse(v);
    return Array.isArray(a) ? a : null;
  } catch {
    return null;
  }
}

/**
 * ?status=Draft&customer=X or ?filters=[[…]] → filter tuples (Desk list_view.js parse_filters_from_route_options):
 * a key may be "Child DocType.field"; a field the DocType doesn't have is looked up in its child tables (`ownerOf`,
 * Desk's frappe.meta.get_doctype_for_field), so ?sales_order=SO-1 on Sales Invoice filters its items; a value may be
 * JSON ('["in", ["A","B"]]' → op and value); _assign / _liked_by match inside their JSON list.
 */
export function filtersFromParams(doctype: string, params: URLSearchParams, ownerOf?: (fieldname: string) => string | null): Filter[] {
  // ?field=value pairs (simple equality) and ?filters=[…] (the rest) together — setFilters writes both
  const out: Filter[] = [];
  params.forEach((v, k) => {
    // view options, not filters; "_…" keys are route options such as Report view's _group_by
    if (["filters", "view", "sort", "q", "new"].includes(k) || (k.startsWith("_") && k !== "_assign" && k !== "_liked_by")) return;
    let dt: string | null = doctype;
    let field = k;
    if (k.includes(".")) [dt, field] = k.split(".", 2);
    else if (ownerOf) dt = ownerOf(k);
    if (!dt) return;
    const arr = jsonArray(v);
    if (arr && typeof arr[0] === "string" && arr.length === 2) out.push([dt, field, arr[0], arr[1]] as Filter);
    else if (field === "_assign" || field === "_liked_by") out.push([dt, field, "like", `%${v}%`]);
    else out.push([dt, field, "=", v]);
  });
  const raw = params.get("filters");
  if (raw) {
    try {
      const arr = JSON.parse(raw) as unknown[][];
      // accept [field, op, value] as well as [doctype, field, op, value]
      if (Array.isArray(arr))
        out.push(
          ...arr
            .filter(Array.isArray)
            .map((f) => (f.length === 3 ? [doctype, f[0], f[1], f[2]] : f) as Filter)
        );
    } catch {
      /* ignore */
    }
  }
  return out;
}

export function describeValue(v: unknown): string {
  if (Array.isArray(v)) return v.join(", ");
  if (v === null || v === undefined || v === "") return "empty";
  return String(v);
}

const DOCSTATUS: Record<string, string> = { "0": "Draft", "1": "Submitted", "2": "Cancelled" };
const DATE_TYPES = new Set(["Date", "Datetime"]);
const STANDARD_DATES = new Set(["creation", "modified"]);

/**
 * A filter's value as the user reads it: docstatus by its name (Desk shows "Submitted", not 1), dates in the
 * user's date format, a Check as Yes / No; anything else as typed.
 */
export function chipValue(meta: DocTypeMeta, fieldname: string, v: unknown): string {
  const one = (x: unknown): string => {
    if (fieldname === "docstatus") return DOCSTATUS[String(x)] ?? String(x);
    const df = meta.fields?.find((f) => f.fieldname === fieldname);
    if ((df && DATE_TYPES.has(df.fieldtype)) || STANDARD_DATES.has(fieldname)) return strToUser(x, false, df?.fieldtype === "Date") || String(x);
    if (df?.fieldtype === "Check") return Number(x) ? "Yes" : "No";
    return String(x);
  };
  if (v === null || v === undefined || v === "") return "empty";
  return Array.isArray(v) ? v.map(one).join(", ") : one(v);
}
