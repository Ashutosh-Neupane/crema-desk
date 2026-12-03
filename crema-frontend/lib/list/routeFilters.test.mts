// List route filters (components/list/filterModel.ts filtersFromParams, Desk list_view.js
// parse_filters_from_route_options): node --test lib/list/routeFilters.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { filtersFromParams } from "../../components/list/filterModel.ts";

const owner = (f: string) => (f === "sales_order" ? "Sales Invoice Item" : "Sales Invoice");
const parse = (q: string) => filtersFromParams("Sales Invoice", new URLSearchParams(q), owner);

test("a field of a child table filters the child table", () => {
  assert.deepEqual(parse("sales_order=SO-1"), [["Sales Invoice Item", "sales_order", "=", "SO-1"]]);
  assert.deepEqual(parse("customer=C-1"), [["Sales Invoice", "customer", "=", "C-1"]]);
});

test("Child DocType.field keys and JSON values", () => {
  assert.deepEqual(parse("Sales Invoice Item.item_code=X"), [["Sales Invoice Item", "item_code", "=", "X"]]);
  assert.deepEqual(parse(`status=${encodeURIComponent('["in",["Paid","Overdue"]]')}`), [["Sales Invoice", "status", "in", ["Paid", "Overdue"]]]);
  assert.deepEqual(parse("title=[draft]"), [["Sales Invoice", "title", "=", "[draft]"]]);
});

test("_assign matches inside its list; view options are not filters", () => {
  assert.deepEqual(parse("_assign=a%40x.com"), [["Sales Invoice", "_assign", "like", "%a@x.com%"]]);
  assert.deepEqual(parse("view=report&_group_by=customer&q=x&sort=name"), []);
});

test("without a resolver every field is the DocType's own", () => {
  assert.deepEqual(filtersFromParams("Sales Invoice", new URLSearchParams("sales_order=SO-1")), [["Sales Invoice", "sales_order", "=", "SO-1"]]);
});
