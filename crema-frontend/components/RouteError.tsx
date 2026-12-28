"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button } from "@/components/shadcn/button";
import { useReloadOnStaleBuild } from "@/lib/ui/staleBuild";

export interface RouteErrorProps {
  error: Error & { digest?: string };
  /** Next's retry: re-fetches the segment's server data and renders it again (reset() would only re-render) */
  unstable_retry: () => void;
}

/**
 * The error UI of every route segment (app/**\/error.tsx). Says what failed and how to recover; a server error's
 * message is hidden in production, so its digest is shown for the admin to find in the server log.
 */
export function RouteError({ error, unstable_retry, what, fullPage = false }: RouteErrorProps & { what: string; fullPage?: boolean }) {
  useReloadOnStaleBuild(error);
  useEffect(() => {
    console.error(`Couldn't load ${what}:`, error);
  }, [error, what]);

  const message = error.digest ? "The server ran into an error." : error.message || "Something went wrong.";
  const body = (
    <div role="alert" className="max-w-prose">
      <h2 className="text-base font-semibold text-[var(--text-color)]">Couldn&apos;t load {what}</h2>
      <p className="mt-1 text-sm text-[var(--text-muted)]">
        {message} Try again; if it keeps failing, check that the Frappe site is running.
      </p>
      {error.digest && (
        <p className="mt-2 text-xs text-[var(--text-muted)]">
          Error reference <code className="font-mono">{error.digest}</code>
        </p>
      )}
      <div className="mt-4 flex gap-2">
        <Button onClick={unstable_retry}>Try again</Button>
        {!fullPage && (
          <Link
            href="/desk"
            className="inline-flex h-7 items-center rounded-lg border border-[var(--border-color)] px-3 text-sm font-medium text-[var(--text-color)] hover:bg-[var(--control-bg)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-color)]"
          >
            Go to Home
          </Link>
        )}
      </div>
    </div>
  );
  return fullPage ? <div className="flex min-h-screen items-center justify-center bg-[var(--bg-color)] p-6">{body}</div> : <div className="px-6 py-10">{body}</div>;
}
