// Ranking and stable order for the dynamic home: node --test lib/home/*.test.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { decay, rankDoctypes } from "./rank.ts";
import { orderNow, stabilise, STABLE_MS } from "./stableOrder.ts";

const DAY = 86_400_000;
const now = Date.UTC(2026, 11, 1);
const read = new Set(["Sales Order", "Item", "Customer", "Quotation", "Purchase Order", "ToDo"]);

test("decay halves every 14 days", () => {
  assert.equal(decay(now, now), 1);
  assert.ok(Math.abs(decay(now - 14 * DAY, now) - 0.5) < 1e-9);
  assert.ok(Math.abs(decay(now - 28 * DAY, now) - 0.25) < 1e-9);
});

test("recent use beats older use", () => {
  const ranked = rankDoctypes({
    canRead: read,
    now,
    events: [
      ...Array.from({ length: 20 }, () => ({ doctype: "Item", kind: "opened" as const, at: now - 40 * DAY })),
      ...Array.from({ length: 20 }, () => ({ doctype: "Sales Order", kind: "opened" as const, at: now - DAY })),
    ],
  });
  assert.deepEqual(ranked.map((r) => r.doctype).slice(0, 2), ["Sales Order", "Item"]);
});

test("a new user leans on the role prior", () => {
  const ranked = rankDoctypes({ canRead: read, now, events: [], rolePrior: { Quotation: 0.9, Customer: 0.3 } });
  assert.deepEqual(ranked.map((r) => r.doctype), ["Quotation", "Customer"]);
});

test("server usage counts and ends the cold start", () => {
  const ranked = rankDoctypes({
    canRead: read,
    now,
    events: [],
    server: { usage: { "Purchase Order": 40, Customer: 2 }, events: 60 },
    rolePrior: { Quotation: 1 },
  });
  assert.equal(ranked[0].doctype, "Purchase Order");
  // λ = 1: the prior no longer counts
  assert.equal(ranked.find((r) => r.doctype === "Quotation")?.score, 0);
});

test("only readable work DocTypes are ranked", () => {
  const ranked = rankDoctypes({ canRead: read, now, events: [], server: { usage: { "Salary Slip": 9, ToDo: 9, Item: 1 }, events: 3 } });
  assert.deepEqual(ranked.map((r) => r.doctype), ["Item"]);
});

test("a card moves only by 2 places or more", () => {
  assert.deepEqual(stabilise(["a", "b", "c", "d"], ["b", "a", "c", "d"]), ["a", "b", "c", "d"]);
  assert.deepEqual(stabilise(["a", "b", "c", "d"], ["d", "a", "b", "c"]), ["d", "a", "b", "c"]);
  assert.deepEqual(stabilise(["a", "b", "c"], ["a", "x", "b", "c"]), ["a", "x", "b", "c"]);
  assert.deepEqual(stabilise(["a", "b", "c"], ["c", "a"]), ["a", "c"]);
});

test("the order holds for 10 minutes", () => {
  const first = orderNow(null, ["a", "b", "c", "d"], now);
  const soon = orderNow(first, ["d", "c", "b", "a", "e"], now + 60_000);
  assert.deepEqual(soon.ids, ["a", "b", "c", "d", "e"]);
  assert.equal(soon.at, now);
  const later = orderNow(soon, ["d", "c", "b", "a", "e"], now + STABLE_MS + 1);
  assert.equal(later.ids[0], "d");
  assert.equal(later.at, now + STABLE_MS + 1);
});
