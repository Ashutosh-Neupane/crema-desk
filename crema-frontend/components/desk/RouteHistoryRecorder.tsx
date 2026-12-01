"use client";

import { useEffect } from "react";
import { useSelectedLayoutSegments } from "next/navigation";
import { deskRouteString, recordRoute } from "@/lib/navigation/routeHistory";

/**
 * Records each screen in Route History, as Desk's router does (lib/navigation/routeHistory.ts). The layout segments
 * are Crema's internal route (`doctype/Sales Order/view/report`), whatever Desk URL the address bar shows.
 */
export default function RouteHistoryRecorder() {
  const segments = useSelectedLayoutSegments();
  const route = deskRouteString(segments);
  useEffect(() => recordRoute(route), [route]);
  return null;
}
