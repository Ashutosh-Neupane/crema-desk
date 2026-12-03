// The proxy reaches only Frappe's APIs on the backend host: node --test lib/frappe/proxyPath.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { backendTarget } from "./proxyPath.ts";

const B = "http://backend:8000";

test("API calls go to the backend, with their query", () => {
  assert.equal(backendTarget(B, "api/method/frappe.client.get", "?doctype=ToDo")?.toString(), "http://backend:8000/api/method/frappe.client.get?doctype=ToDo");
  assert.equal(backendTarget(B, "/api/resource/Sales Order/SO-1")?.pathname, "/api/resource/Sales%20Order/SO-1");
  assert.equal(backendTarget(B, "api/v2/document/ToDo")?.host, "backend:8000");
});

test("anything that isn't an API is refused", () => {
  for (const p of ["desk", "app/todo", "private/files/secret.pdf", "api/method", "api/methodx/y", "", "login"]) assert.equal(backendTarget(B, p), null, p);
});

test("dot segments and other hosts can't step outside", () => {
  for (const p of ["api/method/../../desk", "api/method/%2e%2e/%2e%2e/desk", "//evil.example/api/method/x", "http://evil.example/api/method/x", "api/resource/..%2f..%2fdesk"])
    assert.ok(backendTarget(B, p) === null || backendTarget(B, p)!.host === "backend:8000" && /^\/api\/(method|resource|v2)\//.test(backendTarget(B, p)!.pathname), p);
  assert.equal(backendTarget(B, "api/method/../../desk"), null);
  assert.equal(backendTarget(B, "http://evil.example/api/method/x"), null);
});

test("a backend under a path keeps its prefix", () => {
  assert.equal(backendTarget("http://h/frappe", "api/method/x")?.pathname, "/frappe/api/method/x");
  assert.equal(backendTarget("http://h/frappe", "api/method/../../../other/api/method/x"), null);
});
