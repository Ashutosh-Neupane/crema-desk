import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveDeskPath } from "./deskRoute.ts";

const reg = { doctypes: ["Sales Order", "Item"], workspaces: ["Selling", "Stock"], shells: ["Selling", "Stock"], pages: ["point-of-sale"] };

test("a shell in front of a doctype or a Page comes off, like Desk's take_shell_from", () => {
  assert.equal(resolveDeskPath("/desk/stock/item", reg), "/desk/doctype/Item");
  assert.equal(resolveDeskPath("/desk/selling/point-of-sale", reg), "/desk/page/point-of-sale");
});

test("a shell alone, or before a word Desk doesn't know, is the workspace", () => {
  assert.equal(resolveDeskPath("/desk/selling", reg), "/desk/workspace/Selling");
  assert.equal(resolveDeskPath("/desk/point-of-sale", reg), "/desk/page/point-of-sale");
});
