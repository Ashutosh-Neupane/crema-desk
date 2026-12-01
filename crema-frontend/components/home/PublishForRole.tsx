"use client";

/**
 * "Publish for role" (docs/PHASE2_DESIGN.md § 4.1.8): a System Manager makes their own pins and hides the starting
 * home for everyone with a role (Crema Home Default in the Crema app). A user's own pins and hides still come first.
 */
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Send } from "lucide-react";
import { frappeMethod } from "@/lib/frappe/client";
import { notify } from "@/components/crema-ui";
import { focusRing } from "./data";
import type { HomeLayout } from "./useDynamicHome";

export function PublishForRole({ layout }: { layout: HomeLayout }) {
  const [role, setRole] = useState("");
  const [busy, setBusy] = useState(false);
  const roles = useQuery({
    queryKey: ["home", "publish-roles"],
    staleTime: 5 * 60_000,
    queryFn: () =>
      frappeMethod<Array<{ name: string }>>("frappe.client.get_list", {
        doctype: "Role",
        filters: [["disabled", "=", 0], ["desk_access", "=", 1], ["name", "not in", ["Administrator", "Guest", "All", "Desk User"]]],
        fields: ["name"],
        order_by: "name asc",
        limit_page_length: 500,
      }),
  });
  const empty = !layout.pinned.length && !layout.hidden.length;
  const publish = async () => {
    if (!role) return;
    setBusy(true);
    try {
      await frappeMethod("crema.api.home.publish_role_default", { role, layout: JSON.stringify({ pinned: layout.pinned, hidden: layout.hidden }) });
      notify.success(`Published as the home for ${role}`);
    } catch (e) {
      notify.error(e, "Couldn't publish");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label htmlFor="home-publish-role" className="text-[var(--ink-muted)]">
        Publish my pins and hides for
      </label>
      <select
        id="home-publish-role"
        value={role}
        onChange={(e) => setRole(e.target.value)}
        className={`h-10 rounded-md border border-[var(--outline-default)] bg-[var(--surface-raised)] px-2 text-[var(--ink-default)] ${focusRing}`}
      >
        <option value="">Choose a role</option>
        {(roles.data ?? []).map((r) => (
          <option key={r.name} value={r.name}>
            {r.name}
          </option>
        ))}
      </select>
      <button
        type="button"
        onClick={publish}
        disabled={!role || busy || empty}
        title={empty ? "Pin or hide a card first" : undefined}
        className={`inline-flex min-h-10 items-center gap-1.5 rounded-md border border-[var(--outline-default)] px-3 font-medium text-[var(--ink-default)] hover:bg-[var(--surface-hover)] disabled:opacity-50 ${focusRing}`}
      >
        <Send className="h-4 w-4" aria-hidden="true" /> Publish
      </button>
    </div>
  );
}
