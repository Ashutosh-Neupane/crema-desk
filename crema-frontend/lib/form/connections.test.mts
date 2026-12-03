// Connections tab counts (lib/form/connections.ts): node --test lib/form/connections.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { linkedCounts } from "./connections.ts";

test("external links add up per DocType and keep the field that found some", () => {
  const c = linkedCounts({
    external_links_found: [
      { doctype: "Sales Invoice", fieldname: "sales_order", count: 2, open_count: 1 },
      { doctype: "Delivery Note", fieldname: "against_sales_order", count: 0 },
      { doctype: "Delivery Note", fieldname: "so_detail", count: 3 },
    ],
    internal_links_found: [],
  });
  assert.deepEqual(c["Sales Invoice"], { count: 2, open: 1, fieldname: "sales_order" });
  assert.deepEqual(c["Delivery Note"], { count: 3, open: 0, fieldname: "so_detail" });
});

test("internal links carry the names this document holds", () => {
  const c = linkedCounts({ internal_links_found: [{ doctype: "Quotation", names: ["QTN-1", "QTN-2"], count: 2 }] });
  assert.deepEqual(c.Quotation, { count: 2, open: 0, names: ["QTN-1", "QTN-2"] });
});

test("nothing found, or the old/empty shape, gives no counts", () => {
  assert.deepEqual(linkedCounts(undefined), {});
  assert.deepEqual(linkedCounts([]), {});
});
