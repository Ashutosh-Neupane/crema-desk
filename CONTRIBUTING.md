# Contributing to Crema

Thanks for looking. Crema is a modern desk for Frappe and ERPNext v16: a Next.js app that reads DocType metadata and
runs the site's own form, list and report scripts. Two repositories:

- **crema-desk** (this one): the desk, in `crema-frontend/`.
- **[crema](https://github.com/Ashutosh-Neupane/crema)**: the companion Frappe app (learning home, Connect Claude,
  tools for Claude, the `/desk` → Crema glue). Issues for both go here.

## Ways to help

| You have | Do this |
|---|---|
| 10 minutes | Try a screen you use in Desk, in Crema, and [report what differs](../../issues/new?template=bug.yml) |
| An hour | [Review or audit](docs/REVIEWING.md) one area (security, Desk parity, accessibility, performance) and file a review report |
| A weekend | Pick an issue labelled `good first issue` or `help wanted`, or a step in [`docs/ROADMAP.md`](docs/ROADMAP.md) |

## Set up

Requirements: Node.js 24 (22.12 or newer works), a Frappe v16 site (ERPNext optional) you can test against, never a production site.

```bash
cd crema-frontend
cp .env.example .env.local   # FRAPPE_BACKEND_URL, NEXT_PUBLIC_FRAPPE_BASE_URL, FRAPPE_SITE_NAME
npm install
npm run dev
```

## How changes are made

- **Port Desk, don't guess.** When Crema does what Desk does, read Desk's source (`frappe/public/js/frappe` in the
  bench, or github.com/frappe/frappe) and name the file in a comment.
- **Any site, no hard-coding.** Nothing may depend on one app, DocType or site; Crema must work on any v16 site.
- **One logical change per commit**, [Conventional Commits](https://www.conventionalcommits.org/) (`fix(list): …`,
  `feat(form): …`).
- **A test with each change.** An e2e suite in `crema-frontend/e2e/` (a real browser against a real site, results
  checked through the API) or a unit test (`*.test.mts`, `npm run test:unit`).
- **Before opening a pull request**, from `crema-frontend/`:
  ```bash
  npx tsc --noEmit && npm run lint && npm run test:unit && npm run build
  npx -y react-doctor@latest . --no-supply-chain   # no issues
  ```
  and run the e2e suites for what you touched (`BASE=http://localhost:3000 node e2e/<suite>.mjs`).
- **No private data**: no client names, site URLs, real records or credentials in code, docs, screenshots or commits.

`main` is protected: every change goes through a pull request, and CI (type-check, lint, build) must pass.

## Licence

Contributions are under the repository's licence (see `LICENSE` and `THIRD_PARTY_NOTICES.md`); the Frappe app is MIT.
