# MDB Group website

Static website of MDB Group s.r.o. on GitHub Pages (`main` is live at https://mdb-group.info). No build step: every page is an HTML file.

## Pages

- `index.html`, `imprint.html`, `privacy.html`, `terms.html`, `404.html`: company pages with inline style and script (allowed by hash in their Content-Security-Policy).
- `apps/`: catalogue of the apps; `apps/<app>/`: product page; `apps/<app>/connect/`: how to connect. These pages use the shared files `assets/site.css` (copied from `index.html`, plus the app components) and `assets/lang.js` (language switch EN/DE). The product page of MDB B2B Check also loads `assets/try.js` for the form "Try it now", which calls `https://b2b.mdb-group.info/api/v1/check_vat_id` directly from the browser; only that page allows `connect-src https://b2b.mdb-group.info`.

## Adding an app

1. Copy `apps/b2b-check/` to `apps/<new-app>/` and change the texts (English and German in the same page). Leave out `assets/try.js` and `connect-src` if the app has no form.
2. Add a tile (`<a class="card tile" …>`) in both languages to `apps/index.html`.
3. Add the pages to `sitemap.xml`.
4. Name only functions that are live, and use only example numbers that pass their check digit (add them to the list in `tools/check.mjs`).

## Checks

- `node tools/check.mjs`: languages, menu, links and anchors, Content-Security-Policy against inline and external scripts and styles, check digits of all example numbers, the tool list of MDB B2B Check against the product page and, when the app can be reached, against the app; size limits. When the app cannot be read, the check stays green but says so: a warning, and under GitHub Actions an annotation (`::warning::`) and a line in the job summary («NOT checked»); «confirmed» is printed only when the app answered.
- Structured data and `llms.txt` (MDB-apps order 4115): the start page carries one block `<script type="application/ld+json">` of type `Organization`, the product page of MDB B2B Check one of type `SoftwareApplication`, no other page one; `llms.txt` (the form of llmstxt.org) says shortly what MDB Group and MDB B2B Check are. `tools/check.mjs` checks that each value stands on its page (a text in the page, a link of the page, or a file of the site) and that each sentence of `llms.txt` stands on a page and each of its links is a page of the site or a link a page already names (`tools/seo.mjs`). Write no price, rating or claim that the pages do not state. A data block is not run by the browser, so the Content-Security-Policy needs no hash for it. `node --test tools/seo.test.mjs` tests that check.
- `node --test tools/check-online.test.mjs`: the online part of `tools/check.mjs` against a local fake app (reached, unreachable, an error answer, an answer without results; a page check still fails with the test address); `CHECK_APP_URL` changes only the two app calls.
- `node tools/sync-laender.mjs <MDB-apps>/docs/apps/b2b-check/laender.json [--check]`: writes the page `apps/b2b-check/countries/` (which check in which country, and the system behind it) from the country overview of MDB-apps, which is generated there from the code of the app. Run it after `laender.json` changes. Header and footer are taken from the page «Connect».
- `node tools/sync-plattformen.mjs <MDB-apps>/docs/verteilung/plattformen.json [--check]`: writes the box "Available on" / "Verfügbar auf" on the product page of MDB B2B Check from the platform list of MDB-apps (only platforms where the app is "gelistet"; name, link and one sentence per platform, names and sentences per language in the script; the box ends with a link to "Connect"). Run it after a platform changes to or from "gelistet" in `docs/verteilung/plattformen.md` of MDB-apps; this repo keeps no copy of that list, because it holds internal notes. `tools/check.mjs` checks the block.
- `node tools/sync-design.mjs <MDB-apps>/design [--check]`: the shared design of MDB Group (fonts, colours, building blocks) lives in MDB-apps, `design/mdb.css` and `design/fonts/`; this repo keeps an exact copy in `assets/mdb.css` and `fonts/`. The app pages load `assets/mdb.css`, then `assets/site.css` (their own rules). Change the design in MDB-apps, never here; then run this and open a pull request here. `--check` (QA, before a release) fails if a file differs; `tools/check.mjs` checks that every page with `site.css` loads `mdb.css` right before it.
- `PLAYWRIGHT=<path to playwright> node tools/browser-test.mjs <out-dir> [--live]`: serves the pages under their real address, checks three widths (360, 768, 1280 px) in both languages, the error cases of the form with recorded answers of the app (`tools/fixtures/`), that the page only talks to its own domain and the app and sets no cookie, and saves screenshots. `--live` adds two real calls to the app.
