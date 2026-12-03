"use client";

/** The list's filters (kept in the URL: ?status=Draft or ?filters=[…]) and its ID / title search box. */
import { useCallback, useEffect, useMemo, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import type { Filter } from "@/lib/list/api";
import type { DocTypeMeta } from "@/lib/frappe/types";
import { cachedDoctypeMeta, fetchDoctypeMetaClient } from "@/lib/frappe/doctype";
import { filtersFromParams } from "@/components/list/filterModel";
import { STD_FIELDS, listUrl } from "@/components/list/listModel";

const ROUTE_SKIP = new Set(["filters", "view", "sort", "q", "new"]);

/**
 * Desk frappe.meta.get_doctype_for_field: a route filter the DocType doesn't have is looked up in its child tables
 * (?sales_order=SO-1 on Sales Invoice → Sales Invoice Item). The child tables' meta is loaded only when needed.
 */
function useFieldOwner(doctype: string, meta: DocTypeMeta | undefined, params: URLSearchParams) {
  const own = useMemo(() => new Set((meta?.fields ?? []).map((f) => f.fieldname)), [meta]);
  const tables = useMemo(
    () => (meta?.fields ?? []).filter((f) => f.fieldtype === "Table" || f.fieldtype === "Table MultiSelect").map((f) => String(f.options)),
    [meta]
  );
  const foreign = [...params.keys()].some((k) => !ROUTE_SKIP.has(k) && !k.startsWith("_") && !k.includes(".") && !own.has(k) && !STD_FIELDS.has(k));
  const { data: children, isSuccess, isError } = useQuery({
    queryKey: ["child-metas", doctype],
    enabled: !!meta && foreign && tables.length > 0,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      if (tables.some((t) => !cachedDoctypeMeta(t))) await fetchDoctypeMetaClient(doctype);
      return tables.map((t) => cachedDoctypeMeta(t)).filter((m): m is DocTypeMeta => !!m);
    },
  });
  const ownerOf = useCallback(
    (field: string) => {
      if (!meta || own.has(field) || STD_FIELDS.has(field)) return doctype;
      return children?.find((c) => c.fields?.some((f) => f.fieldname === field))?.name ?? doctype;
    },
    [children, doctype, meta, own]
  );
  // the list waits for the child tables when a filter may belong to one (else it would query the parent first)
  const resolved = !foreign || !tables.length || isSuccess || isError;
  return { ownerOf, resolved };
}

export function useListFilters(doctype: string, titleField: string, meta?: DocTypeMeta) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const { ownerOf, resolved } = useFieldOwner(doctype, meta, params);
  const filters = useMemo(
    () => filtersFromParams(doctype, new URLSearchParams(params.toString()), ownerOf),
    [doctype, params, ownerOf]
  );

  const urlQ = params.get("q") ?? "";
  const [search, setSearch] = useState(urlQ);
  // ?q= can change while this list stays mounted (awesomebar "<text> in <DocType>"): follow the URL
  const [prevUrlQ, setPrevUrlQ] = useState(urlQ);
  if (prevUrlQ !== urlQ) {
    setPrevUrlQ(urlQ);
    setSearch(urlQ);
  }
  const [debounced, setDebounced] = useState(() => urlQ.trim());
  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 250);
    return () => clearTimeout(t);
  }, [search]);

  const view = params.get("view");
  const setFilters = useCallback(
    (next: Filter[]) => router.replace(listUrl(pathname, next, search, view, doctype), { scroll: false }),
    [doctype, pathname, router, search, view]
  );
  const addFilter = useCallback(
    (f: Filter) => setFilters([...filters.filter((x) => !(x[1] === f[1] && x[2] === f[2])), f]),
    [filters, setFilters]
  );

  const searchFilter = useMemo<Filter[]>(
    () => (debounced ? [[doctype, titleField || "name", "like", `%${debounced}%`]] : []),
    [debounced, doctype, titleField]
  );
  const allFilters = useMemo(() => [...filters, ...searchFilter], [filters, searchFilter]);

  return {
    filters,
    setFilters,
    addFilter,
    allFilters,
    search,
    setSearch,
    debounced,
    view,
    wantNew: params.get("new") === "1",
    filtersResolved: resolved,
  };
}
