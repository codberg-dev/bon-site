// 토큰 정보·FAQ 페이지 만들기 — node .github/scripts/build-token-pages.mjs [--check]
// 입력: 백서 페이지 4장(<lang>/index.html, bon-docs whitepaper/data.mjs 로 빌드된 것) + token-pages-content.mjs(문구)
// 출력: token/index.html · en/token/index.html · zh-CN/token/index.html · ja/token/index.html · sitemap.xml
// --check: 파일을 쓰지 않고, 지금 저장소의 파일이 다시 만든 결과와 같은지만 본다 (CI).
// 백서 페이지(숫자·주소)가 바뀌면 이 스크립트를 다시 돌려 커밋한다.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LANGS, langDir, readFacts, renderPage, sameAcrossLangs, sitemap } from "./token-pages.mjs";
import { FAQ, PATH, UI } from "./token-pages-content.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const CHECK = process.argv.includes("--check");
const read = (f) => readFileSync(resolve(ROOT, f), "utf8");
const site = `https://${read("CNAME").trim()}`;

const facts = Object.fromEntries(LANGS.map((l) => [l, readFacts(read(`${langDir(l)}index.html`))]));
if (!sameAcrossLangs(facts)) throw new Error("4개 언어 백서 페이지의 주소·숫자가 서로 다름 — bon-docs 빌드를 먼저 맞춘다");

const oldSitemap = read("sitemap.xml");
const lastmod = Object.fromEntries([...oldSitemap.matchAll(/<loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g)].map((m) => [m[1], m[2]]));

const out = {};
for (const l of LANGS) out[`${langDir(l)}${PATH}index.html`] = renderPage({ lang: l, F: facts[l], ui: UI[l], faqSrc: FAQ[l], site, path: PATH });
out["sitemap.xml"] = sitemap({ site, path: PATH, lastmodOf: (u) => lastmod[u] });

let stale = 0;
for (const [f, body] of Object.entries(out)) {
  const p = resolve(ROOT, f);
  if (CHECK) {
    const same = existsSync(p) && readFileSync(p, "utf8") === body;
    console.log(`${same ? "OK  " : "FAIL"}  ${f}${same ? "" : " — node .github/scripts/build-token-pages.mjs 로 다시 만들어 커밋"}`);
    if (!same) stale++;
  } else {
    mkdirSync(dirname(p), { recursive: true });
    writeFileSync(p, body);
    console.log("wrote", f);
  }
}
if (CHECK) { console.log(stale ? `\n${stale}개 오래됨` : "\n전부 최신"); process.exit(stale ? 1 : 0); }
