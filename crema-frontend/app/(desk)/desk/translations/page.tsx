"use client";

import { TranslationManager } from "@/components/features/translations";

export default function TranslationsPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-ink">Translation Manager</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Manage translations and languages
        </p>
      </div>
      <TranslationManager />
    </div>
  );
}
