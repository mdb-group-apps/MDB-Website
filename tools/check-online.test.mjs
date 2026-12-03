// MDB-apps#2231: the online part of tools/check.mjs. An unreachable app or a failed call is a visible warning (under
// GitHub Actions also «::warning::» and a line in the job summary), never a pass line; «confirmed» only when both calls
// answered with r.ok and readable results. Runs check.mjs against a local fake app: node --test tools/check-online.test.mjs
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const CHECK = join(dirname(fileURLToPath(import.meta.url)), "check.mjs");
const TOOLS = ["check_vat_id", "check_vat_ids", "validate_vat_format", "vies_status", "find_swiss_company", "check_eori", "find_peppol_participant", "find_lei", "check_business_partner", "check_iban", "get_exchange_rate", "check_payment_details", "calculate_late_interest", "validate_tax_id_format", "check_company_register", "check_registered_bank_account"];
const dirs = [];
const servers = [];
after(() => {
  for (const s of servers) s.close();
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

// a fake app: `list` and `vat` give [status, body] for the two calls
async function app(list, vat) {
  const s = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const [status, body] = req.url === "/api/v1/" ? list() : vat(JSON.parse(raw || "{}"));
      res.writeHead(status, { "content-type": "application/json" });
      res.end(typeof body === "string" ? body : JSON.stringify(body));
    });
  });
  await new Promise((ok) => s.listen(0, "127.0.0.1", ok));
  servers.push(s);
  return `http://127.0.0.1:${s.address().port}`;
}
const okList = () => [200, { tools: TOOLS.map((name) => ({ name })) }];
const okVat = (b) => [200, { results: b.vat_ids.map((input) => ({ input, format_ok: true, checksum_ok: true })) }];

async function run(url, actions = true) {
  const d = mkdtempSync(join(tmpdir(), "check-online-"));
  dirs.push(d);
  const summary = join(d, "summary.md");
  writeFileSync(summary, "");
  const env = { ...process.env, CHECK_APP_URL: url, GITHUB_ACTIONS: actions ? "true" : "", GITHUB_STEP_SUMMARY: actions ? summary : "" };
  const r = await new Promise((ok) => {
    const p = spawn(process.execPath, [CHECK], { env });
    let stdout = "";
    let stderr = "";
    p.stdout.on("data", (c) => (stdout += c));
    p.stderr.on("data", (c) => (stderr += c));
    p.on("close", (status) => ok({ status, stdout, stderr }));
  });
  return { code: r.status, out: r.stdout + r.stderr, summary: readFileSync(summary, "utf8") };
}

test("CO-1 both calls answer: the «confirmed» line, no warning", async () => {
  const r = await run(await app(okList, okVat));
  assert.match(r.out, /check: app has 16 tools; 5 example VAT IDs confirmed by validate_vat_format/, r.out);
  assert.doesNotMatch(r.out, /::warning::/);
  assert.equal(r.summary, "");
  assert.equal(r.code, 0, r.out);
});

test("CO-2 the app cannot be reached: ::warning::, a summary line saying NOT checked, no «confirmed»", async () => {
  const r = await run("http://127.0.0.1:9");
  assert.match(r.out, /::warning::app not reachable/);
  assert.match(r.summary, /App not reached: tool list and example numbers NOT checked/);
  assert.doesNotMatch(r.out, /IDs confirmed by/);
  // warning, not red (#2231, decided by the master session): an outage of the app leaves the check green
  assert.equal(r.code, 0, r.out);
});

test("CO-3 the tool list answers 500: a warning, nothing read as the tool list", async () => {
  const r = await run(await app(() => [500, { error: "x" }], okVat));
  assert.match(r.out, /::warning::.*tool list.*HTTP 500/);
  assert.match(r.summary, /NOT checked/);
  assert.doesNotMatch(r.out, /IDs confirmed by/);
  // warning, not red (#2231, decided by the master session): an outage of the app leaves the check green
  assert.equal(r.code, 0, r.out);
});

test("CO-4 validate_vat_format answers 503 or without results: a warning, never «confirmed»", async () => {
  for (const vat of [() => [503, { error: "busy" }], () => [200, { other: 1 }]]) {
    const r = await run(await app(okList, vat));
    assert.match(r.out, /::warning::validate_vat_format/, r.out);
    assert.match(r.summary, /example numbers NOT checked against the app/);
    assert.doesNotMatch(r.out, /IDs confirmed by/);
    assert.match(r.out, /check: app has 16 tools; example VAT IDs not confirmed by the app/);
    assert.equal(r.code, 0, r.out);
  }
});

test("CO-5 outside GitHub Actions: plain warning lines, no ::warning::", async () => {
  const r = await run("http://127.0.0.1:9", false);
  assert.match(r.out, /^warning: app not reachable/m);
  assert.doesNotMatch(r.out, /::warning::/);
});

test("CO-6 the test address changes only the two calls: a page check that fails still makes the run red", async () => {
  // a fault the fake app cannot hide: CO-1's answers, but a tool the product page does not describe
  const r = await run(await app(() => [200, { tools: [...TOOLS, "new_tool"].map((name) => ({ name })) }], okVat));
  assert.equal(r.code, 1, r.out);
  assert.match(r.out, /FAIL: tool new_tool of the app is neither on the product page/);
});
