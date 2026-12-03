# Phase 3 — Crema as the Frappe app, and changing everything without touching the core

Phase 2 made Crema a full replacement for Desk on top of an unchanged Frappe site. Phase 3 has two goals:

1. **Install**: `bench get-app crema && bench --site X install-app crema` makes `/desk` Crema, served by Frappe
   itself (same origin, no proxy). The steps are in GAPS § 4; § 4 below orders them into PRs.
2. **Customise everything, safely**: a site owner can move, hide, regroup, relabel and restyle any screen. They can
   also add actions and rules, and give each role its own view. None of it changes Frappe's or ERPNext's code or
   their tables. Everything lives in records: Frappe's own customisation DocTypes where they are enough, and the
   `crema` app's own DocTypes where they aren't. Updates and uninstall stay clean.

This plan also lists the performance, security and UI/UX work for the rest of phase 2 and for phase 3 (§ 5–7).

---

## 1. What "without changing the backend" means

| Allowed | Not allowed |
|---|---|
| Records in Frappe's customisation DocTypes: Property Setter, Custom Field, Client Script, Server Script, Print Format, Workspace, List Filter, User Permission | Editing files in `apps/frappe`, `apps/erpnext` or other apps |
| Records in `crema`'s own DocTypes, in `crema`'s own tables (`tabCrema …`) | `ALTER TABLE` on core tables outside Custom Field (which Frappe manages) |
| Whitelisted methods in `crema`, which check permissions the same way Frappe does | Monkey-patching core Python; `override_doctype_class` for layout reasons |
| `hooks.py` entries that only add: `doc_events` that read, `website_route_rules`, `boot_session` | Hooks that change the meaning of core documents |

Rule: if uninstalling `crema` leaves the site exactly as Desk would show it, the change was allowed.

## 2. The layers, from Frappe's own up to Crema's

Crema already reads and writes the first two layers (Customize Form, the DocType builder, list settings).

| # | Layer | Stored in | Who edits it | Scope | Examples |
|---|---|---|---|---|---|
| L1 | DocType meta | Property Setter, Custom Field (Customize Form) | System Manager | Everyone, Desk and Crema | Label, hidden, mandatory, field order, new fields, options |
| L2 | Scripts | Client Script / Server Script | Developer-minded admin | Everyone; Client Scripts also run in Crema (desk-runtime) | Validations, `frm.add_custom_button`, set_query |
| L3 | **Crema Form Layout** (new) | `tabCrema Form Layout` + child rows | System Manager, in the Crema builder | Per DocType, optionally per role, Crema only | Tabs / sections / columns moved and regrouped, summary strip fields, cards, collapsed sections, field width, which fields are "primary" |
| L4 | **Crema List Layout** (extends List Filter) | List Filter + `tabCrema List Layout` | Anyone (personal), System Manager (global / per role) | Per DocType, per role or user | Columns, widths, row density, colour rules, preview pane fields, card view on phones |
| L5 | **Crema Action** (new) | `tabCrema Action` | System Manager | Per DocType + role + condition | Buttons and Create-menu entries that call a whitelisted method, open a mapped new doc (`make_new`) or a URL; no code |
| L6 | **Crema Rule** (new) | `tabCrema Rule` | System Manager | Per DocType + role | No-code "when *field* is *x*: show / hide / require / read-only / set default"; evaluated client-side, re-checked server-side for `require` |
| L7 | **Crema Settings** (single) + **Crema Theme** | `tabSingles`, `tabCrema Theme` | System Manager | Site, role, user | Brand colour, density, radius, logo, default layout, feature flags (new layout, AI tiers, classic Desk link) |
| L8 | Personal | `__UserSettings` (Frappe's), Crema Home layout | The user | One user | Pinned cards, collapsed sections, column widths, last tab |

Resolution order for a screen: **L1 meta → L3/L4 role layout → L3/L4 personal → L6 rules → L2 scripts**. Scripts run
last because Desk apps expect to have the final say. Every layer is optional. A DocType with no Crema records looks
the same as it does today.

### 2.1 Why own DocTypes for L3–L6 and not more Property Setters

- Property Setters are global. Per-role layouts ("the warehouse team sees Items first, Accounts sees Totals") need a
  role key, which they don't have.
- Moving a field between sections through Property Setters rewrites `field_order` for Desk too. A Crema layout only
  changes Crema; Desk stays as the vendor built it, so a "Use classic Desk" fallback stays safe.
- Layout records can be exported as fixtures (`bench export-fixtures`), versioned, diffed and reverted (Version is
  on), and shipped by an app.

### 2.2 Shape of the new DocTypes (sketch, final in PR 3.2)

```
Crema Form Layout   name = "{doctype}" or "{doctype}::{role}"
  doctype (Link DocType) · role (Link Role, optional) · priority (Int) · is_default (Check)
  layout (JSON): { tabs: [{ label, sections: [{ label, columns: [[fieldname…]], collapsed, cards }] }],
                   summary: [fieldname…], hidden: [fieldname…], widths: { fieldname: "s|m|l|full" } }
Crema Action        doctype · label · group · roles (Table MultiSelect) · condition (Code, safe_eval-able)
                    kind (Select: Method / Make New / Open URL) · method / target_doctype / url · confirm (Check)
Crema Rule          doctype · roles · when (JSON: field, op, value) · then (Select: show/hide/require/read only/default) · fields
Crema Theme         name · brand · accent · radius · density · logo · dark_logo
Crema Settings      default_layout · classic_desk_link · new_layout_default · ai_tier · telemetry_opt_in
```

The fields in `layout` are validated on save. Unknown fieldnames are dropped with a message, and Table fields can't
be split from their section. A layout never shows a field the user can't read: permlevels still decide.

### 2.3 How Crema reads them (performance-safe)

- One whitelisted `crema.api.layout.get(doctype)` returns L3–L6 for the session user's roles. It is cached in Redis
  per `(doctype, role set)` and cleared from `on_update` of those DocTypes and on `clear_cache`.
- It is fetched together with `getdoctype` (one round trip in the form loader). The client caches it with the meta
  (same `staleTime`) and invalidates it on the realtime `doctype_update` event.

### 2.4 Editing them

- The DocType builder gets a scope switch: **Everyone (Customize Form, L1)** · **Crema layout for role…
  (L3)**. It uses the same canvas: three panes, single click selects, drag to move, no double-click.
- On a form, ⌘. opens "Customise this form", with the builder in L3 mode on that document's DocType.
- Lists: "Save as layout for role…" in the existing layout menu (L4).
- Actions and Rules: small forms opened from the builder's sidebar, each with a live preview on the open record.
- Every save shows "Changes affect *n* roles · Undo" and writes a Version, so mistakes can be rolled back.

## 3. Install as a Frappe app (GAPS § 4, ordered)

1. `website_route_rules` maps `/desk/<path:app_path>` to the built shell; classic Desk stays at `/app`.
2. Build: Next.js `output: "export"` into `crema/public/desk`. The BFF routes (`app/api/*`) are replaced by direct
   `/api/*` calls (one flag in `lib/frappe/client`). Boot and CSRF come from `frappe.boot` inlined by
   `boot_session`, not from scraping `/desk`.
3. `/assets` and `/files` are served by Frappe/nginx, and the proxy routes are deleted. Realtime connects to
   socket.io on the same host.
4. Pages with no native screen yet (L4 frames) become same-origin frames of `/app/<page>`.
5. `Crema Settings.classic_desk_link` adds "Use classic Desk" in the user menu. Per-user opt-out is stored in
   `__UserSettings`.
6. CI: `bench new-site` + `install-app crema` + the e2e suites against the exported build.

## 4. Delivery (PRs)

| PR | What | Done when |
|---|---|---|
| 3.1 | Static export + `website_route_rules` + direct API flag (no BFF) | Every e2e suite passes against `bench start` with no Node server |
| 3.2 | Crema Form Layout DocType + `crema.api.layout.get` + form loader applies L3 | A role layout moves a section; Desk is unchanged; uninstall leaves no trace |
| 3.3 | Builder scope switch (L1 / L3) + "Customise this form" (⌘.) | A System Manager regroups the Sales Order for Stock User in under a minute |
| 3.4 | Crema List Layout per role (L4) | Role default list columns and colour rules |
| 3.5 | Crema Action (L5) | A no-code button calls a whitelisted method with confirm; it respects roles |
| 3.6 | Crema Rule (L6) + server re-check of `require` | A rule hides / requires fields; the save is refused server-side when bypassed |
| 3.7 | Crema Settings + Theme (L7), classic Desk link | Brand and density per site; a user can switch back to Desk |
| 3.8 | Fixtures export/import of L3–L7, and a "what's customised" report per DocType | Layouts move from staging to production with `bench migrate` |

## 5. Performance (phase 2 now, phase 3 next)

Targets stay those of PHASE2_DESIGN § 1 (G3 Lighthouse ≥ 95, G5 CLS ≤ 0.05, G6 INP ≤ 200 ms).

**Phase 2, now**
- Form open is one round trip for meta + doc + docinfo. Prefetch the doc on row hover in lists (already done for
  meta; extend it to the doc with a 30 s `staleTime`).
- The Connections tab: checked; `get_open_count` runs only once the tab is opened (only the current tab's extras
  render). Next: invalidate it on `list_update` of the linked DocTypes.
- Grids over 50 rows: virtualise rows (the `DataTable` component from PHASE2 § 2.5). Today every row renders.
- Desk scripts: load `__js` only for the form being opened. It is already per DocType; the sandbox's `bound` map
  must stay per scope.
- Bundle: the first-load JS check per route (PHASE2 § 6.5) runs in CI. Split the builder, print builder and charts
  into their own chunks (check they are not in the form's chunk).
- Server: checked; `doc_events["*"]` (`note_via_claude`, `refuse_final_actions`) and `before_request` return
  before any DB read unless the request is an MCP call (a `frappe.local` flag; the path is checked first).

**Phase 3**
- Same origin removes the Node proxy hop (about 15–40 ms per call locally) and the double JSON parse.
- Static export: HTML from `crema/public` with immutable hashed assets (`Cache-Control: max-age=31536000,
  immutable`); `index.html` with `no-cache`.
- Layout records are cached (§ 2.3), so the extra layers cost no extra round trip.

## 6. Security

**Phase 2, now**
- BFF (done): the generic proxy forwards only `/api/method/*`, `/api/resource/*` and `/api/v2/*`, checked on the
  normalised URL (`lib/frappe/proxyPath.ts`), so `..`, encoded dots or another host can't step outside.
- Desk script sandbox: scripts run with the user's own permissions, but in the page. Keep the `with(scope)` proxy
  free of `fetch` to other origins: `frappe.call` goes through `deskCall` only, and `fetch` to absolute URLs is
  refused in the scope.
- HTML (done): every `dangerouslySetInnerHTML` was audited. Dialog messages and address displays now go through
  `sanitizeHtml` too, and it drops `<base>`, SVG `<animate>`/`<set>`, `srcdoc`, and `javascript:` URLs hidden with
  tabs or newlines. HTML fields stay raw, as in Desk (an admin writes them).
- Local Claude (planned): only when `CREMA_LOCAL_CLAUDE=1` and the request comes from localhost. The temporary MCP
  config is mode 0600 and deleted after the run. It is never on in production builds.
- CSP: `default-src 'self'`; scripts from `'self'` plus the hashed inline boot; `frame-ancestors 'self'`.

**Phase 3**
- Same origin: Frappe's own session cookie (`SameSite=Lax`) and CSRF token. There is no second cookie jar in a proxy.
- Every new `crema` method: `@frappe.whitelist(methods=[...])`, `frappe.has_permission` / `only_for`, no
  `ignore_permissions` except on Crema's own records. Each has a test that a user without the role gets
  `PermissionError` (as `test_home` and `test_tools` do).
- Crema Action conditions use `frappe.safe_eval` only (no `exec`). Actions can only call whitelisted methods, and the
  method is checked against `frappe.get_attr` + the whitelist at save time.
- Crema Rule `require` is enforced in a `validate` doc_event, so bypassing the UI doesn't bypass the rule.

## 7. UI/UX

**Done in this round**
- Read-only values read as text on a hairline: no grey boxes, chevrons or calendar icons on submitted documents.
- Labelled sections start with a hairline; continuation sections stay attached.
- Connections: counts per DocType (amber when some are open); the name opens the filtered list; a separate **+**
  makes a new linked document the way the form's Create menu would.
- Dialogs with a table are sized to the screen and their columns (about 72%, at most 1280px).
- The activity leaves out empty-to-empty changes.
- List hooks can fill standard filter options (`page.fields_dict`), e.g. Module Def's App Name.

**Next (phase 2)**
1. Form header: a sticky compact header on scroll (title, status, primary action) that is shorter than today's.
   Show the summary strip only when it has values.
2. A summary card on the right for submitted transactions (party, totals, outstanding, due date) instead of
   scrolling to Totals.
3. Grid: zebra-free rows with a hairline, a sticky header, the totals row pinned, and clearer inline editing focus.
4. Empty new form: show only mandatory fields and the first section, with "More fields" (the fold that exists today)
   on by default.
5. DocType builder redesign per the research spec: three panes, single click selects, compact rows, keyboard moves,
   sidebar state kept.
6. Mobile: the form's tabs become a segmented control, the sidebar becomes a sheet, and actions go in a bottom bar.

**Phase 3**
- Per-role layouts (L3/L4) let each team see its own form without forking the DocType.
- Theme per site (L7) without rebuilding the frontend.
- "What's customised here" on every form for System Managers: a small badge that lists the layers in effect, with
  links to edit each one.
