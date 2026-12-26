// One source page with both languages becomes two pages (MDB-apps order 4115, part 3): English at the old address,
// German under /de/. The sources lie in _src/, which GitHub Pages does not serve (its Jekyll leaves out folders that
// begin with «_»); every text stays in one place, English and German side by side, as before.
//
//   node tools/build-lang.mjs           writes every page from _src/
//   node tools/build-lang.mjs --check   exit 1 when a page differs from what it would write, or a German page has no source
//
// For each language the build:
//   - drops every element of the other language (an element with lang="de" or lang="en"; nested elements of the same
//     tag counted; meta and link alone), also in the head, where each source carries <title> and
//     <meta name="description"> once per language;
//   - writes <html lang="xx" class="js xx">: the stylesheets show one language under that class, as the old switch set it;
//   - removes the old switch script (inline, and /assets/lang.js) and turns the switch into two links, the page's own
//     language marked aria-current="page";
//   - sets canonical and og:url to the page of the language, and adds rel="alternate" for en, de and x-default (en);
//   - in German, points links to a page of the site at its German page (files, anchors, mail and other sites stay);
//   - writes the Content-Security-Policy's script-src and style-src from the inline scripts and styles left (hashes)
//     and 'self' for files of the site; 'none' when there is none;
//   - with a site token in _src/analytics.json (MDB-apps order 4115, part 6), loads the beacon of Cloudflare Web
//     Analytics before </body> of every page and allows it and its address in script-src and connect-src; without a
//     token (today) nothing of it is in any page. The token is read only when the privacy text names the measuring.
// Tested by tools/build-lang.test.mjs; tools/check.mjs compares the pages with the build.
import { createHash } from "node:crypto";
import { readdirSync, statSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, relative, sep, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const SITE = "https://mdb-group.info";
const LANGS = ["en", "de"];
const VOID = new Set(["meta", "link", "br", "img", "input", "hr", "source"]);
const SWITCH_IN = '<div class="lang" role="group" aria-label="Language"><button type="button" data-l="en">EN</button><button type="button" data-l="de">DE</button></div>';

/** Where the page of a source file lies, for a language. */
export const outPath = (file, lang) => (lang === "en" ? file : `de/${file}`);

/** The address of the page of a source file, for a language. */
export function pageUrl(file, lang) {
  const path = file === "index.html" ? "" : file.replace(/(^|\/)index\.html$/, "$1");
  return `${SITE}/${lang === "de" ? "de/" : ""}${path}`;
}
const sitePath = (file, lang) => pageUrl(file, lang).slice(SITE.length);

function dropLang(html, other) {
  const re = new RegExp(`<([a-zA-Z][a-zA-Z0-9]*)\\b[^>]*\\slang="${other}"[^>]*>`, "g");
  let out = html;
  let m;
  while ((m = re.exec(out))) {
    const tag = m[1].toLowerCase();
    if (tag === "html") continue;
    const start = m.index;
    let end;
    if (VOID.has(tag)) end = start + m[0].length;
    else {
      const tok = new RegExp(`<(/?)${tag}\\b[^>]*>`, "gi");
      tok.lastIndex = start + m[0].length;
      let depth = 1;
      let t;
      while ((t = tok.exec(out))) {
        depth += t[1] ? -1 : 1;
        if (depth === 0) { end = t.index + t[0].length; break; }
      }
      if (end === undefined) throw new Error(`no end of <${tag} lang="${other}">`);
    }
    if ((start === 0 || out[start - 1] === "\n") && out[end] === "\n") end++;
    out = out.slice(0, start) + out.slice(end);
    re.lastIndex = start;
  }
  return out;
}

const sha = (text) => "'sha256-" + createHash("sha256").update(text, "utf8").digest("base64") + "'";

const BEACON = "https://static.cloudflareinsights.com/beacon.min.js";
const BEACON_TO = "https://cloudflareinsights.com";
const TOKEN_FORM = /^[A-Za-z0-9]{16,64}$/;

/**
 * The site token of Cloudflare Web Analytics from _src/analytics.json, or "" when none is set (MDB-apps order 4115,
 * part 6). A token is read only when the privacy text names «Cloudflare Web Analytics» in English and in German, so
 * nothing measures before the text Marco released stands on the site. The token is public in every page; no secret.
 * @param {string} config the text of _src/analytics.json
 * @param {string} privacy the source of _src/privacy.html
 */
export function analyticsToken(config, privacy) {
  const token = String(JSON.parse(config).cloudflareWebAnalyticsToken ?? "");
  if (!token) return "";
  if (!TOKEN_FORM.test(token)) throw new Error("_src/analytics.json: the token is not 16 to 64 letters and digits");
  for (const lang of LANGS) {
    if (!/Cloudflare Web Analytics/.test(dropLang(privacy.replace(/\r\n/g, "\n"), lang === "en" ? "de" : "en"))) {
      throw new Error(`_src/analytics.json sets a token, but the privacy text (${lang}) does not name Cloudflare Web Analytics`);
    }
  }
  return token;
}

function writePolicy(html, analytics) {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => sha(m[1]));
  if (/<script src="\//.test(html)) scripts.push("'self'");
  if (analytics) scripts.push(BEACON);
  const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map((m) => sha(m[1]));
  if (/<link rel="stylesheet" href="\//.test(html)) styles.push("'self'");
  return html.replace(/(<meta http-equiv="Content-Security-Policy" content=")([^"]+)(">)/, (all, a, csp, b) => {
    const parts = csp.split(";").map((x) => x.trim()).filter(Boolean).map((x) => {
      const key = x.split(/\s+/)[0];
      if (key === "script-src") return `script-src ${scripts.join(" ") || "'none'"}`;
      if (key === "style-src") return `style-src ${styles.join(" ") || "'none'"}`;
      if (key === "connect-src" && analytics) return `${x} ${BEACON_TO}`;
      return x;
    });
    if (analytics && !parts.some((x) => x.startsWith("connect-src"))) {
      const at = parts.findIndex((x) => x.startsWith("base-uri"));
      parts.splice(at < 0 ? parts.length : at, 0, `connect-src ${BEACON_TO}`);
    }
    return a + parts.join("; ") + b;
  });
}

function toGerman(html, file, pages) {
  const base = pageUrl(file, "en");
  return html.replace(/(\shref=")([^"]*)(")/g, (all, a, href, b) => {
    if (!href || href.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(href)) return all;
    const u = new URL(href, base);
    if (u.origin !== SITE) return all;
    const target = u.pathname.endsWith("/") ? u.pathname.slice(1) + "index.html" : u.pathname.slice(1);
    if (!pages.has(target)) return all;
    return a + "/de" + u.pathname + u.hash + b;
  });
}

/**
 * The page of one source for one language.
 * @param {string} source the source page (both languages)
 * @param {string} file its path below _src/, with «/»
 * @param {"en"|"de"} lang
 * @param {Set<string>} pages the paths of every source page (for the German links)
 * @param {string} [analytics] the site token of Cloudflare Web Analytics (analyticsToken), "" for none
 */
export function buildPage(source, file, lang, pages, analytics = "") {
  const other = lang === "en" ? "de" : "en";
  const s = source.replace(/\r\n/g, "\n");
  for (const what of [["title", /<title lang="LANG">/], ["description", /<meta name="description" lang="LANG" /]]) {
    if (!new RegExp(what[1].source.replace("LANG", lang)).test(s)) throw new Error(`${file}: no ${what[0]} for ${lang} in the source`);
  }
  let out = dropLang(s, other).replace(/<html lang="en">/, `<html lang="${lang}" class="js ${lang}">`);
  const headEnd = out.indexOf("</head>");
  out = out.slice(0, headEnd).replace(new RegExp(`(<(?!html\\b)[a-z]+\\b[^>]*?) lang="${lang}"`, "g"), "$1") + out.slice(headEnd);
  out = out.replace(/<script>(?:(?!<\/script>)[\s\S])*localStorage\.getItem\('lang'\)[\s\S]*?<\/script>\n?/g, "");
  out = out.replace(/<script src="\/assets\/lang\.js"><\/script>\n?/g, "");
  if (lang === "de") out = toGerman(out, file, pages);
  const en = pageUrl(file, "en");
  const de = pageUrl(file, "de");
  out = out.replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${pageUrl(file, lang)}">\n` +
    `<link rel="alternate" hreflang="en" href="${en}">\n<link rel="alternate" hreflang="de" href="${de}">\n<link rel="alternate" hreflang="x-default" href="${en}">`);
  out = out.replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${pageUrl(file, lang)}">`);
  const cur = (l) => (l === lang ? ' aria-current="page"' : "");
  out = out.replace(SWITCH_IN, `<div class="lang" role="group" aria-label="${lang === "de" ? "Sprache" : "Language"}">` +
    `<a href="${sitePath(file, "en")}" hreflang="en"${cur("en")}>EN</a><a href="${sitePath(file, "de")}" hreflang="de"${cur("de")}>DE</a></div>`);
  if (analytics) out = out.replace(/<\/body>/, `<script type="module" src="${BEACON}" data-cf-beacon='{"token":"${analytics}"}'></script>\n</body>`);
  return writePolicy(out, analytics);
}

/** Every source page below _src/, as paths with «/». */
export function sourceFiles(root) {
  const out = [];
  const src = join(root, "_src");
  (function walk(dir) {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) walk(p);
      else if (n.endsWith(".html")) out.push(relative(src, p).split(sep).join("/"));
    }
  })(src);
  return out.sort();
}

/** Every page the build writes: [path below the site, text]. */
export function buildAll(root) {
  const files = sourceFiles(root);
  const pages = new Set(files);
  const cfg = join(root, "_src", "analytics.json");
  const analytics = existsSync(cfg) ? analyticsToken(readFileSync(cfg, "utf8"), readFileSync(join(root, "_src", "privacy.html"), "utf8")) : "";
  const out = [];
  for (const file of files) {
    const source = readFileSync(join(root, "_src", file), "utf8");
    for (const lang of LANGS) out.push([outPath(file, lang), buildPage(source, file, lang, pages, analytics)]);
  }
  return out;
}

/** Findings when the pages of the site are not what the build writes; [] when they are. */
export function compareBuild(root) {
  const findings = [];
  const want = buildAll(root);
  const wanted = new Set(want.map(([p]) => p));
  for (const [p, text] of want) {
    const f = join(root, p);
    if (!existsSync(f)) findings.push(`${p} is missing (node tools/build-lang.mjs writes it)`);
    else if (readFileSync(f, "utf8").replace(/\r\n/g, "\n") !== text) findings.push(`${p} differs from its source _src/${p.replace(/^de\//, "")} (node tools/build-lang.mjs writes it)`);
  }
  const de = join(root, "de");
  if (existsSync(de)) {
    (function walk(dir) {
      for (const n of readdirSync(dir)) {
        const p = join(dir, n);
        if (statSync(p).isDirectory()) walk(p);
        else { const r = relative(root, p).split(sep).join("/"); if (!wanted.has(r)) findings.push(`${r} has no source in _src/`); }
      }
    })(de);
  }
  return findings;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(dirname(fileURLToPath(import.meta.url)), "..");
  if (process.argv.includes("--check")) {
    const findings = compareBuild(root);
    for (const f of findings) console.log("FAIL: " + f);
    if (findings.length) process.exitCode = 1;
    else console.log(`build-lang: every page equals its source (${sourceFiles(root).length} sources, 2 languages)`);
  } else {
    const all = buildAll(root);
    for (const [p, text] of all) { mkdirSync(dirname(join(root, p)), { recursive: true }); writeFileSync(join(root, p), text); }
    console.log(`build-lang: ${all.length} pages written`);
  }
}
