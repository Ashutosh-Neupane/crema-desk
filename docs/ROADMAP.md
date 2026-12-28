# Crema roadmap: finishing phase 2, then phase 3

The order of the remaining work. Each step is one pull request, with an e2e suite (or an extended one) and React
Doctor clean. Desk behaviour is ported from Frappe's source (`frappe/public/js/frappe`), not guessed. Background:
[`GAPS.md`](GAPS.md) for what is missing, [`PHASE2_DESIGN.md`](PHASE2_DESIGN.md) for the design, and
[`PHASE3_PLAN.md`](PHASE3_PLAN.md) for Crema as the Frappe app.

The order follows what costs users most: first anything that changes or loses data without saying so, then screens
that fail, then missing Desk features, then improvements on Desk.

## Phase 2 finish

| # | Pull request | What it fixes or adds | Status |
|---|---|---|---|
| F1 | **Builders don't lose work** | Server messages from `frm.call` and `frappe.call` are shown, so Customize Form's refusals appear. Two new tabs get distinct field names; duplicating a field twice gives two distinct names. Undo in the print builder clears the selection, so Delete can't remove another field. Standard print formats are read only. | done (#86) |
| F2 | **Screens that fail** | Script-set Select options show as choices, not one string (Dashboard Chart, Calendar View, Web Form). `frm.layout.message` for the Workflow form. A 403 shows "Not permitted" instead of the login page. `/desk/dashboard-settings` (500) and `/desk/module-onboarding`. | next |
| F3 | **Workflow builder** | Save sends `workflow_name`. Loading a workflow reads it, not a template, with the filter encoded once. `/desk/workflow-builder/<name>` opens. The BFF passes the server's error through. | |
| F4 | **Print and reports** | The print view uses the document's letter head and language. Report charts get array rows from `get_chart_data`. Fonts load in the builder preview. | |
| F5 | **DocType builder, the rest** | Undo and Esc. The first untitled section and the implicit Details tab can be selected. Deleting a section or tab asks first. Checks run before save. The remaining field properties, permlevel first, then precision and link filters. `/desk/doctype/<name>/builder`. Phone layout. | |
| F6 | **Workspace edit mode** | Add, move and remove cards, shortcuts and charts in a workspace, saved the way Desk saves them. | |
| F7 | **Forms and lists at scale** | Mobile tabs and action bar. A summary card on submitted transactions. Virtualised rows for large lists and grids. Pasting rows from a spreadsheet into a grid. | |
| F8 | **Frappe v17** | A separate v17 (develop) bench. Run the suites against it, fix what v17 changes, and add v17 to `lib/frappe/version.ts`. Needs the v17 image downloaded first. | waiting for a go-ahead |

## Phase 3

As in [`PHASE3_PLAN.md`](PHASE3_PLAN.md), in its PR order 3.1 to 3.8: Crema served by the `crema` Frappe app at
`/desk`, classic Desk one click away, then per-role layouts, actions, rules, settings and theme stored in Crema's own
DocTypes. The one-server nginx setup ([`DEPLOY.md`](DEPLOY.md)) is the step before it: the same URLs, with Node still
serving the pages.
