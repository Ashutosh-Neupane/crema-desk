"use client";

/**
 * frappe.listview_settings[doctype] — from the DocType's __list_js (+ custom
 * list scripts), evaluated in the desk runtime exactly as Desk loads them.
 * Gives add_fields, get_indicator, formatters, hide_name_column, filters, …
 */
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createRuntime } from "@/lib/desk-runtime";
import { useDeskContext } from "@/lib/hooks/useDeskContext";
import type { DocTypeMeta } from "@/lib/frappe/types";
import { appBundleHelpers, appsNamedBy, installedAppsOf, type HelperScript } from "@/lib/desk-runtime/appHelpers";

const NO_HELPERS: HelperScript[] = [];

/**
 * The app bundle helpers (hrms.*) the list scripts name (Desk: app_include_js). A list whose scripts name none
 * gets [] at once, so its settings don't wait a render.
 */
function useListHelpers(meta: DocTypeMeta | undefined, apps: string[] | undefined): HelperScript[] | null {
  const script = meta ? `${meta.__list_js ?? ""}\n${meta.__custom_list_js ?? ""}` : "";
  const needed = !!meta && appsNamedBy(script, apps ?? []).length > 0;
  const [loaded, setLoaded] = useState<{ script: string; helpers: HelperScript[] } | null>(null);
  useEffect(() => {
    if (!needed) return;
    let cancelled = false;
    void appBundleHelpers(script, apps ?? []).then((helpers) => !cancelled && setLoaded({ script, helpers }));
    return () => {
      cancelled = true;
    };
  }, [needed, script, apps]);
  if (!needed) return NO_HELPERS;
  return loaded && loaded.script === script ? loaded.helpers : null;
}

export function useListSettings(meta: DocTypeMeta | undefined): Record<string, unknown> | undefined {
  const { data: ctx } = useDeskContext();
  const router = useRouter();
  const apps = useMemo(() => installedAppsOf(ctx?.boot), [ctx]);
  const helpers = useListHelpers(meta, apps);
  return useMemo(() => {
    if (!meta || !ctx || !helpers) return undefined;
    const rt = createRuntime({
      user: ctx.user,
      full_name: ctx.full_name,
      roles: ctx.roles,
      defaults: ctx.defaults,
      sysdefaults: ctx.sysdefaults,
      perms: ctx.perms,
      developer_mode: ctx.developer_mode,
      boot: ctx.boot,
      docs: ctx.docs,
      metas: { [meta.name]: meta },
      navigate: (href) => router.push(href),
    });
    for (const h of helpers) rt.evalScript(h.code, h.label);
    rt.evalScript(String(meta.__list_js ?? ""), `${meta.name} list js`);
    rt.evalScript(String(meta.__custom_list_js ?? ""), `${meta.name} custom list js`);
    return rt.frappe.listview_settings[meta.name] ?? {};
  }, [meta, ctx, helpers, router]);
}
