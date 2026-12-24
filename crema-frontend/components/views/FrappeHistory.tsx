"use client";

/**
 * One server (deploy/nginx/crema.conf): Back from a Crema screen can land on a history entry a Frappe Desk page made
 * (its router pushes /desk/<route> without Next's state). Next ignores such a popstate and would leave the Crema
 * screen showing under the Desk page's address, so load that address: nginx serves it, and a Desk page opens in Frappe
 * again. A popstate to the same path (a hash, Crema's own state) is left alone.
 */
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { FRAPPE_SAME_ORIGIN } from "./LegacyPage";

function Guard() {
  const pathname = usePathname();
  const shown = useRef(pathname);
  useEffect(() => {
    shown.current = pathname;
  }, [pathname]);
  useEffect(() => {
    const onPop = (e: PopStateEvent) => {
      const state = e.state as { __NA?: boolean } | null;
      if (state?.__NA || window.location.pathname === shown.current) return;
      window.location.reload();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  return null;
}

export default function FrappeHistory() {
  return FRAPPE_SAME_ORIGIN ? <Guard /> : null;
}
