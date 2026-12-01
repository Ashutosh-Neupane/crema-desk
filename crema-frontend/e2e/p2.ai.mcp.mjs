// Claude over MCP with the Crema Frappe app (docs/PHASE2_DESIGN.md § 5.14, PR C1): a token of the "Claude" OAuth
// client creates a draft (noted "Created via Claude" on its timeline, logged in AI activity) and is refused a delete
// (drafts only); Crema's tools (PR C2) are found with search_methods and turn typed lines into a draft Purchase Order.
// MCP is called on the bench directly, as Claude would; everything else goes through Crema.
// Skips (passes) when the crema app isn't installed or the bench isn't reachable.
//   BASE=http://localhost:3001 FRAPPE_BACKEND_URL=http://localhost:8050 FRAPPE_SITE_NAME=<site> node e2e/p2.ai.mcp.mjs
import crypto from "node:crypto";
import { start } from "./lib.mjs";

const BACKEND = process.env.FRAPPE_BACKEND_URL;
const SITE = process.env.FRAPPE_SITE_NAME;
const t = await start();
const { check, step, api } = t;
const post = async (method, data) => (await api(`api/method/${method}`, { data })).message;

const skip = async (why) => {
  check(true, `skipped: ${why}`);
  await t.finish();
  process.exit(0);
};
if (!BACKEND || !SITE) await skip("set FRAPPE_BACKEND_URL and FRAPPE_SITE_NAME to call the bench's MCP endpoint");
const status = await api("api/method/crema.ai.connect.status");
if (!status?.message?.checks) await skip("the crema app is not installed on this site");

let rpcId = 0;
const mcp = async (token, name, args) => {
  const r = await fetch(`${BACKEND}/api/v2/mcp`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Accept: "application/json", "X-Frappe-Site-Name": SITE },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++rpcId, method: "tools/call", params: { name, arguments: args } }),
  });
  return { status: r.status, body: await r.json().catch(() => null) };
};
const lastLog = async (tool) => (await api(`api/resource/Crema AI Log?fields=${encodeURIComponent('["name","tool","result","via_claude","reference_doctype","reference_name","message"]')}&filters=${encodeURIComponent(JSON.stringify([["tool", "=", tool]]))}&order_by=creation%20desc&limit_page_length=1`)).data?.[0];

let todo = null;
let tokenName = null;
const created = [];
try {
  step("site ready for Claude: MCP on, Claude client created");
  if (!status.message.checks.find((c) => c.key === "mcp_enabled")?.ok) await post("crema.ai.connect.fix", { check: "mcp_enabled" });
  const client = await post("crema.ai.connect.create_claude_client", { roles: ["System Manager"] });
  check(!!client?.client_id && !!client?.client_secret, "Claude client id and secret returned");
  const after = (await api("api/method/crema.ai.connect.status")).message;
  const ok = Object.fromEntries(after.checks.map((c) => [c.key, c.ok]));
  check(ok.mcp_enabled && ok.claude_client && ok.dcr_off && ok.drafts_only, `checks: MCP ${ok.mcp_enabled}, client ${ok.claude_client}, DCR off ${ok.dcr_off}, drafts only ${ok.drafts_only}`);

  step("a signed-in Claude token (as after the OAuth flow)");
  const accessToken = crypto.randomBytes(16).toString("hex");
  // a day ahead: the site's time zone may be ahead of UTC, and the token must not start out expired
  const expires = new Date(Date.now() + 86400e3).toISOString().slice(0, 19).replace("T", " ");
  const tok = await api("api/resource/OAuth Bearer Token", { data: { client: after.client.name, user: "Administrator", scopes: "all openid", access_token: accessToken, expires_in: 3600, expiration_time: expires, status: "Active" } });
  tokenName = tok.data?.name;
  check(!!tokenName, "token stored");

  step("Claude creates a draft");
  const res = await mcp(accessToken, "create_document", { doctype: "ToDo", data: { description: `Created by the Crema MCP suite ${Date.now()}` } });
  const result = res.body?.result;
  todo = result?.structuredContent?.name ?? JSON.parse(result?.content?.[0]?.text ?? "{}").name;
  check(res.status === 200 && !result?.isError && !!todo, `create_document → ${todo} (HTTP ${res.status})`);
  if (todo) created.push(todo);
  const notes = (await api(`api/resource/Comment?fields=${encodeURIComponent('["content"]')}&filters=${encodeURIComponent(JSON.stringify([["reference_doctype", "=", "ToDo"], ["reference_name", "=", todo ?? ""]]))}`)).data ?? [];
  check(notes.some((n) => /Created via Claude/.test(n.content)), "timeline says Created via Claude");
  const log = await lastLog("create_document");
  check(log?.result === "Success" && log?.via_claude === 1 && log?.reference_name === todo, `AI activity: create_document ${log?.result}, via Claude ${log?.via_claude}, ${log?.reference_name}`);

  step("Claude may not delete (drafts only)");
  const del = await mcp(accessToken, "delete_document", { doctype: "ToDo", name: todo });
  const text = del.body?.result?.content?.map((c) => c.text).join(" ") ?? JSON.stringify(del.body);
  check(del.body?.result?.isError === true && /is done in Crema/.test(text) && text.includes(`/desk/todo/${todo}`), `refused with a Crema link (${text.slice(0, 120)})`);
  check(!!(await api(`api/resource/ToDo/${todo}`)).data, "the ToDo is still there");
  const refused = await lastLog("delete_document");
  check(refused?.result === "Refused", `AI activity: delete_document ${refused?.result}`);

  // ── C2: Crema's tools (crema.ai.tools.*), the typed-lines / photo-to-PO flow ──────────────────────────────────
  step("Claude finds Crema's tools with search_methods");
  const found = await mcp(accessToken, "search_methods", { query: "crema tools match lines" });
  const foundText = JSON.stringify(found.body?.result ?? {});
  check(foundText.includes("crema.ai.tools.match_lines"), "search_methods lists crema.ai.tools.match_lines");

  const callTool = async (method, args) => {
    const r = await mcp(accessToken, "call_method", { method, args });
    const res = r.body?.result;
    const sc = res?.structuredContent;
    let value = sc?.result ?? sc;
    if (value === undefined) value = JSON.parse(res?.content?.[0]?.text ?? "null");
    return { error: res?.isError ? res.content?.map((c) => c.text).join(" ") : null, value };
  };
  const supplier = (await api(`api/resource/Supplier?fields=${encodeURIComponent('["name","supplier_name"]')}&filters=${encodeURIComponent('[["disabled","=",0]]')}&limit_page_length=1`)).data?.[0];
  const buyable = (await api(`api/resource/Item?fields=${encodeURIComponent('["name","item_name"]')}&filters=${encodeURIComponent('[["disabled","=",0],["is_purchase_item","=",1],["is_stock_item","=",1]]')}&order_by=name%20asc&limit_page_length=2`)).data ?? [];
  if (!supplier || buyable.length < 2) check(true, "skipped tools flow: no supplier or purchase items on this site");
  else {
    step("match the supplier and the lines (as read from a photo or typed)");
    const party = await callTool("crema.ai.tools.match_party", { text: supplier.supplier_name, party_type: "Supplier" });
    check(!party.error && party.value?.party === supplier.name, `match_party → ${party.value?.party ?? party.error}`);
    const lines = [`2 x ${buyable[0].name}`, `${buyable[1].name} x 5`];
    const matched = await callTool("crema.ai.tools.match_lines", { lines, supplier: supplier.name });
    const mrows = matched.value?.rows ?? [];
    check(!matched.error && mrows.length === 2 && mrows.every((r) => r.status === "matched"), `match_lines: ${mrows.map((r) => `${r.item_code}×${r.qty}`).join(", ") || matched.error}`);

    step("prices and stock, then a draft Purchase Order");
    const items = mrows.map((r) => ({ item_code: r.item_code, qty: r.qty }));
    const prices = await callTool("crema.ai.tools.price_and_stock", { items, supplier: supplier.name });
    check(!prices.error && (prices.value?.rows ?? []).every((r) => typeof r.projected_qty === "number"), "price_and_stock returns rates and projected stock");
    const draft = await callTool("crema.ai.tools.draft_purchase_order", { supplier: supplier.name, items });
    const po = draft.value?.name;
    check(!draft.error && !!po && /\/desk\/purchase-order\//.test(draft.value?.crema_url ?? ""), `draft_purchase_order → ${po ?? draft.error}`);
    if (po) {
      const doc = (await api(`api/resource/Purchase Order/${encodeURIComponent(po)}`)).data;
      check(doc?.docstatus === 0 && doc.items?.length === 2, "the Purchase Order is a draft with both lines");
      await api(`api/method/frappe.client.delete`, { data: { doctype: "Purchase Order", name: po } }).catch(() => {});
    }
    const toolLog = (await api(`api/resource/Crema AI Log?fields=${encodeURIComponent('["result","method"]')}&filters=${encodeURIComponent(JSON.stringify([["method", "=", "crema.ai.tools.draft_purchase_order"]]))}&order_by=creation%20desc&limit_page_length=1`)).data?.[0];
    check(toolLog?.result === "Success", `AI activity logs the tool call (${toolLog?.result})`);

    step("what should I buy");
    const reorder = await callTool("crema.ai.tools.reorder_suggestions", {});
    check(!reorder.error && Array.isArray(reorder.value?.rows) && typeof reorder.value?.total === "number", `reorder_suggestions: ${reorder.value?.total} items to buy`);
  }
} finally {
  for (const name of created) await api(`api/method/frappe.client.delete`, { data: { doctype: "ToDo", name } }).catch(() => {});
  if (tokenName) await api(`api/method/frappe.client.delete`, { data: { doctype: "OAuth Bearer Token", name: tokenName } }).catch(() => {});
  await t.finish();
}
