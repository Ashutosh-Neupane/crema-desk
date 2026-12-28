"use client";

/**
 * Shown when the root layout itself fails, so nothing from it is available: own <html>/<body>, the stylesheet
 * imported here, and plain markup (no providers, no theme context).
 */
import "./globals.css";

export default function GlobalError({ error, unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  return (
    <html lang="en">
      <body className="bg-[var(--bg-color)] text-[var(--text-color)] antialiased">
        <title>Crema couldn&apos;t start</title>
        <main className="flex min-h-screen items-center justify-center p-6">
          <div role="alert" className="max-w-prose">
            <h1 className="text-base font-semibold">Crema couldn&apos;t start</h1>
            <p className="mt-1 text-sm text-[var(--text-muted)]">
              The page failed before the Desk could load. Try again; if it keeps failing, check that the Frappe site
              is running and reachable from Crema.
            </p>
            {error.digest && (
              <p className="mt-2 text-xs text-[var(--text-muted)]">
                Error reference <code className="font-mono">{error.digest}</code>
              </p>
            )}
            <button
              type="button"
              onClick={unstable_retry}
              className="mt-4 h-7 cursor-pointer rounded-lg bg-[var(--text-color)] px-3 text-sm font-medium text-[var(--bg-color)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--text-color)]"
            >
              Try again
            </button>
          </div>
        </main>
      </body>
    </html>
  );
}
