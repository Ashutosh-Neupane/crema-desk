"use client";

/** __dashboard → Connections: related doctypes with counts (frappe.desk.notifications.get_open_count) */
import { useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { deskCall, isNewDoc, type Doc } from "@/lib/frappe/form";
import type { DocTypeMeta } from "@/lib/frappe/types";
import { doctypeUrl } from "@/lib/navigation/deskUrl";
import type { FormController } from "@/lib/form/FormController";
import { linkedCounts } from "@/lib/form/connections";

type Dashboard = { fieldname?: string; non_standard_fieldnames?: Record<string, string>; transactions?: Array<{ label?: string; items: string[] }> };

/** Desk dashboard.js: each related DocType is a link to its list (with a count) and, apart from it, a "+" that makes
 * a new one from this document (frm.make_new) */
export default function Connections({ meta, doc, ctl, canCreate }: { meta: DocTypeMeta; doc: Doc; ctl: FormController; canCreate: (doctype: string) => boolean }) {
  const router = useRouter();
  const dash = (meta as { __dashboard?: Dashboard }).__dashboard;
  const items = useMemo(() => (dash?.transactions ?? []).flatMap((t) => t.items), [dash]);
  const { data: counts } = useQuery({
    queryKey: ["open-count", meta.name, doc.name],
    enabled: !!items.length && !isNewDoc(doc),
    queryFn: async () => {
      const { env } = await deskCall("frappe.desk.notifications.get_open_count", { doctype: meta.name, name: doc.name, items: JSON.stringify(items) });
      return linkedCounts((env.message as { count?: unknown } | undefined)?.count);
    },
  });
  if (!dash?.transactions?.length || isNewDoc(doc)) return null;
  const fieldFor = (dt: string) => dash.non_standard_fieldnames?.[dt] ?? dash.fieldname ?? "";
  // dashboard.js open_document_list: internal links list the names this document holds, external ones filter by the link field
  const listHref = (dt: string) => {
    const found = counts?.[dt];
    if (found?.names?.length) return `${doctypeUrl(dt)}?${new URLSearchParams({ filters: JSON.stringify([[dt, "name", "in", found.names]]) })}`;
    return `${doctypeUrl(dt)}?${new URLSearchParams({ [found?.fieldname ?? fieldFor(dt)]: String(doc.name) })}`;
  };
  return (
    <div className="grid grid-cols-1 gap-x-column gap-y-field p-section sm:grid-cols-2 lg:grid-cols-3">
      {dash.transactions.map((t) => (
        <div key={t.label ?? t.items.join(",")}>
          <h4 className="mb-2 text-xs font-medium uppercase tracking-wide text-zinc-400">{t.label}</h4>
          <ul className="space-y-1">
            {t.items.map((dt) => (
              <li key={dt} className="group flex items-center gap-1">
                <Link href={listHref(dt)} title={counts?.[dt] ? `${counts[dt].count} linked${counts[dt].open ? `, ${counts[dt].open} open` : ""}` : undefined} className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 py-1.5 text-sm text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800">
                  <span className="truncate">{dt}</span>
                  {!!counts?.[dt]?.count && (
                    <span data-connection-count={dt} className={`ml-auto rounded-full px-1.5 text-xs font-medium tabular-nums ${counts[dt].open ? "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-200" : "bg-zinc-200/70 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200"}`}>
                      {counts[dt].count}
                    </span>
                  )}
                </Link>
                {canCreate(dt) && (
                  <button
                    type="button"
                    onClick={() => {
                      const url = ctl.makeNew(dt, fieldFor(dt));
                      if (url) router.push(url);
                    }}
                    aria-label={`New ${dt} from this ${meta.name}`}
                    title={`New ${dt} from this ${meta.name}`}
                    className="shrink-0 rounded-md border border-zinc-200 p-1 text-zinc-500 opacity-60 transition-opacity group-hover:opacity-100 hover:bg-zinc-100 hover:text-zinc-800 focus-visible:opacity-100 dark:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}
