/**
 * Where to go after signing in. Crema's own guard sends `?redirect=/desk/…`; Frappe sends `?redirect-to=<url>` when a
 * flow it serves needs a session first, such as Claude's OAuth authorize step (`/api/method/frappe.integrations.oauth2.
 * authorize?…`) on a site where nginx serves Crema and Frappe on one domain (deploy/nginx/crema.conf).
 *
 * Only a path on this site is followed: an absolute URL keeps only its path, query and hash, and only when its host
 * name is this site's (Frappe builds it from the site name, without the port or the scheme a proxy in front uses).
 * Since the origin is dropped, the browser never leaves this site.
 */
export type LoginTarget = { path: string; /** a Crema screen (client navigation) or a page Frappe serves (full load) */ crema: boolean };

const DEFAULT: LoginTarget = { path: "/desk", crema: true };

export function loginTarget(params: URLSearchParams, host: string): LoginTarget {
  const raw = params.get("redirect-to") ?? params.get("redirect");
  if (!raw) return DEFAULT;
  let url: URL;
  try {
    url = new URL(raw, `http://${host}`);
  } catch {
    return DEFAULT;
  }
  const hostname = new URL(`http://${host}`).hostname;
  if (url.hostname !== hostname || !["http:", "https:"].includes(url.protocol)) return DEFAULT;
  const path = `${url.pathname}${url.search}${url.hash}`;
  // `//evil.example` parses as another host above; a backslash is read as a slash by browsers
  if (!path.startsWith("/") || path.startsWith("//") || path.includes("\\")) return DEFAULT;
  if (path === "/login" || path.startsWith("/login?") || path.startsWith("/login/")) return DEFAULT;
  const crema = path === "/desk" || path.startsWith("/desk/") || path.startsWith("/desk?");
  return { path, crema };
}
