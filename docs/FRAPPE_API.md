# How much of Frappe Desk's API Crema runs

Crema doesn't rebuild ERPNext screen by screen. It runs the JavaScript the apps already ship: the form scripts of
ERPNext, HRMS and Frappe call Desk's client API (`frappe.*`, `frm.*`), and Crema provides that API on top of React.
This page measures how much of it, from the code and a live site, not from a feature list.

## The number

Measured on 2026-12-28 against Frappe 16 + ERPNext 16 + HRMS, on the same Sales Order in classic Desk and in Crema
([`e2e/apicoverage.mjs`](../crema-frontend/e2e/apicoverage.mjs)):

| | |
|---|---|
| Form scripts read (ERPNext, HRMS, Frappe doctype JS) | 608 files |
| Calls they make to Desk's client API | 8,733 |
| Distinct Desk APIs those calls use | 300 |
| **Implemented in Crema** | **155 APIs, covering 8,189 calls: 93.8 %** |
| The rest | resolve to a safe no-op, so a script keeps running instead of crashing the form |

The 52 % of distinct APIs covers 93.8 % of the calls because use is uneven: `frm.trigger`, `frm.set_value`,
`frappe.ui.form.on`, `frm.set_query`, `frm.add_custom_button` and `frappe.call` alone are about 4,000 of the 8,733.
The most-called APIs still missing are small helpers (`frappe.ui.toast`, `frappe.run_serially`,
`frappe.utils.get_form_link`, `frm.set_read_only`, `frm.scroll_to_field`, `frappe.dom.freeze`); the script prints
the current list.

What the number means: a call an app makes runs in Crema with Desk's meaning (same events, same order, same server
call). What it doesn't mean: that every screen is finished; [`GAPS.md`](GAPS.md) lists what isn't.

## What is implemented

| Area | Desk API in Crema |
|---|---|
| Form events | `frappe.ui.form.on` with Desk's event order: `setup`, `onload`, `refresh`, `validate`, `before_save`, `after_save`, `on_submit`, field and child-table events (`<table>_add`, `_remove`, `_move`), `frm.trigger`, `frm.script_manager`, `frm.cscript` and ERPNext's controller classes (`extend_cscript`) |
| Form API | `frm.set_value`, `set_query`, `set_df_property`, `toggle_display`, `toggle_reqd`, `toggle_enable`, `add_custom_button` and groups, `call` (`run_doc_method`), `save`, `savesubmit`, `reload_doc`, `add_child`, `clear_table`, `refresh_field`, `get_field`, `fields_dict.<field>.grid`, `set_intro`, `dashboard`, `is_new`, `is_dirty`, `make_new` |
| Model | `frappe.model.set_value`, `get_value`, `get_doc`, `add_child`, `round_floats_in`, `open_mapped_doc`, `with_doctype`, `frappe.meta.get_docfield` and `get_field_precision` |
| Server | `frappe.call` / `xcall` with Desk's semantics (messages shown, `after_ajax`, `freeze`), `frappe.db.get_value`, `get_list`, `get_doc`, `count`, `exists`, `set_value`, `insert` |
| UI | `frappe.ui.Dialog` with Desk's field types (including tables), `frappe.prompt`, `confirm`, `msgprint`, `show_alert`, `throw`, `frappe.ui.form.MultiSelectDialog`, ERPNext's serial and batch selector |
| Utilities | `frappe.datetime.*` (24 functions), `flt`, `cint`, `cstr`, `format`, `format_currency`, `__` (translations), `frappe.defaults`, `frappe.user`, `frappe.perm`, `frappe.set_route`, `frappe.route_options`, `frappe.provide`, `frappe.require` |
| Lists | `frappe.listview_settings[doctype]`: `onload`, `refresh`, `get_indicator`, `formatters`, `button`, `add_fields`, `filters`, `page.add_inner_button`, `page.fields_dict` |
| Reports | `frappe.query_reports[name]`: filters with `on_change` and `get_query`, `formatter`, `get_datatable_options`, `onload`, chart data |

## On the server

Crema calls 103 of Frappe's and ERPNext's own whitelisted methods (`frappe.desk.form.save.savedocs`,
`frappe.desk.form.load.getdoc`, `frappe.desk.reportview.get`, `frappe.model.workflow.apply_workflow`,
`frappe.desk.query_report.run`, `frappe.model.mapper.make_mapped_doc`, …) and no endpoint of its own for any of
them: saving, submitting, permissions, workflows, naming and validation are exactly Frappe's. The companion
[crema](https://github.com/Ashutosh-Neupane/crema) app adds only what Desk has no API for (the learning home, Connect
Claude, tools for Claude).

## Reproduce it

```bash
cd crema-frontend
BASE=http://localhost:3000 DESK=http://<site>:8000 node e2e/apicoverage.mjs
```

The usage file (`e2e/data-desk-api-usage.json`) is regenerated from a bench with the command at the top of the
script; run it again after upgrading ERPNext or adding apps.
