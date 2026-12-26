// Checks for the MDB Group website, without dependencies: node tools/check.mjs
// Exit code 1 if a check fails. Network checks (tool list and example numbers against the app)
// are skipped with a warning when the app cannot be reached.
//
// Since order 4115, part 3, the bilingual pages are sources in _src/ (not served), and tools/build-lang.mjs writes from
// each an English page at its old address and a German page under de/. Checks 1, 4, 5 and 7 read the sources (and
// 404.html, which keeps both languages); the others read the pages the site serves.
//
//  1. every source has English and German content, the same main menu (Home, Apps, MDB B2B Check) and the legal
//     links in the footer; the pages of an app carry the breadcrumb and the menu of the app
//  2. internal links and anchors point to existing files and ids
//  3. the Content-Security-Policy of each page matches its inline and external scripts and styles;
//     the page with the try-it form may connect to https://b2b.mdb-group.info, no other page may connect anywhere
//  4. every example number on the app pages passes its check digit (rules below), and every number
//     that looks like a VAT ID, Swiss UID, NIP, Finnish Business ID or IBAN is on the list
//  5. the list "What is checked" covers every tool of the app (tool list from the app when online)
//  6. size limits per page
//  7. «Available on» on the product page (W5): the box written by tools/sync-plattformen.mjs is there once per
//     language, holds nothing or one line of https links with known names, and English and German link the same
//  8. shared design (D-C, #161): assets/mdb.css is the copy of MDB-apps design/mdb.css (its header says so), every
//     font it names is in fonts/, and every page that loads assets/site.css loads assets/mdb.css right before it.
//     Whether the copy equals MDB-apps is checked with tools/sync-design.mjs --check (MDB-apps is private).
//  9. structured data and llms.txt (MDB-apps order 4115, part 1): the start page carries one block Organization, the
//     product page of MDB B2B Check one block SoftwareApplication, its page of questions one block FAQPage (part 4),
//     no other page one; llms.txt exists; each says only
//     what the pages say (tools/seo.mjs, tested by tools/seo.test.mjs)
// 10. sitemap (order 4115, part 2): sitemap.xml lists every page but 404.html with the UTC day of the last commit that
//     changed it, in the form tools/sitemap.mjs writes (tested by tools/sitemap.test.mjs); a checkout without history
//     (fetch-depth 1) cannot tell and fails
// 11. one language per page (order 4115, part 3): every page equals what tools/build-lang.mjs writes from its source
//     (tested by tools/build-lang.test.mjs); each built page has <html lang> of its language, no element of the other
//     language, and exactly one h1; 404.html has one h1 too
// 12. the blog (MDB-apps order 4123): _src/blog/index.html is what tools/blog.mjs writes from the articles (none without
//     an article); each built article carries its sources, its picture drawn by us, its date, the note on advice and
//     one block BlogPosting, and the index of its language lists it (tools/blog.mjs, tested by tools/blog.test.mjs)

import { readFileSync, readdirSync, statSync, existsSync, appendFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, dirname, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { pageText, structuredData, checkStructuredData, checkLlms } from "./seo.mjs";
import { expectedSitemap, compareSitemap } from "./sitemap.mjs";
import { compareBuild } from "./build-lang.mjs";
import { checkArticle, compareIndex } from "./blog.mjs";
import { execFileSync } from "node:child_process";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
// CHECK_APP_URL: only for tools/check-online.test.mjs (a local fake app), and only for the two calls of online(); the
// page checks (connect-src, try.js) always compare with the real app
const APP = "https://b2b.mdb-group.info";
const API = process.env.CHECK_APP_URL || APP;
const ACTIONS = process.env.GITHUB_ACTIONS === "true";
// MDB-apps#2231: what the online part did not check, as one line in the job summary under GitHub Actions
const notChecked = [];
const errors = [];
const warnings = [];
const fail = (msg) => errors.push(msg);
const warn = (msg) => warnings.push(msg);

function htmlFiles(dir, out = []) {
  for (const n of readdirSync(dir)) {
    if (n.startsWith(".") || n.startsWith("_") || n === "tools" || n === "node_modules") continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) htmlFiles(p, out);
    else if (n.endsWith(".html")) out.push(p);
  }
  return out;
}
// pages: what the site serves (English pages, German pages under de/, 404.html); sources: _src/ and 404.html
const pages = htmlFiles(ROOT);
const SRC = join(ROOT, "_src");
const sources = [...htmlFiles(SRC), join(ROOT, "404.html")];
const rel = (p) => relative(ROOT, p).split(sep).join("/");
// the path of a page or source below the site: a source _src/apps/index.html is apps/index.html
const site = (p) => rel(p).replace(/^_src\//, "");
// GitHub serves the files with LF; a Windows checkout can have CRLF. Hashes and sizes use LF.
const read = (p) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const appSources = sources.filter((p) => site(p).startsWith("apps/"));
const appPages = pages.filter((p) => /^(de\/)?apps\//.test(rel(p)));

// ---------- 1. languages and menu (sources)
for (const p of sources) {
  const s = read(p);
  if (!/lang="en"/.test(s.replace(/<html lang="en">/, "")) || !/lang="de"/.test(s)) fail(`${rel(p)}: English or German content missing`);
  const nav = s.match(/<nav aria-label="Main">([\s\S]*?)<\/nav>/);
  if (!nav || !/href="\/apps\/"/.test(nav[1])) fail(`${rel(p)}: menu item "Apps" missing`);
  // The main menu is the same on every page: Home, Apps, MDB B2B Check. Legal pages are linked in the footer only.
  if (nav) {
    const hrefs = [...nav[1].matchAll(/<a href="([^"]+)"/g)].map((m) => (m[1] === "index.html" ? "/" : m[1]));
    if (hrefs.join(" ") !== "/ /apps/ /apps/b2b-check/") fail(`${rel(p)}: main menu is not Home, Apps, MDB B2B Check (${hrefs.join(" ")})`);
    if ((nav[1].match(/aria-current="page"/g) ?? []).length > 1) fail(`${rel(p)}: more than one current item in the main menu`);
  }
  const footer = s.match(/<footer>([\s\S]*?)<\/footer>/);
  for (const legal of ["imprint.html", "privacy.html", "terms.html"]) if (!footer || !new RegExp(`href="/?${legal}"`).test(footer[1])) fail(`${rel(p)}: footer link to ${legal} missing`);
  // Pages of an app below the app list carry the breadcrumb and the menu of the app, right after the header.
  if (/^apps\/[^/]+\//.test(site(p))) {
    const bar = s.match(/<\/header>\n<div class="crumbs"><div class="wrap"><nav aria-label="Breadcrumb"><ol>([\s\S]*?)<\/ol><\/nav><nav class="subnav" aria-label="[^"]+">([\s\S]*?)<\/nav><\/div><\/div>/);
    if (!bar) fail(`${rel(p)}: breadcrumb bar missing after the header`);
    else {
      if (!bar[1].startsWith('<li><a href="/">') || !bar[1].includes('<li><a href="/apps/">')) fail(`${rel(p)}: breadcrumb does not start with Home and Apps`);
      if (!/<li><span aria-current="page">[\s\S]+<\/span><\/li>$/.test(bar[1])) fail(`${rel(p)}: breadcrumb does not end with the current page`);
      const self = "/" + site(p).replace(/index\.html$/, "");
      if (!new RegExp(`<a href="${self}" aria-current="page">`).test(bar[2])) fail(`${rel(p)}: the menu of the app does not mark this page as current`);
    }
  }
}

// ---------- 2. internal links and anchors
const idsOf = (file) => new Set([...read(file).matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
for (const p of pages) {
  const s = read(p);
  for (const m of s.matchAll(/\shref="([^"]+)"/g)) {
    const href = m[1];
    if (/^(https?:|mailto:|tel:|data:)/.test(href)) continue;
    const [path, anchor] = href.split("#");
    let target;
    if (path === "") target = p;
    else {
      const base = path.startsWith("/") ? join(ROOT, path) : join(dirname(p), path);
      target = base.endsWith("/") || (existsSync(base) && statSync(base).isDirectory()) ? join(base, "index.html") : base;
    }
    if (!existsSync(target)) { fail(`${rel(p)}: link ${href} points to a missing file`); continue; }
    if (anchor && target.endsWith(".html") && !idsOf(target).has(anchor)) fail(`${rel(p)}: anchor #${anchor} missing in ${rel(target)}`);
  }
}

// ---------- 3. Content-Security-Policy
// GitHub Pages serves the site through Jekyll, which leaves out the folder _src/ of the sources; a file .nojekyll
// would switch Jekyll off and publish _src/ (order 4115, part 6)
if (existsSync(join(ROOT, ".nojekyll"))) fail(".nojekyll would publish _src/ (the sources stay unserved only through Jekyll)");
const sha = (text) => "'sha256-" + createHash("sha256").update(text, "utf8").digest("base64") + "'";
for (const p of pages) {
  const s = read(p);
  const m = s.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/);
  if (!m) { fail(`${rel(p)}: no Content-Security-Policy`); continue; }
  const dir = Object.fromEntries(m[1].split(";").map((x) => x.trim()).filter(Boolean).map((x) => { const [k, ...v] = x.split(/\s+/); return [k, v]; }));
  for (const k of ["default-src", "base-uri", "form-action"]) if (!dir[k]) fail(`${rel(p)}: CSP without ${k}`);
  if (dir["default-src"] && dir["default-src"].join(" ") !== "'none'") fail(`${rel(p)}: default-src must be 'none'`);
  for (const [tag, key] of [["script", "script-src"], ["style", "style-src"]]) {
    for (const im of s.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, "g"))) {
      if (!(dir[key] || []).includes(sha(im[1]))) fail(`${rel(p)}: inline <${tag}> not allowed by ${key} (hash ${sha(im[1])})`);
    }
  }
  if (/<script src="\//.test(s) && !(dir["script-src"] || []).includes("'self'")) fail(`${rel(p)}: external script needs script-src 'self'`);
  if (/<link rel="stylesheet" href="\//.test(s) && !(dir["style-src"] || []).includes("'self'")) fail(`${rel(p)}: external stylesheet needs style-src 'self'`);
  if (/\sstyle="/.test(s)) fail(`${rel(p)}: style attribute (blocked by the CSP)`);
  const usesTry = /src="\/assets\/try\.js"/.test(s);
  // the beacon of Cloudflare Web Analytics (order 4115, part 6): only with the token of _src/analytics.json, which
  // tools/build-lang.mjs reads; it is the one script from outside, and it may send only to its own address
  const beacon = s.includes('<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon=');
  for (const sm of s.matchAll(/<script\b[^>]*\ssrc="(https?:)?\/\/([^"]*)"/g)) {
    if (!(beacon && sm[0].includes("static.cloudflareinsights.com/beacon.min.js\""))) fail(`${rel(p)}: script from outside: //${sm[2]}`);
  }
  if (beacon && !(dir["script-src"] || []).includes("https://static.cloudflareinsights.com/beacon.min.js")) fail(`${rel(p)}: the beacon needs script-src https://static.cloudflareinsights.com/beacon.min.js`);
  const connect = (dir["connect-src"] || []).join(" ");
  const want = [usesTry && APP, beacon && "https://cloudflareinsights.com"].filter(Boolean).join(" ");
  if (usesTry && connect !== want) fail(`${rel(p)}: connect-src must be exactly ${want}`);
  if (!usesTry && connect !== want) fail(want ? `${rel(p)}: connect-src must be exactly ${want}` : `${rel(p)}: connect-src set although the page has no form`);
}
// the try-it script talks to the app only
const tryJs = read(join(ROOT, "assets/try.js"));
const urls = [...tryJs.matchAll(/https?:\/\/[^\s"'\\)]+/g)].map((m) => m[0]).filter((u) => !u.startsWith(APP));
if (urls.length) fail(`assets/try.js: addresses other than ${APP}: ${urls.join(", ")}`);
if (/innerHTML|insertAdjacentHTML|document\.write/.test(tryJs)) fail("assets/try.js: must build the result with textContent only");

// ---------- 4. example numbers
const digits = (s) => s.replace(/\D/g, "");
const mod97 = (str) => { let r = 0; for (const c of str) r = (r * 10 + Number(c)) % 97; return r; };
const RULES = {
  SK: (n) => n.length === 10 && BigInt(n) % 11n === 0n,
  AT: (n) => { // ATU + 8 digits, weights 1,2,1,2,1,2,1
    if (!/^\d{8}$/.test(n)) return false;
    let sum = 0;
    for (let i = 0; i < 7; i++) { let x = Number(n[i]) * (i % 2 ? 2 : 1); sum += x > 9 ? Math.floor(x / 10) + (x % 10) : x; }
    return (10 - ((sum + 4) % 10)) % 10 === Number(n[7]);
  },
  IT: (n) => { // Luhn over 11 digits
    if (!/^\d{11}$/.test(n)) return false;
    let sum = 0;
    for (let i = 0; i < 11; i++) { let x = Number(n[i]); if (i % 2) { x *= 2; if (x > 9) x -= 9; } sum += x; }
    return sum % 10 === 0;
  },
  BE: (n) => n.length === 10 && 97 - (Number(n.slice(0, 8)) % 97) === Number(n.slice(8)),
  CHE: (n) => { // UID: 9 digits, weights 5,4,3,2,7,6,5,4
    if (!/^\d{9}$/.test(n)) return false;
    const w = [5, 4, 3, 2, 7, 6, 5, 4];
    const r = 11 - (w.reduce((a, x, i) => a + x * Number(n[i]), 0) % 11);
    return (r === 11 ? 0 : r) === Number(n[8]);
  },
  FI: (n) => { // Y-tunnus 7 digits + check digit
    if (!/^\d{8}$/.test(n)) return false;
    const w = [7, 9, 10, 5, 8, 4, 2];
    const r = w.reduce((a, x, i) => a + x * Number(n[i]), 0) % 11;
    return r !== 1 && (r === 0 ? 0 : 11 - r) === Number(n[7]);
  },
  NIP: (n) => {
    if (!/^\d{10}$/.test(n)) return false;
    const w = [6, 5, 7, 2, 3, 4, 5, 6, 7];
    return w.reduce((a, x, i) => a + x * Number(n[i]), 0) % 11 === Number(n[9]);
  },
  IBAN: (s) => { const t = s.replace(/\s/g, ""); const r = t.slice(4) + t.slice(0, 4); return mod97(r.replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55))) === 1; },
};
// Every example number used on the app pages. A new example must be added here with its rule.
const EXAMPLES = [
  ["SK2120577756", "SK", "2120577756"],
  ["ATU33864707", "AT", "33864707"],
  ["IT00743110157", "IT", "00743110157"],
  ["CHE-113.690.319", "CHE", "113690319"],
  ["BE0202239951", "BE", "0202239951"],
  ["0112038-9", "FI", "01120389"],
  ["774-000-14-54", "NIP", "7740001454"],
  ["PL30 1020 1026 0000 1402 0355 0589", "IBAN", "PL30 1020 1026 0000 1402 0355 0589"],
];
const appText = appSources.map(read).join("\n");
for (const [shown, rule, value] of EXAMPLES) {
  if (!RULES[rule](value)) fail(`example ${shown}: check digit wrong (${rule})`);
  if (!appText.includes(shown)) warn(`example ${shown} is no longer used on the app pages; remove it from the list`);
}
const PATTERNS = [/\b(?:AT|BE|BG|CY|CZ|DE|DK|EE|EL|ES|FI|FR|HR|HU|IE|IT|LT|LU|LV|MT|NL|PL|PT|RO|SE|SI|SK|XI)U?\d{8,12}\b/g, /\bCHE-\d{3}\.\d{3}\.\d{3}\b/g, /\b\d{3}-\d{3}-\d{2}-\d{2}\b/g, /\b\d{7}-\d\b/g, /\b[A-Z]{2}\d{2}(?: \d{4}){3,7}(?: \d{1,4})?\b/g];
const listed = new Set(EXAMPLES.map((e) => e[0]));
const textOnly = appText.replace(/<[^>]+>/g, " ");
for (const re of PATTERNS) for (const m of textOnly.matchAll(re)) if (!listed.has(m[0])) fail(`number ${m[0]} on the app pages is not on the example list (check digit not checked)`);

// ---------- 5. tools covered by "What is checked"
// Tool name -> words that must appear in the English list on the product page. A new tool of the app
// fails here until it is either described on the page or deliberately left out (OMIT).
const COVER = {
  check_vat_id: "EU VAT IDs", check_vat_ids: "EU VAT IDs", validate_vat_format: "check digit", vies_status: "VIES",
  find_swiss_company: "by company name", check_eori: "EORI", find_peppol_participant: "Peppol", find_lei: "LEI",
  check_business_partner: "Full partner check", check_iban: "IBAN", get_exchange_rate: "ECB reference rates",
  check_payment_details: "BIC", calculate_late_interest: "late-payment interest", validate_tax_id_format: "Tax ID formats",
  check_company_register: "Company registers", check_registered_bank_account: "Bank account at the tax authority",
  // verify_receipt ("Signed receipts") is not listed while receipts are off in the app (MDB-apps #515, 18.11.2026): the
  // app then offers no such tool, and the page names nothing the app does not offer. When receipts are switched on,
  // the app lists verify_receipt again and this check fails until the page describes it and it is back here.
};
const OMIT = new Set([]);
const product = read(join(SRC, "apps/b2b-check/index.html"));
const productEn = product.slice(product.indexOf('<div lang="en">'), product.indexOf('<div lang="de">'));
for (const [tool, word] of Object.entries(COVER)) if (!productEn.includes(word)) fail(`product page: "${word}" (for ${tool}) missing`);

async function online() {
  // MDB-apps#2231: a read error is a warning, never a result; r.ok and the shape are checked before anything is read
  let tools;
  try {
    const r = await fetch(`${API}/api/v1/`, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const list = (await r.json())?.tools;
    if (!Array.isArray(list)) throw new Error("no tool list in the answer");
    tools = list.map((t) => t.name);
  } catch (e) {
    warn(`app not reachable, tool list not read (${e.message || e.name}): tool list and example numbers not checked against the app`);
    notChecked.push("App not reached: tool list and example numbers NOT checked against the app.");
    return;
  }
  for (const t of tools) if (!COVER[t] && !OMIT.has(t)) fail(`tool ${t} of the app is neither on the product page (COVER) nor deliberately left out (OMIT)`);
  for (const t of Object.keys(COVER)) if (!tools.includes(t)) fail(`COVER names ${t}, which the app no longer has`);
  // VAT IDs and UIDs: the app's offline format check (asks no register)
  const vat = EXAMPLES.filter((e) => ["SK", "AT", "IT", "BE", "CHE"].includes(e[1])).map((e) => e[0]);
  let results;
  try {
    const r = await fetch(`${API}/api/v1/validate_vat_format`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ vat_ids: vat }), signal: AbortSignal.timeout(15000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    results = (await r.json())?.results;
    if (!Array.isArray(results)) throw new Error("no results in the answer");
  } catch (e) {
    warn(`validate_vat_format not read (${e.message || e.name}); example numbers checked locally only`);
    notChecked.push("validate_vat_format not read: example numbers NOT checked against the app (only locally).");
    console.log(`check: app has ${tools.length} tools; example VAT IDs not confirmed by the app`);
    return;
  }
  for (const x of results) if (!(x.format_ok && x.checksum_ok === true)) fail(`app: ${x.input} does not pass format and check digit`);
  console.log(`check: app has ${tools.length} tools; ${vat.length} example VAT IDs confirmed by validate_vat_format`);
}

// ---------- 6. size limits (bytes): page HTML, and page plus its own CSS and scripts
const LIMIT_HTML = 40_000;
const LIMIT_TOTAL = 80_000;
for (const p of appPages) {
  const s = read(p);
  const html = Buffer.byteLength(s);
  let total = html;
  for (const m of s.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g)) total += statSync(join(ROOT, m[1])).size;
  if (html > LIMIT_HTML) fail(`${rel(p)}: ${html} bytes HTML, limit ${LIMIT_HTML}`);
  if (total > LIMIT_TOTAL) fail(`${rel(p)}: ${total} bytes with CSS and scripts, limit ${LIMIT_TOTAL}`);
  console.log(`size ${rel(p)}: ${html} bytes HTML, ${total} with CSS and scripts (fonts not counted, shared with the whole site)`);
}

// ---------- 7. «Available on» (W5)
{
  const { NAMES, TEXT, CONNECT, marker } = await import("./sync-plattformen.mjs");
  const linksOf = {};
  for (const lang of ["en", "de"]) {
    const [open, close] = marker(lang);
    const a = product.indexOf(open);
    const b = product.indexOf(close);
    if (a < 0 || b < a || product.indexOf(open, a + 1) >= 0) {
      fail(`_src/apps/b2b-check/index.html: markers of «Available on» (${lang}) missing or twice`);
      continue;
    }
    const inner = product.slice(a + open.length, b).trim();
    const inLang = product.slice(0, a).lastIndexOf('<div lang="') === product.slice(0, a).lastIndexOf(`<div lang="${lang}">`);
    if (!inLang) fail(`_src/apps/b2b-check/index.html: «Available on» (${lang}) is not inside <div lang="${lang}">`);
    if (!inner) {
      linksOf[lang] = [];
      continue;
    }
    const m = inner.match(new RegExp(`^<div class="listed"><h2>${TEXT[lang]}</h2>\\n<ul>\\n((?:<li><a href="https://[^"<>\\s]+">[^<>]+</a><span>[^<>]+</span></li>\\n)+)</ul>\\n<p class="more"><a href="${CONNECT.href}">[^<>]+</a></p></div>$`));
    if (!m) {
      fail(`_src/apps/b2b-check/index.html: «Available on» (${lang}) is not the box written by tools/sync-plattformen.mjs: ${inner.slice(0, 80)}`);
      continue;
    }
    linksOf[lang] = [...m[1].matchAll(/<li><a href="([^"]+)">([^<]+)<\/a><span>([^<]+)<\/span><\/li>/g)].map(([, href, name, about]) => {
      const known = Object.values(NAMES).find((n) => n[lang] === name.replace(/&amp;/g, "&"));
      if (!known) fail(`_src/apps/b2b-check/index.html: «Available on» (${lang}) names an unknown platform «${name}»`);
      else if (known.about?.[lang] !== about.replace(/&amp;/g, "&")) fail(`_src/apps/b2b-check/index.html: «Available on» (${lang}): the sentence about «${name}» is not the one in tools/sync-plattformen.mjs`);
      return href;
    });
  }
  if (linksOf.en && linksOf.de && linksOf.en.join(" ") !== linksOf.de.join(" ")) fail("_src/apps/b2b-check/index.html: «Available on» links differ between English and German");
  if (linksOf.en) console.log(`check: «Available on» lists ${linksOf.en.length} platform(s)`);
}

// ---------- 8. shared design (D-C)
{
  const mdb = read(join(ROOT, "assets/mdb.css"));
  if (!mdb.startsWith("/* MDB Group design:") || !mdb.includes("Source: MDB-apps design/mdb.css")) fail("assets/mdb.css: header of the copy from MDB-apps missing");
  for (const m of mdb.matchAll(/url\(([^)]+)\)/g)) {
    const u = m[1].replace(/["']/g, "");
    if (!u.startsWith("/fonts/")) fail(`assets/mdb.css: only fonts from /fonts/ may be loaded (${u})`);
    else if (!existsSync(join(ROOT, u))) fail(`assets/mdb.css: ${u} is missing`);
  }
  let pagesWithDesign = 0;
  for (const p of pages) {
    const s = read(p);
    if (!s.includes('href="/assets/site.css"')) continue;
    pagesWithDesign++;
    if (!s.includes('<link rel="stylesheet" href="/assets/mdb.css">\n<link rel="stylesheet" href="/assets/site.css">')) fail(`${rel(p)}: loads assets/site.css without assets/mdb.css right before it`);
  }
  console.log(`check: shared design loaded by ${pagesWithDesign} page(s)`);
}

// ---------- 9. structured data and llms.txt (order 4115, part 1)
{
  const TYPES = { "index.html": "Organization", "de/index.html": "Organization", "apps/b2b-check/index.html": "SoftwareApplication", "de/apps/b2b-check/index.html": "SoftwareApplication", "apps/b2b-check/questions/index.html": "FAQPage", "de/apps/b2b-check/questions/index.html": "FAQPage" };
  const exists = (path) => {
    const f = join(ROOT, path);
    return existsSync(f) && (statSync(f).isFile() || existsSync(join(f, "index.html")));
  };
  for (const p of pages) {
    const s = read(p);
    const type = TYPES[rel(p)] || (/^(de\/)?blog\/[^/]+\/index\.html$/.test(rel(p)) ? "BlogPosting" : undefined);
    if (!type) {
      if (structuredData(s).length) fail(`${rel(p)}: structured data on a page that should have none`);
      continue;
    }
    for (const f of checkStructuredData(s, type, exists)) fail(`${rel(p)}: ${f}`);
  }
  const llmsFile = join(ROOT, "llms.txt");
  if (!existsSync(llmsFile)) fail("llms.txt is missing");
  else {
    const texts = pages.map((p) => pageText(read(p)));
    const named = pages.flatMap((p) => [...read(p).matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&")));
    for (const f of checkLlms(readFileSync(llmsFile, "utf8"), texts, exists, named)) fail(f);
  }
  console.log(`check: structured data on ${Object.keys(TYPES).length} page(s), llms.txt read`);
}

// ---------- 10. sitemap (order 4115, part 2)
{
  let shallow = "unknown";
  try { shallow = execFileSync("git", ["-C", ROOT, "rev-parse", "--is-shallow-repository"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim(); } catch (e) { fail(`sitemap: git cannot be read (${e.message.split("\n")[0]})`); }
  if (shallow === "true") fail("sitemap: the checkout has no history (fetch-depth 1), so the dates of the pages cannot be read");
  else if (shallow === "false") {
    const want = expectedSitemap(ROOT, new Date().toISOString().slice(0, 10));
    for (const f of compareSitemap(readFileSync(join(ROOT, "sitemap.xml"), "utf8"), want)) fail(f + " (node tools/sitemap.mjs writes it)");
    console.log(`check: sitemap read, ${want.length} pages`);
  }
}

// ---------- 11. one language per page (order 4115, part 3)
{
  for (const f of compareBuild(ROOT)) fail(f);
  for (const p of pages) {
    const s = read(p);
    const r = rel(p);
    const h1 = (s.match(/<h1\b/g) || []).length;
    if (h1 !== 1) fail(`${r}: ${h1} h1, expected exactly 1`);
    if (r === "404.html") continue;
    const lang = r.startsWith("de/") ? "de" : "en";
    const other = lang === "en" ? "de" : "en";
    if (!s.includes(`<html lang="${lang}" class="js ${lang}">`)) fail(`${r}: <html> is not lang="${lang}" class="js ${lang}"`);
    if (new RegExp(`\\slang="${other}"`).test(s)) fail(`${r}: holds an element with lang="${other}"`);
  }
  console.log(`check: ${sources.length - 1} sources built into ${pages.length - 1} pages, one language and one h1 each`);
}

// ---------- 12. the blog (order 4123)
{
  for (const f of compareIndex(ROOT)) fail(f);
  const articles = pages.filter((p) => /^(de\/)?blog\/[^/]+\/index\.html$/.test(rel(p)));
  const site = { exists: (path) => existsSync(join(ROOT, path)) && statSync(join(ROOT, path)).isFile(), read: (path) => read(join(ROOT, path)) };
  for (const p of articles) {
    const idx = join(ROOT, rel(p).startsWith("de/") ? "de" : "", "blog", "index.html");
    for (const f of checkArticle(read(p), rel(p), site, existsSync(idx) ? read(idx) : "")) fail(`${rel(p)}: ${f}`);
  }
  console.log(`check: blog read, ${articles.length / 2} article(s)`);
}

await online();
// MDB-apps#2231: under GitHub Actions a warning is an annotation on the run, and what was not checked stands in the
// job summary, so a green «Checks» never hides an outage of the app. The check stays green: an outage of the app is
// not a fault of the pull request, and a red check would block every website fix while the app is down.
for (const w of warnings) console.log((ACTIONS ? "::warning::" : "warning: ") + w);
if (ACTIONS && notChecked.length && process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, notChecked.map((l) => `- ⚠️ ${l}`).join("\n") + "\n");
if (errors.length) {
  for (const e of errors) console.log("FAIL: " + e);
  process.exitCode = 1;
} else console.log(`check: all checks passed (${pages.length} pages)`);
