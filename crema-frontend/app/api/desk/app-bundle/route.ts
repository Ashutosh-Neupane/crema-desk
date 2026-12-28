/**
 * GET /api/desk/app-bundle?app=<app> → [{ label, code }]
 *
 * The plain scripts and templates an app's Desk bundle (`<app>/public/js/<app>.bundle.js`, its app_include_js)
 * imports, resolved the way Desk's esbuild build resolves them: `import "./utils"` is utils.js or utils/index.js,
 * and an `.html` import becomes `frappe.templates[name] = "…"` (frappe/esbuild/frappe-html.js). A file with ES
 * imports or exports of its own needs Desk's build and is left out. Resolved here, on the server, so the browser
 * never asks for the candidate paths that don't exist.
 */
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { backendFetch } from "@/lib/frappe/server";
import { fileOrigin } from "@/lib/frappe/fileProxy";

interface HelperScript {
  label: string;
  code: string;
}

const TTL_MS = 10 * 60_000;
const cache = new Map<string, { at: number; helpers: Promise<HelperScript[]> }>();
const ES_MODULE = /^\s*(import|export)\s/m;

async function asset(path: string): Promise<string> {
  const res = await backendFetch(`${fileOrigin()}/assets/${path}`, { redirect: "manual" }).catch(() => null);
  // a missing script can come back as the site's HTML 404 page; templates are HTML on purpose
  if (!res?.ok || (!path.endsWith(".html") && (res.headers.get("content-type") ?? "").includes("text/html"))) return "";
  return res.text();
}

async function resolveImport(base: string, spec: string): Promise<HelperScript | null> {
  const path = `${base}/${spec.replace(/^\.\//, "")}`;
  if (path.includes("..")) return null;
  if (path.endsWith(".html")) {
    const html = await asset(path);
    const name = path.split("/").pop()!.replace(/\.html$/, "");
    return html ? { label: path, code: `frappe.templates[${JSON.stringify(name)}] = ${JSON.stringify(html)};` } : null;
  }
  for (const candidate of path.endsWith(".js") ? [path] : [`${path}.js`, `${path}/index.js`]) {
    // in order: the first that exists is what esbuild would take
    // react-doctor-disable-next-line async-await-in-loop
    const code = await asset(candidate);
    if (code) return ES_MODULE.test(code) ? null : { label: candidate, code };
  }
  return null;
}

async function bundleHelpers(app: string): Promise<HelperScript[]> {
  const base = `${app}/js`;
  const bundle = await asset(`${base}/${app}.bundle.js`);
  const specs = [...bundle.matchAll(/^\s*import\s+["'](\.[^"']+)["'];?\s*$/gm)].map((m) => m[1]);
  const helpers = await Promise.all(specs.map((spec) => resolveImport(base, spec)));
  return helpers.filter((h): h is HelperScript => !!h);
}

// the only state it keeps is a read-through cache of public asset files; nothing on the site changes
// react-doctor-disable-next-line nextjs-no-side-effect-in-get-handler -- an in-memory cache of public assets, no mutation
export async function GET(req: NextRequest) {
  const app = req.nextUrl.searchParams.get("app") ?? "";
  if (!/^[a-z][a-z0-9_]*$/.test(app)) return NextResponse.json({ error: "bad app" }, { status: 400 });
  let hit = cache.get(app);
  if (!hit || Date.now() - hit.at > TTL_MS) {
    hit = { at: Date.now(), helpers: bundleHelpers(app).catch(() => []) };
    cache.set(app, hit);
  }
  return NextResponse.json(await hit.helpers, { headers: { "cache-control": "private, max-age=300" } });
}
