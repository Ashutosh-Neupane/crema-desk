# Crema ↔ Frappe Desk: what's left, and how we get there

Last audit: 2026-10-18 (Frappe v16 + ERPNext v16 on a local bench, and a second site without ERPNext); plan updated 2026-10-28.
Legend: ✅ done + e2e · 🟡 partial / exists but unverified · ❌ missing, tagged [P2] / [Parity] / [P3-prep] / [Out] for where it gets done (§ 0.2).
Order inside each section = impact on daily use. `node e2e/run-all.mjs` runs every suite (52 today).

**Where to go:** § 0.1 is the plan to finish phase 1, § 2 the item-by-item checklist, § 3 the phase 2 UI/UX plan.
Beyond parity (multi-site, AI, SDK): [PLAN.md](PLAN.md). Positioning and launch: [MARKETING.md](MARKETING.md).

---

## 0. Phases

| Phase | Goal | Repos |
|---|---|---|
| **1 — transcription** (now) | Everything a user can do in Desk works in Crema, verified against a live bench | `crema-frontend` (Next.js) + a local Frappe v16 bench |
| **2 — UI/UX** | Improve space use, navigation, density, inline editing once behaviour is pinned by e2e | same |
| **3 — Frappe app** | Ship Crema as a Frappe custom app that replaces `/desk` on any site | `crema` becomes an app (python package + built frontend) |

Rule for phase 1: never hard-code an app (ERPNext or any custom app). Behaviour comes from metadata, the site's own JS,
and whitelisted methods — so any Frappe app works.

### 0.1 Plan to finish phase 1

Phase 1 is "done" when a normal ERPNext user can do a full day's work (sell, buy, stock, pay, report) in Crema without
opening Desk, on a laptop and on a phone. Not every ❌ in § 2 is needed for that; the milestones below are, in order.
Each item names the Desk source to port from (in the bench: `apps/frappe/frappe/public/js/frappe/…`, or
github.com/frappe/frappe) and how to prove it (an e2e suite against the bench, then the same action in Desk).
"Cloud" = can be written in a claude.ai/code session (no bench there; type-check, lint and build only, e2e run locally).

| # | Milestone | Items (§) | Desk source | Proof | Cloud |
|---|---|---|---|---|---|
| M1 ✅ | **Form feels like Desk** | Save rules (2.17), timeline wording (2.17), visibility rules audit (2.15), previous / next doc, title editing, Jump to field verify (2.1), "Not permitted" + "shared with you" messages (2.1) | `form/save.js`, `form/form.js`, `form/toolbar.js`, `form/footer/version_timeline_content_builder.js` | `e2e/formsave.mjs`, `form.salesorder.mjs` | partly |
| M2 ✅ | **Workflow you can follow** | workflow stepper, "waiting on me", Workflow Action list, self-approval and condition messages (2.16) | `form/workflow.js`, `model/workflow.js`, `frappe/workflow/doctype/workflow_action` | `e2e/workflow.mjs` extended | yes |
| M3 ✅ | **Grid you can type in** | keyboard navigation, paste from a spreadsheet, column settings, Add Multiple, row hover menu (2.2) | `form/grid.js`, `grid_row.js`, `grid_row_form.js` | `e2e/grid*.mjs` | yes |
| M4 ✅ | **Controls verified** | every 🟡 control in 2.3 checked against Desk (Text Editor first: ERPNext uses it read-only for tax breakup, terms, notes), Link extras (title field, create new, advanced search) | `form/controls/*` | one suite per control family | yes |
| M5 ✅ | **Lists and reports for daily use** | saved filters (List Filter), row extras (comments, assignees, unread), `listview_settings` hooks, report view group-by, ERPNext finance report helpers (2.4–2.6) | `list/*`, `views/reports/*`, `erpnext/public/js/financial_statements.js` | `e2e/list*.mjs`, `report*.mjs`, `financials.mjs` | partly |
| M6 ✅ | **Works on a phone** | responsive shell + forms (2.14, started), grid as cards under 640px, list as cards, sticky bottom action bar | Desk's own mobile CSS is a reference only (`frappe/public/scss/desk/mobile.scss`) | screenshots at 390 / 768 / 1280 px, no horizontal page scroll | yes |
| M7 ✅ | **Hardening** | React Doctor warnings, split DocForm / ListView, virtualised lists, run-all in CI on both benches (2.14) | — | `run-all.mjs` green twice in a row | yes |

M7 done (2026-11-27): React Doctor 100 with no issues. All 85 suites pass on a production build. The full run
(75/85) failed for three reasons, now fixed:
- **Sign-in limit.** A production build allows 5 sign-ins a minute and each suite signs in, so suites waited at the
  login page until they timed out. Sign-in in `e2e/lib.mjs` now waits for the limit window and tries again.
- **Wrong layout.** `doctype.create` and `fullwidth` test classic-layout screens and now start in the classic layout.
- **Slow select-all.** A colour transition on every element made selecting 1000 rows take 2.1 s (`largelist`). It now
  takes 87 ms, because colours fade only while the theme switches.

The 11 failed suites were rerun one by one after the fixes rather than in a second full run.

Earlier status (2026-11-26): ✅ DocForm and ListView split into hooks and parts; ✅ large lists measured (`e2e/largelist.mjs`);
✅ suites read their data from the site (no names from one bench); React Doctor at 76 with 0 errors. Left to close
phase 1: the last React Doctor areas (2.14), fix `gantt` (drag steps) and `reportgroupby` (item quantity check), both
failing on main too, then `run-all.mjs` green twice in a row against a production build.

✅ **A day of work** — `e2e/dayofwork.mjs` does it through Crema's UI and checks the server after every step: buy
(Purchase Order → Create → Purchase Receipt → Purchase Invoice → Payment), stock (a Stock Entry typed into a new
form), sell (Quotation → Sales Order → Delivery Note → Sales Invoice → Payment), then the reports (stock balance =
the warehouse, General Ledger balances, Accounts Receivable drops the paid invoice). Data from the site; everything
it creates is cancelled and deleted. Stock Balance is a prepared report: on a bench without background workers it
stays queued (in Desk too), so the suite checks the live Stock Ledger there.

Left for later (not needed to call phase 1 done): builders (2.9), workspace editing and the v16 dock (2.7), Map /

### 0.2 Where the remaining ❌ items go (roadmap)

Phase 1 deliberately leaves the ❌ items in § 2 open: none is needed for a normal user's day of work. Each one is tagged
with where it gets done:

| Tag | Meaning | When |
|---|---|---|
| **[P2]** | A Desk feature that belongs inside a phase 2 screen (record preview, link hover card, undo, success action, attachment gallery, camera / barcode, saved views, Kanban v2, report column state, composer replies, ⌘K results, keyboard / a11y) | Built into that screen in phase 2 (§ 3), not as a copy of Desk's look |
| **[Parity]** | Desk parity that implementers and admins use more than daily users (workspace editing, sidebar dock, desktop icons, map view, form tours, translations / RTL, tree drag, bulk rename, raw printing, script containers like `frm.page.body`, admin pages) | The **parity track**, worked alongside phase 2, most-used first |
| **[P3-prep]** | Native rebuilds of framed (L4) pages and infrastructure that only fits once Crema is a Frappe app (Bank Reconciliation, BOM configurator, plant floor, realtime on the same host, legacy URL clean-up, run-all in CI) | Before / during phase 3 |
| **[Out]** | Not planned (Frappe Cloud-only features) | — |

Rule: phase 3 (Crema installed as the Frappe app, Desk switchable off) starts only when every [P2] and [Parity] item is
✅ or knowingly kept as a framed (L4) Desk page, and the [P3-prep] items are planned in § 4.
Kanban v2 (2.5), telephony, BOM configurator, Bank Reconciliation (2.11, via L4 meanwhile), translations / RTL (2.8).

---

## 1. How Frappe's JavaScript runs in Crema (compatibility architecture)

Frappe's frontend is four kinds of code; each gets a different strategy.

| Layer | What it is | Strategy | Status |
|---|---|---|---|
| **L1 Metadata UI** | DocType forms, lists, views, reports | Native React driven by meta; the site's JS (`__js`, `__list_js`, `__tree_js`, `__calendar_js`, report JS, Client Scripts) runs in the Desk runtime (`lib/desk-runtime`) against a `frappe` / `frm` / `cur_frm` compatibility API | ✅ core done |
| **L2 Script DOM** | Form scripts that write into the page: `frm.fields_dict.x.$wrapper.html()`, `$(frm.wrapper).find()`, `frm.dashboard.add_section()` | Load **real jQuery** into the runtime and give scripts real DOM nodes: each HTML field renders a container whose node is `fields_dict[f].wrapper` / `$wrapper`; `frm.dashboard`, `frm.page.body`, `frm.layout.wrapper` get containers too. Unknown members stay chainable no-ops (NOOP) | ✅ real jQuery + HTML-field containers (`e2e/scriptdom.mjs`); 🟡 `frm.dashboard` / `frm.page.body` still NOOP |
| **L3 Desk widgets** | jQuery widgets Desk mounts inside forms: RoleEditor, ModuleEditor, Permission Manager, form tour, dashboard heatmap/graph | Rebuild natively, keyed by DocType + HTML field (`components/form/widgets`), writing to the **same child tables** as Desk so saving is identical | ✅ RoleEditor + ModuleEditor |
| **L4 Whole pages** | Desk Pages built with jQuery/Vue: POS, Setup Wizard, Visual Plant Floor, BOM Comparison, Sales Funnel, any app's `/app/<page>` | **Legacy page host**: `/desk/page/<name>` mounts Frappe's own page (served at Crema's `/app/<path>`) in a same-origin frame; `/assets`, `/files`, `/api/method`, `/api/resource` proxied; Desk chrome hidden; title and Form/List/Report navigation bridged back to Crema. Replace page by page with native rebuilds where UX matters (POS first) | ✅ (`e2e/legacy.mjs` — ERPNext POS) |

Why not import Frappe's whole `desk.bundle.js` into React? It assumes it owns `document`, the router,
`frappe.boot`, global CSS and jQuery event delegation; mixing it with React rendering breaks both. L4 isolates it in
a frame instead — which is exactly how it will run in phase 3 (same origin, no proxy).

### User & roles (done)
- User form: `roles_html` / `modules_html` render native editors (filter, select all/none, counts). Checked roles ⇔
  `roles` rows (Has Role); unchecked modules ⇔ `block_modules` rows (Block Module), like `frappe.RoleEditor` /
  `frappe.ModuleEditor`. Disabled when Role Profiles / a Module Profile drive them.
- Role Profile and Module Profile use the same editors. Verified by `e2e/users.mjs`.
- ✅ Role Permissions Manager, native (`/desk/page/permission-manager/<doctype>?role=`, `e2e/permissions.mjs`): add rule,
  rights per level, Only if Creator, users of a role, remove, Restore Original Permissions — Desk's own methods.
- Still to do for users: User Permission flows, "Reset Password" / "Send Login Link"
  custom buttons (verify), impersonation banner, API key dialog.

### POS, Banking and other app pages (next step)
1. ✅ L4 host: `/desk/page/point-of-sale`, `/desk/page/<any page>`; sidebar/workspace Page links go there.
2. Native POS (phase 2 candidate): ERPNext POS is `erpnext.PointOfSale.Controller` (jQuery) over whitelisted APIs
   (`erpnext.selling.page.point_of_sale.point_of_sale.*`) — rebuildable on the same APIs.
3. Vue / frappe-ui apps with their own SPA at `/<app>` (Helpdesk, CRM, Banking) aren't Desk pages — link out.

---

## 2. Remaining features (phase 1 checklist)

Full inventory of Frappe v16's desk frontend (`frappe/public/js/frappe/**`, the `*.bundle.js` entry points, Desk
Pages) and ERPNext's scripted UIs (`erpnext/public/js/**`), audited 2026-10-18. Paths in `code` are Frappe/ERPNext
sources to transcribe from. Every ❌ is something a Desk user can do today that Crema can't.

Order of work: the milestones in § 0.1.

### 2.1 Forms (`form/form.js`, `toolbar.js`, `save.js`, `layout.js`, `script_manager.js`)
- ✅ Save / submit / cancel / amend / delete, Client Scripts + app `__js`, ERPNext transaction logic, quick entry,
  shortcuts (Ctrl+S/B/P…), workflow actions, realtime (doc_update, viewers), route_options, Get Items From
  (MultiSelectDialog), rename / links / remind / copy / customize / edit DocType in the menu, print, email.
- ✅ L2 script DOM: real jQuery; HTML fields are real nodes (`$wrapper.html()`, `.find().on()`, set_df_property options).
- ✅ `frm.dashboard` (`lib/form/dashboard.ts`, `components/form/FormDashboard.tsx`): headlines (`set_headline`,
  `set_headline_alert`, `add_comment` expiring after 10 s, `frm.set_intro` replacing its own, `layout.show_message`,
  colours, dismiss), `add_indicator`, `add_progress` / `show_progress` / `hide_progress`, `add_section` (a real node for
  jQuery), reset on every refresh, Desk's "Submit this document to confirm" — `e2e/dashboard.mjs`.
- ❌ **[Parity]** Dashboard heatmap (`timeline_data` from `get_open_count`) and graph (`data.graph_method`).
- ❌ **[Parity]** `frm.page.body`, `frm.layout.wrapper`, `frm.toolbar` containers for scripts (L2 for the rest of the page).
- ✅ Previous / next document (`form.js` `navigate_records`, `frappe.desk.form.utils.get_next` with the list's
  saved filters and sort, keeps the tab hash, "No further records", Shift+Ctrl+< / >, hidden when Desk Settings turn
  `form_navigation_buttons` off), title editing for `title_field` (click the title; name too when `allow_rename`),
  Jump to field (Ctrl+J) — `e2e/formnav.mjs`, `e2e/formmenu.mjs`.
- ❌ **[Parity]** Form toolbar extras still open: indicator click actions, star/like in the header, `frm.page.add_menu_item` /
  `add_action_item` verification.
- ❌ **[P2]** Undo / redo (`form/undo_manager.js`, Ctrl+Z / Ctrl+Y on field changes).
- ❌ **[Parity]** Form tour (`form_tour.js`, Form Tour doctype, `onboarding_tours.bundle.js`).
- ❌ **[P2]** Success action after submit/save (`success_action.js`, Success Action doctype).
- ❌ **[P2]** Info card (`form/info_card.js`) and side panel record preview (`ui/side_panel.js`) — v16.
- ❌ **[P2]** New form of a log-type DocType opens as a page of blank fields (seen on a compliance app's *Query Audit
  Log*: every field `read_only`, no role has `create`). Desk: `frappe.model.can_create` is false, so it offers no
  "New" and `/new` doesn't give an editable document (`form/form.js` `can_create`); read-only fields with no value are
  not drawn (`form/controls/base_control.js` `get_status`, `model/perm.js` `get_field_display_status`). Crema: open
  `/new` only with create permission (else the "Not permitted" page), hide empty read-only fields, and in the new
  layout show such DocTypes as read-only logs (no "New" button, filters first). Add `e2e/formreadonly.mjs` with a
  test DocType made the same way.
- ❌ **[P2]** Header image / avatar from `image_field`, editable from the header (`form/sidebar/user_image.js`).
- ✅ Field permlevels (`lib/form/perm.ts`, Desk `model/perm.js`): a field at a level the user cannot read is hidden,
  one they cannot write is read-only; `frm.perm`, `frm.has_perm`, `frappe.perm.*` for scripts (`e2e/permlevel.mjs`).
- ✅ "Not permitted" / "Not found" pages instead of a raw error (`pageview.js` `show_not_permitted`), for the
  document (getdoc 403/404) and the DocType (getdoctype 403); `read_only_depends_on` is evaluated on every render,
  so it re-checks after save. (Desk has no "shared with you" banner; sharing shows in the sidebar.)
- ✅ Button fields fire the form event named after the field (Desk `script_manager.trigger(fieldname)`), in grid row
  forms with the child doctype + row (`trigger(fieldname, cdt, cdn)`).
- ✅ Field descriptions render as (sanitized) HTML.
- ✅ ERPNext forms load without script errors (probed: Sales/Purchase Order + Invoice, Delivery Note, Stock Entry,
  Material Request, Payment Entry, Journal Entry, Quotation, Item, Customer): `frm.events.<helper>` (Desk: last
  registered handler), lenient `frappe.ui.form.Controller` base (StockController helpers, `super.*`),
  `script_manager.make`, `grid.set_column_disp` + lenient grid, Desk `frm.call` semantics (doc method vs module
  method, reply applied to doc / child), `locals` keeps cached docs + boot `:Company` / `:Currency`, section
  `.wrapper` is a jQuery set, `frappe.require` runs its callback, deep-lenient namespaces no longer wrap class
  instances / DOM nodes.
- ✅ Runtime robustness: `frappe.ui/utils/db/defaults/model/meta/user/tools/datetime` and field objects return no-ops
  for helpers Crema hasn't shimmed; `new frappe.Unknown()` is a no-op object; `has_common`, `frappe.user.has_role`,
  `frappe.ui.show_change_password_dialog`, `frappe.db.get_single_value`, `frappe.defaults.is_enabled`,
  `frappe.tools.downloadify`, `frappe.utils.copy_to_clipboard`, `dialog.show_message`, `control.set_data`; Escape closes
  script dialogs; `set_route(..., {options})`.
- ✅ Singles open their form from the list route (Desk router); `/desk/system-health-report` → the single.
- 🟡 Virtual / Single DocTypes rendered read-only like Desk (System Health Report).
- ✅ `frappe.ui.Dialog` from scripts (`lib/desk-runtime/dialogs.ts`, `components/desk/DialogTable.tsx`): Table fields
  (`data` / `fields` / `get_data`, `grid.refresh / add_new_row / delete_rows / get_selected_children`, child `onchange`
  / `get_query`), `depends_on` / `mandatory_depends_on`, HTML `$wrapper` as a real node, `set_indicator`,
  `disable_primary_action`, `add_custom_action`, `set_secondary_action_label` — `e2e/dialogs.mjs` (agent-built, judged).
- ❌ **[Parity]** Dialog grids: child-field `depends_on`, row form, pagination, drag-reorder; Table MultiSelect in dialogs.
- ❌ **[Parity]** Translation of field values (`views/translation_manager.js`, `translatable` fields).
- ❌ **[Parity]** Interaction composer: New Event / ToDo from a document (`views/interaction.js`).
- ❌ **[Parity]** Print: raw / QZ Tray printing (`form/print_utils.js`), network printer selection, letter head preview in the composer.

### 2.2 Grid / child tables (`form/grid.js`, `grid_row.js`, `grid_row_form.js`, `grid_pagination.js`)
- ✅ Add/remove/duplicate rows, drag reorder, 50-row pages, CSV download/upload (allow_bulk_edit), row form.
- ✅ Insert Above / Below / Duplicate in the row editor, multi-row select + delete, select-all, idx renumbered;
  `before_<table>_remove` and `<table>_remove` fire per row with the child doctype like Desk's script_manager
  (child-doctype handlers such as ERPNext's `accounts_remove` now run; cscript once per row) — `e2e/gridrows.mjs`
  (agent-built, judged; judge removed a parent-level extra trigger).
- ✅ Move To (row number, clamped) and "Delete all N rows" (Desk `frappe.confirm`, then `<table>_delete` once) —
  `e2e/gridmove.mjs` (agent-built, judged). Duplicate copies `no_copy` fields exactly as Desk's grid duplicate does.
- ✅ Keyboard like Desk (`grid_row.js` set_arrow_keys): ↑/↓ same column, Tab off the last cell → next row (adds one at
  the end), Shift+Tab back, Ctrl/⌘+↓/↑ insert, Ctrl/⌘+Shift+↓/↑ add at end/start, Shift+Alt+↓ duplicate, Esc drops an
  `__unedited` row; an open Link suggestion list keeps the arrows — `e2e/gridkeys.mjs`.
- ✅ Paste from a spreadsheet (`controls/table.js`): TSV fills down from the cell, adds rows, header row of labels /
  fieldnames picks columns, dates and numbers parsed — `e2e/gridkeys.mjs`.
- ✅ "Add Multiple" (`grid.set_multiple_add` → `link_selector.js`): search with the grid's set_query, quantity inline,
  an existing value gets the new quantity, a new form's blank row is filled first; ERPNext transactions get it via
  Crema's TransactionController stub (`transaction.js` onload_post_render) — `e2e/gridmulti.mjs`, checked on Sales Order.
- ✅ Per-user column settings (header gear; `grid_row.js` configure_columns): pick, order, width in px; stored as
  Desk v16's `GridView[<child>]` user setting (legacy `columns` units read); Reset drops only that table (Desk drops
  all) — `e2e/gridcols.mjs`.
- ✅ Row menu (⋯ on hover, Crema): Insert Above / Below, Duplicate, Move Up / Down, Delete without opening the row form.
- ❌ **[P2]** Sticky columns and drag-to-resize column edges (Desk v16).
- ❌ **[Parity]** Grid row `form_render` events, `frm.fields_dict.items.grid.get_field().get_query`, `grid.update_docfield_property`,
  `grid.toggle_enable/display/reqd`, `cannot_add_rows`, `cannot_delete_rows` — verify each via ERPNext scripts.

### 2.3 Field controls (`form/controls/*`)
- ✅ Data, Int, Float, Currency, Percent, Check, Select, Link, Dynamic Link, Date, Datetime, Table, Attach,
  Attach Image, HTML, Code.
- ✅ Text Editor (`controls/text_editor.js`): Quill 2.0.3 (Frappe's pinned version) with Desk's toolbar, blots and
  value format (`.ql-editor.read-mode` wrapper, bullets saved as `<ul>`, `table table-bordered`, `<pre>` code
  blocks, font-size whitelist); images inline until Frappe extracts them to a File on save; paste through Quill's
  clipboard (Word markup cleaned, `<script>` / `<style>` dropped); no toolbar in a grid; opening a saved value leaves
  the form clean; read-only renders the HTML — `e2e/texteditor.mjs`. @mentions: Desk enables them only in the comment
  box (`enable_mentions`), which Crema's timeline has. Not ported: image resize handles, magic URLs.
- ✅ Time and the time part of Datetime: Crema's TimePicker (hour / minute / second columns, Now, Clear, typed
  "2:30 pm"), the site's `time_format`, no native `<input type="time">`; also in grids, bulk edit, report view and
  report filters — `e2e/timepicker.mjs`.
- ✅ Rating, Duration, Phone, Barcode, Geolocation store what Desk stores (they didn't): Rating a fraction of
  `options` stars with half stars (`rating.js`; was the star count), Duration seconds shown "1d 2h 3m 4s", typed or
  picked, `hide_days` / `hide_seconds` (`duration.js`; was "HH:MM:SS"), Phone "+isd-number" with every country from
  `get_country_timezone_info` and the site's country preselected (`phone.js`; was a space and 14 countries), Barcode
  the JsBarcode 3.11 SVG with `data-barcode-value`, JSON options, EAN checked (`barcode.js`; was the raw text),
  Geolocation a GeoJSON FeatureCollection on Leaflet + OpenStreetMap with Leaflet.draw shapes, circle radius kept
  (`geolocation.js`; was {lat, lng} on Google Maps, which needed an API key) — `e2e/controls.mjs`.
- ✅ Table MultiSelect, Autocomplete, Password, Color, Icon, Signature checked against Desk — `e2e/controls2.mjs`:
  Table MultiSelect was a checkbox list over `options` (a DocType name) and forms drew it as a grid; now pills over
  the child table's first Link field (`table_multiselect.js`: chosen values not offered, unknown refused, Backspace
  removes the last, ✕, `_add` / `_remove` events; also in dialogs). Autocomplete took any text; now one of the
  options unless `ignore_validation`, label shown / value stored, JSON or {label, value} options, "Installed
  Applications", `set_query` methods (`autocomplete.js`). Password: strength meter (`test_password_strength`), no eye
  for the saved mask. Color: empty stays empty (showed #000000), Desk's swatches, only #RRGGBB stored. Icon: every
  symbol in Desk's sprites (lucide + timeless, ~2,000; was 80 names) — "Emojis" option not ported. Signature: PNG
  data URL, as jSignature `getData` writes.
- ✅ Dialog controls return what Desk's do (`multiselect.js`, `multiselect_pills.js`, `multiselect_list.js`,
  `multicheck.js`, `date_range.js`, `switch.js`) — `e2e/controls3.mjs`: MultiSelect "a, b" (was an array),
  MultiSelect Pills an array (wasn't routed), MultiSelect List an array with "N values selected", search, Select All /
  Clear All, MultiCheck an array of values with `{label, value, checked}` options, sorting, `columns`, `select_all`
  (it read only lines), Date Range [from, to] (was {from, to} behind an Apply button), Switch 0/1; options as lines,
  JSON, items or `get_data(txt)`; no doubled labels.
- ✅ Small / Long Text and Text (`text.js`: 150 / 300px, `max_height`, read-only text keeps whitespace), Button
  (`button.js`: `button_color` / `primary` / `btn_size` / `title`; always clickable, also on submitted documents —
  `can_write()` is true; form handler, else the `options` method via run_doc_method; `df.click` in dialogs), Heading
  (`<h4>`), Comment in dialogs (`comment.js`: Text Editor, Comment button once there's text, Ctrl+Enter →
  `on_submit`) — `e2e/controls4.mjs`. Fixed: Buttons were hidden on read-only / submitted documents.
- ✅ Code, HTML Editor, Markdown Editor, JSON (`controls/code.js`, `html_editor.js`, `markdown_editor.js`, `json.js`):
  one CodeMirror control with Desk's behaviour — Desk's language map (no options → plain text), 300px with
  Expand / Collapse unless `max_lines` / `min_lines` / `max_height`, `wrap`, Copy to Clipboard when read-only,
  `autocompletions` from `set_df_property` (Server Script, System Console); HTML Editor is code + Preview (scripts
  removed) — it was a WYSIWYG box; Markdown Editor is code + Preview through `frappe.markdown` (showdown 2.1.0 +
  Desk's sanitizer, also exposed to app scripts) and uploads dropped images as `![](url)` — `e2e/editors.mjs`.
- ❌ **[P2]** Attachment Gallery (`attachment_gallery.js`, v16) and image lightbox (`photoswipe.bundle.js`).
- ✅ Data `options` validation (`lib/crema-form/validators.ts`, Desk `data.js` + `validate_type`): Email (comma lists),
  Phone, URL, Name — red field + message, `aria-invalid`; native email/tel/url inputs — `e2e/datavalidation.mjs`
  (agent-built, judged). IBAN: Desk has no client check either.
- ✅ Link (`controls/link.js`): "Show Title in Link Fields" shows the title and stores the name (`get_link_title`);
  `link_filters` from Customize Form applied (with `eval:` values) — they were ignored before; "Filtered by: …"
  line (`get_filter_description`, or `filter_description`); "Create a new X" only with create permission and not
  for `only_select`; "Advanced Search" → the link selector dialog — `e2e/linkfield.mjs`.
- ❌ **[P2]** Link: hover preview card (`ui/link_preview.js`, `components/hover_card.js`), `ignore_user_permissions`,
  custom `ControlLink.link_options`.
- ❌ **[P2]** Camera capture for Attach (`ui/capture.js`) and barcode/QR scanner dialog (`scanner/`, `frappe.ui.Scanner`).
- ❌ **[P2]** Address autocomplete (`ui/address_autocomplete`, geocoder setting).
- ✅ Formatting from settings (`lib/frappe/format.ts` — transcribes `number_format.js`, `form/formatters.js`,
  `datetime.js`): System Settings / Currency `number_format` (`#,##,###.##` lakh/crore, `#.###,##`, …), currency
  symbol + `symbol_on_right` from boot `:Currency`, `get_field_currency` (incl. `Company:company:default_currency`),
  float/currency precision, the three rounding methods (`flt` in site scripts too), `date_format` / `time_format`,
  Datetime shown in the user's time zone and saved in the system one, typed numbers parsed with the site's format.
  Lists, reports, grid, kanban, number inputs, `frappe.format`, `format_currency`, `format_number`, `precision()`,
  `frappe.datetime.*` — `e2e/formats.mjs`.
- ❌ **[Parity]** Number systems for words / `number_systems.js` short forms (lakh/crore abbreviations in charts), Time and
  Date inputs typed in the user's format (DatePicker shows it; free-typing in other orders).

### 2.4 Lists (`list/list_view.js`, `base_list.js`, `bulk_operations.js`, `list_settings.js`, `list_filter/`)
- ✅ Filters, standard filters, group-by, sort, paging, count, bulk edit/delete/submit/cancel/print/assign/tags/export,
  indicators, realtime refresh, list settings record, Import/Export.
- ✅ List sidebar counts (`components/list/ListSidebar.tsx`, Desk `base_list.js` + `list_sidebar_group_by.js`): Assigned
  To / Created By / Tags / configured fields with counts (`get_group_by_count`, `get_sidebar_stats`), click-to-filter
  toggle, counts follow filters, "Customize" saved to user settings `group_by_fields` — `e2e/listsidebar.mjs`
  (agent-built, judged). Shown as dropdowns in the filter row (layout is a phase-2 call); always shows the standard
  three, Desk shows them per settings.
- ✅ Saved layouts (v16 `list_filter/`, List Filter): menu (Default / Global / Your layouts), create / edit /
  duplicate (name, for all users, standard + module in developer mode, filters, sort, columns with order and width),
  manage (scope, delete), applied filters + sort + columns, remembered per user, matched from URL filters by route
  signature; shared with Desk — `e2e/listlayouts.mjs`. Not ported: column widths saved by dragging (Crema's list has
  no column resize).
- ✅ List Settings dialog (`components/list/ListSettingsDialog.tsx`, Desk `list_settings.js`): columns add / remove /
  reorder / width, Disable Count / Comment Count / Sidebar Stats / Auto Refresh via `save_listview_settings`, honoured
  by the list — `e2e/listsettings.mjs` (agent-built, judged). ❌ **[Parity]** allow_edit, disable_scrolling, show_tags, recency filters.
- ✅ Row extras (`list_view.js` get_meta_html): assignee avatars (click filters to that user), comment count (99+,
  always shown unless disabled), a like heart per row (`toggle_like`) and the header's "liked by me" filter, unread
  rows bold for `track_seen` DocTypes (opening one clears it) — `e2e/listrowextras.mjs`.
- ✅ `listview_settings` hooks (`list_view.js`, `base_list.js`, `ui/page.js`): `onload(listview)`,
  `before_render`, `refresh(listview)`, `filters` (default when nothing is saved), `button`, `dropdown_button`,
  `formatters` (sanitised), `hide_name_column`, plus `get_indicator`, `add_fields`, `get_form_link`,
  `primary_action` from before. The `listview` object: `page.add_action_item` / `add_menu_item` /
  `add_inner_button` (groups) / `set_indicator` / `set_title`, `get_checked_items`, `call_for_selected_items`,
  `refresh`, `get_filter_value`, `filter_area.*` — `e2e/listhooks.mjs` (ERPNext Task, Frappe ToDo, a List client
  script). ❌ **[Parity]** Not ported: `listview.page.page_form` / jQuery access to the list's DOM (`$result`), `me.on(...)`
  events, `has_indicator_for_draft`, "Edit" inline for Check fields.
- ❌ **[Parity]** Restricted-by-user-permission banner (`list_view_permission_restrictions.html`).
- ✅ Per-user list state (`lib/list/useUserListState.ts`, Desk `model/user_settings.js`): filters + sort saved under
  `List` (+ `last_view`) and restored on a bare list URL; URL filters win — `e2e/listsettings.mjs`.
- ❌ **[Parity]** `filter_conditions`, `load_last_view` redirect, report-view column state.
- ❌ **[Parity]** Virtualized list for 2000+ rows (`list_view_virtualization.js`).
- ❌ **[Parity]** Bulk actions: "Apply Assignment Rule", "Delete" progress via realtime for >500 docs, bulk rename (`bulk_rename`).

### 2.5 Views (`views/*`)
- ✅ Report view, Kanban, Calendar, Gantt, Tree, Image, Inbox, File manager, Dashboard view.
- ❌ **[Parity]** Map view (`views/map`, `leaflet.bundle.js`): Geolocation / latitude+longitude doctypes.
- ❌ **[P2]** Kanban v2 (`views/kanban_v2`, v16): board settings, card fields, column colours/priority styles, swimlanes —
  Crema has the classic Kanban Board doctype flow only.
- ✅ Report view group-by (`ui/group_by/group_by.js`): a field of the DocType or of a child table, Count / Sum /
  Average over the DocType's or a child table's numbers, applied as soon as it is complete, Desk's parent-to-child
  rule, aggregate column typed like Desk, saved in Desk's format (`` `tabX`.`field` ``, older plain settings still
  read), `?_group_by=` share links, click a group to see its rows — `e2e/reportgroupby.mjs` (numbers checked
  against the API).
- ✅ Report view columns from child tables and Save As (Report Builder report) — `e2e/reportview.mjs`.
- ❌ **[P2]** Report view extras: column resize/reorder persisted, print/PDF, link side panel (`link_side_panel.js`).
- ❌ **[Parity]** Tree view extras: drag to move node, "Add Child" with quick entry fields, expand all, root filters per company.
- ❌ **[P2]** Calendar: Desk's calendar view settings per doctype (`calendar_settings`), quick create on date click with
  quick entry, filter sidebar.
- ❌ **[P2]** Communication view features in Inbox: reply / reply-all / forward, "Relink" to a document, assign, email
  thread grouping, attachments preview.

### 2.6 Reports (`views/reports/query_report.js`, `report_view.js`, `report_utils.js`)
- ✅ Query/Script reports (filters, formatter, tree, totals, chart, summary, prepared reports), Report Builder.
- ✅ Query Report "Save As" (`save_report` → Custom Report; saved filters/columns restored via `are_default_filters`
  + `custom_filters`; custom reports run their reference report's JS) and "PDF" (orientation / include filters /
  pick columns → print_grid HTML → `report_to_pdf`) — `e2e/reportsave.mjs` (agent-built, judged).
- ❌ **[Parity]** Report PDF with Print Format / Letter Head, report `get_pdf_format` / `html_format`, print.bundle.css styling,
  Print (`frappe.render_grid`), print_tree.html, CSV/Excel export options dialog (with/without
  indentation), "Setup Auto Email" from the menu, "Add to Workspace", column reorder/resize persistence, "Pick
  columns" / custom columns from linked doctypes, report link side panel.
- ✅ ERPNext report helpers: the app's own `utils.js`, `financial_statements.js`, `sales_trends_filters.js`,
  `purchase_trends_filters.js`, `subcontracting_inward_report_filters.js` run unchanged in the report runtime
  (`lib/desk-runtime/appHelpers.ts`), with `frappe.boot.docs`, `frappe.form.link_formatters` and
  `frappe.after_ajax` (accounting dimension filters from `erpnext.utils.add_dimensions`). Balance Sheet, Profit and
  Loss, Cash Flow, Trial Balance, General Ledger, Stock Ledger, Gross Profit, Accounts Receivable (+ Summary) render
  row for row like Desk (labels, figures, bold group rows, summary cards). Account links run the column's
  `link_onclick` (`open_general_ledger` → General Ledger with route options as filters, `set_route_filters`).
  Cell formatting follows `query_report.js` `format_cell` (`always_show_decimals`, quoted Link labels, blank
  Currency → 0) — `e2e/financials.mjs`.
  Fixed on the way: jQuery objects handed back to jQuery (`$($x)`, `$x.wrap(…)`) failed inside the lenient wrapper,
  which made every formatter that builds jQuery fall back to the plain value; `frappe.set_route` from report JS
  didn't navigate.
- ❌ **[Parity]** `get_datatable_options` → `checkboxColumn` + `events.onCheckRow` (Sales / Purchase / Stock Analytics plot the
  checked rows; ~10 stock reports act on checked rows). Needs DataTable-shaped cells (`{content, html}`) and
  `frappe.query_report.chart` / `render_chart`. `stock_analytics.js`, `stock_grid_report.js` not loaded yet.

### 2.7 Workspaces, desktop, sidebar (`views/workspace`, `widgets/*`, `ui/sidebar/*`, `desktop_icons.bundle.js`)
- ✅ Workspace render: header, paragraph, spacer, shortcut (with stats filter count), card links, chart, number card,
  quick list; sidebar from boot; desktop page.
- ✅ Workspace onboarding block (`components/desk/OnboardingWidget.tsx`: `get_desktop_page` onboardings honouring
  `enable_onboarding`, steps, progress, skip, step actions via `update_onboarding_step`, 24 h dismiss) and Custom HTML
  Block (`CustomBlock.tsx`: shadow root, scoped style, script with `root_element`) — `e2e/workspaceblocks.mjs`
  (agent-built, judged). ❌ **[Parity]** Form-tour / route_hooks auto-tick, quick entry and Import from a step.
- ❌ **[Parity]** Workspace editing (`views/workspace/blocks`, Editor.js): add/move/resize blocks, new widget dialogs
  (`widget_dialog.js`, `new_widget.js`), create/duplicate/delete/hide workspace, public vs private, workspace restore.
- ❌ **[Parity]** v16 sidebar: dock (`ui/sidebar/dock.js`, pinned/floating), sidebar arrangement editor
  (`arrangement_editor.js` — reorder/hide items per user), sidebar sections/cards (`card.js`), Workspace Sidebar doctype.
- ❌ **[Parity]** v16 desktop icons: drag to arrange, folders, hide (`desktop_icons.bundle.js`, Desktop Icon doctype).
- ❌ **[Parity]** Number card / chart widget menus: refresh, filters dialog, "Set Filters", "Edit", chart type switch, time span.

### 2.8 Shell, navigation, search (`ui/toolbar/*`, `ui/keyboard.js`, `router.js`)
- ✅ ⌘K awesomebar (doctypes, records, reports, pages), keyboard shortcuts dialog, notifications panel, breadcrumbs,
  `frappe.set_route` for Desk pages + route_options.
- ✅ Awesomebar extras (`lib/search/*`, Desk `awesome_bar.js` / `search_utils.js`): "new <DocType>" (can_create),
  calculator (safe parser, no eval; copies the result), "<text> in <DocType>" → list `?q=` (the list follows `?q=`
  while mounted) — `e2e/awesomebar.mjs` (agent-built, judged).
- ❌ **[P2]** Global search results page ("Search for '<text>'"), `#tag` search, help articles, recents ranking (`fuzzy_match.js`).
- ✅ Desk URLs resolved like Desk's router (`app/(desk)/desk/[slug]`, `resolveDeskPath`): shell prefix, workspace
  slug, DocType slug (list / `view/x` / `new` / record), standard routes (`List/User`), else Desk Page; query kept.
  Used by pasted Desk links, Navbar Settings routes and `frappe.set_route("/app/…")` (`e2e/usermenu.mjs`).
- ✅ User menu (`ui/sidebar/sidebar_header.js`): My Settings, Session Defaults dialog (saved via
  `set_session_default_values`, boot cache cleared), Reload (`clear_cache`), View Website, Apps, About (`about.js`),
  Navbar Settings rows (settings_dropdown / help_dropdown, conditions + actions run in the desk runtime via
  `frappe.utils.eval`), theme saved to `User.desk_theme` (`switch_theme`) — `e2e/usermenu.mjs`.
- ✅ Toggle Full Width (Desk `localStorage.container_fullwidth`; content capped at Desk's 1290px container otherwise)
  and the saved `User.desk_theme` applied on a browser with no stored choice — `e2e/fullwidth.mjs` (agent-built, judged).
- ❌ **[Parity]** Apps switcher page (`/apps`), "Edit Sidebar" item.
- ❌ **[P2]** v16 user settings dialog (`user_settings_dialog.bundle.js`, `ui/settings_dialog.js`): Profile, Email signature +
  options, Appearance, Language, Notifications, API access.
- ✅ Site banners (`ui/site_banners.js`): read-only mode, impersonation ("Impersonating X — Stop") — `e2e/impersonation.mjs`.
- ❌ **[P2]** Alt-key accelerators (`alt_keyboard_shortcuts.js`), Ctrl+G go-to, `frappe.ui.keys.add_shortcut` from scripts.
- ❌ **[Parity]** Language: `__()` with `lang_dict` from boot, RTL layout, user language switch.
- ❌ **[P2]** Notifications panel tabs (`ui/notifications/notifications.js`): Today's Events, Notification Settings link,
  energy-point / mention / assignment types with icons, open-in-place.
- ❌ **[Out]** Telemetry / billing banners (Frappe Cloud only) — out of scope.

### 2.9 Customization and builders
- ✅ DocType create + form builder, Client/Server Scripts, Customize Form opens with doc_type.
- 🟡 Customize Form: verify field edits save, Reset to defaults, "Customize Form" from list/form menus.
- ❌ **[Parity]** v16 DocType Settings dialog (`form/doctype_settings/*`, `embedded_list.bundle.js`): tabs General, Naming,
  Workflow, Print Formats, Roles, User Permissions, Notifications, Email Templates, Global Search — from the list menu.
- ❌ **[Parity]** DocType permission editor dialog (`ui/permission_dialog.js`, v16) used by the form builder / DocType form.
- ✅ Print Format editing (Jinja + CSS) from Crema's form: the new-form Name field for prompt-named DocTypes, Custom
  Format, the template in a Code field, then the format in the print view's picker — `e2e/printformat.mjs`.
- 🟡 Print Format Builder: "Edit Format" opens Desk's v16 Vue builder (`print_format_builder_beta`) framed (L4).
  Problems found and the plan to fix them are in § 2.19.
- ❌ **[Parity]** Web Form builder (`web_form/`, field list editor), Workflow builder parity (`workflow_builder/` Vue flow),
  Custom Field from the form menu, Translation tool, Naming Series dialog (`ui/naming_series.js`, v16 Document
  Naming Settings), Letter Head builder, Email Template preview (`utils/preview_email.js`, `views/render_preview.js`).
- ❌ **[P2]** Onboarding: Module Onboarding steps (create/show/watch video), Onboarding Tours, What's New / changelog
  dialog, setup wizard native (`ui/slides.js`) — currently via L4.

### 2.10 Pages (Page doctype — 17 on this site)
| Page | Plan | Status |
|---|---|---|
| permission-manager | L3 native on `core.page.permission_manager.*` | ✅ native |
| print-format-builder (+ beta) | L3 native builder on Print Format `format_data` | ❌ **[Parity]** (L4 works) |
| backups | L3 native (backup files, schedule files backup) | ❌ **[Parity]** (redirects) |
| setup-wizard | L4 host, later native | ✅ via L4 |
| point-of-sale | L4 host now, native later | ✅ via L4 |
| sales-funnel, stock-balance, warehouse-capacity-summary, bom-comparison-tool, visual-plant-floor | L4 host | ✅ via L4 |
| workspace-restore, component-explorer | L4 host | ✅ via L4 |
| workflow-builder | 🟡 prototype — verify against the Workflow doc | 🟡 |
| desktop, dashboard-view, print | native | ✅ |

### 2.11 ERPNext scripted UIs inside forms (L3 candidates — today NOOP or broken)
Rebuild natively keyed by DocType + field, or host Desk's widget; each is daily-use ERPNext.
- ✅ Daily document chain (found by `e2e/dayofwork.mjs`): Create → Payment on invoices and orders
  (`transaction.js` make_payment_entry / make_mapped_payment_entry / get_method_for_payment, `frappe.model.sync` of
  an unsaved doc + `set_route` to it → pre-filled new form); Sales Order → Delivery Note (`grid.get_selected` /
  `get_selected_children` from the grid's checked rows); Stock Entry item rows (`frappe.call({ doc, method })` →
  run_doc_method, the returned doc shown and kept unsaved); Purchase Invoice refresh (`model.with_doc` puts the doc
  in `locals` so `model.get_doc` finds it).
- ✅ Address & Contact cards for any doctype with `address_html` / `contact_html` (`components/form/widgets/
  AddressContact.tsx`, Desk `address_and_contact.js` + templates): cards from `__onload`, Edit, Primary badge, Set /
  Unset Primary, Unlink (`remove_link`), New Address / Contact pre-linked via the form prefill, hidden on new docs —
  `e2e/addresscontact.mjs` (agent-built, judged; judge replaced a Storage monkey-patch with `takePrefill`).
- ❌ **[P2]** Address autocompletion dialog, Contact quick-entry dialog (phone/email → child rows).
- ✅ Item stock levels (`lib/form/shims/itemDashboard.ts`, Desk `item_dashboard.js` + templates): per-warehouse qty bars
  from `item_dashboard.get_data`, More, Move / Add dialogs → prefilled Stock Entry (`make_stock_entry`) —
  `e2e/itemdashboard.mjs` (agent-built, judged). ❌ **[Parity]** Putaway Rule edit, warehouse-capacity variant.
- ✅ Serial & Batch selector (`lib/form/shims/serialBatch.ts` + `SerialBatchDialog.tsx`, Desk
  `serial_no_batch_selector.js`): `erpnext.SerialBatchPackageSelector` / `show_serial_batch_selector` /
  `select_batch_and_serial_no`, opened by ERPNext's own row button; batch rows → `add_serial_batch_ledgers`,
  bundle on the row, submit + SLE verified — `e2e/serialbatch.mjs` (agent-built, judged; judge wired row-form
  Button fields to child events).
- ❌ **[Parity]** Selector auto-open from the transaction controller on PR / PI / DN, serial-number + outward + CSV flows
  untested, DeskDialog Table fields (selector uses its own dialog), barcode scanning (`utils/barcode_scanner.js`).
- ✅ Accounting / Stock Ledger preview (`lib/form/shims/ledgerPreview.ts`, `utils/ledger_preview.js`): Preview ▸ buttons
  on drafts, same methods, rows in a dialog (static table, no datatable filters) — `e2e/ledgerpreview.mjs`
  (agent-built, judged; Sales Invoice + Purchase Receipt).
- ❌ **[P3-prep]** Unreconcile dialog (`utils/unreconcile.js`), Payment Reconciliation allocation, Bank Reconciliation Tool
  (`bank-reconciliation-tool.bundle.js` — datatable + dialogs inside a Single doctype).
- ❌ **[P2]** Item selector / quick add (`utils/item_selector.js`), party quick entries (`customer_quick_entry.js`,
  `supplier_quick_entry.js`, `contact_address_quick_entry.js` — extended quick entry dialogs).
- ❌ **[P3-prep]** BOM configurator (`bom_configurator/`, tree editor), Project / Task gantt in forms, CRM activities on Lead /
  Opportunity (`utils/crm_activities.js` — notes, events, todos tabs).
- ❌ **[Parity]** Telephony / call popup (`call_popup/`, `telephony.js`), SMS manager (`sms_manager.js`).
- ❌ **[Parity]** Stock reservation dialogs (`stock_reservation.js`), bulk transaction processing (`bulk_transaction_processing.js`).
- ❌ **[P3-prep]** Plant floor visual (`plant_floor_visual/`) — via L4 page today.

### 2.12 Admin and integrations
- ✅ Users + role/module editors, Permission Manager, generic forms for settings, Data Import, Inbox.
- 🟡 System Console (verify), Data Import wizard parity (`data_import_wizard.bundle.js`, v16 wizard).
- ❌ **[Parity]** User Permissions UX (add from the User form, "Show User Permissions" on a doctype, `Apply To All Doctypes`).
- ✅ User form buttons from Frappe's own user.js (`e2e/useractions.mjs`): Permissions ▾ (Set User Permissions, View
  Permitted Documents, View Doctype Permissions), Password ▾ (Change Password, Reset Password), Impersonate prompt,
  Generate Keys → API Keys dialog, Create User Email.
- ✅ Impersonation end-to-end (session switch + banner) — `e2e/impersonation.mjs`. ❌ **[Parity]** Reset OTP Secret / LDAP reset (need 2FA / LDAP enabled).
- ❌ **[Parity]** Backups page, scheduler / RQ job status (RQ Job, RQ Worker virtual doctypes), Recorder UI, Error Log viewer
  with traceback formatting, Log settings.
- ❌ **[Parity]** OAuth / Connected Apps flows, Email Account setup messages (OAuth authorize buttons), Social Login Keys.
- ❌ **[Parity]** Document Follow digest settings, Energy Point log/leaderboard, Auto Repeat dialog from the form menu.

### 2.13 Email and notifications
- ✅ Timeline email, composer, Inbox (read/unread, trash, close).
- ❌ **[P2]** Composer: Email Template picker, reply / reply-all / forward from a timeline email, attach existing files and
  uploads, print format + letter head attachment preview, signature, "Send After", read receipt, CC/BCC defaults.
- ❌ **[Parity]** Auto Email Report setup, Notification (doctype) preview, Newsletter send/schedule dialogs.

### 2.14 Hardening
- 🟡 React Doctor: 0 errors, score 76, 58 warnings from 16 rules (2026-11-26; was 57 with 238 warnings on 2026-11-18).
  ✅ 0 warnings in components/form, components/list, components/views, components/desk, components/print-builder,
  lib/form, lib/desk-runtime, app/ and lib/frappe (#37, #39–#47); DocForm (complexity 146) and ListView (115) split
  into hooks and parts. Left: lib/crema-form (35), components/features (11), components/shadcn (8), CommandPalette /
  CremaShell / NotificationsPanel (4). The score counts which rules still fire anywhere, so it reaches 100 only when
  the last rule is gone. Suppressions carry a one-line reason where a fix would break Desk parity (legacy page frame
  sandbox, HTML field content, ordered route options, sequential bulk delete).
- ✅ Large lists stay responsive (`e2e/largelist.mjs`, 1189 rows): the 500-row page renders in ~0.4 s, "Load more"
  adds a page of the chosen size like Desk (`base_list.js` start += page_length), scrolling p95 frame gap 18 ms,
  select-all on 1000 rows ~0.5–0.7 s (rows re-render only when their own data changes).
- ❌ **[Parity]** Virtualized lists and report grids for 2000+ rows (`list_view_virtualization.js`).
- ❌ **[P3-prep]** `e2e/run-all.mjs` on both benches in CI (`SKIP_ERPNEXT=1` on the hub).
- ✅ Mobile layouts (M6): fluid spacing tokens (`--space-*` with `clamp()`, Tailwind `p-gutter` / `gap-field` …), form
  columns by container width (`@container`), sidebar closed on phones, compact header — no horizontal scroll at
  390 / 768 / 1280 px on workspace, list, form, report. ✅ Phones (< 640px, `lib/hooks/useIsPhone.ts`, one layout
  rendered): list rows as cards (title, status, three list fields, select all), standard filters / Group by / stats
  behind "More filters"; child tables as row cards that open the row form; form actions (Save / Submit / workflow /
  custom buttons) in a bottom bar; toasts lifted above it; no native date / time inputs left — `e2e/mobile.mjs`.
- ❌ **[P2]** Keyboard-only pass, a11y labels everywhere (✅ dialogs are now named by their title). ✅ Pointer cursor on
  everything clickable (base CSS: buttons, `role=button/tab/menuitem/option`, labels, selects, checkboxes).
- ✅ No hydration mismatches on home / forms / reports: client-only values (stored theme icon, report-manager
  buttons, greeting + user name) render after hydration.
- ✅ Dialog width follows `max-w-*` on DialogContent (default max-w-lg).
- ✅ Error reporting parity: server tracebacks behind **Details** for System Managers — `e2e/errordetails.mjs`.
- 🟡 e2e on any site: suites take customers, items, warehouses, currency and series from the site and clean up in a
  finally block (#33–#35). They SKIP only for environment limits, printed in the output: `realtime` without a socket.io
  URL, the Server Script part of `errordetails` / `scripts.salesorder` when server scripts are disabled. Known failures
  (also on main): `gantt` drag steps, `reportgroupby` item quantity check.
- ✅ Agent / CI note: run e2e against `npm run build` + `next start`; a dev server grows to 10–20 GB on this app.

### 2.15 Field visibility rules (what decides if a field shows)
Desk combines six rules; a field shows only if all of them allow it. Crema has each, listed so they can be audited
together (source: `form/layout.js` `refresh_dependency`, `model/perm.js`, `form/controls/base_control.js`).

| Rule | Where it lives | When it is checked | Crema |
|---|---|---|---|
| `hidden` | DocField / Customize Form / Property Setter | static, from meta | ✅ |
| `depends_on` (`eval:doc.x == 1` or a fieldname) | DocField | on load and after every change | ✅ |
| `read_only_depends_on`, `mandatory_depends_on` | DocField | same | ✅ (❌ **[Parity]** re-check after save, 2.1) |
| permlevel | DocPerm rows per level | per user and document | ✅ hidden if no read, read-only if no write |
| `frm.toggle_display / set_df_property` | form scripts | when the script runs | ✅ |
| empty read-only fields | Desk hides read-only fields with no value when System Settings "Hide Empty Read-Only Fields" is on (default), except HTML / Image / Button / Geolocation / Attachment Gallery (`base_control.js` `get_status`) | on refresh | ✅ |
| sections / tabs | hidden when every field in them is hidden | after the above | ✅ |

**In the timeline** Desk does *not* evaluate `depends_on`: a change is listed when the field isn't `hidden` (or has
`show_on_timeline`) and the user can read its permlevel. So a computed field like Sales Order "Taxes and Charges
Calculation" (read-only Text Editor, rebuilt by ERPNext on submit) shows as text cut to 40 characters, and hidden
tables like Item Wise Tax Details don't show at all. Crema follows the same rule (2.17).
Possible improvement (phase 2): leave out fields whose `depends_on` is false for *this* document, and collapse
system-computed changes (totals, HTML breakups) under "and N calculated fields".

### 2.16 Workflow: show me what's mine
Today: the form shows the workflow state pill and an **Actions** menu with transitions from
`frappe.model.workflow.get_transitions` (server checks the role and `condition`), filtered for self-approval; the
action runs `apply_workflow`; read-only states lock the form. On top of Desk (`components/form/WorkflowBar.tsx`):
- ✅ **Stepper** under the title: states passed through (docinfo `workflow_logs`, who and when; the starting state from
  the doc), the current state, the next states; "End of workflow" at the end.
- ✅ **"Waiting on you"**: the user's transitions as buttons (the Actions menu stays); otherwise "Waiting on <roles>".
- ✅ Messages Desk keeps hidden: self-approval off for the owner, transition held back by its `condition`,
  "Workflow State not set" (docs older than the workflow) with a "Set to <default>, then save" fix.
- ✅ Desk's **Help** (Actions → Help, or the workflow name in the bar): current state, editable-by roles, next actions.
- ✅ **Workflow Action list**: open rows open the document waiting on you (`listview_settings.get_form_link`, now
  honoured by every list; `frappe.router.slug` shim).
- ❌ **[Parity]** Workspace number card "Pending approvals" (Workflow Action, status Open) and the email action links page.
- ❌ **[Parity]** Workflow builder parity (`workflow_builder/`, 2.9).
Source: `frappe/public/js/frappe/form/workflow.js`, `frappe/model/workflow.py`,
`frappe/workflow/doctype/workflow_action/`. Proof: `e2e/workflow.mjs` (incl. a second user without every role).
Frappe quirk: deleting a doc removes its Workflow Actions but not their permitted-role rows, so a role used in a
workflow can't be deleted afterwards.

### 2.17 Save, refresh and the timeline (`form/save.js`, `form/form.js`)
- ✅ Save of an unchanged saved doc sends no request and shows "No changes in document"
  (Desk: `save.js` only calls `savedocs` when `action !== "Save" || frm.is_dirty()`).
- ✅ After a real save the form refreshes in place from the `savedocs` response, which already carries `docinfo`
  (`save.py` `send_updated_docs`) — no second `getdoc`, no remount; `refresh` events run once (Desk `after_save` →
  `frm.refresh()`).
- ✅ Timeline wording ported from `version_timeline_content_builder.js`: "submitted / cancelled this document",
  "changed the value of A from x to y" (HTML turned into text, 40 characters), at most 3 changes per line, added /
  removed rows counted per table, hidden and unreadable fields left out — `e2e/formsave.mjs`.
- ❌ **[Parity]** Desk's "click" sound and `route_hooks.after_save`; save via `frm.save("Update")` on submitted docs with
  `allow_on_submit` fields verified.

### 2.18 Data path: every call through the Next server
All data calls already go browser → `app/api/frappe/[...path]` / `app/api/*` → `lib/frappe/server.ts` → Frappe; the
browser never sends a request to Frappe directly (cookies, CSRF and the site header are added on the server).
Left:
- ❌ **[P3-prep]** Realtime: socket.io connects from the browser to `NEXT_PUBLIC_SOCKETIO_URL`. Next route handlers can't proxy a
  WebSocket; options are a rewrite of `/socket.io/*` to the socket server in `next.config` (same origin, still
  direct underneath), a small custom Node server, or SSE from a route handler fed by the server's own socket
  client. Recommended: the rewrite now, SSE only if the socket port must stay private. Goes away in phase 3 (§ 4: same origin).
- ❌ **[P3-prep]** `app/layout.tsx` preconnects to the Frappe URL — useless now that the browser never calls it; remove.
- ❌ **[P3-prep]** `getFrappeBaseUrl()` in `lib/frappe/client.ts` (legacy) — remove once nothing imports it; "View Website" in the
  user menu is a link out and stays.
- ❌ **[P2]** Server Components for first paint: load meta + doc on the server for `/desk/doctype/X/Y` so the form renders
  without a client round trip (TanStack Query hydration).

### 2.19 Print Format Builder (plan)
**What Desk v16 has** (`frappe/public/js/print_format_builder/`, ~6,200 lines of Vue; page
`printing/page/print_format_builder_beta`): a page canvas (A4, zoom, preview record), left panel (Fields / Layers /
Blocks / Library of snippets), right inspector (typography, label / value colours, margins, PDF renderer, letter head,
page numbers, custom CSS; per field: label, format, visibility conditions), letter head header / footer zones,
undo / redo, copy / paste / duplicate, multi-select, keyboard moves, **server draft** (`save_draft`, autosaved) that
only prints after **Save & Apply** (`apply_draft`), named versions (`save_version`, `restore_version`,
`discard_draft`). Layout is JSON in `format_data` (`sections[] → columns[] → fields[]`, `header`, `footer`).

**Problems seen in Crema today** (2026-10-28, framed builder):
1. Deleting a block removes the field but leaves its empty section; the section's own delete is a small × that only
   shows while hovering its top bar — users conclude "remove doesn't work".
2. The letter head **Header** zone (company name / doctype / name) can't be deleted by design; the only way is
   Document → Letter head → None. Nothing says so.
3. Three stacked headers (Crema breadcrumb "Page > Print Format Builder Beta", Crema title bar, Desk's page head);
   the builder wants the full screen.
4. Dark mode inside the frame follows Desk's own theme setting, not Crema's toggle.
5. An empty HTML block prints its label ("Custom HTML —").

**A — Make the framed builder usable now (L4) ✅ 2026-10-28** — `e2e/pfbuilder.mjs`
- Full-screen route `/desk/print-format-builder/<name>`: no Crema title bar, breadcrumb "Print Format › <name>",
  Back to the form; the sidebar folds like Desk does.
- Sync Crema's theme into the frame (same origin: set `data-theme` on the frame's `<html>`, follow changes).
- Small CSS fixes injected into the frame: section toolbar visible on the selected section; hint on the letter head
  zone when selected. (Root cause of "can't remove a block": with a preview record Desk hides every section toolbar.)
- e2e: open, add field, delete field and its section, Save & Apply, print view shows it, dark mode follows Crema.

**B — Native Crema builder, same data (L1)** — B1 ✅ 2026-10-28, `e2e/pfnative.mjs`. React builder that reads / writes
the same `format_data` and calls the same whitelisted methods (draft / apply), so Desk and Crema stay interchangeable.
"Edit Format" opens it; `?ui=desk` keeps Desk's framed builder (A), `?ui=classic` the old one; a classic (array)
layout asks to convert it in Desk once.
- B1 done: canvas (sections, 1–4 columns, header / footer zones, drag sections and fields, sample record values,
  HTML blocks rendered sanitized), Fields (searchable; child tables get Desk's column pick) and Blocks (section, page
  break, text, HTML, spacer, divider, image, barcode / QR) panels, inspector for page / section / field, Delete with
  an emptied section removed too and Undo in the toast, ⌘Z / ⇧⌘Z, autosave to the server draft (status in the bar,
  stale `modified` → Reload), Discard draft, Save & Apply, Preview = `render_builder_preview` of the unsaved draft,
  paper white in dark mode.
- B2 done (2026-10-28): table column picker (add / remove / order / width, total shown), Duplicate (⌘D), a
  preview bar — sample record (20 most recent printable), letter head (default / none / any), paper (A4, A5, Letter,
  Legal, 80 mm receipt; the sheet resizes too) — and Download PDF of the draft (`download_builder_preview_pdf`,
  the format's own renderer). Record, letter head and paper aren't part of a Print Format: kept per format in the
  browser.
- Still to do (B3): resizable columns, versions drawer, multi-select, tablet sheets, signature / totals blocks,
  snippet library.
- Canvas with dnd-kit (already used by the grid): sections → columns (1–4, resizable) → fields; header / footer zones.
- Left: Fields (searchable, grouped by section of the DocType, child tables as table blocks with column picker),
  Blocks (text, HTML, image, divider, spacer, page break, barcode / QR, signature, totals), Library (snippets).
- Right: inspector for page / section / field, built from Crema's own controls (TimePicker, DatePicker, colour, …).
- Live preview of a real record (server `generate_preview`), PDF button, version history drawer, undo / redo,
  keyboard (Delete removes the selection — **an emptied section goes with its last field**, with Undo in the toast).
- Works in dark mode (the paper stays white), on tablets (panels as sheets).

**C — Better than Desk**
- Start from a template gallery (Classic / Modern / Bordered + "match my letter head"), not a blank page.
- Side-by-side preview with 2–3 sample records (short / long / many items) to catch overflow before printing.
- Conditional blocks in plain words ("show when Status is Overdue"), not Jinja.
- Number / date / currency formatting per field with a live sample; amount in words (Nepali / Indian lakh-crore).
- Paper presets (A4, A5, Letter, 80 mm thermal for POS) with margins that match the printer. (Preview / sheet ✅ B2;
  still to do: remember the paper on the format, e.g. as a Print Settings default per format.)
- Check before Apply: empty blocks, fields the role can't read, images too large, page overflow.
- Export / import a format as JSON to share between sites (pairs with multi-site, PLAN.md § 2.1).
- Optional AI: "describe the invoice you want" → a draft layout (PLAN.md § 2.2), always as a draft.

### Out of scope (Frappe Cloud / dev-only)
`billing.bundle.js` (Frappe Cloud trial banners), `telemetry.bundle.js`, `sentry.bundle.js`, `build_events`
(bench dev rebuild toasts), `component-explorer` page (dev showcase, available via L4).

---

## 3. Phase 2 — reimagining the frontend (UI/UX plan)

Screen-by-screen design and the PR plan: [PHASE2_DESIGN.md](PHASE2_DESIGN.md).

Phase 1 copies Desk; phase 2 makes it pleasant for a **normal user** (sales clerk, storekeeper, accountant, approver)
rather than for an implementer. Behaviour stays Frappe's (same APIs, same scripts); only presentation changes, and
each change keeps the e2e suites green. Built so far: the design system (3.2), My work (3.4), the layout switch
(3.6). Order once phase 1 is closed: record preview + wiring → 3.7 large screens and dashboard home → 3.8 DocType
builder → 3.9 AI assistant → the rest of 3.4. Phase 3 starts after phase 2 and the [Parity] items (§ 0.2).

### 3.1 Principles
1. **One obvious next step.** Every screen answers "what do I do now?": one primary button, the rest in menus.
2. **Show less, reveal on demand.** Required + filled fields first; empty optional sections collapsed; "More fields"
   instead of 8 tabs.
3. **Stay in context.** Small tasks open in a popup or side panel; whole documents open as pages (3.3).
4. **Speak the user's words.** "Submit" → "Confirm order"-style labels from the workflow / doctype where Frappe
   allows (`button_label` overrides in a Crema setting, translations), statuses as plain words with colour + icon.
5. **Fast by default.** Optimistic UI for likes, tags, assignments; prefetch the next record; skeletons, not spinners.
6. **Same on every screen size.** Fluid spacing (`--space-*` with `clamp()`), container queries for layout, touch
   targets ≥ 40px on phones.
7. **Accessible.** Keyboard for everything, visible focus, colour never the only signal, WCAG AA contrast.

### 3.2 Design system
- Tokens: the fluid spacing scale (added 2026-10-28), type scale with `clamp()` for headings, radii, elevation, motion
  durations; one file (`app/globals.css`) so a theme is a token swap.
- Components: build every screen from `components/shadcn/*` + a few Crema primitives (PageHeader, Section, Field,
  DataTable, EmptyState, StatusPill, SidePanel, Stepper, BottomBar). Replace hand-written button / input classes
  (DocForm `btnCls`, ListView triggers) with them.
- Density setting: Comfortable / Compact (Desk-like) per user.
- Themes: light, dark, high-contrast; company accent colour from Website Settings / Navbar Settings.
- ✅ Tokens in `app/globals.css` (type scale, radii, elevation, motion, density, status colours, focus ring,
  high contrast, reduced motion); primitives in `components/crema-ui` (PageHeader, Section, StatusPill, EmptyState,
  SidePanel with a bottom sheet under 640px, BottomBar, Stepper, LayoutSwitch, DensitySwitch); showcase at
  `/desk/ui-kit` (`e2e/p2.foundation.mjs`). Still to do: Field, DataTable, accent colour.

### 3.3 Popup, side panel or page? (the rule)
| Use | When | Examples |
|---|---|---|
| **Popover** | one value, no navigation | assign, tag, share, filters, column picker, date range |
| **Dialog (popup)** | a short task of ≤ 6 fields that ends with one action | quick entry (new Customer from a Link), rename, cancel reason, workflow action with comment, email composer |
| **Side panel (drawer)** | look at or edit something *without losing the page* | open a list row's preview, linked document peek, timeline / comments, item stock levels, grid row form on desktop |
| **Full page** | a whole document, anything with tabs or tables, anything shareable by URL | Sales Order, Item, reports |
| **Bottom sheet** | phones: replaces dialogs and side panels | all of the above under 640px |
Never stack more than one dialog; a dialog that needs another dialog becomes a page or a panel.

### 3.4 Screens
- **Home**: "My work" instead of a module grid — documents waiting on me (workflow, assignments, ToDo), drafts I
  started, recent records, shortcuts the user pinned. Workspaces stay for implementers.
  - ✅ `/desk/my-work` (`components/home`, `e2e/p2.mywork.mjs`): open Workflow Actions + open ToDos, drafts
    and recently edited records in the doctypes the user works in, recently opened records, workspace shortcuts.
    Not yet linked from the navbar / home redirect.
- **Lists**: saved views as tabs (My open orders, To deliver, Overdue); filters as chips; row preview in a side panel;
  inline edit for simple fields; bulk bar at the bottom; cards on phones; empty states that offer "Create" or
  "Import".
- **Forms**: sticky header with title, status, stepper (2.16) and one primary action; summary card (customer, totals,
  dates) at the top; sections as cards with fluid spacing; errors next to the field and listed at the top; autosave
  draft locally; "Unsaved changes" bar at the bottom instead of a tiny indicator.
- **Child tables**: spreadsheet-like on desktop (keyboard, paste), cards on phones; totals row; row details in a side
  panel.
- **Timeline**: filter (comments / changes / emails), grouped by day, calculated-field changes collapsed (2.15).
- **Reports**: filters in a side panel, saved filter sets, charts above the table, export menu.
- **Search**: one ⌘K for records, actions, settings and help; recent + frequent first.
- **Onboarding**: first-run checklist per role; contextual tips instead of tours.
- **Mobile**: bottom navigation (Home, Search, Create, Notifications, Me), scan barcode to find an item, camera for
  attachments, offline-tolerant draft entry for field sales.

### 3.5 Where to find the answers (research)
- **Frappe's own newer UIs**: `frappe-ui` (github.com/frappe/frappe-ui) and the apps built on it — Frappe CRM,
  Helpdesk, Gameplan, Insights. They already solved list/side-panel/quick-entry patterns on the same APIs.
- **Desk v16 source** for behaviour that must stay (`frappe/public/js/frappe/**`), and Frappe's GitHub issues /
  discuss.frappe.io threads tagged UX for what users complain about.
- **Users**: watch 3–5 real users (clerk, storekeeper, approver) do their daily tasks in Desk; time each task and
  count clicks; repeat in Crema. That list decides the order of 3.4.
- **Analytics** (opt-in, self-hosted): which buttons and fields are used, where people abandon a form.
- **Pattern references**: Linear / Notion (side panels, ⌘K), Stripe dashboard (lists, filters, detail drawers),
  Shopify Polaris and GOV.UK design system (plain language, forms, accessibility), Material 3 (mobile, bottom sheets).

### 3.6 How phase 2 is delivered
One screen at a time behind a per-user "New layout" switch, with before / after screenshots at 390 / 768 / 1280 px in
the PR, e2e suites unchanged, and a short usability check (task time, clicks) against Desk.
- ✅ The switch: `lib/ui/newLayout.ts` (`useNewLayout()` / `setNewLayout()`, plus `useDensity()` / `setDensity()`),
  stored per user in Frappe `user_settings` ("Crema UI") with a localStorage cache; SSR renders the classic layout.

### 3.7 Large screens and a dashboard home
> Plan: [PHASE2_DESIGN § 4.1](PHASE2_DESIGN.md#41-home-dynamic-and-role-based-gaps-37-desk) — the home is computed
> from the user's permissions and learned from their usage (Route History, Version, Activity Log), not a fixed workspace.
Desk was laid out for ~1280px; on 1600–2560px monitors most of the screen is empty.
- **Width:** content grows to the window (text keeps a readable line length). Forms use 2 → 3 columns by container
  width (the DocType's section `columns` stay the minimum); timeline, comments and record info move into a right
  panel beside the form instead of below it.
- **List + preview:** on wide screens a list keeps a preview panel open on the right (3.3); ↑ / ↓ moves the preview,
  Enter opens the full page.
- **Dashboard home:** `/desk` opens a dashboard that follows the site's own home setting first (`app_home` hook, the
  user's default workspace, Navbar Settings), so a white-label or industry app that sets its own home keeps it in
  Crema without per-app code. It shows the workspace's number cards, charts, shortcuts and quick lists in a grid,
  plus My work (3.4). Users pin, move and resize cards (saved in `user_settings`); a System Manager can publish a
  layout per role.
- **Charts:** number cards and dashboard charts use the site's own Number Card / Dashboard Chart sources (no new
  backend), with date range and filters on the card.
- Tests: screenshots at 1280 / 1600 / 2560 px; `e2e/p2.home.mjs` (site home respected, card pin / move saved).

### 3.8 Creating a DocType (builder)
Today "New DocType" opens the raw DocType form (a fields table). Admins who aren't developers need a builder:
1. **Guided start:** name, module, "child table / single settings page / submittable", naming rule (series, field,
   prompt, hash) with a live example name.
2. **Visual form builder:** drag fields from a palette with plain names ("Amount" → Currency, "Choose one" → Select,
   "Link to another record" → Link) into tabs / sections / columns; live preview on the right; field options in a
   side panel (mandatory, default, depends on, in list view, read only …). Port Desk v16's form builder
   (`form_builder/*`).
3. **Checks before saving:** duplicate or reserved fieldnames, Link / Table targets that don't exist, Select without
   options, `amended_from` added for submittable DocTypes (as Desk does).
4. **Permissions step:** roles × read / write / create / submit / cancel / delete with sensible defaults.
5. **After saving:** "Open the new list" / "Add to a workspace" / "Create the first record".
- The same builder edits **Customize Form** (Custom Field + Property Setter), so standard DocTypes are never edited
  directly outside developer mode.
- The AI assistant (3.9) proposes a DocType by filling this builder; the admin reviews and saves.
- Tests: `e2e/p2.doctypebuilder.mjs` (DocType with a table and a Link, permissions, first record, cleanup).

### 3.9 AI assistant inside Crema
> **Updated 2026-11-26:** the default is now the **Claude connector** (each user's own Claude plan calls the site's
> MCP endpoint; no API key, no company bill), with a one-computer variant for private sites. The in-Crema chat below
> becomes optional and provider-agnostic (OpenRouter default, any OpenAI-compatible router, own model), run by a small
> Crema Frappe app with the key in a Password field. Details and costs: [PHASE2_DESIGN § 5.0 and § 5.14–5.20](PHASE2_DESIGN.md#5-ai-assistant).
A chat panel in Crema (side panel on desktop, bottom sheet on phones, ⌘I) that reads and changes the site in plain
language: "make a purchase invoice from Supplier X for 10 × Item Y at 500", "which sales orders are overdue?",
"create a DocType Vehicle with plate number, owner (Employee) and insurance expiry", "add a client script that fills
the delivery date".

**Frappe's side already exists.** Frappe v16 has an MCP server
([docs](https://docs.frappe.io/framework/guides-integration/mcp)): Streamable HTTP at `/api/v2/mcp`, on by default
(System Settings → AI Agents → Enable MCP), 13 tools (find DocTypes and methods, schemas, list / get / count /
create / update / delete documents, call whitelisted and document methods such as submit). Calls run as the
authenticated user with REST v2 permission checks. External AI apps (Claude Desktop / claude.ai custom connector,
other MCP clients) already connect to it through Frappe OAuth; that path needs nothing from Crema. It also works
through Crema with the user's session (checked: `tools/list` via `:3001/api/v2/mcp`).

**What Crema adds: the assistant built in (nothing to install or open on the server, no terminal).**
```
Browser chat panel ──► Crema server  /api/ai/chat
                         1. message + Frappe tool list ──► Claude API (api.anthropic.com)
                         2. Claude: "call create_document {…}" ◄──
                         3. Crema calls /api/v2/mcp with the USER's own session
                         4. result back to Claude; repeat until done
Browser ◄── answer, confirm card, or the filled form
```
- **Setup (web only):** a System Manager pastes an Anthropic API key (platform.claude.com; a claude.ai subscription
  can't be used by an app) into an **AI Settings** page, or the server has `ANTHROPIC_API_KEY` in its environment.
  The key stays on the server; the browser never sees it.
- **Why Crema runs the tool calls itself** instead of giving Anthropic the MCP URL: Anthropic's hosted MCP connector
  needs a publicly reachable server and a token, so a site on a private network or `localhost` would not work and
  the user's session would leave the server.
- **Who is shown as the editor:** the user who asked. Claude is not a Frappe user; every call uses that person's
  session, so `owner` / `modified_by` and the version history name them, and only their permissions apply. Crema
  adds a timeline note "via AI assistant" on each changed record and an **AI activity log** (who asked, what was
  asked, what ran, result). A separate "AI Agent" user is only for later background jobs (e.g. nightly summaries).
- **How changes happen:**
  - Reads run at once (lists, counts, documents, schemas).
  - **Create a document → Crema opens the new form already filled** (`/desk/<doctype>/new` with route options); the
    user checks it and presses Save.
  - Update / submit / cancel / delete / anything in bulk → a **confirm card** listing exactly what changes (fields
    old → new, totals). Nothing runs until Confirm; submit, cancel and delete always ask separately.
  - Setup changes (DocType, Custom Field, Client Script, Server Script, Report, Workflow, Print Format,
    Notification) open as drafts in the matching builder (3.8, Print Format Builder, workflow builder) to review and
    save. Server Scripts only where the site allows them (`server_script_enabled`); the assistant says so instead of
    failing. Standard DocTypes are customised, never edited.
  - After each change the open list / form refreshes (react-query invalidation), so the result shows at once.
- **Context:** the current page (DocType, record, filters) goes with the question, so "this order" means the open one;
  the site's "Agent Instructions" (System Settings → AI Agents) are added to the assistant's instructions.
- **Controls:** on/off, roles allowed, per-user daily limit, model (default Claude Opus 5.5; fixed instructions and
  tool list prompt-cached). The settings page states what data is sent to the AI provider.
- **Delivery (one PR each, with e2e using a stub model so tests cost nothing):** (a) AI Settings + chat panel with
  read-only tools; (b) filled new form + confirm cards for update / submit / cancel; (c) setup changes through the
  builders; (d) timeline note, activity log and limits.

### 3.10 Speed and Lighthouse
Measured 2026-11-26 with Lighthouse 12.6 (desktop preset, logged in, one run per page), Frappe Desk on the bench vs
Crema's production build (`next start`):

| Page | Performance Desk → Crema | Accessibility Desk → Crema | Largest paint | Downloaded |
|---|---|---|---|---|
| Home `/desk` | 57 → 97 | 84 → 92 | 6.9 s → 1.2 s | 8.6 MB → 1.3 MB |
| Sales Order list | 63 → 92 | 67 → 92 | 1.9 s → 1.9 s | 7.5 MB → 1.9 MB |
| Sales Order form | 49 → 86 | 61 → 87 | 7.7 s → 2.6 s | 7.7 MB → 1.9 MB |
| New Sales Invoice | 49 → 87 | 63 → 86 | 7.8 s → 2.4 s | 7.8 MB → 2.0 MB |
| General Ledger | 53 → 90 | 72 → 92 | 7.2 s → 1.8 s | 7.2 MB → 1.4 MB |

Best practices 96 everywhere; layout shift Desk 0.14–0.27, Crema ≤ 0.08. Caveat: the bench serves Desk's assets
uncompressed (Lighthouse: 4.6 MB to save), so Desk behind nginx would score higher than shown.

Goal: performance ≥ 95 and accessibility 100 on every page, desktop and phone. Work, in order:
1. ❌ **[P2]** Compress Crema's own responses. `next start` gzips pages but not route handlers, so the Frappe proxy
   (`lib/frappe/proxy.ts`), the site passthrough, the legacy-page route, the asset proxy and `/api/desk/context` go
   out raw (Sales Order meta alone 573 KB; ~760 KB to save per form). One gzip helper for compressible types.
2. ❌ **[P2]** Accessibility to 100: colour contrast, heading order, links without a name, labels that differ from the
   visible text, `[role]` children without their parent role.
3. ❌ **[P2]** Fewer requests (118–186 per page): batch the home / sidebar / form start-up calls.
4. ❌ **[P2]** Form first paint (2.4–2.6 s): meta + doc loaded on the server (2.18 Server Components item).
5. ❌ **[P2]** ~280 KB unused JavaScript per page, ~80 ms render-blocking CSS, 83 KB font (subset / `display: swap`).
6. ❌ **[P2]** A Lighthouse script in `e2e/` (both apps, desktop and phone) whose numbers go into each phase 2 PR.

---

## 4. Phase 3 — Crema as a Frappe custom app

Target: `bench get-app crema && bench --site X install-app crema` → `/desk` is Crema.
The full plan (customisation layers without core changes, PR order, performance, security, UI/UX) is in
[PHASE3_PLAN.md](PHASE3_PLAN.md).

1. **App skeleton**: `crema/` python package, `hooks.py` with `website_route_rules` mapping `/desk/<path:app_path>`
   to the built SPA shell; built assets in `crema/public/`.
2. **Build**: Next.js `output: "export"` served by Frappe (or a Node server behind nginx). Static export fits best:
   the BFF routes (`app/api/*`) go away because the SPA is same-origin with Frappe.
3. **Data layer**: every call already goes through `deskCall` / `lib/frappe/client`; switch the base from
   `/api/frappe/*` (proxy) to `/api/*` (direct) with one flag. CSRF token and boot come from the inlined
   `frappe.boot` instead of scraping `/desk`.
4. **Assets and files**: `/assets`, `/files`, `/private/files` served by Frappe/nginx — proxy routes removed.
5. **L4 pages** become same-origin frames of Frappe's own `/app/<page>`.
6. **Realtime**: socket.io on the same host (no `NEXT_PUBLIC_SOCKETIO_URL`).
7. **Rollout**: keep classic Desk at `/app` with a "Use classic Desk" link; a `Crema Settings` single DocType for
   feature flags.

Prep now (while repos stay separate): keep backend calls behind `deskCall` / `frappeServerFetch`, no Node-only
APIs in client components, BFF routes stay thin.
