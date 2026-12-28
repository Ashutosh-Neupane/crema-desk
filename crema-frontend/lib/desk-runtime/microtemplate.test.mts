// Desk's microtemplate.js, ported: node --test lib/desk-runtime/microtemplate.test.mts
import { test } from "node:test";
import assert from "node:assert/strict";
import { makeMicrotemplate } from "./microtemplate.ts";

// a runtime-like scope: every free name resolves through it, as in createRuntime
const globals: Record<string, unknown> = { __: (s: string) => s, cint: (v: unknown) => parseInt(String(v), 10) || 0, isEmpty: (o: object | undefined) => !o || !Object.keys(o).length };
const scope = new Proxy(globals, {
  has: () => true,
  get: (t, p) => (p === Symbol.unscopables ? undefined : p in t ? t[p as string] : (globalThis as Record<string | symbol, unknown>)[p]),
  set: (t, p, v) => ((t[p as string] = v), true),
});
const tpl = makeMicrotemplate(scope, (m) => {
  throw new Error(m);
});
const squash = (s: string) => s.replace(/\s+/g, " ").trim();

test("jinja-style tags: if / else, {{ }}, {%= %} and a JS loop, with the data's own names", () => {
  tpl.templates.leaves = `{% if not isEmpty(data) %}<ul>{% for(const [k, v] of Object.entries(data)) { %}{% let c = cint(v.left) > 0 ? "green" : "red" %}<li style="color: {{ c }}">{%= k %}: {{ v.left }}</li>{% } %}</ul>{% else %}<p>{{ __("None") }}</p>{% endif %}`;
  assert.equal(squash(tpl.render_template("leaves", { data: { Casual: { left: 3 }, Sick: { left: 0 } } })), `<ul><li style="color: green">Casual: 3</li><li style="color: red">Sick: 0</li></ul>`);
  assert.equal(squash(tpl.render_template("leaves", { data: undefined })), "<p>None</p>");
});

test("for … in, a template given inline, and a missing template", () => {
  assert.equal(squash(tpl.render("{% for row in rows %}[{{ row.n }}]{% endfor %}", { rows: [{ n: 1 }, { n: 2 }] })), "[1][2]");
  assert.equal(squash(tpl.render_template("<b>{{ who }}</b> hi", { who: "Asha" })), "<b>Asha</b> hi");
  assert.throws(() => tpl.render_template("nope"), /not found/);
});
