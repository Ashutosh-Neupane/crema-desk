/** Counts for a form's Connections tab, from frappe.desk.notifications.get_open_count */

type Found = { doctype: string; count?: number; open_count?: number; fieldname?: string; names?: string[] };
export type Linked = { count: number; open: number; fieldname?: string; names?: string[] };

/**
 * get_open_count → per DocType: how many are linked (and open), and how: by a field of theirs pointing here (external;
 * one DocType may come with several fieldnames, which add up) or by names this document holds in its rows (internal).
 */
export function linkedCounts(count: unknown): Record<string, Linked> {
  const c = (count ?? {}) as { external_links_found?: Found[]; internal_links_found?: Found[] };
  const out: Record<string, Linked> = {};
  for (const f of c.external_links_found ?? []) {
    const prev = out[f.doctype] ?? { count: 0, open: 0 };
    const n = f.count ?? 0;
    out[f.doctype] = { count: prev.count + n, open: prev.open + (f.open_count ?? 0), fieldname: prev.fieldname && prev.count ? prev.fieldname : n ? f.fieldname : (prev.fieldname ?? f.fieldname) };
  }
  for (const f of c.internal_links_found ?? []) out[f.doctype] = { count: f.count ?? f.names?.length ?? 0, open: f.open_count ?? 0, names: f.names };
  return out;
}
