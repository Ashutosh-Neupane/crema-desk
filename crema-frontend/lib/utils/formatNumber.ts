/** Number formatting for charts, cards and lists (Desk: frappe.format / shorten_number). */
import { getNumberFormat } from "@/lib/frappe/format";

const cache = new Map<string, Intl.NumberFormat>();
/** Intl.NumberFormat is expensive to build — share one instance per option set */
export function numberFormat(options: Intl.NumberFormatOptions = {}, locale = "en"): Intl.NumberFormat {
  const key = `${locale}|${JSON.stringify(options)}`;
  let f = cache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(locale, options);
    cache.set(key, f);
  }
  return f;
}

/** the site's digit grouping (System Settings number_format): lakh / crore for "#,##,###.##", thousands otherwise */
const groupingLocale = () => (getNumberFormat() === "#,##,###.##" ? "en-IN" : "en");

export function formatCompact(n: number): string {
  if (!Number.isFinite(n)) return "–";
  return numberFormat({ notation: "compact", maximumFractionDigits: 2 }, groupingLocale()).format(n);
}

/**
 * Money in one style everywhere (home, workspace cards, charts; design critique F4): the currency's symbol (Rs, $, €)
 * and the site's grouping. Totals are compact ("Rs 44.38L"); a single amount is exact ("Rs 4,43,800.00").
 */
export function formatMoney(n: number, currency?: string | null, compact = true): string {
  if (!Number.isFinite(n)) return "–";
  const opts: Intl.NumberFormatOptions = compact ? { notation: "compact", maximumFractionDigits: 2 } : { maximumFractionDigits: 2, minimumFractionDigits: 2 };
  if (currency) {
    try {
      return numberFormat({ ...opts, style: "currency", currency, currencyDisplay: "narrowSymbol" }, groupingLocale()).format(n);
    } catch {
      /* not an ISO code: prefixed as given */
    }
  }
  const num = numberFormat(opts, groupingLocale()).format(n);
  return currency ? `${currency} ${num}` : num;
}

export function formatValue(n: number, fieldtype?: string, currency?: string | null): string {
  if (!Number.isFinite(n)) return "–";
  if (fieldtype === "Currency") return formatMoney(n, currency, false);
  if (fieldtype === "Percent") return `${numberFormat({ maximumFractionDigits: 1 }).format(n)}%`;
  if (fieldtype === "Int") return numberFormat({ maximumFractionDigits: 0 }, groupingLocale()).format(n);
  return numberFormat({ maximumFractionDigits: 2 }, groupingLocale()).format(n);
}

/** Locale-stable date/time text for client-rendered lists (no server/client drift) */
export function formatDateTime(value: unknown, withTime = true): string {
  if (!value) return "";
  const d = new Date(String(value).replace(" ", "T"));
  if (Number.isNaN(d.getTime())) return String(value);
  const pad = (x: number) => String(x).padStart(2, "0");
  const date = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  return withTime ? `${date} ${pad(d.getHours())}:${pad(d.getMinutes())}` : date;
}
