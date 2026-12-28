"use client";

import { RouteError, type RouteErrorProps } from "@/components/RouteError";

export default function ErrorPage(props: RouteErrorProps) {
  return <RouteError {...props} what="the login page" fullPage />;
}
