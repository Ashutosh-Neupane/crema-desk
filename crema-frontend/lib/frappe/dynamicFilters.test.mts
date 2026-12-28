// Dashboard Chart / Number Card dynamic filters Crema interprets: node --test lib/frappe/dynamicFilters.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyDynamicFilters, resolveDynamicValue } from "./dynamicFilters.ts";

const ctx = { defaults: { company: "Acme" }, today: "2026-12-28" };

test("month and year of today (HRMS Attendance Count), with or without a trailing semicolon", () => {
  assert.equal(resolveDynamicValue("frappe.datetime.str_to_obj(frappe.datetime.get_today()).getMonth() + 1", ctx), 12);
  assert.equal(resolveDynamicValue("frappe.datetime.str_to_obj(frappe.datetime.get_today()).getFullYear();", ctx), 2026);
  assert.equal(resolveDynamicValue("frappe.datetime.str_to_obj(frappe.datetime.nowdate()).getDate()", ctx), 28);
});

test("dict filters merge the resolved values", () => {
  const dyn = JSON.stringify({ month: "frappe.datetime.str_to_obj(frappe.datetime.get_today()).getMonth() + 1", company: 'frappe.defaults.get_user_default("Company")', x: "unknown()" });
  assert.deepEqual(applyDynamicFilters({ filter_based_on: "Month" }, dyn, ctx), { filter_based_on: "Month", month: 12, company: "Acme" });
});
