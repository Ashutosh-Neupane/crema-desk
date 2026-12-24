import { test } from "node:test";
import assert from "node:assert/strict";
import { loginTarget } from "./loginRedirect.ts";

const host = "erp.example.com";
const t = (q: string) => loginTarget(new URLSearchParams(q), host);

test("no redirect goes to the desk", () => {
  assert.deepEqual(t(""), { path: "/desk", crema: true });
});

test("Crema's own guard redirect is a Crema screen", () => {
  assert.deepEqual(t("redirect=/desk/sales-order/SO-1"), { path: "/desk/sales-order/SO-1", crema: true });
});

test("Frappe's OAuth authorize URL on this host is a full page load", () => {
  const to = "http://erp.example.com/api/method/frappe.integrations.oauth2.authorize?client_id=x&redirect_uri=https%3A%2F%2Fclaude.ai%2Fapi%2Fmcp%2Fauth_callback";
  assert.deepEqual(t(`redirect-to=${encodeURIComponent(to)}`), {
    path: "/api/method/frappe.integrations.oauth2.authorize?client_id=x&redirect_uri=https%3A%2F%2Fclaude.ai%2Fapi%2Fmcp%2Fauth_callback",
    crema: false,
  });
});

test("Frappe's URL without the proxy's port is still this site", () => {
  const to = loginTarget(new URLSearchParams("redirect-to=http%3A%2F%2Ferp.example.com%2Fapi%2Fmethod%2Fx"), "erp.example.com:8088");
  assert.deepEqual(to, { path: "/api/method/x", crema: false });
});

test("other hosts, protocol-relative and odd URLs fall back to the desk", () => {
  for (const bad of ["https://evil.example/desk", "//evil.example/desk", "/\\evil.example", "javascript:alert(1)", "/login?redirect-to=/x"]) {
    assert.deepEqual(t(`redirect-to=${encodeURIComponent(bad)}`), { path: "/desk", crema: true }, bad);
  }
});
