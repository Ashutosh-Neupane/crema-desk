// depends_on expressions: node --test lib/crema-form/dependsOn.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { evalDependsOn } from "./dependsOn.ts";

test("a bare fieldname is that field's value; with eval: it is a JS expression (layout.js)", () => {
  assert.equal(evalDependsOn("date", { date: "2026-01-01" }), true);
  assert.equal(evalDependsOn("date", {}), false);
  // HRMS Employee Attendance Tool: collapsible_depends_on "eval:true" keeps its Get Employees section open
  assert.equal(evalDependsOn("eval:true", {}), true);
  assert.equal(evalDependsOn("eval:false", { false: 1 }), false);
  assert.equal(evalDependsOn("eval:doc.status == 'Open'", { status: "Open" }), true);
});
