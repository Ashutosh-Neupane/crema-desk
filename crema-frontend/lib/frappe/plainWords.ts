/**
 * Frappe and ERPNext words a user shouldn't have to decode (design critique F10): naming series patterns and
 * abbreviations in labels.
 */

/** abbreviations ERPNext puts in labels ("Include Default FB Entries"), spelled out */
const ABBREVIATIONS: Array<[RegExp, string]> = [[/\bFB\b/g, "Finance Book"]];

export function plainLabel(label: string): string {
  return ABBREVIATIONS.reduce((s, [re, word]) => s.replace(re, word), label);
}

const pad = (n: number, width = 2) => String(n).padStart(width, "0");

/**
 * The first name a naming series gives, the way frappe/model/naming.py parse_naming_series reads it: the pattern
 * splits on ".", date parts become today's date, a run of "#" is the counter, and a series without one gets five
 * digits. Fieldnames and `{…}` parts depend on the document, so they stay as written.
 * "SAL-ORD-.YYYY.-" → "SAL-ORD-2026-00001".
 */
export function seriesExample(pattern: string, today = new Date()): string {
  const parts = pattern.split(".");
  let counter = false;
  const out = parts.map((p) => {
    if (/^#+$/.test(p)) {
      counter = true;
      return pad(1, p.length);
    }
    switch (p) {
      case "YYYY":
        return String(today.getFullYear());
      case "YY":
        return String(today.getFullYear()).slice(2);
      case "MM":
        return pad(today.getMonth() + 1);
      case "DD":
        return pad(today.getDate());
      default:
        return p;
    }
  });
  return out.join("") + (counter ? "" : pad(1, 5));
}
