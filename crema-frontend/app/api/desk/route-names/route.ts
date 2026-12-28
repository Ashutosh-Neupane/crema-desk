/**
 * GET /api/desk/route-names → { names: { "<slug>": "<name>" } } for the readable doctypes, workspaces and module
 * sidebars of this session, so a Desk slug can be shown by its real name ("crm-lead" → "CRM Lead") the way Desk's
 * breadcrumbs name the DocType rather than the URL (frappe/public/js/frappe/router.js slug, ui/toolbar/breadcrumbs.js).
 * Built from the per-session registry the request proxy already keeps (lib/navigation/deskRegistry.ts).
 */
import { NextResponse } from "next/server";
import { getCookieHeader } from "@/lib/frappe/server";
import { deskRegistry } from "@/lib/navigation/deskRegistry";
import { deskSlug } from "@/lib/navigation/deskUrl";

export async function GET() {
  const reg = await deskRegistry(await getCookieHeader());
  if (!reg) return NextResponse.json(null, { status: 401 });
  const names: Record<string, string> = {};
  // later kinds win on a clash, as in Desk's router: a workspace named like a doctype opens the workspace
  for (const n of [...reg.doctypes, ...reg.shells, ...reg.workspaces]) names[deskSlug(n)] = n;
  return NextResponse.json({ names }, { headers: { "Cache-Control": "private, max-age=300" } });
}
