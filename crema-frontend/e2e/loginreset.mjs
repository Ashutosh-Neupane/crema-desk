// Sign-in page: plain copy and "Forgot password?" (Frappe user.py reset_password, the same answer for any address).
// Uses an address that doesn't exist, so no email is sent.
//   BASE=http://localhost:3001 OUT=/tmp/shots node e2e/loginreset.mjs
import { chromium } from "@playwright/test";
import fs from "node:fs";
import { BASE, OUT } from "./lib.mjs";

fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
const page = await browser.newPage({ viewport: { width: 1280, height: 820 } });
let failures = 0;
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
const check = (ok, msg) => {
  console.log(`  ${ok ? "PASS" : "FAIL"} ${msg}`);
  if (!ok) failures++;
};
const step = (s) => console.log(`\n• ${s}`);
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });

step("the sign-in page speaks to the people who use it");
await page.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 180000 });
await page.getByRole("heading", { name: "Sign in" }).waitFor({ timeout: 60000 });
const body = (await page.locator("main").textContent()) ?? "";
check(!/DocType/.test(body), "no DocType jargon");
check(await page.getByRole("button", { name: "Forgot password?" }).isVisible(), "\"Forgot password?\" offered");

step("Forgot password? → the reset form, prefilled with the email typed");
const nobody = `crema-reset-${Date.now()}@example.com`;
await page.fill("#login-usr", nobody);
await page.getByRole("button", { name: "Forgot password?" }).click();
await page.getByRole("heading", { name: "Reset your password" }).waitFor({ timeout: 10000 });
check((await page.inputValue("#reset-usr")) === nobody, "email carried over");
await shot("loginreset_form");
const reply = page.waitForResponse((r) => r.url().includes("reset_password"), { timeout: 60000 });
await page.getByRole("button", { name: "Send reset link" }).click();
check((await reply).ok(), "Frappe's reset_password answered 200");
await page.getByRole("status").waitFor({ timeout: 15000 });
check(/If that account exists/.test((await page.getByRole("status").textContent()) ?? ""), "the same answer whether or not the account exists");
await shot("loginreset_sent");

step("Back to sign in");
await page.getByRole("button", { name: "Back to sign in" }).click();
check(await page.getByRole("heading", { name: "Sign in" }).isVisible(), "sign-in form is back");

console.log(`\n${failures ? "FAILED" : "ALL PASSED"} (${failures} failures)`);
errors.forEach((e) => console.log(e));
await browser.close();
process.exit(failures ? 1 : 0);
