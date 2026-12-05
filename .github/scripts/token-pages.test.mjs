// node --test .github/scripts/  — 토큰 정보·FAQ 페이지 확인 (설치 필요 없음, 네트워크 없음)
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { LANGS, langDir, readFacts, sameAcrossLangs, chainHex, keepHash, answerHtml, answerText, jsonLd } from "./token-pages.mjs";
import { FAQ, PATH, UI } from "./token-pages-content.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (f) => readFileSync(resolve(ROOT, f), "utf8");
const SITE = `https://${read("CNAME").trim()}`;
const pageOf = (l) => `${langDir(l)}${PATH}index.html`;
const facts = Object.fromEntries(LANGS.map((l) => [l, readFacts(read(`${langDir(l)}index.html`))]));
const ld = (html) => [...html.matchAll(/<script type="application\/ld\+json">([^<]*)<\/script>/g)].map((m) => JSON.parse(m[1]));
const ids = (html) => new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]));

test("readFacts: 4개 언어 백서 페이지에서 같은 주소·체인 번호·소수 자릿수를 읽는다", () => {
  assert.ok(sameAcrossLangs(facts));
  const F = facts.ko;
  assert.match(F.address, /^0x[0-9a-fA-F]{40}$/);
  assert.equal(F.tokenUrl, `${F.explorer}/token/${F.address}`);
  assert.ok(Number.isSafeInteger(F.chainId) && F.chainId > 0);
  assert.ok(Number.isSafeInteger(F.decimals));
  assert.equal(F.symbol, "BON");
  assert.equal(F.contracts[0].address, F.address);
});

test("readFacts: 값이 없거나 어긋나면 멈춘다 (지어낸 값으로 채우지 않음)", () => {
  const ko = read("index.html");
  assert.throws(() => readFacts("<html></html>"), /찾지 못함/);
  assert.throws(() => readFacts(ko.replace(/data-copy="0x[0-9a-fA-F]{40}"/, 'data-copy="0x1234"')), /형식/);
  assert.throws(() => readFacts(ko.replace(/(<a class="btn ghost" href="[^"]*\/token\/)0x/, "$10y")), /다름/);
  const other = { ...facts.en, chainId: facts.en.chainId + 1 };
  assert.equal(sameAcrossLangs({ ...facts, en: other }), false);
});

test("chainHex: EIP-3085 형식(0x, 소문자, 앞 0 없음)", () => {
  assert.equal(chainHex(1), "0x1");
  assert.equal(chainHex(255), "0xff");
  assert.equal(chainHex(facts.ko.chainId), "0x" + facts.ko.chainId.toString(16));
  assert.throws(() => chainHex(0));
  assert.throws(() => chainHex(1.5));
});

test("keepHash: 언어를 바꿀 때 #앵커만 안전하게 이어 붙인다", () => {
  assert.equal(keepHash("../en/token/", "#faq-wallet"), "../en/token/#faq-wallet");
  assert.equal(keepHash("../en/token/#old", "#faq-wallet"), "../en/token/#faq-wallet");
  assert.equal(keepHash("../en/token/", ""), "../en/token/");
  assert.equal(keepHash("../en/token/", "#a\"onmouseover"), "../en/token/");
  assert.equal(keepHash("../en/token/", "#" + "x".repeat(65)), "../en/token/");
});

test("answerHtml / answerText: 이스케이프 · 링크 · 고정폭", () => {
  assert.equal(answerHtml("a <b> `0xAB` [백서](../#risks)"), 'a &lt;b&gt; <span class="mono">0xAB</span> <a href="../#risks">백서</a>');
  assert.equal(answerHtml("[x](https://e.example/t)"), '<a href="https://e.example/t" target="_blank" rel="noopener">x</a>');
  assert.equal(answerText("`0xAB` [백서](../#risks)"), "0xAB 백서");
});

test("문구: 4개 언어가 같은 FAQ id·같은 UI 항목을 갖는다", () => {
  const faqIds = (l) => FAQ[l].map((f) => f.id).join();
  const uiKeys = (l) => Object.keys(UI[l]).sort().join();
  for (const l of LANGS) {
    assert.equal(faqIds(l), faqIds("ko"), `FAQ id ${l}`);
    assert.equal(uiKeys(l), uiKeys("ko"), `UI 항목 ${l}`);
    assert.equal(new Set(FAQ[l].map((f) => f.id)).size, FAQ[l].length, `FAQ id 중복 ${l}`);
  }
});

test("문구: 숫자·주소를 직접 쓰지 않는다 (data.mjs 값은 F 로만)", () => {
  const src = read(".github/scripts/token-pages-content.mjs").replace(/^\s*\/\/.*$/gm, "");
  assert.ok(!/0x[0-9a-fA-F]{6,}/.test(src), "주소");
  assert.ok(!/\d{3,}/.test(src.replace(/EIP-\d+/g, "")), "세 자리 이상 숫자");
  // F 없이 부르면 값이 비지 않고 오류가 난다 = 모든 숫자·주소가 F 에서 온다
  for (const l of LANGS) for (const f of FAQ[l]) if (f.a.length) assert.throws(() => f.a(undefined), `${l} ${f.id}`);
});

test("문구: 가격·수익 약속 표현이 없다", () => {
  // 「보장하지 않습니다 / is not guaranteed」 같은 부정문은 허용, 약속·권유 표현만 막는다
  const bad = [/수익(을|이)?\s*(보장합니다|드립니다|약속합니다)/, /가격(이|은)?\s*(오릅니다|상승합니다)/, /guaranteed (return|profit)/i, /will (rise|increase) in (price|value)/i, /to the moon/i, /保证收益|保证回报|价格(将|会)上涨/, /利益を保証します|価格が上がります/];
  for (const l of LANGS) {
    const text = [...Object.values(UI[l]), ...FAQ[l].flatMap((f) => [f.q, f.a(facts[l])])].join("\n");
    for (const re of bad) assert.ok(!re.test(text), `${l}: ${re}`);
  }
});

test("문구: 확인 안 된 항목(소스 검증·세일 보너스 지급)은 「준비 중」으로 남는다", () => {
  const prep = { ko: "준비 중", en: "in preparation", "zh-CN": "筹备中", ja: "準備中" };
  for (const l of LANGS) {
    for (const id of ["faq-source", "faq-bonus"]) {
      const a = FAQ[l].find((f) => f.id === id).a(facts[l]);
      assert.ok(a.toLowerCase().includes(prep[l].toLowerCase()), `${l} ${id}`);
    }
  }
});

for (const l of LANGS) {
  test(`페이지 ${pageOf(l)}: 주소·지갑 버튼·FAQ 구조화 데이터·언어 링크`, () => {
    assert.ok(existsSync(resolve(ROOT, pageOf(l))));
    const html = read(pageOf(l));
    const F = facts[l];
    const url = `${SITE}/${langDir(l)}${PATH}`;
    assert.match(html, new RegExp(`<html lang="${l}">`));
    assert.ok(html.includes(`<link rel="canonical" href="${url}">`));
    for (const o of LANGS) assert.ok(html.includes(`<link rel="alternate" hreflang="${o}" href="${SITE}/${langDir(o)}${PATH}">`), `hreflang ${o}`);
    // 계약 주소 복사 버튼 · 탐색기 링크 = 백서 페이지 값
    assert.ok(html.includes(`data-copy="${F.address}"`));
    assert.ok(html.includes(`href="${F.tokenUrl}"`));
    for (const c of F.contracts) assert.ok(html.includes(`href="${c.href}"`), c.address);
    // 지갑에 추가 버튼: 체인·주소·심볼·소수 자릿수가 백서 값과 같다
    const btn = (html.match(/<button class="btn primary" type="button" id="add-token"([^>]*)>/) || [])[1];
    assert.ok(btn, "지갑 추가 버튼");
    assert.ok(btn.includes(`data-chain="${chainHex(F.chainId)}"`));
    assert.ok(btn.includes(`data-address="${F.address}"`));
    assert.ok(btn.includes(`data-symbol="${F.symbol}"`));
    assert.ok(btn.includes(`data-decimals="${F.decimals}"`));
    assert.ok(btn.includes(`data-image="${SITE}/assets/apple-touch-icon.png"`) && existsSync(resolve(ROOT, "assets/apple-touch-icon.png")));
    for (const k of ["nowallet", "added", "rejected", "nochain", "fail"]) assert.ok(btn.includes(`data-msg-${k}="`), k);
    assert.ok(html.includes("wallet_watchAsset") && html.includes("wallet_switchEthereumChain"));
    assert.ok(!html.includes("wallet_addEthereumChain"), "네트워크 정보(RPC·통화)를 지어내 넣지 않는다");
    // 구조화 데이터: FAQPage 질문 수 = 화면 질문 수, BreadcrumbList
    const [faq, crumbs] = ld(html);
    assert.equal(faq["@type"], "FAQPage");
    assert.equal(faq.url, url);
    assert.equal(faq.mainEntity.length, FAQ[l].length);
    assert.equal((html.match(/<details class="qa" id="faq-/g) || []).length, FAQ[l].length);
    for (const q of faq.mainEntity) assert.ok(q.name && q.acceptedAnswer.text && !/[`\[\]]/.test(q.acceptedAnswer.text), q.name);
    assert.equal(crumbs["@type"], "BreadcrumbList");
    assert.deepEqual(crumbs.itemListElement.map((i) => i.item), [`${SITE}/${langDir(l)}`, url]);
    // 언어 링크: 같은 토큰 정보 페이지로, 앵커 유지 함수 포함
    const up = "../".repeat(`${langDir(l)}${PATH}`.split("/").filter(Boolean).length);
    for (const o of LANGS) assert.ok(html.includes(`<a href="${up}${langDir(o)}${PATH}" hreflang="${o}"`), `언어 링크 ${o}`);
    assert.ok(html.includes(keepHash.toString()));
    // 백서 장으로 가는 링크(../#…)의 앵커가 백서 페이지에 있다
    const wp = ids(read(`${langDir(l)}index.html`));
    for (const [, h] of html.matchAll(/href="\.\.\/#([^"]+)"/g)) assert.ok(wp.has(h), `#${h}`);
    // 페이지 안 같은 id 가 두 번 나오지 않는다
    const all = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(all).size, all.length, "id 중복");
  });
}

test("구조화 데이터 JSON 이 </script> 를 끊지 않는다", () => {
  const o = jsonLd({ lang: "en", url: "u", homeUrl: "h", ui: { home: "a", h1: "b" }, faq: [{ q: "</script><x>", a: "y" }] });
  assert.equal(o[0].mainEntity[0].name, "</script><x>");
  for (const l of LANGS) assert.ok(!/<\/script>[^\n]*<\/script>/.test(read(pageOf(l)).split("\n").filter((x) => x.includes("ld+json")).join("\n")));
});

// 새로 쓴 색(복사 성공 글자)이 WCAG AA(4.5:1)를 넘는지 — 나머지 색은 백서 페이지와 같다
test("새 색 명암비: 복사 성공 글자 (밝게 · 어둡게)", () => {
  const lum = (hex) => hex.match(/[0-9a-f]{2}/gi).map((x) => parseInt(x, 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  assert.ok(ratio("#127a55", "#f7f7f5") >= 4.5, `밝게 ${ratio("#127a55", "#f7f7f5").toFixed(2)}`);
  assert.ok(ratio("#127a55", "#efeaff") >= 4.5, "밝게 hover");
  assert.ok(ratio("#5fd3a5", "#121725") >= 4.5, `어둡게 ${ratio("#5fd3a5", "#121725").toFixed(2)}`);
  assert.ok(ratio("#5fd3a5", "#1d1838") >= 4.5, "어둡게 hover");
  for (const l of LANGS) assert.ok(read(pageOf(l)).includes("--ok:#127a55") && read(pageOf(l)).includes("--ok:#5fd3a5"));
});
