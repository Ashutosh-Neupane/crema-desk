# Launch post drafts

Drafts for [`MARKETING.md`](MARKETING.md) § 3. Publish only once each claim below is true on the public demo, and
replace the `[…]` placeholders. Rules from § 3 apply: what works today only, answer every comment within a day, one
post per place per month, never ask for stars.

---

## 1. Frappe Forum, "Show and Tell": Introducing Crema

**Title:** Crema: a modern desk for Frappe and ERPNext v16 that runs your existing scripts

Hi everyone,

Over the last months I've been building **Crema**, an open-source desk for Frappe v16 sites: the screens you use in
Desk (forms, lists, reports, workspaces, print, builders), rebuilt in React, on the site you already have.

What makes it different from a custom frontend:

- **Nothing is rebuilt per module.** Crema reads DocType metadata and runs the site's own form, list and report
  JavaScript, so ERPNext's Sales Order, Invoice and Stock Entry scripts, your Client Scripts and Customize Form
  changes keep working. A custom app gets the new UI without frontend work.
- **Same server, same rules.** Every action goes through Frappe's own APIs (savedocs, submit, workflow, permissions).
  No new backend, no data migration, and classic Desk keeps working alongside it.
- **Measured, not claimed.** ERPNext, HRMS and Frappe's form scripts make 8,733 calls to Desk's API; Crema implements
  the APIs behind 93.8 % of them ([how it's measured](https://github.com/Ashutosh-Neupane/crema-desk/blob/main/docs/FRAPPE_API.md)).
- **Checked against Desk.** 100+ browser suites do the same action in Crema and check the result on the server.

Things Desk doesn't have yet: a home that learns what you use, Connections with counts, read-only documents that read
like documents, and Claude connected inside each user's permissions (drafts only, with an activity log).

Status, honestly: daily selling, buying and stock flows work; the list of what doesn't is in
[GAPS.md](https://github.com/Ashutosh-Neupane/crema-desk/blob/main/docs/GAPS.md).

- Demo: […]
- Code: https://github.com/Ashutosh-Neupane/crema-desk (desk) and https://github.com/Ashutosh-Neupane/crema (Frappe app)
- Install on a site: [DEPLOY.md](https://github.com/Ashutosh-Neupane/crema-desk/blob/main/docs/DEPLOY.md)

I'd love reviews: try a screen you know and tell me where it differs from Desk. There is a short
[review guide](https://github.com/Ashutosh-Neupane/crema-desk/blob/main/docs/REVIEWING.md) for anyone who wants to
audit security, accessibility or performance.

Crema isn't affiliated with Frappe Technologies; it's a community project that works alongside Desk.

[screenshot: Sales Order form] [GIF: open, add items, submit, print]

---

## 2. LinkedIn

ERPNext partners keep telling the same story: the product fits, then the demo loses the client because Desk looks
dated.

I've been building **Crema**, an open-source, modern desk for Frappe and ERPNext. It isn't a rewrite of any module:
it reads the site's metadata and runs the site's own scripts, so every app and customisation keeps working, on the
same server, with classic Desk still there.

What's in it today: forms, lists, reports, workspaces, print and builders; a home that learns what each person uses;
and Claude connected inside each user's permissions, drafts only.

Looking for ERPNext implementers and Frappe developers to try it and review it. Link in the comments.

#ERPNext #Frappe #OpenSource #React #NextJS

---

## 3. Show HN (only when the demo is solid)

**Title:** Show HN: Crema – a modern frontend for ERPNext that runs its existing jQuery scripts

**Text:**
ERPNext's UI (Frappe Desk) is driven by metadata plus a lot of jQuery-era form scripts, which is why custom frontends
usually rebuild one module at a time. Crema takes the other route: a Next.js / React 19 desk that reads DocType
metadata and runs each app's own form, list and report JavaScript through a compatibility layer (a `frappe.*`
runtime, a lenient jQuery shim, Desk's dialogs and grid APIs), so any Frappe v16 site works without per-app code.

Every feature is verified by doing the same action in Desk and in Crema against a live site and comparing the result
in the database (100+ Playwright suites). It also connects Claude over Frappe's MCP endpoint, inside each user's
permissions and drafts only.

Demo: […] · Code: https://github.com/Ashutosh-Neupane/crema-desk · How it runs Desk's JS: [deep-dive post]

---

## 4. Technical deep dive (dev.to / blog), outline

"Running ERPNext's jQuery form scripts inside React"
1. Why: Desk's behaviour lives in thousands of lines of app JS; rebuilding it per module never ends.
2. The layers: metadata-driven controls; a `frappe.*` runtime; `frm` and `cur_frm` on a React form controller; grids,
   dialogs and `frappe.call` with Desk's semantics.
3. Hard parts: `frappe.ui.form.on` event order, child-table events, scripts that touch the DOM, `after_ajax`.
4. Verifying parity: one action, two UIs, one database check.
5. What's next: Crema served by the Frappe app itself (phase 3).
