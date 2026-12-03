/**
 * Which backend URLs the pass-through proxy may reach (lib/frappe/proxy.ts). Crema's client and framed Desk pages
 * only call Frappe's APIs, so the proxy forwards /api/method, /api/resource and /api/v2 and nothing else (no /app,
 * /desk, /private/files … through it: files have their own route). The check runs on the URL after it is built and
 * normalised, so "api/method/../../desk" or an encoded "%2e%2e" can't step outside, and the host is always the
 * backend's.
 */
const ALLOWED = ["api/method/", "api/resource/", "api/v2/"];

export function backendTarget(base: string, path: string, search = ""): URL | null {
  const root = new URL(base.endsWith("/") ? base : `${base}/`);
  let url: URL;
  try {
    url = new URL(path.replace(/^\/+/, ""), root);
  } catch {
    return null;
  }
  if (url.origin !== root.origin || !url.pathname.startsWith(root.pathname)) return null;
  const rest = url.pathname.slice(root.pathname.length);
  if (!ALLOWED.some((p) => rest.startsWith(p) && rest.length > p.length)) return null;
  url.search = search;
  return url;
}
