// Crema and Frappe on one server behind nginx (deploy/nginx/crema.conf, docs/DEPLOY.md). Needs that setup:
//   BASE=http://<site>:<nginx port>, a build with NEXT_PUBLIC_FRAPPE_SAME_ORIGIN=1, the crema app on the site.
// Checks: Frappe's own URLs reach Frappe; a Frappe sign-in redirect (Claude's OAuth authorize step) comes back to
// Frappe after Crema's login; a Desk page opens at the top level (no frame) and hands a List back to Crema.
import { BASE, start } from "./lib.mjs";

const t = await start();
const { page, check, step } = t;

step("Frappe's URLs go to Frappe, the rest to Crema");
for (const [path, want] of [
  ["/api/method/frappe.auth.get_logged_user", /Administrator/],
  ["/.well-known/oauth-authorization-server", /authorization_endpoint/],
  ["/assets/crema/js/crema_desk.js", /crema_hosted/],
]) {
  const r = await page.request.get(`${BASE}${path}`);
  check(r.ok() && want.test(await r.text()), `${path} is served by Frappe`);
}
const desk = await page.request.get(`${BASE}/desk/sales-order`);
check(desk.ok() && (await desk.text()).includes("/_next/static"), "/desk/sales-order is served by Crema");

step("Claude's OAuth authorize step: Frappe asks for a sign-in, Crema signs in, Frappe continues");
{
  const guest = await t.browser.newContext();
  const g = await guest.newPage();
  const authorize = "/api/method/frappe.integrations.oauth2.authorize?client_id=crema-e2e&response_type=code&scope=all&redirect_uri=https%3A%2F%2Fclaude.ai%2Fapi%2Fmcp%2Fauth_callback";
  await g.goto(`${BASE}${authorize}`);
  check(/\/login\?redirect-to=/.test(g.url()), `Frappe sends a guest to Crema's login (${g.url().replace(BASE, "").slice(0, 60)}…)`);
  check(await g.locator("input[type=password]").isVisible(), "the login is Crema's page");
  await g.fill("input:not([type=password])", process.env.CREMA_USER ?? "Administrator");
  await g.fill("input[type=password]", process.env.CREMA_PASS ?? "admin");
  await Promise.all([g.waitForURL(/\/api\/method\/frappe\.integrations\.oauth2\.authorize/, { timeout: 60000 }), g.click("button[type=submit]")]);
  check(new URL(g.url()).searchParams.get("client_id") === "crema-e2e", "after signing in, the browser is back at Frappe's authorize URL with its query");
  await guest.close();
}

step("A Desk page Crema doesn't draw opens in Frappe, at the top level");
await page.goto(`${BASE}/desk/point-of-sale`);
await page.waitForFunction(() => window.crema_hosted === true && window.frappe?.get_route, null, { timeout: 60000 });
check((await page.locator("iframe").count()) === 0, "no iframe");
// Desk may add the workspace it belongs to: /desk/selling/point-of-sale
check(/^\/desk\/(.+\/)?point-of-sale$/.test(new URL(page.url()).pathname), `the address is Desk's (${new URL(page.url()).pathname})`);
check((await page.evaluate(() => window.frappe.get_route()[0])) === "point-of-sale", "Desk's router shows the page");

step("Going to a list from Desk loads Crema's list");
// the reload into Crema ends this page's script context, so the evaluate may not return
await Promise.all([page.waitForURL(/\/sales-order$/, { timeout: 60000 }), page.evaluate(() => window.frappe.set_route("List", "Sales Order")).catch(() => {})]);
await page.waitForFunction(() => !window.crema_hosted && document.querySelector("script[src*='/_next/static']"), null, { timeout: 60000 });
check(/^\/desk\/(.+\/)?sales-order$/.test(new URL(page.url()).pathname), `Crema at ${new URL(page.url()).pathname}`);
await page.getByRole("table").first().waitFor({ timeout: 30000 }).catch(() => {});
check((await page.getByRole("table").count()) > 0, "Crema's list view renders");

step("Back returns to the Desk page");
await page.goBack();
const back = await page
  .waitForFunction(() => window.crema_hosted === true && window.frappe?.get_route?.()?.[0] === "point-of-sale", null, { timeout: 60000 })
  .then(() => true, () => false);
check(back, `Desk page again (${new URL(page.url()).pathname})`);

await t.finish();
