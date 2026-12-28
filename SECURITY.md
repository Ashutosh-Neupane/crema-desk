# Security

Crema sits in front of business data, so security reports are welcome and taken seriously.

## Reporting a vulnerability

Please **don't open a public issue**. Use GitHub's private report:
[Report a vulnerability](../../security/advisories/new) (Security tab → Report a vulnerability). Include what an
attacker can do, the steps, and the Crema commit and Frappe version you tested.

You'll get an answer within a week. Fixes are released as soon as they are ready, and you're credited in the advisory
unless you'd rather not be.

## Scope

In scope: this repository (the Next.js desk) and the companion Frappe app
[crema](https://github.com/Ashutosh-Neupane/crema). Areas that matter most:
- the BFF proxy (`lib/frappe/proxy.ts`, `proxyPath.ts`): only Frappe's API may be reached;
- HTML from the server shown in Crema (`sanitizeHtml` in `lib/report/columns.ts`, dialogs, addresses, print);
- sign-in and redirects (`lib/navigation/loginRedirect.ts`), sessions and CSRF;
- Connect Claude, OAuth and the drafts-only guard (crema app, `crema/ai/`);
- the `/desk` redirect and nginx setup (`crema/desk_redirect.py`, `deploy/nginx/crema.conf`).

Out of scope: Frappe and ERPNext themselves (report to Frappe), and attacks that need a System Manager account.

Supported versions: the latest `main`.
