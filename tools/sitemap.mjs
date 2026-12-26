// The sitemap lists every page with the date of the last commit that changed it (MDB-apps order 4115, part 2).
//
//   node tools/sitemap.mjs           writes sitemap.xml
//   node tools/sitemap.mjs --check   exit 1 when sitemap.xml differs from what it would write
//
// A page is every .html file of the site but 404.html (folders starting with «.» or «_», tools/ and node_modules/ left out,
// as in tools/check.mjs). Its date is the day, in UTC, of the last commit that changed the file; a page changed in the
// work tree or not yet committed gets today. So whoever changes a page runs this before the commit, and the date is
// that commit's day. tools/check.mjs runs the comparison; the workflow checks out the whole history for it
// (fetch-depth 0), since with one commit the history of a page is unknown. Tested by tools/sitemap.test.mjs.
import { readdirSync, statSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, sep, dirname } from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SITE = "https://mdb-group.info";
const LEFT_OUT = new Set(["404.html"]);

/** The address of a page file (a path relative to the site, with «/»). */
export function pageUrl(file) {
  return SITE + "/" + (file === "index.html" ? "" : file.replace(/(^|\/)index\.html$/, "$1"));
}

/** The text of sitemap.xml for these pages, in this order. */
export function sitemapXml(pages) {
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    pages.map((p) => `  <url><loc>${p.loc}</loc><lastmod>${p.lastmod}</lastmod></url>\n`).join("") +
    "</urlset>\n";
}

function pageFiles(root) {
  const out = [];
  (function walk(dir) {
    for (const n of readdirSync(dir)) {
      if (n.startsWith(".") || n.startsWith("_") || n === "tools" || n === "node_modules") continue;
      const p = join(dir, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (n.endsWith(".html")) out.push(relative(root, p).split(sep).join("/"));
    }
  })(root);
  return out.filter((f) => !LEFT_OUT.has(f));
}

const git = (root, args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

/**
 * The pages the sitemap should list, sorted by address, each with its date.
 * @param {string} root the folder of the site (a git work tree)
 * @param {string} today the date for a page changed in the work tree, YYYY-MM-DD
 */
export function expectedSitemap(root, today) {
  return pageFiles(root).map((file) => {
    let lastmod = today;
    if (!git(root, ["status", "--porcelain", "--", file])) {
      const t = git(root, ["log", "-1", "--format=%ct", "--", file]);
      if (t) lastmod = new Date(Number(t) * 1000).toISOString().slice(0, 10);
    }
    return { file, loc: pageUrl(file), lastmod };
  }).sort((a, b) => (a.loc < b.loc ? -1 : a.loc > b.loc ? 1 : 0));
}

/** Findings when the text of sitemap.xml is not what the tool writes for these pages; [] when it is. */
export function compareSitemap(text, want) {
  const have = new Map([...text.matchAll(/<loc>([^<]*)<\/loc>\s*<lastmod>([^<]*)<\/lastmod>/g)].map((m) => [m[1], m[2]]));
  const findings = [];
  for (const p of want) {
    if (!have.has(p.loc)) findings.push(`sitemap.xml: ${p.loc} is missing`);
    else if (have.get(p.loc) !== p.lastmod) findings.push(`sitemap.xml: ${p.loc} has ${have.get(p.loc)}, its last commit is of ${p.lastmod}`);
  }
  const wanted = new Set(want.map((p) => p.loc));
  for (const loc of have.keys()) if (!wanted.has(loc)) findings.push(`sitemap.xml: ${loc} is no page of the site`);
  if (!findings.length && text.replace(/\r\n/g, "\n") !== sitemapXml(want)) findings.push("sitemap.xml: the right pages and dates, but not in the form the tool writes (run node tools/sitemap.mjs)");
  return findings;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  const want = expectedSitemap(root, new Date().toISOString().slice(0, 10));
  const file = join(root, "sitemap.xml");
  if (process.argv.includes("--check")) {
    const findings = compareSitemap(readFileSync(file, "utf8"), want);
    for (const f of findings) console.log("FAIL: " + f);
    if (findings.length) process.exitCode = 1;
    else console.log(`sitemap: ${want.length} pages, every date the day of its last commit`);
  } else {
    writeFileSync(file, sitemapXml(want));
    console.log(`sitemap: written, ${want.length} pages`);
  }
}
