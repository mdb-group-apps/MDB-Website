// The blog of the website (MDB-apps order 4123): what an article must carry, and the blog's index written from the
// articles. The steps of writing one are the skill `blog-artikel` in MDB-apps; this file only checks what it leaves.
//
// An article is a source _src/blog/<slug>/index.html with both languages, built like every page by
// tools/build-lang.mjs. On the built page of each language (checkArticle):
//   - one <article class="post"> with one h1 and one <time datetime="YYYY-MM-DD">;
//   - one block BlogPosting: headline = the h1, datePublished = the date shown, no dateModified (the page shows one
//     date), inLanguage = the page's language, the author an Organization (no person), image = the picture;
//   - the picture: <img class="post-pic"> with an alt text, an SVG file of the site under /assets/blog/, drawn by us,
//     without script and without a picture or link from outside;
//   - every paragraph and list item of the text carries a source mark <a class="fn" href="#sN">[N]</a> (the note on
//     advice excepted); the sources stand in <section class="sources"><ol><li id="sN">, numbered 1, 2, 3 …, each with a
//     link, each named by a mark;
//   - the note <p class="advice"> (information, not tax or legal advice, CLAUDE.md section 8 of MDB-apps);
//   - the blog's index of the language links it;
//   - no placeholder «TODO» is left.
// `node tools/blog.mjs new <slug> <YYYY-MM-DD>` writes the skeleton of a new article (skeleton()): both languages, the
// date, the place of the picture, one source, and placeholders «TODO» that keep check 12 red until they are filled.
// `node tools/blog.mjs <file.json> [YYYY-MM-DD]` writes the page of an article from the file the «Firma» offers as a
// download (MDB-apps order 4249): _src/blog/<slug>/index.html and nothing else; <slug> is the name of the file. Without
// a date it is today, or the date the page already has. The same file again changes nothing; a page that differs from
// what the file gives is never overwritten. The file's form is readArticle(); its text is information, never HTML.
// The index _src/blog/index.html is written by `node tools/blog.mjs` from the articles (newest first, both languages);
// without an article there is none. tools/check.mjs runs both. Tested by tools/blog.test.mjs.
import { readdirSync, readFileSync, writeFileSync, existsSync, statSync, rmSync, mkdirSync } from "node:fs";
import { join, dirname, basename } from "node:path";
import { fileURLToPath } from "node:url";

const SITE = "https://mdb-group.info";
const ENT = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };
const text = (h) => h.replace(/<[^>]+>/g, " ").replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (m) => ENT[m]).replace(/\s+/g, " ").trim();
const short = (s) => (s.length > 70 ? s.slice(0, 70) + "…" : s);

/**
 * Findings of one built article, as sentences; [] when it passes.
 * @param {string} html the built page
 * @param {string} path its path below the site, «blog/<slug>/index.html» or «de/blog/<slug>/index.html»
 * @param {{exists: (p: string) => boolean, read: (p: string) => string}} site files of the site by their address
 * @param {string} indexHtml the built index of the blog of the same language ("" when there is none)
 */
export function checkArticle(html, path, site, indexHtml) {
  const f = [];
  const lang = (html.match(/<html lang="([a-z]+)"/) || [])[1];
  const arts = html.match(/<article class="post">[\s\S]*?<\/article>/g) || [];
  if (arts.length !== 1) return [`${arts.length} <article class="post">, expected 1`];
  const art = arts[0];
  const h1 = [...art.matchAll(/<h1>([\s\S]*?)<\/h1>/g)].map((m) => text(m[1]));
  if (h1.length !== 1) f.push(`${h1.length} h1 in the article, expected 1`);
  const times = [...art.matchAll(/<time datetime="([^"]*)">/g)].map((m) => m[1]);
  if (times.length !== 1 || !/^\d{4}-\d{2}-\d{2}$/.test(times[0] || "")) f.push(`the article needs one <time datetime="YYYY-MM-DD"> (found ${times.join(", ") || "none"})`);

  // the structured data
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let data = null;
  try { data = blocks.length === 1 ? JSON.parse(blocks[0]) : null; } catch { /* below */ }
  if (!data || data["@type"] !== "BlogPosting") f.push("the article needs one block of structured data BlogPosting");
  else {
    if (data.headline !== h1[0]) f.push(`structured data headline «${data.headline}» is not the h1 «${h1[0]}»`);
    if (data.datePublished !== times[0]) f.push(`structured data datePublished ${data.datePublished} is not the date shown ${times[0]}`);
    if ("dateModified" in data) f.push("structured data dateModified: the page shows one date, so leave dateModified out");
    if (data.inLanguage !== lang) f.push(`structured data inLanguage ${data.inLanguage} is not the page's language ${lang}`);
    if (data.author?.["@type"] !== "Organization") f.push("structured data author must be the Organization, never a person");
  }

  // the picture
  const imgs = [...art.matchAll(/<img class="post-pic"([^>]*)>/g)].map((m) => m[1]);
  if (imgs.length !== 1) f.push(`${imgs.length} <img class="post-pic">, expected 1`);
  else {
    const src = (imgs[0].match(/\ssrc="([^"]*)"/) || [])[1] || "";
    const alt = (imgs[0].match(/\salt="([^"]*)"/) || [])[1] || "";
    if (!alt.trim()) f.push("the picture has no alt text");
    if (!/^\/assets\/blog\/[a-z0-9-]+\.svg$/.test(src)) f.push(`the picture ${src} is not an SVG under /assets/blog/ (pictures are drawn by us, F7)`);
    else if (!site.exists(src)) f.push(`the picture ${src} is missing`);
    else {
      const svg = site.read(src);
      if (/<script|\son[a-z]+=/i.test(svg)) f.push(`the picture ${src} holds a script`);
      if (/(?:href|src)="(?:https?:)?\/\//i.test(svg) || /url\((?:["']?)(?:https?:)?\/\//i.test(svg)) f.push(`the picture ${src} loads something from outside`);
    }
    if (data && data.image !== SITE + src) f.push(`structured data image ${data.image} is not the picture ${SITE + src}`);
  }

  // the sources and the marks
  const sec = art.match(/<section class="sources">([\s\S]*?)<\/section>/);
  const items = sec ? [...sec[1].matchAll(/<li id="s(\d+)">([\s\S]*?)<\/li>/g)].map((m) => ({ n: Number(m[1]), html: m[2] })) : [];
  if (!sec || items.length === 0) f.push('the article has no list of sources <section class="sources">');
  const nums = items.map((i) => i.n);
  if (nums.some((n, i) => n !== i + 1)) f.push(`the sources are numbered ${nums.join(", ")}, not 1, 2, 3 …`);
  for (const i of items) if (!/<a href="https?:\/\/[^"]+">/.test(i.html)) f.push(`source ${i.n} has no link`);
  const textPart = sec ? art.slice(0, art.indexOf(sec[0])) : art;
  const marks = [...textPart.matchAll(/<a class="fn" href="#s(\d+)">\[(\d+)\]<\/a>/g)];
  for (const m of marks) {
    if (m[1] !== m[2]) f.push(`the mark [${m[2]}] points to source ${m[1]}`);
    else if (!nums.includes(Number(m[1]))) f.push(`the mark [${m[2]}] has no source`);
  }
  const named = new Set(marks.map((m) => Number(m[1])));
  for (const n of nums) if (!named.has(n)) f.push(`source ${n} is named by no mark`);
  const afterHead = textPart.replace(/<section class="pagehead">[\s\S]*?<\/section>/, "");
  for (const m of afterHead.matchAll(/<(p|li)(\s[^>]*)?>([\s\S]*?)<\/\1>/g)) {
    if (/class="(advice|meta)"/.test(m[2] || "")) continue;
    if (!/<a class="fn" href="#s\d+">/.test(m[3])) f.push(`«${short(text(m[3]))}» carries no source mark`);
  }
  if (!/<p class="advice">[^<]+<\/p>/.test(art)) f.push('the article has no note on advice <p class="advice">');
  if (/TODO/.test(html)) f.push("the article still holds a placeholder «TODO» of its skeleton");

  // the index
  const href = "/" + path.replace(/index\.html$/, "");
  if (!indexHtml.includes(`href="${href}"`)) f.push(`the blog's index does not link ${href}`);
  return f;
}

/** The facts of an article from its source: its address, its date, and title and description per language. */
export function articleMeta(file, source) {
  const s = source.replace(/\r\n/g, "\n");
  const date = (s.match(/<time datetime="([^"]*)">/) || [])[1] || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`${file}: no date <time datetime="YYYY-MM-DD"> (${date || "none"})`);
  const per = (lang) => {
    const title = (s.match(new RegExp(`<title lang="${lang}">([^<]*)</title>`)) || [])[1];
    const desc = (s.match(new RegExp(`<meta name="description" lang="${lang}" content="([^"]*)">`)) || [])[1];
    if (!title || !desc) throw new Error(`${file}: no title or description for ${lang}`);
    return { title: title.replace(/ – MDB Group$/, ""), desc };
  };
  return { file, href: "/" + file.replace(/index\.html$/, ""), date, en: per("en"), de: per("de") };
}

const LONG = {
  en: (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
  de: (d) => new Date(d + "T12:00:00Z").toLocaleDateString("de-CH", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }),
};

/** The source of the blog's index: the frame with %POSTS% replaced by the list, newest first; null without an article. */
export function indexSource(metas, frame) {
  if (!metas.length) return null;
  const sorted = [...metas].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.href.localeCompare(b.href)));
  const items = sorted.flatMap((m) => ["en", "de"].map((l) =>
    `<li lang="${l}"><a href="${m.href}">${m[l].title}</a> <time datetime="${m.date}">${LONG[l](m.date)}</time><p>${m[l].desc}</p></li>`));
  return frame.replace("%POSTS%", `<ul class="posts">\n${items.join("\n")}\n</ul>`);
}

const ADVICE = {
  en: "This article is information, not tax or legal advice.",
  de: "Dieser Artikel ist eine Information, keine Steuer- oder Rechtsberatung.",
};
const WORDS = { en: { sources: "Sources", alt: "TODO alt text: what the drawing shows" }, de: { sources: "Quellen", alt: "TODO Alternativtext: was die Zeichnung zeigt" } };

/** A text as it stands in HTML, in an element or in an attribute. */
const esc = (t) => t.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const realDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().slice(0, 10) === d;

/**
 * The source of an article in the frame of the site: head, header and footer from the page «Apps», both languages.
 * @param {string} frame the page «Apps» as a source
 * @param {string} slug lower-case letters, digits and hyphens: the address /blog/<slug>/ and the picture <slug>.svg
 * @param {string} date YYYY-MM-DD, the day it is published
 * @param {Record<"en"|"de", {title: string, desc: string, alt: string, body: string, sources: string}>} per title,
 *   description and alt text as plain text; body and the list items of the sources as HTML
 */
function frameArticle(frame, slug, date, per) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error(`slug «${slug}»: only lower-case letters, digits and hyphens`);
  if (!realDate(date)) throw new Error(`date «${date}»: YYYY-MM-DD`);
  const s = frame.replace(/\r\n/g, "\n");
  const a = s.indexOf('<main id="main">');
  const b = s.indexOf("</main>");
  if (a < 0 || b < 0) throw new Error("the frame has no <main id=\"main\">");
  const url = `${SITE}/blog/${slug}/`;
  const pic = `/assets/blog/${slug}.svg`;
  let head = s.slice(0, a)
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">`)
    .replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${url}">`)
    .replace(/ aria-current="page"/g, "");
  for (const l of ["en", "de"]) {
    const title = `${esc(per[l].title)} – MDB Group`;
    const desc = esc(per[l].desc);
    head = head
      .replace(new RegExp(`(<meta property="og:title" lang="${l}" content=")[^"]*(">)`), (_, x, y) => x + title + y)
      .replace(new RegExp(`(<meta property="og:description" lang="${l}" content=")[^"]*(">)`), (_, x, y) => x + desc + y)
      .replace(new RegExp(`<title lang="${l}">[^<]*</title>`), () => `<title lang="${l}">${title}</title>`)
      .replace(new RegExp(`(<meta name="description" lang="${l}" content=")[^"]*(">)`), (_, x, y) => x + desc + y);
  }
  // «<» as an escape of JSON: no text ends the block or begins a tag in it
  const ld = (l) => `<script type="application/ld+json" lang="${l}">` + JSON.stringify({
    "@context": "https://schema.org", "@type": "BlogPosting", "@id": url + "#article", headline: per[l].title,
    datePublished: date, inLanguage: l, image: SITE + pic, mainEntityOfPage: url,
    author: { "@type": "Organization", "@id": `${SITE}/#organization`, name: "MDB Group s.r.o." },
    publisher: { "@id": `${SITE}/#organization` },
  }).replace(/</g, "\\u003c") + "</script>\n";
  head = head.replace("</head>", () => ld("en") + ld("de") + "</head>");
  const part = (l) => `<div lang="${l}">
<section class="pagehead"><div class="wrap"><h1>${esc(per[l].title)}</h1><p class="meta"><time datetime="${date}">${LONG[l](date)}</time></p></div></section>
<section class="section"><div class="wrap"><div class="narrow">
<img class="post-pic" src="${pic}" alt="${esc(per[l].alt)}" width="1200" height="630">
${per[l].body}
<p class="advice">${ADVICE[l]}</p>
<section class="sources"><h2>${WORDS[l].sources}</h2><ol>${per[l].sources}</ol></section>
</div></div></section>
</div>`;
  return head + `<main id="main">\n<article class="post">\n${part("en")}\n${part("de")}\n</article>\n` + s.slice(b);
}

/**
 * The source of a new article: both languages, the date, the picture's place, one source and only placeholders «TODO»
 * to fill. Until every «TODO» is gone, check 12 of tools/check.mjs fails, so a skeleton never goes live by mistake.
 * The parameters are those of frameArticle().
 */
export function skeleton(frame, slug, date) {
  const per = (l) => ({
    title: "TODO title", desc: "TODO description", alt: WORDS[l].alt,
    body: '<p>TODO a paragraph; every paragraph names its source <a class="fn" href="#s1">[1]</a>.</p>',
    sources: '<li id="s1"><a href="https://TODO.invalid/">TODO the public page that carries the statement</a></li>',
  });
  return frameArticle(frame, slug, date, { en: per("en"), de: per("de") });
}

// ---------- the article of the «Firma» (MDB-apps order 4249)

const MARK = /\[(\d+(?:\s*,\s*\d+)*)\]/g;
const marksOf = (t) => [...t.matchAll(MARK)].flatMap((m) => m[1].split(",").map((n) => Number(n.trim())));
/** What the «Firma» writes in place of an idea or an alt text that named an address or a file. */
const NOT_THERE = "offen (die Antwort nannte eine Adresse oder eine Datei)";
/** The lines around each language's text in the file. The page carries the website's own note (ADVICE). */
const FORM = {
  de: { name: "German", head: "Deutsch:", title: "Titel: ", desc: "Beschreibung: ", note: "Hinweis: Dieser Artikel ist eine Information und keine Steuer- oder Rechtsberatung.", alt: "Alt-Text: " },
  en: { name: "English", head: "English:", title: "Title: ", desc: "Description: ", note: "Note: This article is information and not tax or legal advice.", alt: "Alt text: " },
};

/**
 * The article in the file the «Firma» offers. In spite of its name «<slug>.json» the file holds no JSON: it is the
 * article's result, fixed lines of plain text, as src/core/roles/marketing/article.ts of MDB-Firma writes and reads
 * them (decided on MDB-apps order 4128, comment 8155161757). The file carries neither the slug nor a date.
 * Throws an Error that names the first field the page needs and the file lacks.
 */
export function readArticle(fileText) {
  const body = fileText.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\n+$/, "");
  if (/[\u0000-\u0009\u000b-\u001f\u007f]/.test(body)) throw new Error("the file holds a control character");
  const lines = body.split("\n");
  let at = 0;
  const lacks = (what, line) => new Error(`the file lacks the ${what} (line ${at + 1}, expected «${line}»)`);
  const after = (prefix, what) => {
    if (!(lines[at] ?? "").startsWith(prefix)) throw lacks(what, prefix);
    const value = lines[at].slice(prefix.length).replace(/\s+/g, " ").trim();
    if (value === "" || value === NOT_THERE) throw lacks(what, prefix + "…");
    at += 1;
    return value;
  };
  const line = (want, what) => { if (lines[at] !== want) throw lacks(what, want); at += 1; };
  const textOf = (l) => {
    const f = FORM[l];
    line(f.head, `${f.name} text`);
    const title = after(f.title, `${f.name} title`);
    const desc = after(f.desc, `${f.name} description`);
    line("Text:", `${f.name} text`);
    const end = lines.indexOf(f.note, at);
    if (end < 0) throw lacks(`${f.name} note on advice`, f.note);
    const blocks = lines.slice(at, end).map((x) => (x.startsWith("## ") ? { kind: "h", text: x.slice(3) } : x.startsWith("- ") ? { kind: "li", text: x.slice(2) } : { kind: "p", text: x }));
    if (!blocks.some((b) => b.kind !== "h") || blocks.some((b) => !b.text.trim())) throw lacks(`${f.name} text`, "a paragraph with its source");
    at = end + 1;
    return { title, desc, blocks, alt: after(f.alt, `${f.name} alt text`) };
  };

  after("Frage: ", "question");
  after("Belegliste: ", "id of the list of evidence");
  after("Entwurf: ", "id of the draft");
  const de = textOf("de");
  const en = textOf("en");
  line("Quellen:", "sources");
  const sources = [];
  for (; lines[at] !== undefined && lines[at] !== "Belege:"; at += 1) {
    const n = sources.length + 1;
    const m = lines[at].match(/^(\d+)\. (.*) \(gelesen am (\d{2})\.(\d{2})\.(\d{4})\)$/);
    if (!m || Number(m[1]) !== n) throw lacks(`sources, numbered 1, 2, 3 …`, `${n}. <address> (gelesen am dd.mm.yyyy)`);
    const day = `${m[5]}-${m[4]}-${m[3]}`;
    if (!/^https?:\/\/[^\s/]+\.[^\s/]+(?:\/\S*)?$/.test(m[2])) throw new Error(`source ${n} has no public address: «${short(m[2])}»`);
    if (!realDate(day)) throw new Error(`source ${n} has no day it was read: «${m[3]}.${m[4]}.${m[5]}»`);
    sources.push({ address: m[2], day });
  }
  if (!sources.length) throw lacks("sources", "1. <address> (gelesen am dd.mm.yyyy)");
  line("Belege:", "evidence");
  while (/^\d+\. /.test(lines[at] ?? "")) { at += 1; after("   Stelle: ", "quoted place of a statement"); }
  const picture = after("Bild: ", "idea of the picture");
  after("Wörter: ", "count of the words");
  const open = [];
  if (lines[at] === "Offen: keine") at += 1;
  else {
    line("Offen:", "line on what is open");
    for (; (lines[at] ?? "").startsWith("- "); at += 1) open.push(lines[at].slice(2));
  }

  // what check 12 asks of the text, said before a page is written
  for (const l of ["de", "en"]) {
    const { blocks } = { de, en }[l];
    const said = (b) => `the ${FORM[l].name} text, «${short(b.text)}»`;
    for (const b of blocks) {
      const marks = marksOf(b.text);
      if (b.kind !== "h" && !marks.length) throw new Error(`${said(b)}: names no source`);
      for (const n of marks) if (!(n >= 1 && n <= sources.length)) throw new Error(`${said(b)}: the mark [${n}] has no source`);
    }
    const named = new Set(blocks.flatMap((b) => marksOf(b.text)));
    for (let n = 1; n <= sources.length; n += 1) if (!named.has(n)) throw new Error(`the ${FORM[l].name} text names source ${n} nowhere`);
  }
  return { de, en, sources, picture, open };
}

/** The source of the page of an article as readArticle() gives it; frame, slug and date as in frameArticle(). */
export function articlePage(frame, slug, date, article) {
  const READ = { en: (d) => `read on ${d}`, de: (d) => `gelesen am ${d}` };
  const marked = (t) => esc(t.trim()).replace(MARK, (_, inner) => inner.split(",").map((n) => `<a class="fn" href="#s${Number(n)}">[${Number(n)}]</a>`).join(" "));
  const per = (l) => {
    const { title, desc, alt, blocks } = article[l];
    const body = blocks.flatMap((b, i) => {
      if (b.kind === "h") return [`<h2>${marked(b.text)}</h2>`];
      if (b.kind === "p") return [`<p>${marked(b.text)}</p>`];
      return [...(blocks[i - 1]?.kind === "li" ? [] : ["<ul>"]), `<li>${marked(b.text)}</li>`, ...(blocks[i + 1]?.kind === "li" ? [] : ["</ul>"])];
    }).join("\n");
    const sources = article.sources.map((s, i) => `<li id="s${i + 1}"><a href="${esc(s.address)}">${esc(s.address)}</a> (${READ[l](LONG[l](s.day))})</li>`).join("");
    return { title, desc, alt, body, sources };
  };
  return frameArticle(frame, slug, date, { en: per("en"), de: per("de") });
}

/** Writes the page of the article in `file` below `root`; says what it did, or throws and has written nothing. */
function writeFromFile(root, file, date) {
  const article = readArticle(readFileSync(file, "utf8"));
  const slug = basename(file).replace(/\.json$/, "");
  const rel = `_src/blog/${slug}/index.html`;
  const page = join(root, rel);
  const have = existsSync(page) ? readFileSync(page, "utf8").replace(/\r\n/g, "\n") : null;
  const day = date ?? (have === null ? new Date().toLocaleDateString("sv-SE") : articleMeta(rel, have).date);
  const want = articlePage(readFileSync(join(root, "_src", "apps", "index.html"), "utf8"), slug, day, article);
  if (have !== null && have !== want) throw new Error(`${rel} stands already and is not what this file gives; delete it to make it anew`);
  if (have === null) {
    mkdirSync(dirname(page), { recursive: true });
    writeFileSync(page, want);
  }
  return [
    have === null ? `${rel} written, dated ${day}` : `${rel} unchanged`,
    `the picture assets/blog/${slug}.svg is drawn by us: ${article.picture}`,
    ...article.open.map((o) => `left open by the article: ${o}`),
  ];
}

/** Every article source below _src/blog/, as paths below _src/ with «/». */
export function articleFiles(root) {
  const dir = join(root, "_src", "blog");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((n) => statSync(join(dir, n)).isDirectory() && existsSync(join(dir, n, "index.html"))).sort().map((n) => `blog/${n}/index.html`);
}

const BLOG_DESC = {
  en: "Articles by MDB Group about checking business partners in official registers.",
  de: "Artikel von MDB Group zur Prüfung von Geschäftspartnern in amtlichen Registern.",
};

/** The frame of the index, from the page «Apps» (head, header and footer), with the blog's own head and title. */
export function indexFrame(root) {
  const apps = readFileSync(join(root, "_src", "apps", "index.html"), "utf8").replace(/\r\n/g, "\n");
  const a = apps.indexOf('<main id="main">');
  const b = apps.indexOf("</main>") + "</main>".length;
  let head = apps.slice(0, a)
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${SITE}/blog/">`)
    .replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${SITE}/blog/">`)
    .replace(/<nav aria-label="Main">([\s\S]*?)<\/nav>/, (m) => m.replace(/ aria-current="page"/g, ""));
  for (const l of ["en", "de"]) {
    head = head
      .replace(new RegExp(`(<meta property="og:title" lang="${l}" content=")[^"]*(">)`), "$1Blog – MDB Group$2")
      .replace(new RegExp(`(<meta property="og:description" lang="${l}" content=")[^"]*(">)`), `$1${BLOG_DESC[l]}$2`)
      .replace(new RegExp(`<title lang="${l}">[^<]*</title>`), `<title lang="${l}">Blog – MDB Group</title>`)
      .replace(new RegExp(`(<meta name="description" lang="${l}" content=")[^"]*(">)`), `$1${BLOG_DESC[l]}$2`);
  }
  const main = '<main id="main">\n<section class="pagehead"><div class="wrap"><h1>Blog</h1></div></section>\n' +
    '<section class="section"><div class="wrap"><div class="narrow">\n%POSTS%\n</div></div></section>\n</main>';
  return head + main + apps.slice(b);
}

/** The index as it should stand, or null when there is no article. */
export function wantedIndex(root) {
  const metas = articleFiles(root).map((f) => articleMeta(f, readFileSync(join(root, "_src", f), "utf8")));
  return indexSource(metas, metas.length ? indexFrame(root) : "");
}

/** Findings when _src/blog/index.html is not what the articles give. */
export function compareIndex(root) {
  const file = join(root, "_src", "blog", "index.html");
  const want = wantedIndex(root);
  const have = existsSync(file) ? readFileSync(file, "utf8").replace(/\r\n/g, "\n") : null;
  if (want === null) return have === null ? [] : ["_src/blog/index.html stands without an article (node tools/blog.mjs removes it)"];
  if (have !== want) return ["_src/blog/index.html is not what the articles give (node tools/blog.mjs writes it)"];
  return [];
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  if (process.argv[2] === "new") {
    const [slug, date] = process.argv.slice(3);
    const file = join(root, "_src", "blog", slug || "", "index.html");
    if (existsSync(file)) throw new Error(`${file} exists already`);
    const out = skeleton(readFileSync(join(root, "_src", "apps", "index.html"), "utf8"), slug || "", date || "");
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, out);
    console.log(`blog: skeleton written to _src/blog/${slug}/index.html; the picture goes to assets/blog/${slug}.svg`);
  } else if (/\.json$/.test(process.argv[2] ?? "")) {
    try {
      for (const x of writeFromFile(root, process.argv[2], process.argv[3])) console.log(`blog: ${x}`);
    } catch (e) {
      console.log(`FAIL: ${e.message}; nothing written`);
      process.exitCode = 1;
    }
  } else if (process.argv.includes("--check")) {
    const f = compareIndex(root);
    for (const x of f) console.log("FAIL: " + x);
    if (f.length) process.exitCode = 1;
    else console.log(`blog: index up to date (${articleFiles(root).length} article(s))`);
  } else {
    const want = wantedIndex(root);
    const file = join(root, "_src", "blog", "index.html");
    if (want === null) { if (existsSync(file)) rmSync(file); console.log("blog: no article, no index"); }
    else { writeFileSync(file, want); console.log(`blog: index written, ${articleFiles(root).length} article(s)`); }
  }
}
