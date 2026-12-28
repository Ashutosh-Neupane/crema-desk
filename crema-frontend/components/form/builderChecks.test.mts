import { test } from "node:test";
import assert from "node:assert/strict";
import { checkRows, freshFieldname } from "./builderChecks.ts";

test("a fresh field name skips names in use", () => {
  assert.equal(freshFieldname("New Tab", new Set(["new_tab"])), "new_tab_2");
  assert.equal(freshFieldname("Owner Name copy", new Set(["owner_name_copy", "owner_name_copy_2"])), "owner_name_copy_3");
});

test("two breaks with the same name are a problem; unnamed breaks are not", () => {
  const rows = [
    { name: "a", fieldtype: "Tab Break", fieldname: "new_tab", label: "New Tab" },
    { name: "b", fieldtype: "Tab Break", fieldname: "new_tab", label: "New Tab" },
    { name: "c", fieldtype: "Section Break", fieldname: "" },
    { name: "d", fieldtype: "Section Break", fieldname: "" },
  ];
  const problems = checkRows(rows as never);
  assert.equal(problems.length, 1);
  assert.equal(problems[0].row, "b");
});
