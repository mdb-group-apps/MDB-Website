// Tests of tools/sitemap.mjs (MDB-apps order 4115, part 2): the sitemap lists every page with the date of the last
// commit that changed it. Run: node --test tools/sitemap.test.mjs (needs git, no network).
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { pageUrl, sitemapXml, expectedSitemap, compareSitemap } from "./sitemap.mjs";

const TEMP_DIRS = [];
after(() => { for (const d of TEMP_DIRS) rmSync(d, { recursive: true, force: true }); });

test("SM-1 the address of a page: index.html is its folder, every other file keeps its name", () => {
  assert.equal(pageUrl("index.html"), "https://mdb-group.info/");
  assert.equal(pageUrl("apps/b2b-check/index.html"), "https://mdb-group.info/apps/b2b-check/");
  assert.equal(pageUrl("privacy.html"), "https://mdb-group.info/privacy.html");
});

test("SM-2 the file holds one url per page, in the order given, with its date", () => {
  const xml = sitemapXml([{ loc: "https://mdb-group.info/", lastmod: "2026-12-26" }, { loc: "https://mdb-group.info/terms.html", lastmod: "2026-11-13" }]);
  assert.equal(xml,
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    "  <url><loc>https://mdb-group.info/</loc><lastmod>2026-12-26</lastmod></url>\n" +
    "  <url><loc>https://mdb-group.info/terms.html</loc><lastmod>2026-11-13</lastmod></url>\n</urlset>\n");
});

function repo() {
  const dir = mkdtempSync(join(tmpdir(), "sitemap-4115-"));
  TEMP_DIRS.push(dir);
  const git = (args, date) => execFileSync("git", ["-C", dir, ...args], { env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date }, stdio: "pipe" });
  git(["init", "-q"]);
  git(["config", "user.email", "test@example.org"]);
  git(["config", "user.name", "Test"]);
  git(["config", "core.autocrlf", "false"]);
  mkdirSync(join(dir, "apps"), { recursive: true });
  writeFileSync(join(dir, "index.html"), "a");
  writeFileSync(join(dir, "404.html"), "x");
  writeFileSync(join(dir, "apps", "index.html"), "b");
  git(["add", "."]);
  git(["commit", "-q", "-m", "one"], "2026-11-14T23:30:00+00:00");
  writeFileSync(join(dir, "apps", "index.html"), "b2");
  git(["add", "."]);
  // 00:30 in Bratislava is 23:30 UTC of the day before: the date is UTC
  git(["commit", "-q", "-m", "two"], "2026-12-08T00:30:00+01:00");
  return { dir, git };
}

test("SM-3 each page gets the UTC date of the last commit that changed it; 404.html is left out", () => {
  const { dir } = repo();
  const pages = expectedSitemap(dir, "2026-12-26");
  assert.deepEqual(pages, [
    { file: "index.html", loc: "https://mdb-group.info/", lastmod: "2026-11-14" },
    { file: "apps/index.html", loc: "https://mdb-group.info/apps/", lastmod: "2026-12-07" },
  ]);
});

test("SM-4 a page changed in the work tree, or new and not committed, gets today", () => {
  const { dir } = repo();
  writeFileSync(join(dir, "index.html"), "a2");
  mkdirSync(join(dir, "apps", "new"), { recursive: true });
  writeFileSync(join(dir, "apps", "new", "index.html"), "n");
  const pages = expectedSitemap(dir, "2026-12-26");
  assert.equal(pages.find((p) => p.file === "index.html").lastmod, "2026-12-26");
  assert.equal(pages.find((p) => p.file === "apps/new/index.html").lastmod, "2026-12-26");
});

test("SM-5 the comparison names a missing page, a page too many and a wrong date; an equal file passes", () => {
  const want = [{ loc: "https://mdb-group.info/", lastmod: "2026-11-14" }, { loc: "https://mdb-group.info/apps/", lastmod: "2026-12-07" }];
  assert.deepEqual(compareSitemap(sitemapXml(want), want), []);
  const have = sitemapXml([{ loc: "https://mdb-group.info/", lastmod: "2026-11-01" }, { loc: "https://mdb-group.info/old.html", lastmod: "2026-11-01" }]);
  const f = compareSitemap(have, want);
  assert.equal(f.length, 3);
  assert.ok(f.some((x) => /https:\/\/mdb-group\.info\/apps\/ is missing/.test(x)));
  assert.ok(f.some((x) => /old\.html/.test(x)));
  assert.ok(f.some((x) => /2026-11-01.*2026-11-14/.test(x)));
});

test("SM-6 a file that holds the right pages in another form is a finding too (one form, as the tool writes it)", () => {
  const want = [{ loc: "https://mdb-group.info/", lastmod: "2026-11-14" }];
  const f = compareSitemap(sitemapXml(want).replace("\n  <url>", "\n<url>"), want);
  assert.equal(f.length, 1);
  assert.match(f[0], /form/);
});

test("SM-7 a page in a folder that begins with «_» (the sources, not served) is left out; the German pages are listed", () => {
  const { dir } = repo();
  mkdirSync(join(dir, "_src", "apps"), { recursive: true });
  writeFileSync(join(dir, "_src", "index.html"), "s");
  writeFileSync(join(dir, "_src", "apps", "index.html"), "s");
  mkdirSync(join(dir, "de"), { recursive: true });
  writeFileSync(join(dir, "de", "index.html"), "d");
  const files = expectedSitemap(dir, "2026-12-26").map((p) => p.file);
  assert.deepEqual(files, ["index.html", "apps/index.html", "de/index.html"]);
});
