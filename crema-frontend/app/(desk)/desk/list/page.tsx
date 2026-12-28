import type { Metadata } from "next";

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: "List | Crema",
    description: "Browse and manage records across all DocTypes",
  };
}

import Link from "next/link";
import { FileText, Users } from "lucide-react";

export default function ListPage() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold text-ink">List View</h1>
      <p className="text-sm text-ink-muted">
        Browse and manage records across all DocTypes.
      </p>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Link
          href="/desk/doctype"
          className="rounded-xl border border-outline-strong bg-white p-6 hover:border-zinc-300 hover:shadow-sm dark:bg-zinc-800 dark:hover:border-zinc-600"
        >
          <div className="flex items-center gap-4">
            <div className="rounded-lg bg-zinc-100 p-3 dark:bg-zinc-700">
              <FileText className="h-6 w-6 text-ink-muted" />
            </div>
            <div>
              <h3 className="font-medium text-ink">All DocTypes</h3>
              <p className="text-sm text-ink-muted">Browse records by DocType</p>
            </div>
          </div>
        </Link>

        <Link
          href="/desk/sales-invoice"
          className="rounded-xl border border-outline-strong bg-white p-6 hover:border-zinc-300 hover:shadow-sm dark:bg-zinc-800 dark:hover:border-zinc-600"
        >
          <div className="flex items-center gap-4">
            <div className="rounded-lg bg-zinc-100 p-3 dark:bg-zinc-700">
              <FileText className="h-6 w-6 text-ink-muted" />
            </div>
            <div>
              <h3 className="font-medium text-ink">Sales Invoices</h3>
              <p className="text-sm text-ink-muted">View invoices</p>
            </div>
          </div>
        </Link>

        <Link
          href="/desk/task"
          className="rounded-xl border border-outline-strong bg-white p-6 hover:border-zinc-300 hover:shadow-sm dark:bg-zinc-800 dark:hover:border-zinc-600"
        >
          <div className="flex items-center gap-4">
            <div className="rounded-lg bg-zinc-100 p-3 dark:bg-zinc-700">
              <Users className="h-6 w-6 text-ink-muted" />
            </div>
            <div>
              <h3 className="font-medium text-ink">Tasks</h3>
              <p className="text-sm text-ink-muted">Manage tasks</p>
            </div>
          </div>
        </Link>
      </div>
    </div>
  );
}
