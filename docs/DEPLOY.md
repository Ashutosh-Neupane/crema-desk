# Deploying Crema with Frappe on one server

On one server and one domain, nginx sits in front of both apps. Every page is Crema, and nginx sends only Frappe's own
URLs to Frappe. The config is [`deploy/nginx/crema.conf`](../deploy/nginx/crema.conf).

| Path | Served by | Why |
|---|---|---|
| `/api/method/*`, `/api/resource/*`, `/api/v2/*` | Frappe | Frappe's API, including Claude's MCP endpoint (`/api/v2/mcp`) and OAuth flow |
| `/.well-known/*` | Frappe | OAuth metadata that Claude reads before connecting |
| `/assets/*`, `/files/*`, `/private/files/*` | Frappe (assets from disk) | static files and attachments |
| `/socket.io` | Frappe's socket.io | realtime |
| `/app/<route>` | Frappe, as `/desk/<route>` | Frappe's own Desk pages (POS, setup wizard, any app page Crema doesn't draw) |
| `/printview`, `/update-password` | Frappe | pages Frappe renders itself |
| everything else: `/`, `/desk/*`, `/login`, Crema's `/api/*` | Crema | Crema's screens; Crema passes any path it doesn't know (portal pages, web forms, `/crm`, `/helpdesk` …) on to Frappe |

## What changes compared with two servers

- **No iframe.** A Desk page Crema doesn't draw (for example `/desk/point-of-sale`) opens at the top level from
  `/app/point-of-sale`, served by Frappe itself. The crema Frappe app's `crema_desk.js` gives the page Desk's
  `/desk/…` address. When the user then opens a Form, List, Report, Tree or Workspace, the page loads in full, so nginx
  serves that URL from Crema. Back returns to the Desk page.
- **One sign-in for both.** Frappe sends a guest to `/login?redirect-to=…`, and on this domain that is Crema's login,
  which sends the browser back to the URL Frappe asked for. Claude's "Connect" flow works this way: Claude opens
  Frappe's OAuth authorize URL, Crema signs the user in, and Frappe shows its consent page.
- **Links from Claude open in Crema.** The MCP server and Crema are on the same domain, so the `/desk/<doctype>/<name>`
  links that Claude's tools return are Crema links. Leave Crema AI Settings → Crema URL empty.
- **Fewer hops.** Frappe's API, files, assets and realtime don't pass through Node.

Without nginx (development, or Crema on its own host), Desk pages are framed from Crema's `/app` route.

## Crema on its own host: Frappe's /desk opens Crema

When Crema runs on another host than the site (for example `crema.example.com` in front of `erp.example.com`), set
Crema AI Settings → Crema URL to Crema's address. With the crema app installed, a browser that opens the site's
`/desk/…` (a bookmark, a link in an email or a notification, or an old `/app/…` link) is redirected to the same URL on
Crema, which reads Desk's URLs as they are.

- Classic Desk stays one click away: `/desk?classic=1` keeps this browser on Desk (a cookie), and `/desk?classic=0`
  goes back to Crema.
- Crema's own requests carry `X-Crema: 1` and are not redirected: reading the Desk boot, and serving Desk pages. On one
  server, nginx adds the header on `/app`, and Crema URL stays empty because Crema already owns `/desk` there.
- Only a GET of `/desk` or `/desk/…` is redirected. The API, files, the website and portal pages are not.

## Steps

1. Install the `crema` app on the site: `bench get-app <repo>` then `bench --site <site> install-app crema`, then
   `bench build --app crema`.
2. Build Crema with the public settings it bakes in:
   ```sh
   cd crema-frontend
   NEXT_PUBLIC_FRAPPE_BASE_URL=https://erp.example.com NEXT_PUBLIC_FRAPPE_SITE_NAME=erp.example.com \
   NEXT_PUBLIC_FRAPPE_SAME_ORIGIN=1 npm run build
   ```
3. Run it, for example under systemd or pm2:
   ```sh
   FRAPPE_BACKEND_URL=http://127.0.0.1:8000 FRAPPE_SITE_NAME=erp.example.com PORT=3000 npx next start
   ```
4. Copy `deploy/nginx/crema.conf` to `/etc/nginx/conf.d/`, replace `erp.example.com`, the ports and the certificate
   paths, and remove the server block `bench setup nginx` wrote for this site. Then run `nginx -t && systemctl reload nginx`.
5. Set the site's host name so Frappe builds https links: `bench --site <site> set-config host_name https://erp.example.com`.

## Checking it

`e2e/oneserver.mjs` runs against the nginx address (`BASE=https://erp.example.com node e2e/oneserver.mjs`). It checks:

- Frappe's URLs reach Frappe.
- A guest on Frappe's OAuth authorize URL signs in on Crema's page and lands back on the authorize URL.
- A Desk page opens without a frame and hands a List back to Crema.
- Back returns to the Desk page.
