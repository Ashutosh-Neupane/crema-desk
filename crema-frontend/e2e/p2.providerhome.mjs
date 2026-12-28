// Home supplied by an installed app (frappe.boot.home_api; components/home/provider): greeting and what waits today,
// the work queue (approvals with a confirm before acting, waiting-work counts that open the filtered list), Recent and
// the user's workspaces. Skips (passes) when the site's apps supply no home.
//   BASE=http://localhost:3001 NEW_LAYOUT=0|1 OUT=/tmp/shots node e2e/p2.providerhome.mjs (both layouts use it)
import { start, BASE } from "./lib.mjs";

const t = await start();
const { page, check, step, shot } = t;
await page.setViewportSize({ width: 1440, height: 1000 });

const api = await page.evaluate(async () => (await (await fetch("/api/desk/context")).json()).boot?.home_api ?? null).catch(() => null);
step("site supplies a home");
if (!api) {
  check(true, "no home_api on this site: built-in home (nothing to test)");
  await t.finish();
  process.exit(0);
}

step("/desk: greeting and the work queue");
await page.goto(`${BASE}/desk`, { waitUntil: "domcontentloaded" });
await page.getByRole("region", { name: "Needs your attention" }).waitFor({ timeout: 60000 });
check(/Good (morning|afternoon|evening)/.test(await page.locator("main h1").first().innerText()), "greeting shown");
check((await page.getByRole("region", { name: "At a glance" }).count()) === 0, "no KPI cards on home: they live on the workspaces");

step("workspaces beside the queue");
const spaces = page.getByRole("region", { name: "Workspaces" });
if (await spaces.isVisible().catch(() => false)) {
  const links = spaces.getByRole("link");
  check((await links.count()) <= 5, `at most 5 workspaces before More (${await links.count()})`);
  const more = spaces.getByRole("button", { name: /more$/ });
  if (await more.isVisible().catch(() => false)) {
    const before = await links.count();
    await more.click();
    check((await links.count()) > before, "More shows the rest");
  }
  const href = await links.first().getAttribute("href");
  check(!!href?.startsWith("/desk/"), `a workspace link (${href})`);
} else check(true, "no workspaces for this user");
await shot("p2_providerhome", false);

step("approvals ask before acting");
const approvals = page.getByRole("region", { name: "Waiting for your approval" });
if (await approvals.isVisible().catch(() => false)) {
  const first = approvals.getByRole("listitem").first();
  const action = first.getByRole("button").first();
  const label = (await action.innerText()).trim();
  await action.click();
  const confirm = first.getByRole("group", { name: "Confirm" });
  await confirm.waitFor({ timeout: 5000 });
  check((await confirm.innerText()).includes(label), `confirm names the action (${label})`);
  if (/reject|decline|deny/i.test(label)) check(await confirm.getByRole("textbox", { name: /Reason/ }).evaluate((el) => el === document.activeElement), "a reject asks for an optional reason first");
  else check(await confirm.getByRole("button", { name: /^Yes, / }).evaluate((el) => el === document.activeElement), "the confirm takes focus");
  await confirm.getByRole("button", { name: "Not now" }).click();
  check(!(await confirm.isVisible().catch(() => false)), "Not now leaves the document alone");
  check(await action.evaluate((el) => el === document.activeElement), "focus goes back to the action");
  // a reject offers an optional reason, posted as a comment; dismissed here, so nothing changes
  const reject = approvals.getByRole("button", { name: /reject|decline|deny/i }).first();
  if (await reject.isVisible().catch(() => false)) {
    await reject.click();
    const box = approvals.getByRole("group", { name: "Confirm" }).getByRole("textbox", { name: /Reason/ });
    check(await box.isVisible(), "Reject shows an optional reason box");
    await approvals.getByRole("group", { name: "Confirm" }).getByRole("button", { name: "Not now" }).click();
  } else check(true, "no reject action waiting");
} else check(true, "no approvals waiting");

step("a waiting-work count opens the filtered list");
const cues = page.getByRole("region", { name: "In your modules" });
if (await cues.isVisible().catch(() => false)) {
  const link = cues.getByRole("link").first();
  const href = await link.getAttribute("href");
  await link.click();
  await page.waitForURL((u) => u.pathname !== "/desk", { timeout: 30000 });
  check(page.url().includes("filters="), `opens the list with its filters (${href?.slice(0, 60)}…)`);
} else check(true, "no waiting work");

await t.finish();
