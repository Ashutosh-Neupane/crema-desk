// Naming series examples and spelled-out labels: node --test lib/frappe/plainWords.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { plainLabel, seriesExample } from "./plainWords.ts";

const day = new Date(2026, 0, 5);

test("a naming series reads as the first name it gives", () => {
  assert.equal(seriesExample("SAL-ORD-.YYYY.-", day), "SAL-ORD-2026-00001");
  assert.equal(seriesExample("ACC-SINV-.YY.-.MM.-.####", day), "ACC-SINV-26-01-0001");
  assert.equal(seriesExample("TASK-.#####", day), "TASK-00001");
});

test("abbreviations are spelled out", () => {
  assert.equal(plainLabel("Include Default FB Entries"), "Include Default Finance Book Entries");
  assert.equal(plainLabel("FBI"), "FBI");
});
