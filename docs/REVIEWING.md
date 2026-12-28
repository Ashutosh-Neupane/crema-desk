# Reviewing and auditing Crema

An outside review is the fastest way to find what we can't see. Pick one area, spend an hour, and file what you find as
a [review report](../../../issues/new?template=review.yml). One finding with steps beats ten vague ones.

## Before you start

- Run Crema against a **test** Frappe v16 site with ERPNext and demo data ([CONTRIBUTING.md](../CONTRIBUTING.md)),
  never a production site. Classic Desk on the same site is your reference: do the same thing in both.
- Read [`GAPS.md`](GAPS.md) first: what is already known missing doesn't need a report.
- Note the Crema commit (`git rev-parse --short HEAD`) and the Frappe / ERPNext versions in your report.

## Areas

### 1. Desk parity (most wanted)
Do your daily work in Crema: a Sales Order from Quotation to Invoice, a Purchase Receipt, a Stock Entry, a report
with filters, a print. Report anything that behaves differently from Desk: a missing button, a field that doesn't
fetch, a script that doesn't run, a total that differs, a validation that doesn't fire.

### 2. Security
Scope and the most important places are in [SECURITY.md](../SECURITY.md). Things to try:
- the proxy: can a crafted path under `/api/frappe/` reach anything but Frappe's `api/method`, `api/resource`, `api/v2`?
- stored HTML: put `<img onerror>`, `<svg><animate>`, `javascript:` links in a field, comment, address or print
  format; does anything run in Crema?
- redirects: `/login?redirect=` and `?redirect-to=` with other hosts, `//host`, backslashes;
- permissions: does a user with few roles see or change anything in Crema that Desk refuses?
- Claude: through MCP, can a draft be submitted, cancelled or deleted?

**Report vulnerabilities privately** ([SECURITY.md](../SECURITY.md)), not in a review issue.

### 3. Accessibility
Keyboard only (Tab, Enter, Esc, arrows in grids and menus), a screen reader (VoiceOver, NVDA), 200 % zoom, dark mode.
Many suites run axe-core already; report what a real user still trips over.

### 4. Performance
Large lists (10,000+ rows), a Sales Invoice with 200 items, a slow network (DevTools "Fast 3G"), a phone. Note what
feels slow and, if you can, the network requests behind it.

### 5. Code
Read a part of `crema-frontend/` you know well (React, Next.js, Frappe's JS) and tell us what is fragile, unclear or
duplicated. Architecture notes are in the README ("How it runs Frappe's JavaScript") and [`PHASE3_PLAN.md`](PHASE3_PLAN.md).

## What a good report has

- what you did (steps), what happened, what Desk does instead;
- a screenshot or the console / network error;
- versions and the commit.

Thank you: reviewers are credited in the release notes.
