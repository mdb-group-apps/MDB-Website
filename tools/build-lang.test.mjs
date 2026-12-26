// Tests of tools/build-lang.mjs (MDB-apps order 4115, part 3): one source page with both languages becomes an English
// page at the old address and a German page under /de/. Run: node --test tools/build-lang.test.mjs (no packages).
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { buildPage, outPath, pageUrl } from "./build-lang.mjs";

const sha = (t) => "'sha256-" + createHash("sha256").update(t, "utf8").digest("base64") + "'";
const SWITCH = "<script>(function(){var l=null;try{l=localStorage.getItem('lang')}catch(e){}})();</script>";
const src = (body, extraHead = "") => `<!DOCTYPE html>
<html lang="en">
<head>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-old='; style-src 'sha256-old='; base-uri 'none'; form-action 'none'">
<link rel="canonical" href="https://mdb-group.info/apps/x/">
<meta property="og:url" content="https://mdb-group.info/apps/x/">
<title lang="en">X – MDB Group</title>
<title lang="de">X – MDB Group (de)</title>
<meta name="description" lang="en" content="An English description.">
<meta name="description" lang="de" content="Eine deutsche Beschreibung.">
${extraHead}<style>body{color:red}</style>
${SWITCH}
</head>
<body>
<header><nav aria-label="Main"><a href="/"><span lang="en">Home</span><span lang="de">Start</span></a><a href="/apps/">Apps</a></nav>
<div class="lang" role="group" aria-label="Language"><button type="button" data-l="en">EN</button><button type="button" data-l="de">DE</button></div>
</header>
${body}
<script src="/assets/lang.js"></script>
</body>
</html>
`;
const PAGES = new Set(["index.html", "apps/index.html", "apps/x/index.html", "privacy.html"]);

test("BL-1 the address of each output: English at the old place, German under de/", () => {
  assert.equal(outPath("index.html", "en"), "index.html");
  assert.equal(outPath("index.html", "de"), "de/index.html");
  assert.equal(outPath("apps/x/index.html", "de"), "de/apps/x/index.html");
  assert.equal(pageUrl("apps/x/index.html", "de"), "https://mdb-group.info/de/apps/x/");
  assert.equal(pageUrl("privacy.html", "en"), "https://mdb-group.info/privacy.html");
});

test("BL-2 each output keeps only its language: blocks, spans, nested elements and head tags of the other go", () => {
  const body = '<main><div lang="en"><h1>Title</h1><div><p>One</p></div></div>\n<div lang="de"><h1>Titel</h1><div><div>Eins</div></div></div></main>';
  const en = buildPage(src(body), "apps/x/index.html", "en", PAGES);
  const de = buildPage(src(body), "apps/x/index.html", "de", PAGES);
  assert.match(en, /<h1>Title<\/h1>/);
  assert.doesNotMatch(en, /Titel|Eins|Start|deutsche|\(de\)/);
  assert.match(de, /<h1>Titel<\/h1><div><div>Eins<\/div><\/div><\/div><\/main>/);
  assert.doesNotMatch(de, /Title<|One|>Home<|English/);
  assert.equal((de.match(/<h1>/g) || []).length, 1);
});

test("BL-3 the html element names the language and the class the stylesheets read; head tags lose their lang", () => {
  const de = buildPage(src(""), "apps/x/index.html", "de", PAGES);
  assert.match(de, /<html lang="de" class="js de">/);
  assert.match(de, /<title>X – MDB Group \(de\)<\/title>/);
  assert.match(de, /<meta name="description" content="Eine deutsche Beschreibung.">/);
  assert.match(buildPage(src(""), "apps/x/index.html", "en", PAGES), /<html lang="en" class="js en">/);
});

test("BL-4 the switch script and lang.js go; the policy names exactly the inline scripts and styles left", () => {
  const ld = '<script type="application/ld+json">{"a":1}</script>\n';
  for (const lang of ["en", "de"]) {
    const out = buildPage(src("", ld), "apps/x/index.html", lang, PAGES);
    assert.doesNotMatch(out, /localStorage|lang\.js/);
    const csp = out.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)[1];
    assert.match(csp, /script-src 'none'/);
    assert.match(csp, new RegExp(`style-src ${sha("body{color:red}").replace(/[+/=]/g, "\\$&")}`));
  }
  const withExternal = src("<script src=\"/assets/try.js\"></script>");
  assert.match(buildPage(withExternal, "apps/x/index.html", "en", PAGES), /script-src 'self'/);
});

test("BL-5 canonical, og:url and the three alternates name the page of each language", () => {
  const de = buildPage(src(""), "apps/x/index.html", "de", PAGES);
  assert.match(de, /<link rel="canonical" href="https:\/\/mdb-group\.info\/de\/apps\/x\/">/);
  assert.match(de, /<meta property="og:url" content="https:\/\/mdb-group\.info\/de\/apps\/x\/">/);
  for (const [hl, url] of [["en", "/apps/x/"], ["de", "/de/apps/x/"], ["x-default", "/apps/x/"]]) {
    assert.match(de, new RegExp(`<link rel="alternate" hreflang="${hl}" href="https://mdb-group\\.info${url}">`));
  }
});

test("BL-6 the switch becomes two links, the page's own language marked as current", () => {
  const de = buildPage(src(""), "apps/x/index.html", "de", PAGES);
  assert.match(de, /<div class="lang" role="group" aria-label="Sprache"><a href="\/apps\/x\/" hreflang="en">EN<\/a><a href="\/de\/apps\/x\/" hreflang="de" aria-current="page">DE<\/a><\/div>/);
  const en = buildPage(src(""), "apps/x/index.html", "en", PAGES);
  assert.match(en, /<div class="lang" role="group" aria-label="Language"><a href="\/apps\/x\/" hreflang="en" aria-current="page">EN<\/a><a href="\/de\/apps\/x\/" hreflang="de">DE<\/a><\/div>/);
});

test("BL-7 in German, links to pages go to their German page; files, anchors, mail and other sites stay", () => {
  const body = '<main><div lang="de"><a href="/">a</a><a href="index.html">b</a><a href="/privacy.html#s3">c</a><a href="/apps/">d</a>' +
    '<a href="#top">e</a><a href="/assets/x.pdf">f</a><a href="mailto:a@b.c">g</a><a href="https://b2b.mdb-group.info/docs">h</a><img src="/og-image.png"></div></main>';
  const de = buildPage(src(body), "index.html", "de", PAGES);
  for (const h of ['href="/de/"', 'href="/de/privacy.html#s3"', 'href="/de/apps/"', 'href="#top"', 'href="/assets/x.pdf"', 'href="mailto:a@b.c"', 'href="https://b2b.mdb-group.info/docs"', 'src="/og-image.png"']) assert.ok(de.includes(h), h);
  assert.equal((de.match(/href="\/de\/"/g) || []).length, 3); // «/», «index.html» and the menu's «/»
  const en = buildPage(src(body.replace('lang="de"', 'lang="en"')), "index.html", "en", PAGES);
  assert.match(en, /<a href="\/">a<\/a><a href="index\.html">b<\/a>/);
});

test("BL-8 a source without its German title or description is refused, with the page named", () => {
  const s = src("").replace(/<title lang="de">[^<]*<\/title>\n/, "");
  assert.throws(() => buildPage(s, "apps/x/index.html", "de", PAGES), /apps\/x\/index\.html.*title/);
});
