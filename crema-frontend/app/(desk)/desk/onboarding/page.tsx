"use client";

import { UserOnboarding } from "@/components/features/onboarding";

export default function OnboardingPage() {
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold text-ink">Onboarding</h1>
        <p className="mt-1 text-sm text-ink-muted">
          Setup wizard and form tours
        </p>
      </div>
      <UserOnboarding />
    </div>
  );
}
