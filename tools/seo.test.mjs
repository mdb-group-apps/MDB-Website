// Tests of tools/seo.mjs (MDB-apps order 4115, part 1): the structured data of a page and llms.txt say only what the
// pages already say. Run: node --test tools/seo.test.mjs (no packages, no network).
import { test } from "node:test";
import assert from "node:assert/strict";
import { pageText, structuredData, checkStructuredData, checkLlms } from "./seo.mjs";

const page = (ld, body = "<p>MDB Group s.r.o. builds apps in Bratislava.</p>") =>
  `<html><head><meta name="description" content="A short description of the page.">` +
  `<link rel="canonical" href="https://mdb-group.info/apps/x/">` +
  (ld === undefined ? "" : `<script type="application/ld+json">${typeof ld === "string" ? ld : JSON.stringify(ld)}</script>`) +
  `</head><body>${body}<a href="https://example.org/listed">x</a><script src="/assets/lang.js"></script></body></html>`;
const exists = (path) => ["/", "/apps/", "/apps/x/", "/logo.png"].includes(path);

test("SD-1 the page text holds the body without tags and the meta description", () => {
  const t = pageText(page(undefined, "<p>One <b>two</b>\n three</p>"));
  assert.match(t, /One two three/);
  assert.match(t, /A short description of the page\./);
});

test("SD-2 a page without a block has no structured data", () => {
  assert.deepEqual(structuredData(page(undefined)), []);
});

test("SD-3 a block whose values all stand on the page passes", () => {
  const ld = { "@context": "https://schema.org", "@type": "Organization", name: "MDB Group s.r.o.", url: "https://mdb-group.info/apps/x/", logo: "https://mdb-group.info/logo.png", sameAs: ["https://example.org/listed"], description: "A short description of the page." };
  assert.deepEqual(checkStructuredData(page(ld), "Organization", exists), []);
});

test("SD-4 a block that does not parse is a finding", () => {
  const f = checkStructuredData(page("{not json"), "Organization", exists);
  assert.equal(f.length, 1);
  assert.match(f[0], /does not parse/);
});

test("SD-5 a value that is not on the page is a finding, with the key", () => {
  const ld = { "@context": "https://schema.org", "@type": "SoftwareApplication", name: "MDB Group s.r.o.", offers: { "@type": "Offer", price: "0" } };
  const f = checkStructuredData(page(ld), "SoftwareApplication", exists);
  assert.equal(f.length, 1);
  assert.match(f[0], /offers\.price/);
});

test("SD-6 a link that is neither on the page nor a file of the site is a finding", () => {
  const ld = { "@context": "https://schema.org", "@type": "Organization", name: "MDB Group s.r.o.", sameAs: ["https://example.org/elsewhere"], logo: "https://mdb-group.info/missing.png" };
  const f = checkStructuredData(page(ld), "Organization", exists);
  assert.equal(f.length, 2);
});

test("SD-7 the wrong type, a missing context or two blocks are findings", () => {
  assert.match(checkStructuredData(page({ "@context": "https://schema.org", "@type": "Thing", name: "MDB Group s.r.o." }), "Organization", exists)[0], /type/);
  assert.match(checkStructuredData(page({ "@type": "Organization", name: "MDB Group s.r.o." }), "Organization", exists)[0], /@context/);
  const two = page({ "@context": "https://schema.org", "@type": "Organization", name: "MDB Group s.r.o." }).replace("</head>", `<script type="application/ld+json">{}</script></head>`);
  assert.match(checkStructuredData(two, "Organization", exists)[0], /2 blocks/);
  assert.match(checkStructuredData(page(undefined), "Organization", exists)[0], /no structured data/);
});

test("SD-8 the keys of a schema.org class (type, id, category, language) are not read as facts of the page", () => {
  const ld = { "@context": "https://schema.org", "@type": "SoftwareApplication", "@id": "https://mdb-group.info/#app", name: "MDB Group s.r.o.", applicationCategory: "BusinessApplication", inLanguage: ["en", "de"], publisher: { "@id": "https://mdb-group.info/#organization" } };
  assert.deepEqual(checkStructuredData(page(ld), "SoftwareApplication", exists), []);
});

const llms = (s) => checkLlms(s, ["A short description of the page.", "MDB Group s.r.o. builds apps in Bratislava.", "Contact: write to page@mdb-group.info."], exists, ["https://example.org/listed"]);

test("LT-1 a file of the form of llmstxt.org whose sentences stand on a page passes", () => {
  const s = "# MDB Group\n\n> A short description of the page.\n\nMDB Group s.r.o. builds apps in Bratislava.\n\n## Pages\n\n- [Apps](https://mdb-group.info/apps/): the apps of MDB Group\n- [Listed](https://example.org/listed)\n";
  assert.deepEqual(llms(s), []);
});

test("LT-2 no title, no summary, a sentence that stands on no page: each a finding", () => {
  const f = llms("MDB Group\n\nWe are the best in the world.\n");
  assert.equal(f.length, 3);
  assert.ok(f.some((x) => /title/.test(x)));
  assert.ok(f.some((x) => /summary/.test(x)));
  assert.ok(f.some((x) => /best in the world/.test(x)));
});

test("LT-3 a link to a missing page of the site, or to an address no page names, is a finding", () => {
  const s = "# MDB Group\n\n> A short description of the page.\n\n- [Gone](https://mdb-group.info/gone/)\n- [Other](https://example.org/other)\n";
  assert.equal(llms(s).length, 2);
});

test("SD-9 a value stands on the page only as a whole: «0» inside «10» or «MDB Grou» inside «MDB Group» is a finding", () => {
  const body = "<p>MDB Group s.r.o. builds apps in Bratislava. Up to 10 numbers.</p>";
  const ld = (price, name = "MDB Group s.r.o.") => ({ "@context": "https://schema.org", "@type": "SoftwareApplication", name, offers: { "@type": "Offer", price } });
  assert.match(checkStructuredData(page(ld("0"), body), "SoftwareApplication", exists)[0], /offers\.price/);
  assert.match(checkStructuredData(page(ld("10", "MDB Grou"), body), "SoftwareApplication", exists)[0], /name/);
  assert.deepEqual(checkStructuredData(page(ld("10"), body), "SoftwareApplication", exists), []);
});

test("LT-4 the note after a link and a line without a link are read: a word, an address or a number no page has is a finding", () => {
  const head = "# MDB Group\n\n> A short description of the page.\n\n";
  assert.deepEqual(llms(head + "- [Apps](https://mdb-group.info/apps/): the apps of MDB Group in Bratislava\n- Contact: page@mdb-group.info\n"), [], "words and an address the pages have");
  const f = llms(head + "- [Apps](https://mdb-group.info/apps/): free apps of MDB Group\n- Contact: sales@mdb-group.info\n- [Listed](https://example.org/listed): 24 apps\n");
  assert.equal(f.length, 3, f.join(" | "));
  assert.ok(f.some((x) => /«free»/.test(x)));
  assert.ok(f.some((x) => /sales@mdb-group\.info/.test(x)));
  assert.ok(f.some((x) => /«24»/.test(x)));
});

test("SD-10 the page text has no space before a punctuation mark that follows a tag, as a reader sees it", () => {
  const t = pageText(page(undefined, "<p>Open <b>Customize</b>, then <code>B</code>. Step by step: <a href=\"/x/\">Connect</a>.</p>"));
  assert.match(t, /Open Customize, then B\. Step by step: Connect\./);
});

test("SD-11 a date stands on the page like any value; only the dates of an article (BlogPosting) are left to tools/blog.mjs", () => {
  const faq = { "@context": "https://schema.org", "@type": "FAQPage", name: "MDB Group s.r.o.", datePublished: "1999-01-01", dateModified: "1999-01-02" };
  const f = checkStructuredData(page(faq), "FAQPage", exists);
  assert.equal(f.length, 2, f.join(" | "));
  assert.ok(f.some((x) => /datePublished: «1999-01-01»/.test(x)) && f.some((x) => /dateModified: «1999-01-02»/.test(x)), f.join(" | "));
  const post = { ...faq, "@type": "BlogPosting" };
  assert.deepEqual(checkStructuredData(page(post), "BlogPosting", exists), []);
});
