// Structured data (schema.org, JSON-LD) and llms.txt say only what the pages already say (MDB-apps order 4115, part 1).
// Used by tools/check.mjs, tested by tools/seo.test.mjs. No packages, no network.
//
// A block of structured data passes when it parses, names https://schema.org and the expected type, stands once in the
// page, and each of its values stands on the page: a text in the page's text (the body without tags, and the meta
// description), a link among the page's own links (href, src, canonical) or, for an address of this site, as a file.
// The keys of a schema.org class (CLASS_KEYS) are no facts of the page and are not read. Only in an article
// (BlogPosting) the dates (ARTICLE_DATES) are left out here: the page shows them in another form than they are written,
// and tools/blog.mjs compares datePublished with the page's <time datetime> and refuses dateModified (order 4123).

const SITE = "https://mdb-group.info";
const CLASS_KEYS = new Set(["@context", "@type", "@id", "applicationCategory", "inLanguage"]);
const ARTICLE_DATES = new Set(["datePublished", "dateModified"]);

const ENTITIES = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };
const decode = (s) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENTITIES[m]);
const squash = (s) => s.replace(/\s+/g, " ").trim();
const WORD = /[\p{L}\p{N}]/u;

/** Does the value stand in the text as a whole, not as a part of a longer number or word («0» is not in «10»)? */
export function standsIn(text, value) {
  if (!value) return false;
  for (let i = text.indexOf(value); i >= 0; i = text.indexOf(value, i + 1)) {
    const before = text[i - 1] ?? " ";
    const after = text[i + value.length] ?? " ";
    if (!(WORD.test(value[0]) && WORD.test(before)) && !(WORD.test(value.at(-1)) && WORD.test(after))) return true;
  }
  return false;
}

/** The text a reader sees: the body without scripts, styles and tags, and the meta description. */
export function pageText(html) {
  const desc = (html.match(/<meta name="description" content="([^"]*)">/) || [])[1] || "";
  const body = html.slice(Math.max(0, html.indexOf("<body")))
    .replace(/<script[\s\S]*?<\/script>/g, " ")
    .replace(/<style[\s\S]*?<\/style>/g, " ")
    .replace(/<[^>]+>/g, " ");
  // a tag becomes a space, but no space stays before a punctuation mark: «<b>A</b>, B» reads «A, B»
  return squash(decode(body + " " + desc)).replace(/ ([,.;:?!)])/g, "$1");
}

/** The text of each block <script type="application/ld+json"> of the page, in order. */
export function structuredData(html) {
  return [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
}

const linksOf = (html) => new Set([...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => decode(m[1])));

/** Is this address a file of the site, or a link of the page? */
function linkKnown(url, links, exists) {
  if (links.has(url)) return true;
  if (url.startsWith(SITE + "/")) return exists(url.slice(SITE.length).replace(/#.*$/, "") || "/");
  return false;
}

function leaves(value, path, out) {
  if (Array.isArray(value)) value.forEach((v, i) => leaves(v, `${path}[${i}]`, out));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) if (!CLASS_KEYS.has(k)) leaves(v, path ? `${path}.${k}` : k, out);
  } else out.push([path, String(value)]);
  return out;
}

/**
 * Findings of the structured data of one page, as sentences; [] when it passes.
 * @param {string} html the page
 * @param {string} type the expected @type
 * @param {(path: string) => boolean} exists whether a path of the site («/apps/») is a file
 */
export function checkStructuredData(html, type, exists) {
  const blocks = structuredData(html);
  if (blocks.length === 0) return [`no structured data (expected ${type})`];
  if (blocks.length > 1) return [`${blocks.length} blocks of structured data, expected 1`];
  let data;
  try { data = JSON.parse(blocks[0]); } catch (e) { return [`structured data does not parse: ${e.message}`]; }
  const findings = [];
  if (data["@context"] !== "https://schema.org") findings.push(`structured data without @context https://schema.org`);
  if (data["@type"] !== type) findings.push(`structured data of type ${data["@type"]}, expected ${type}`);
  const text = pageText(html);
  const links = linksOf(html);
  for (const [path, value] of leaves(data, "", [])) {
    if (type === "BlogPosting" && ARTICLE_DATES.has(path)) continue;
    const ok = /^https?:\/\//.test(value) ? linkKnown(value, links, exists) : standsIn(text, squash(value));
    if (!ok) findings.push(`structured data ${path}: «${value}» does not stand on the page`);
  }
  return findings;
}

/**
 * Findings of llms.txt (the form of llmstxt.org), as sentences; [] when it passes.
 * Each sentence of the summary and of the paragraphs stands in the text of a page; each link is a file of the site or
 * a link that a page already names. The note after a link and a list line without a link (the contact line) are read
 * word by word: each address (https://…, an e-mail) stands on a page as a whole, and each other word stands on a page.
 * @param {string} text the file
 * @param {string[]} texts the page texts (pageText) of the site
 * @param {(path: string) => boolean} exists whether a path of the site is a file
 * @param {Iterable<string>} named the links the pages name
 */
export function checkLlms(text, texts, exists, named) {
  const findings = [];
  const lines = text.replace(/\r/g, "").split("\n");
  const first = lines.find((l) => l.trim());
  if (!first || !/^# \S/.test(first)) findings.push("llms.txt does not begin with a title «# …»");
  if (!lines.some((l) => /^> \S/.test(l))) findings.push("llms.txt has no summary «> …»");
  const all = texts.map(squash).join(" \u0000 ");
  const words = new Set(all.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
  const links = new Set(named);
  const readNote = (note) => {
    const addresses = note.match(/https?:\/\/[^\s)]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) || [];
    for (const a of addresses) if (!standsIn(all, a) && !linkKnown(a, links, exists)) findings.push(`llms.txt: «${a}» stands on no page`);
    let rest = note;
    for (const a of addresses) rest = rest.replace(a, " ");
    for (const w of new Set(rest.match(/[\p{L}\p{N}]+/gu) || [])) if (!words.has(w.toLowerCase())) findings.push(`llms.txt: the word «${w}» stands on no page`);
  };
  for (const line of lines) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    if (t.startsWith("- ")) {
      for (const m of t.matchAll(/\]\(([^)]+)\)/g)) if (!linkKnown(m[1], links, exists)) findings.push(`llms.txt links ${m[1]}, which is no page of the site and no link of a page`);
      readNote(t.slice(2).replace(/\[[^\]]*\]\([^)]+\)/g, " "));
      continue;
    }
    const prose = t.replace(/^>\s*/, "");
    for (const s of prose.split(/(?<=\.)\s+/)) if (s && !standsIn(all, squash(s))) findings.push(`llms.txt: «${s}» stands on no page`);
  }
  return findings;
}
