# Crema

**A modern desk for the Frappe framework.** Crema is a Next.js replacement for Frappe Desk that runs against any Frappe v16 site, ERPNext included, with no per-app code. It reads the site's metadata and runs the site's own JavaScript, so the forms, lists, reports and workflows of every installed app keep working.

![Sales Order form](docs/screenshots/form.png)

## Why it matters

Frappe Desk is powerful, but it is built on jQuery-era UI code that is hard to restyle, hard to extend and slow to change. Teams that build on Frappe usually end up choosing between living with Desk or rebuilding screens app by app.

Crema takes a third route:

- **One frontend for every app.** Behaviour comes from DocType metadata, Client Scripts and each app's own form JS. Nothing is hard-coded for ERPNext or any other app, so a custom app gets a modern UI without frontend work.
- **Same data, same rules.** Every action goes through Frappe's own APIs (`savedocs`, `submit`, workflow transitions, permissions). Saving in Crema is the same as saving in Desk, and the server stays the source of truth.
- **Room to grow.** A React 19 / Tailwind 4 codebase can be themed, made mobile-friendly and extended in ways the classic Desk can't easily support.
- **Verified, not assumed.** Each feature is checked by doing the same thing in Desk and in Crema against a live bench, then confirming the result in the database.

## What works today

| Area | Done |
|---|---|
| **Home** | A home that learns: cards ranked by what you open and edit (decayed over 90 days), a role prior for new users, role defaults a System Manager publishes, "Needs your attention" (approvals, assignments, overdue work) and quick create |
| **Forms** | Save, submit, cancel, amend, delete (an unchanged save sends nothing, like Desk); tabs, sections, `depends_on` / `mandatory_depends_on` / `read_only_depends_on`; quick entry; rename, links, reminders, copy; **field-level permissions** (permlevels hide or lock fields like Desk). Submitted documents read as a document (values as text, not disabled boxes); the side column stays in view with its own scroll area |
| **Connections** | Related documents per DocType with counts (amber when some are open); a count opens exactly those documents, including links held on item rows; **+** makes a new linked document the way the form's Create menu does |
| **Client scripts** | The real Frappe client-script runtime: `frappe`, `frm`, `cur_frm`, `frappe.ui.Dialog`, `MultiSelectDialog`, real jQuery for scripts that write into the page. ERPNext's own Sales/Purchase Order, Invoice, Delivery Note and Stock Entry scripts run without errors |
| **Child tables** | Add, insert, duplicate, move, drag to reorder, multi-select delete, 50-row pages, CSV download/upload, row forms |
| **Field controls** | Data (with Email/Phone/URL validation), Int, Float, Currency, Percent, Check, Select, Link, Dynamic Link, Date, Datetime, Table, Attach, Attach Image, HTML, Code and Text Editor (rendered rich text), formatted from System Settings. Markdown, JSON, Time, Duration, Rating, Color, Phone, Password, Signature, Barcode, Geolocation and the multi-selects are built and still being verified against Desk |
| **Lists** | Filters, standard filters, group-by sidebar, sort, paging, bulk edit / delete / submit / cancel / print / assign / tag / export, list settings, per-user saved state, realtime refresh |
| **Views** | Report view, Kanban, Calendar, Gantt, Tree, Image, Inbox, File manager, Dashboard |
| **Reports** | Query and Script reports with the report's own JS filters and formatters, tree reports, totals, charts, prepared reports, Report Builder, Save As |
| **Collaboration** | Timeline with comments, @mentions, version diffs and emails; email composer; assign, share, follow, tags, likes; notifications; viewers on the same document |
| **Print** | Print view with format and letterhead pickers, PDF download; create custom Jinja print formats from Crema's own form |
| **Workflows** | Workflow states and actions on the form, read-only states, transitions through Frappe |
| **Workspaces** | Shortcuts, cards, charts, number cards, onboarding blocks, Custom HTML blocks, sidebar |
| **Admin** | Users with Frappe's own user actions, role and module editors, Role Permissions Manager, impersonation with a site banner, Data Import |
| **Builders** | DocType builder and Customize Form on one canvas (palette, drag and drop, single-click properties, live checks, ⌘S); Print Format builder with drafts, preview and PDF; Report Builder |
| **Claude** | Connect Claude to the site (OAuth, chosen roles, revoke) or to Claude Code on one computer; Crema's own tools (match lines, prices and stock, drafts, reorder and sales analysis); drafts only, with a "via Claude" note and an activity log |
| **Shell** | ⌘K awesomebar (records, "new X", calculator, "text in DocType"), keyboard shortcuts, breadcrumbs, user menu, Desk URLs resolved like Desk's router |
| **Errors** | Server messages as toasts; System Managers can open the full server traceback with **Details** |
| **Desk pages** | Any page that isn't rebuilt yet (Point of Sale, Setup Wizard, BOM Comparison, …) opens Frappe's own page inside Crema, with navigation bridged back |
| **ERPNext extras** | Address and contact cards, item stock levels, Serial and Batch selector, accounting and stock ledger previews |

About 100 end-to-end suites (`crema-frontend/e2e/`) drive a real browser against a live Frappe v16 + ERPNext v16 site and confirm results through the API; unit tests cover ranking, filters, counts and the proxy.

| | |
|---|---|
| ![Home](docs/screenshots/home.png) | ![Workspace](docs/screenshots/workspace.png) |
| ![Connections](docs/screenshots/connections.png) | ![Create Purchase Order dialog](docs/screenshots/dialog.png) |
| ![Customize Form in the builder](docs/screenshots/builder.png) | ![List view](docs/screenshots/list.png) |
| ![Stock Ledger report](docs/screenshots/report.png) | ![Print view](docs/screenshots/print.png) |

![Awesomebar](docs/screenshots/awesomebar.png)

## How it runs Frappe's JavaScript

**Measured:** ERPNext, HRMS and Frappe's form scripts make 8,733 calls to Desk's client API; Crema implements the APIs behind 93.8 % of them ([`docs/FRAPPE_API.md`](docs/FRAPPE_API.md), reproducible with `e2e/apicoverage.mjs`).

Crema doesn't fork app code. It provides the APIs that app code expects, in layers:

| Layer | What it covers | How |
|---|---|---|
| **L1 Metadata UI** | Forms, lists, views, reports | Native React driven by DocType meta; the site's form, list, tree, calendar and report JS plus Client Scripts run in a Desk-compatible runtime |
| **L2 Script DOM** | Scripts that write into the page (`$wrapper.html()`, `frm.dashboard`) | Real jQuery and real DOM nodes for HTML fields and the form dashboard |
| **L3 Desk widgets** | Role editor, module editor, permission manager, ERPNext dialogs | Rebuilt natively, writing to the same child tables and APIs as Desk |
| **L4 Whole pages** | Point of Sale, Setup Wizard and any other Desk page | Frappe's own page in a same-origin frame, with navigation bridged back |

Details and the full feature audit: [`docs/GAPS.md`](docs/GAPS.md).

## What's next

**Finish phase 2** (the ❌ items in [`docs/GAPS.md`](docs/GAPS.md) and [`docs/PHASE2_DESIGN.md`](docs/PHASE2_DESIGN.md)), most important first. The order, one pull request per step, is in [`docs/ROADMAP.md`](docs/ROADMAP.md):
- Builders: the Workflow builder (save and load), workspace edit mode, server messages in Customize Form, undo in the DocType and print builders, and the remaining field properties (permlevel, precision, link filters)
- Forms: undo/redo, form tours, a summary card for submitted transactions, mobile tabs and action bar
- Grid and lists: virtualised rows for large tables, pasting rows from a spreadsheet
- Reports: print and Excel export from the server, frozen columns for wide reports

**Phase 3: Crema as the Frappe app.** `bench get-app crema` makes `/desk` Crema, served by Frappe itself (no Node server, no proxy), with classic Desk one click away. A site can then change every screen per role (layouts, buttons, rules, theme) through records in Crema's own tables, without touching Frappe's or ERPNext's code or tables. The plan, with performance and security work: [`docs/PHASE3_PLAN.md`](docs/PHASE3_PLAN.md).

**Beyond Desk.** One desk for several Frappe sites, AI that works inside the user's permissions, and the form engine
as a React package: [`docs/PLAN.md`](docs/PLAN.md).

## Getting started

Requirements: Node.js 24 (22.12 or newer works), and a Frappe v16 site (ERPNext optional) with `developer_mode` and `server_script_enabled` on for the full test suite.

```bash
cd crema-frontend
cp .env.example .env.local   # FRAPPE_BACKEND_URL, NEXT_PUBLIC_FRAPPE_BASE_URL, FRAPPE_SITE_NAME
npm install
npm run dev                  # http://localhost:3000
```

Sign in with a user from your Frappe site. `FRAPPE_SITE_NAME` is sent as `X-Frappe-Site-Name`, which a multi-site bench needs.

The learning home, Connect Claude and Crema's tools for Claude need the companion Frappe app `crema` installed on the site (`bench get-app` + `install-app`); everything else works against a plain Frappe / ERPNext site.

**In production, one server:** nginx serves Crema and Frappe on one domain. Every page is Crema, Frappe keeps its API, files, realtime and its own Desk pages, and Claude's Connect flow signs in through Crema. See [`docs/DEPLOY.md`](docs/DEPLOY.md) and [`deploy/nginx/crema.conf`](deploy/nginx/crema.conf).

## Tests

```bash
cd crema-frontend
npx tsc --noEmit && npm run lint && npm run test:unit
BASE=http://localhost:3000 node e2e/run-all.mjs          # every suite against the running app
BASE=http://localhost:3000 node e2e/permlevel.mjs        # or one suite
```

Suites create their own records and clean up after themselves. Set `SKIP_ERPNEXT=1` for a site without ERPNext, and `CREMA_COMPANY` if the site has no default company.

## Project layout

```
crema-frontend/          Next.js app
  app/(desk)/desk/       Desk routes: lists, forms, views, reports, pages
  app/api/               BFF routes; app/api/frappe/[...path] is the generic proxy
  components/            Shell, form, list, views, desk widgets
  lib/desk-runtime/      frappe / frm / cur_frm compatibility runtime for app JS
  lib/form/              Form controller, permissions, ERPNext shims
  lib/crema-form/        Field controls, validation, layout
  lib/frappe/            Client, server fetch (CSRF, session), boot parsing, formatting
  e2e/                   Browser suites against a live bench
docs/                    Feature audit (GAPS.md), phase 2 design, phase 3 plan, screenshots
scripts/                 Demo data seed for an ERPNext site
```

## Help review Crema

Crema is checked against Desk by its own tests, but outside eyes find what tests miss. If you use Frappe or ERPNext:

- **Try a screen you know** and [tell us what differs from Desk](../../issues/new?template=bug.yml).
- **Review or audit an area** (Desk parity, security, accessibility, performance, code) with
  [`docs/REVIEWING.md`](docs/REVIEWING.md), and file a [review report](../../issues/new?template=review.yml).
- **Security issues** go to a [private report](../../security/advisories/new), see [SECURITY.md](SECURITY.md).
- **Contribute**: [CONTRIBUTING.md](CONTRIBUTING.md), the [roadmap](docs/ROADMAP.md), and issues labelled
  `good first issue`.

Crema isn't affiliated with Frappe Technologies. The companion Frappe app is
[crema](https://github.com/Ashutosh-Neupane/crema).

## License

Copyright (C) 2026 Ashutosh Neupane. Crema is free software under the [GNU General Public License v3.0](LICENSE)
(GPL-3.0-only): you may use, change and share it, and anything you distribute that is built on it must be shared
under the same licence, with its source.

Crema ports behaviour from Frappe Framework (MIT) and ERPNext (GPL-3.0) and includes some Frappe assets; their
notices are in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

Crema is an independent project and is not affiliated with Frappe Technologies.
