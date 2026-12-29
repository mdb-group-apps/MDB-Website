// Tests of tools/blog.mjs (MDB-apps order 4123): an article of the blog carries its sources, its picture, its date and
// the note on advice, and the blog's index lists every article. Run: node --test tools/blog.test.mjs (no packages, no
// network). Every text below is invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, cpSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { checkArticle, articleMeta, indexSource, skeleton, readArticle, articlePage, compareIndex } from "./blog.mjs";
import { compareBuild } from "./build-lang.mjs";

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 630"><rect width="1200" height="630" fill="#0E2A47"/></svg>';
const files = { "/assets/blog/example.svg": SVG, "/assets/blog/bad.svg": '<svg xmlns="http://www.w3.org/2000/svg"><script>x()</script><image href="https://example.org/a.png"/></svg>' };
const site = { exists: (p) => p in files, read: (p) => files[p] };
const ld = (o = {}) => JSON.stringify({ "@context": "https://schema.org", "@type": "BlogPosting", headline: "An example title", datePublished: "2026-12-28", inLanguage: "en", image: "https://mdb-group.info/assets/blog/example.svg", author: { "@type": "Organization", "@id": "https://mdb-group.info/#organization", name: "MDB Group s.r.o." }, ...o });
const body = (p = '<p>One fact <a class="fn" href="#s1">[1]</a>, and another <a class="fn" href="#s2">[2]</a>.</p>\n<p>A second paragraph <a class="fn" href="#s1">[1]</a>.</p>') =>
  `<article class="post">\n<section class="pagehead"><div class="wrap"><h1>An example title</h1><p class="meta"><time datetime="2026-12-28">28 December 2026</time></p></div></section>\n` +
  `<section class="section"><div class="wrap"><div class="narrow">\n<img class="post-pic" src="/assets/blog/example.svg" alt="A drawing of a register" width="1200" height="630">\n${p}\n` +
  `<p class="advice">This article is information, not tax or legal advice.</p>\n` +
  `<section class="sources"><h2>Sources</h2><ol><li id="s1"><a href="https://example.org/one">One</a></li><li id="s2"><a href="https://example.org/two">Two</a></li></ol></section>\n</div></div></section>\n</article>`;
const page = ({ lang = "en", data = ld(), main = body() } = {}) =>
  `<!DOCTYPE html>\n<html lang="${lang}" class="js ${lang}">\n<head>\n<title>An example title – MDB Group</title>\n<script type="application/ld+json">${data}</script>\n</head>\n<body>\n<main id="main">${main}</main>\n<footer><p>© 2026 MDB Group s.r.o.</p></footer>\n</body>\n</html>\n`;
const index = (href = "/blog/example/") => `<main><ul class="posts"><li><a href="${href}">An example title</a></li></ul></main>`;
const check = (html, path = "blog/example/index.html", idx = index()) => checkArticle(html, path, site, idx);

test("BG-1 a whole article passes", () => {
  assert.deepEqual(check(page()), []);
});

test("BG-2 a paragraph of the article without a source mark is a finding; the note on advice needs none", () => {
  const f = check(page({ main: body('<p>A claim without a source.</p>\n<p>One fact <a class="fn" href="#s1">[1]</a> and <a class="fn" href="#s2">[2]</a>.</p>') }));
  assert.equal(f.length, 1, f.join(" | "));
  assert.match(f[0], /A claim without a source/);
});

test("BG-3 a mark without its source, a source no mark names, a source without a link, a gap in the numbers: each a finding", () => {
  const main = body('<p>Fact <a class="fn" href="#s3">[3]</a>.</p>')
    .replace('<li id="s2"><a href="https://example.org/two">Two</a></li>', '<li id="s2">Two, without a link</li><li id="s4"><a href="https://example.org/four">Four</a></li>');
  const f = check(page({ main }));
  assert.ok(f.some((x) => /\[3\] has no source/.test(x)), f.join(" | "));
  assert.ok(f.some((x) => /source 1 is named by no mark/.test(x)), f.join(" | "));
  assert.ok(f.some((x) => /source 2 has no link/.test(x)), f.join(" | "));
  assert.ok(f.some((x) => /numbered 1, 2, 4/.test(x)), f.join(" | "));
});

test("BG-4 the date of the structured data must be the date shown; the headline the h1; the author an organisation", () => {
  const f = check(page({ data: ld({ datePublished: "2026-12-27", headline: "Another title", author: { "@type": "Person", name: "A Person" } }) }));
  assert.ok(f.some((x) => /datePublished 2026-12-27/.test(x)), f.join(" | "));
  assert.ok(f.some((x) => /headline/.test(x)), f.join(" | "));
  assert.ok(f.some((x) => /author/.test(x)), f.join(" | "));
});

test("BG-5 the picture: drawn by us as a file of the site, with an alt text, without script or outside picture", () => {
  const noAlt = check(page({ main: body().replace(' alt="A drawing of a register"', ' alt=""') }));
  assert.ok(noAlt.some((x) => /alt/.test(x)), noAlt.join(" | "));
  const missing = check(page({ main: body().replace("/assets/blog/example.svg", "/assets/blog/missing.svg"), data: ld({ image: "https://mdb-group.info/assets/blog/missing.svg" }) }));
  assert.ok(missing.some((x) => /missing\.svg/.test(x)), missing.join(" | "));
  const bad = check(page({ main: body().replace("/assets/blog/example.svg", "/assets/blog/bad.svg"), data: ld({ image: "https://mdb-group.info/assets/blog/bad.svg" }) }));
  assert.ok(bad.some((x) => /script/.test(x)) && bad.some((x) => /outside/.test(x)), bad.join(" | "));
  const png = check(page({ main: body().replace("/assets/blog/example.svg", "https://example.org/stock.png") }));
  assert.ok(png.some((x) => /drawn/.test(x)), png.join(" | "));
});

test("BG-6 the note on advice, the language of the data, and the article on the blog's index of its language", () => {
  const f = check(page({ main: body().replace(/<p class="advice">[^<]*<\/p>\n/, ""), data: ld({ inLanguage: "de" }) }), "blog/example/index.html", index("/blog/other/"));
  assert.ok(f.some((x) => /advice/.test(x)), f.join(" | "));
  assert.ok(f.some((x) => /inLanguage/.test(x)), f.join(" | "));
  assert.ok(f.some((x) => /index/.test(x)), f.join(" | "));
  assert.deepEqual(check(page({ lang: "de", data: ld({ inLanguage: "de" }) }), "de/blog/example/index.html", index("/de/blog/example/")), []);
});

const source = (slug, date, en, de) => `<!DOCTYPE html>\n<html lang="en">\n<head>\n<title lang="en">${en} – MDB Group</title>\n<title lang="de">${de} – MDB Group</title>\n` +
  `<meta name="description" lang="en" content="About ${en}.">\n<meta name="description" lang="de" content="Über ${de}.">\n</head>\n<body><main id="main"><article class="post"><time datetime="${date}">x</time></article></main></body>\n</html>\n`;

test("BG-7 the facts of an article come from its source: address, date, title and description per language", () => {
  const m = articleMeta("blog/first-steps/index.html", source("first-steps", "2026-12-28", "First steps", "Erste Schritte"));
  assert.deepEqual(m, { file: "blog/first-steps/index.html", href: "/blog/first-steps/", date: "2026-12-28", en: { title: "First steps", desc: "About First steps." }, de: { title: "Erste Schritte", desc: "Über Erste Schritte." } });
  assert.throws(() => articleMeta("blog/x/index.html", source("x", "28.12.2026", "X", "X")), /date/);
});

test("BG-8 the index lists the articles newest first, in both languages, and is absent without an article", () => {
  assert.equal(indexSource([], "<frame>%POSTS%</frame>"), null);
  const a = articleMeta("blog/a/index.html", source("a", "2026-12-28", "Alpha", "Alpha DE"));
  const b = articleMeta("blog/b/index.html", source("b", "2027-01-04", "Beta", "Beta DE"));
  const s = indexSource([a, b], "<frame>%POSTS%</frame>");
  assert.ok(s.indexOf('href="/blog/b/"') < s.indexOf('href="/blog/a/"'), "newest first");
  assert.match(s, /<li lang="en"><a href="\/blog\/a\/">Alpha<\/a>/);
  assert.match(s, /<li lang="de"><a href="\/blog\/a\/">Alpha DE<\/a>/);
  assert.match(s, /<time datetime="2027-01-04">/);
});

test("BG-9 a placeholder «TODO» left in an article is a finding", () => {
  const f = check(page({ main: body('<p>TODO the text <a class="fn" href="#s1">[1]</a> and <a class="fn" href="#s2">[2]</a>.</p>') }));
  assert.equal(f.length, 1, f.join(" | "));
  assert.match(f[0], /TODO/);
});

test("BG-10 the skeleton of a new article holds both languages, the date, the picture, one source and only placeholders to fill", () => {
  const frame = '<!DOCTYPE html>\n<html lang="en">\n<head>\n<link rel="canonical" href="https://mdb-group.info/apps/">\n<meta property="og:url" content="https://mdb-group.info/apps/">\n<title lang="en">Apps – MDB Group</title>\n<title lang="de">Apps – MDB Group</title>\n<meta name="description" lang="en" content="x">\n<meta name="description" lang="de" content="y">\n</head>\n<body>\n<nav aria-label="Main"><a href="/apps/" aria-current="page">Apps</a></nav>\n<main id="main">old</main>\n<footer>f</footer>\n</body>\n</html>\n';
  const s = skeleton(frame, "first-steps", "2027-01-04");
  assert.match(s, /<link rel="canonical" href="https:\/\/mdb-group.info\/blog\/first-steps\/">/);
  assert.doesNotMatch(s, /aria-current/);
  assert.equal((s.match(/<article class="post">/g) || []).length, 1);
  assert.match(s, /<div lang="en">[\s\S]*<div lang="de">/);
  assert.equal((s.match(/<time datetime="2027-01-04">/g) || []).length, 2);
  assert.equal((s.match(/src="\/assets\/blog\/first-steps\.svg"/g) || []).length, 2);
  assert.equal((s.match(/"@type":"BlogPosting"/g) || []).length, 2);
  assert.match(s, /This article is information, not tax or legal advice\./);
  assert.match(s, /Dieser Artikel ist eine Information, keine Steuer- oder Rechtsberatung\./);
  assert.ok((s.match(/TODO/g) || []).length >= 6);
  assert.deepEqual(articleMeta("blog/first-steps/index.html", s).date, "2027-01-04");
  assert.throws(() => skeleton(frame, "First Steps", "2027-01-04"), /slug/);
});

test("BG-11 dateModified is refused: the page shows one date, so no second date could be compared", () => {
  const f = check(page({ data: ld({ dateModified: "2026-12-30" }) }));
  assert.equal(f.length, 1, f.join(" | "));
  assert.match(f[0], /dateModified/);
});

// ---------- the page of an article from the file the «Firma» offers (MDB-apps order 4249). The fixture has the form of
// src/core/roles/marketing/article.ts of MDB-Firma, line by line; its question, texts and sources are invented.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SLUG = "can-my-supplier-receive-e-invoices";
const FILE = readFileSync(join(ROOT, "tools", "fixtures", `${SLUG}.json`), "utf8").replace(/\r\n/g, "\n");
const FRAME = readFileSync(join(ROOT, "_src", "apps", "index.html"), "utf8");
const swap = (from, to) => { assert.ok(FILE.includes(from), `the fixture holds ${from}`); return FILE.replace(from, () => to); };

test("BG-12 the file of an article is read line by line: both texts with their blocks, the sources with their days, the picture's idea, what is open", () => {
  const a = readArticle(FILE);
  assert.equal(a.de.title, "E-Rechnung: Kann mein Lieferant «A & B» empfangen?");
  assert.equal(a.en.description, 'How a public directory shows whether a supplier can receive "e-invoices".');
  assert.deepEqual(a.en.blocks.map((b) => b.kind), ["h", "p", "li", "li", "h", "p"]);
  assert.deepEqual(a.en.blocks[3], { kind: "li", text: "A hit says nothing about the ability to pay. [1, 2]" });
  assert.equal(a.en.alt, "A card index in which one card carries a tick.");
  assert.deepEqual(a.sources, [{ address: "https://example.org/directory?lang=en&view=all", day: "2026-12-22" }, { address: "https://example.org/limits/", day: "2027-01-05" }]);
  assert.match(a.picture, /^Ein Verzeichnis als Kartei/);
  assert.deepEqual(a.open, ["Ob jedes Land dasselbe Verzeichnis nutzt."]);
  assert.deepEqual(readArticle(FILE.replace(/\n/g, "\r\n") + "\r\n"), a, "line ends of Windows change nothing");
  assert.deepEqual(readArticle(FILE.replace("Offen:\n- Ob jedes Land dasselbe Verzeichnis nutzt.", "Offen: keine")).open, []);
});

test("BG-13 a file that lacks what the page needs is refused with the name of the field", () => {
  const without = (line) => swap(line + "\n", "");
  const cases = [
    [without("Titel: E-Rechnung: Kann mein Lieferant «A & B» empfangen?"), /German title/],
    [swap("Title: E-invoicing: can my supplier «A & B» receive?", "Title: "), /English title/],
    [without('Description: How a public directory shows whether a supplier can receive "e-invoices".'), /English description/],
    [FILE.replace(/Deutsch:\n[\s\S]*?(?=English:\n)/, ""), /German text/],
    [FILE.replace(/English:\n[\s\S]*?(?=Quellen:\n)/, ""), /English text/],
    [FILE.replace(/(English:[\s\S]*?Text:\n)[\s\S]*?(?=Note:)/, "$1"), /English text/],
    [without("Note: This article is information and not tax or legal advice."), /English note on advice/],
    [swap("Alt text: A card index in which one card carries a tick.", "Alt text: offen (die Antwort nannte eine Adresse oder eine Datei)"), /English alt text/],
    [without("Quellen:"), /sources/],
    [FILE.replace(/Quellen:\n[\s\S]*?(?=Belege:)/, "Quellen:\n"), /sources/],
    [swap("2. https://example.org/limits/", "3. https://example.org/limits/"), /sources/],
    [swap("https://example.org/limits/", "javascript:alert(1)"), /source 2/],
    [swap("(gelesen am 05.01.2027)", "(gelesen am 31.02.2027)"), /source 2/],
    [swap("The directory shows whether a participant can receive e-invoices. [1]", "The directory shows it."), /English text.*no source/],
    [swap("A lookup is limited to 60 calls a minute. [2]", "A lookup is limited to 60 calls a minute. [3]"), /English text.*\[3\]/],
    [FILE.replace("ability to pay. [1, 2]", "ability to pay. [1]").replace("calls a minute. [2]", "calls a minute. [1]"), /English text.*source 2/],
    [without("Bild: Ein Verzeichnis als Kartei mit einem Haken an einer Karte. Ruhige Farben, kein Text im Bild."), /picture/],
    ['{"de":{"title":"x"}}', /«Frage: »/],
    ["", /«Frage: »/],
    [swap("Was das Verzeichnis zeigt", "Was\u001b[2J zeigt"), /control character/],
  ];
  for (const [text, message] of cases) assert.throws(() => readArticle(text), message);
});

test("BG-14 the text of the file is text, never HTML: no tag, no script, no attribute of it reaches the page", () => {
  const evil = '</script><script>x()</script><img src=x onerror=x()> "$& $1" <div lang="de">';
  const a = readArticle(FILE
    .replace("Title: E-invoicing", () => `Title: ${evil} E-invoicing`)
    .replace("Description: How", () => `Description: ${evil} How`)
    .replace("## What the directory shows", () => `## ${evil}`)
    .replace("- A hit also names", () => `- ${evil} A hit also names`)
    .replace("Alt text: A card", () => `Alt text: ${evil} A card`)
    .replace("https://example.org/limits/", 'https://example.org/"onclick="x()'));
  const s = articlePage(FRAME, SLUG, "2027-01-08", a);
  const clean = articlePage(FRAME, SLUG, "2027-01-08", readArticle(FILE));
  // every tag with the names of its attributes, without their values
  const tags = (h) => [...h.matchAll(/<\/?[a-z][a-z0-9]*(?:\s+[\w:-]+(?:="[^"]*")?)*\s*\/?>/gi)].map((m) => m[0].replace(/"[^"]*"/g, '""'));
  assert.ok(tags(clean).length > 50);
  assert.deepEqual(tags(s), tags(clean), "the same tags and attributes as without it");
  assert.equal((s.match(/</g) || []).length, (clean.match(/</g) || []).length, "and no other «<»");
  const data = [...s.matchAll(/<script type="application\/ld\+json" lang="en">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
  assert.equal(data.length, 1);
  assert.equal(data[0].headline, `${evil} E-invoicing: can my supplier «A & B» receive?`);
});

test("BG-15 the page: the marks as links, the list as a list, the sources with their day, the date, and no placeholder", () => {
  const s = articlePage(FRAME, SLUG, "2027-01-08", readArticle(FILE));
  assert.match(s, /<h2>What the directory shows<\/h2>\n<p>The directory shows whether a participant can receive e-invoices\. <a class="fn" href="#s1">\[1\]<\/a><\/p>\n<ul>\n<li>/);
  assert.match(s, /ability to pay\. <a class="fn" href="#s1">\[1\]<\/a> <a class="fn" href="#s2">\[2\]<\/a><\/li>\n<\/ul>\n<h2>/);
  assert.match(s, /<li id="s1"><a href="https:\/\/example\.org\/directory\?lang=en&amp;view=all">https:\/\/example\.org\/directory\?lang=en&amp;view=all<\/a> \(read on 22 December 2026\)<\/li>/);
  assert.match(s, /\(gelesen am 5\. Januar 2027\)/);
  assert.equal((s.match(/<time datetime="2027-01-08">/g) || []).length, 2);
  assert.doesNotMatch(s, /TODO/);
  assert.doesNotMatch(s, /Ob jedes Land|Belegliste|Stelle:/, "what is open and the evidence stay out of the page");
  assert.deepEqual(articleMeta(`blog/${SLUG}/index.html`, s).en, { title: "E-invoicing: can my supplier «A &amp; B» receive?", desc: "How a public directory shows whether a supplier can receive &quot;e-invoices&quot;." });
  assert.throws(() => articlePage(FRAME, "Not a slug (1)", "2027-01-08", readArticle(FILE)), /slug/);
  assert.throws(() => articlePage(FRAME, SLUG, "2027-02-31", readArticle(FILE)), /date/);
});

test("BG-16 the call writes the article's folder and nothing else, changes nothing the second time, and the built page passes check 12", () => {
  const dir = mkdtempSync(join(tmpdir(), "blog-4249-"));
  try {
    for (const d of ["tools", "_src"]) cpSync(join(ROOT, d), join(dir, d), { recursive: true });
    rmSync(join(dir, "_src", "blog"), { recursive: true, force: true });
    const all = () => readdirSync(dir, { recursive: true }).map(String).filter((f) => statSync(join(dir, f)).isFile()).sort();
    const run = (tool, ...args) => { const r = spawnSync(process.execPath, [join(dir, "tools", tool), ...args], { encoding: "utf8" }); return { code: r.status, out: r.stdout + r.stderr }; };
    const file = join(dir, "tools", "fixtures", `${SLUG}.json`);
    const page = join(dir, "_src", "blog", SLUG, "index.html");
    const before = all();

    // a file that lacks a field writes nothing, nor does a file without a slug for a name
    const lacking = join(dir, "tools", "fixtures", "lacking.json");
    writeFileSync(lacking, FILE.replace(/^Title: .*\n/m, ""));
    const bad = run("blog.mjs", lacking);
    assert.equal(bad.code, 1);
    assert.match(bad.out, /English title/);
    assert.match(bad.out, /nothing written/);
    rmSync(lacking);
    const copy = join(dir, "tools", "fixtures", `${SLUG} (1).json`);
    writeFileSync(copy, FILE);
    assert.match(run("blog.mjs", copy).out, /slug/);
    rmSync(copy);
    assert.deepEqual(all(), before);

    const first = run("blog.mjs", file, "2027-01-08");
    assert.equal(first.code, 0, first.out);
    assert.match(first.out, /Ein Verzeichnis als Kartei/, "it names the idea of the picture still to draw");
    assert.match(first.out, /Ob jedes Land/, "it names what the article leaves open");
    assert.deepEqual(all().filter((f) => !before.includes(f)), [join("_src", "blog", SLUG, "index.html")]);
    const text = readFileSync(page, "utf8");
    const time = statSync(page).mtimeMs;
    // the second call names no date: the date of the page stays, whatever the day is
    const second = run("blog.mjs", file);
    assert.equal(second.code, 0, second.out);
    assert.match(second.out, /unchanged/);
    assert.equal(readFileSync(page, "utf8"), text);
    assert.equal(statSync(page).mtimeMs, time);

    // a page somebody changed by hand is not overwritten
    writeFileSync(page, text.replace("calls a minute", "calls per minute"));
    const third = run("blog.mjs", file);
    assert.equal(third.code, 1);
    assert.match(third.out, /nothing written/);
    assert.match(readFileSync(page, "utf8"), /calls per minute/);
    writeFileSync(page, text);

    // the next steps of README.md, «Blog»: the picture, the list, the pages of both languages; then check 12
    mkdirSync(join(dir, "assets", "blog"), { recursive: true });
    writeFileSync(join(dir, "assets", "blog", `${SLUG}.svg`), SVG);
    assert.equal(run("blog.mjs").code, 0);
    assert.equal(run("build-lang.mjs").code, 0);
    assert.deepEqual(compareIndex(dir), []);
    assert.deepEqual(compareBuild(dir), []);
    const files = { exists: (p) => existsSync(join(dir, p)), read: (p) => readFileSync(join(dir, p), "utf8") };
    for (const l of ["", "de/"]) assert.deepEqual(checkArticle(files.read(`${l}blog/${SLUG}/index.html`), `${l}blog/${SLUG}/index.html`, files, files.read(`${l}blog/index.html`)), [], l || "en");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("BG-17 without a date the first call takes today", () => {
  const dir = mkdtempSync(join(tmpdir(), "blog-4249-"));
  try {
    for (const d of ["tools", "_src"]) cpSync(join(ROOT, d), join(dir, d), { recursive: true });
    const day = () => new Date().toLocaleDateString("sv-SE");
    const from = day();
    const r = spawnSync(process.execPath, [join(dir, "tools", "blog.mjs"), join(dir, "tools", "fixtures", `${SLUG}.json`)], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const got = articleMeta("x", readFileSync(join(dir, "_src", "blog", SLUG, "index.html"), "utf8")).date;
    assert.ok([from, day()].includes(got), got);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
