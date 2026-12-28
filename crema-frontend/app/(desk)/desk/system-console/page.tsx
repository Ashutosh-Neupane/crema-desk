"use client";

import { SystemConsole } from "@/components/features/system-console";

export default function SystemConsolePage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-ink">System Console</h1>
        <p className="mt-1 text-sm text-ink-muted">
          SQL console and system tools
        </p>
      </div>
      <SystemConsole />
    </div>
  );
}
