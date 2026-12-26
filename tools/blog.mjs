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
// The index _src/blog/index.html is written by `node tools/blog.mjs` from the articles (newest first, both languages);
// without an article there is none. tools/check.mjs runs both. Tested by tools/blog.test.mjs.
import { readdirSync, readFileSync, writeFileSync, existsSync, statSync, rmSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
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

/**
 * The source of a new article: both languages, the date, the picture's place, one source and only placeholders «TODO»
 * to fill. Until every «TODO» is gone, check 12 of tools/check.mjs fails, so a skeleton never goes live by mistake.
 * @param {string} frame the page «Apps» as a source (head, header and footer are taken from it)
 * @param {string} slug lower-case letters, digits and hyphens: the address /blog/<slug>/ and the picture <slug>.svg
 * @param {string} date YYYY-MM-DD, the day it is published
 */
export function skeleton(frame, slug, date) {
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) throw new Error(`slug «${slug}»: only lower-case letters, digits and hyphens`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date))) throw new Error(`date «${date}»: YYYY-MM-DD`);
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
    head = head
      .replace(new RegExp(`(<meta property="og:title" lang="${l}" content=")[^"]*(">)`), "$1TODO title – MDB Group$2")
      .replace(new RegExp(`(<meta property="og:description" lang="${l}" content=")[^"]*(">)`), "$1TODO description$2")
      .replace(new RegExp(`<title lang="${l}">[^<]*</title>`), `<title lang="${l}">TODO title – MDB Group</title>`)
      .replace(new RegExp(`(<meta name="description" lang="${l}" content=")[^"]*(">)`), "$1TODO description$2");
  }
  const ld = (l) => `<script type="application/ld+json" lang="${l}">` + JSON.stringify({
    "@context": "https://schema.org", "@type": "BlogPosting", "@id": url + "#article", headline: "TODO title",
    datePublished: date, inLanguage: l, image: SITE + pic, mainEntityOfPage: url,
    author: { "@type": "Organization", "@id": `${SITE}/#organization`, name: "MDB Group s.r.o." },
    publisher: { "@id": `${SITE}/#organization` },
  }) + "</script>\n";
  head = head.replace("</head>", ld("en") + ld("de") + "</head>");
  const part = (l) => `<div lang="${l}">
<section class="pagehead"><div class="wrap"><h1>TODO title</h1><p class="meta"><time datetime="${date}">${LONG[l](date)}</time></p></div></section>
<section class="section"><div class="wrap"><div class="narrow">
<img class="post-pic" src="${pic}" alt="${WORDS[l].alt}" width="1200" height="630">
<p>TODO a paragraph; every paragraph names its source <a class="fn" href="#s1">[1]</a>.</p>
<p class="advice">${ADVICE[l]}</p>
<section class="sources"><h2>${WORDS[l].sources}</h2><ol><li id="s1"><a href="https://TODO.invalid/">TODO the public page that carries the statement</a></li></ol></section>
</div></div></section>
</div>`;
  return head + `<main id="main">\n<article class="post">\n${part("en")}\n${part("de")}\n</article>\n` + s.slice(b);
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
