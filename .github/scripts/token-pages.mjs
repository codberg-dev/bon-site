// 토큰 정보·FAQ 페이지 도우미 — 순수 함수만 (build-token-pages.mjs 가 쓰고, token-pages.test.mjs 가 확인한다).
//
// 숫자·주소의 원천: 이 저장소에는 완성 파일만 있으므로(빌드는 codberg-dev/bon-docs), 값은 bon-docs 의
// whitepaper/data.mjs 로 이미 빌드된 백서 페이지(<lang>/index.html)에서 읽는다. 여기에는 숫자·주소를 쓰지 않는다.
// 4개 언어 페이지의 값이 서로 다르면 빌드를 멈춘다.

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const unesc = (s) => String(s).replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const ADDR = /^0x[0-9a-fA-F]{40}$/;

export const LANGS = ["ko", "en", "zh-CN", "ja"];
export const LANG_NAME = { ko: "한국어", en: "English", "zh-CN": "简体中文", ja: "日本語" };
export const LOCALE = { ko: "ko_KR", en: "en_US", "zh-CN": "zh_CN", ja: "ja_JP" };
export const langDir = (l) => (l === "ko" ? "" : `${l}/`);

function need(v, what) {
  if (v === undefined || v === null || v === "" || Number.isNaN(v)) throw new Error(`백서 페이지에서 ${what} 를 찾지 못함`);
  return v;
}

// 빌드된 백서 페이지 한 장에서 토큰 값 읽기
export function readFacts(html) {
  const address = need((html.match(/<button class="copy"[^>]*data-copy="([^"]+)"/) || [])[1], "계약 주소(data-copy)");
  if (!ADDR.test(address)) throw new Error(`계약 주소 형식이 아님: ${address}`);
  const tokenUrl = need((html.match(/<a class="btn ghost" href="([^"]+)"/) || [])[1], "탐색기 토큰 링크");
  if (!tokenUrl.endsWith(`/token/${address}`)) throw new Error(`탐색기 링크가 계약 주소와 다름: ${tokenUrl}`);
  const explorer = new URL(tokenUrl).origin;

  const kv = need((html.match(/<dl class="kv">([\s\S]*?)<\/dl>/) || [])[1], "토큰 개요 표");
  const dd = [...kv.matchAll(/<dd[^>]*>([^<]*)<\/dd>/g)].map((m) => unesc(m[1]).trim());
  // 순서: 이름/심볼 · 표기 · 체인 · 표준 · 소수 자릿수 · 계약 주소 · 발행 방식 · 탐색기 (bon-docs content spec)
  const symbol = need((dd[0] || "").split("/")[1]?.trim(), "심볼");
  const displayName = need(dd[1], "표기");
  const chainId = Number(need((dd[2] || "").match(/(\d+)\s*[)）]\s*$/)?.[1], "체인 번호"));
  const decimals = Number(need((dd[4] || "").match(/^\d+$/)?.[0], "소수 자릿수"));
  if (dd[5] !== address) throw new Error("토큰 개요의 계약 주소가 복사 버튼 주소와 다름");

  const facts = need((html.match(/<div class="facts">([\s\S]*?)<\/dl>/) || [])[1], "요약 숫자");
  const fdd = [...facts.matchAll(/<dd>([^<]*)<\/dd>/g)].map((m) => unesc(m[1]).trim());
  const total = need(fdd[2], "총 배분 계획");

  const table = need((html.match(/<table class="data contracts">([\s\S]*?)<\/table>/) || [])[1], "계약 주소 표");
  const contracts = [...table.matchAll(/<tr><td>([^<]*)<\/td><td><a class="mono addr" href="([^"]+)"[^>]*>(0x[0-9a-fA-F]{40})<\/a><\/td><\/tr>/g)]
    .map((m) => ({ name: unesc(m[1]), href: m[2], address: m[3] }));
  if (!contracts.length) throw new Error("계약 주소 표가 비어 있음");
  if (contracts[0].address !== address) throw new Error("계약 주소 표 첫 줄이 BON 주소가 아님");
  for (const c of contracts) if (c.href !== `${explorer}/address/${c.address}`) throw new Error(`계약 링크가 탐색기 주소와 다름: ${c.href}`);

  const font = need((html.match(/<link rel="stylesheet" href="(https:\/\/fonts\.googleapis\.com\/css2\?family=Noto[^"]+)">/) || [])[1], "본문 글꼴");
  const fontFamily = need((html.match(/body\{margin:0;background:var\(--bg\);color:var\(--ink\);font-family:([^;]+);/) || [])[1], "글꼴 이름");
  const foot = need((html.match(/<footer><p>([^<]*)<\/p>/) || [])[1], "바닥글 안내");
  return { address, tokenUrl, explorer, symbol, displayName, chainId, decimals, total, contracts, font: unesc(font), fontFamily, foot: unesc(foot) };
}

// 언어마다 바뀌지 않아야 하는 값이 4개 페이지에서 같은지
export function sameAcrossLangs(byLang) {
  const pick = (f) => JSON.stringify({ address: f.address, tokenUrl: f.tokenUrl, symbol: f.symbol, chainId: f.chainId, decimals: f.decimals, total: f.total.replace(/\D/g, ""), contracts: f.contracts.map((c) => c.address) });
  const [first, ...rest] = Object.values(byLang).map(pick);
  return rest.every((r) => r === first);
}

export const chainHex = (id) => {
  if (!Number.isSafeInteger(id) || id <= 0) throw new Error(`체인 번호가 아님: ${id}`);
  return "0x" + id.toString(16);
};

// 언어를 바꿀 때 지금 보던 위치(#앵커)를 유지한다. 페이지 안 스크립트에 이 함수 원문을 그대로 넣는다.
export function keepHash(href, hash) {
  var base = String(href).split("#")[0];
  return /^#[A-Za-z0-9_-]{1,64}$/.test(hash || "") ? base + hash : base;
}

// 답변 글: 이스케이프 후 [글자](주소) → 링크, `글자` → 고정폭
export function answerHtml(text) {
  return esc(text)
    .replace(/`([^`]+)`/g, '<span class="mono">$1</span>')
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, href) => {
      const out = /^https?:\/\//.test(unesc(href));
      return `<a href="${href}"${out ? ' target="_blank" rel="noopener"' : ""}>${t}</a>`;
    });
}
// 구조화 데이터용 평문: 링크·고정폭 표시를 벗긴다
export const answerText = (text) => String(text).replace(/`([^`]+)`/g, "$1").replace(/\[([^\]]+)\]\([^)\s]+\)/g, "$1");

// JSON 을 <script> 안에 안전하게 넣기
const ldJson = (o) => JSON.stringify(o).replace(/</g, "\\u003c");

export function jsonLd({ lang, url, homeUrl, ui, faq }) {
  return [
    {
      "@context": "https://schema.org",
      "@type": "FAQPage",
      inLanguage: lang,
      url,
      mainEntity: faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: answerText(f.a) } })),
    },
    {
      "@context": "https://schema.org",
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: ui.home, item: homeUrl },
        { "@type": "ListItem", position: 2, name: ui.h1, item: url },
      ],
    },
  ];
}

// 페이지 한 장. F = readFacts 결과, ui·faqSrc = token-pages-content.mjs, site = https://<CNAME>, path = "token/"
export function renderPage({ lang, F, ui, faqSrc, site, path }) {
  const dir = langDir(lang);
  const up = "../".repeat((dir + path).split("/").filter(Boolean).length); // token/ → ../, en/token/ → ../../
  const url = `${site}/${dir}${path}`;
  const homeUrl = `${site}/${dir}`;
  const og = `${site}/assets/og-${lang}.png`;
  const faq = faqSrc.map((f) => ({ id: f.id, q: f.q, a: f.a(F) }));
  const hrefOf = (l) => `${up}${langDir(l)}${path}`;
  const langs = LANGS.map((l) => `<a href="${hrefOf(l)}" hreflang="${l}" lang="${l}"${l === lang ? ' aria-current="page"' : ""}>${LANG_NAME[l]}</a>`).join("");
  const opts = LANGS.map((l) => `<option value="${hrefOf(l)}"${l === lang ? " selected" : ""}>${LANG_NAME[l]}</option>`).join("");
  const copyBtn = (id, value) => `<button class="copy" type="button" data-copy="${esc(value)}" data-sel="${id}" data-ok="${esc(ui.copied)}" data-fail="${esc(ui.copyFail)}" aria-describedby="${id}-msg"><span>${esc(ui.copy)}</span></button><p class="copy-hint" id="${id}-msg" data-hint="${esc(ui.copyHint)}" role="status" aria-live="polite"></p>`;
  const rows = F.contracts.map((c, i) => `<tr><td>${esc(c.name)}</td><td><a class="mono addr" id="c-${i}" href="${esc(c.href)}" target="_blank" rel="noopener">${esc(c.address)}</a></td></tr>`).join("");
  const items = faq.map((f) => `<details class="qa" id="${f.id}"><summary><h3>${esc(f.q)}</h3></summary><div class="a"><p>${answerHtml(f.a)}</p></div></details>`).join("\n");
  const msg = (k) => `data-${k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}="${esc(ui[k])}"`;

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(ui.title)}</title>
<meta name="description" content="${esc(ui.desc)}">
<link rel="canonical" href="${url}">
${LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${site}/${langDir(l)}${path}">`).join("\n")}
<link rel="alternate" hreflang="x-default" href="${site}/${path}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="BON (WANNA Chain)">
<meta property="og:title" content="${esc(ui.title)}">
<meta property="og:description" content="${esc(ui.desc)}">
<meta property="og:image" content="${og}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:url" content="${url}">
<meta property="og:locale" content="${LOCALE[lang]}">
${LANGS.filter((l) => l !== lang).map((l) => `<meta property="og:locale:alternate" content="${LOCALE[l]}">`).join("\n")}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${esc(ui.title)}">
<meta name="twitter:description" content="${esc(ui.desc)}">
<meta name="twitter:image" content="${og}">
<meta name="theme-color" content="#0b0e16">
<link rel="icon" href="${up}assets/favicon.svg" type="image/svg+xml">
<link rel="icon" href="${up}assets/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="${up}assets/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${esc(F.font)}">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&display=swap">
${jsonLd({ lang, url, homeUrl, ui, faq }).map((o) => `<script type="application/ld+json">${ldJson(o)}</script>`).join("\n")}
<script>try{var t=localStorage.getItem("bon-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}</script>
<style>
:root{--bg:#f7f7f5;--surface:#ffffff;--shell:rgba(20,24,38,.035);--ring:rgba(20,24,38,.08);--ink:#141826;--soft:#474d63;--faint:#666c80;--line:#e4e5ea;--accent:#5b3fe0;--accent-wash:#efeaff;--ok:#127a55;--ease:cubic-bezier(.32,.72,0,1);color-scheme:light}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){--bg:#0b0e16;--surface:#121725;--shell:rgba(255,255,255,.03);--ring:rgba(255,255,255,.08);--ink:#eef0f6;--soft:#b3b9cc;--faint:#8a90a6;--line:#232a3d;--accent:#a993ff;--accent-wash:#1d1838;--ok:#5fd3a5;color-scheme:dark}}
:root[data-theme="dark"]{--bg:#0b0e16;--surface:#121725;--shell:rgba(255,255,255,.03);--ring:rgba(255,255,255,.08);--ink:#eef0f6;--soft:#b3b9cc;--faint:#8a90a6;--line:#232a3d;--accent:#a993ff;--accent-wash:#1d1838;--ok:#5fd3a5;color-scheme:dark}
*{box-sizing:border-box}
html{scroll-behavior:smooth;scroll-padding-top:96px}
body{margin:0;background:var(--bg);color:var(--ink);font-family:${F.fontFamily};font-size:16px;line-height:1.75;-webkit-font-smoothing:antialiased;word-break:${lang === "ko" ? "keep-all" : "normal"};overflow-wrap:break-word}
a{color:inherit}
.mono{font-family:"JetBrains Mono",ui-monospace,monospace;font-size:.86em;letter-spacing:-.01em;overflow-wrap:anywhere}
.skip{position:absolute;left:16px;top:-80px;background:var(--surface);padding:12px 18px;min-height:44px;border-radius:999px;z-index:30}
.skip:focus{top:16px}
:focus-visible{outline:2px solid var(--accent);outline-offset:3px;border-radius:6px}
.nav{position:fixed;top:16px;left:50%;transform:translateX(-50%);z-index:20;display:flex;align-items:center;gap:6px;padding:6px 6px 6px 16px;border-radius:999px;background:color-mix(in srgb,var(--surface) 72%,transparent);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:0 0 0 1px var(--ring),0 12px 32px -16px rgba(11,14,22,.35);width:max-content;max-width:calc(100% - 32px)}
.nav .brand{display:flex;align-items:center;gap:8px;font-weight:700;font-size:14px;text-decoration:none;margin-right:6px;white-space:nowrap;min-height:36px}
.nav .brand img{width:22px;height:22px}
.langs{display:flex;gap:2px}
.langs a{font-size:13px;text-decoration:none;color:var(--faint);padding:6px 10px;border-radius:999px}
.langs a:hover{color:var(--ink)}
.langs a[aria-current]{color:var(--ink);background:var(--shell);box-shadow:inset 0 0 0 1px var(--ring)}
.iconbtn{appearance:none;border:0;background:var(--shell);box-shadow:inset 0 0 0 1px var(--ring);color:var(--ink);width:36px;height:36px;border-radius:999px;display:grid;place-items:center;cursor:pointer}
.iconbtn svg{width:18px;height:18px}
.langsel{display:none}
main{max-width:860px;margin:0 auto;padding:128px 24px 48px}
h1{font-size:clamp(34px,5vw,52px);line-height:1.15;letter-spacing:-.035em;margin:0 0 16px}
.lead{color:var(--soft);margin:0 0 20px;max-width:62ch}
.back{display:inline-flex;align-items:center;min-height:44px;color:var(--accent);font-weight:600;text-decoration:none}
.back:hover{text-decoration:underline}
section{padding-top:56px}
h2{font-size:clamp(24px,3vw,30px);letter-spacing:-.025em;margin:0 0 20px}
.shell{background:var(--shell);box-shadow:inset 0 0 0 1px var(--ring);border-radius:28px;padding:6px}
.kv{margin:0;background:var(--surface);border-radius:22px;padding:6px 24px}
.kv div{display:grid;grid-template-columns:180px 1fr;gap:16px;padding:14px 0;border-bottom:1px solid var(--line);align-items:center}
.kv div:last-child{border-bottom:0}
.kv dt{color:var(--faint);font-size:14px;font-weight:600}
.kv dd{margin:0;font-size:15px;display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px}
.copy{appearance:none;border:0;cursor:pointer;font:inherit;font-size:13px;font-weight:600;color:var(--ink);background:var(--shell);box-shadow:inset 0 0 0 1px var(--ring);padding:8px 14px;border-radius:14px;min-height:36px}
.copy:hover{background:var(--accent-wash)}
.copy[data-state="ok"]{color:var(--ok)}
.copy-hint{flex-basis:100%;margin:0;font-size:13px;color:var(--soft)}
.copy-hint:empty{position:absolute;width:1px;height:1px;padding:0;overflow:hidden;clip:rect(0,0,0,0)}
.actions{display:flex;flex-wrap:wrap;gap:12px;margin:20px 0 8px}
.btn{appearance:none;border:0;cursor:pointer;display:inline-flex;align-items:center;min-height:44px;padding:10px 22px;border-radius:999px;font:inherit;font-weight:600;font-size:15px;text-decoration:none}
.btn.primary{background:#6d4cf5;color:#fff}
.btn.primary:hover{background:#5b3fe0}
.btn.primary[disabled]{opacity:.6;cursor:wait}
.btn.ghost{color:var(--ink);box-shadow:inset 0 0 0 1px var(--ring)}
.btn.ghost:hover{background:var(--shell)}
.hint{font-size:14px;color:var(--faint);margin:8px 0 0;max-width:62ch}
.status{font-size:14px;color:var(--ink);font-weight:600;margin:8px 0 0;min-height:1.5em}
.scroll{overflow-x:auto;-webkit-overflow-scrolling:touch}
table{border-collapse:collapse;width:100%;font-size:15px}
th{text-align:left;font-weight:600;font-size:12px;color:var(--faint);padding:10px 12px;border-bottom:1.5px solid var(--ink);white-space:nowrap}
td{padding:12px;border-bottom:1px solid var(--line);white-space:nowrap}
.addr{text-decoration:none;border-bottom:1px dashed var(--line)}
.addr:hover{color:var(--accent);border-color:var(--accent)}
.qa{border-bottom:1px solid var(--line)}
.qa summary{cursor:pointer;list-style:none;display:flex;align-items:center;gap:12px;min-height:56px;padding:12px 0}
.qa summary::-webkit-details-marker{display:none}
.qa summary::before{content:"+";flex:none;display:grid;place-items:center;width:24px;height:24px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--ring);color:var(--accent);font-weight:700}
.qa[open] summary::before{content:"−"}
.qa h3{font-size:17px;margin:0;letter-spacing:-.01em}
.qa .a{padding:0 0 18px 36px}
.qa p{margin:0;color:var(--soft);max-width:65ch}
.qa a{color:var(--accent);font-weight:600}
footer{max-width:860px;margin:0 auto;padding:40px 24px 64px;border-top:1px solid var(--line);font-size:13px;color:var(--faint)}
footer p{margin:0;max-width:60ch}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
@media (max-width:640px){
  .nav{padding-left:12px;gap:4px}
  .nav .brand span{display:none}
  .nav .brand{min-width:44px;min-height:44px;justify-content:center;margin-right:0}
  .langs{display:none}
  .langsel{display:block;appearance:none;font:inherit;font-size:13px;color:var(--ink);background:var(--shell);border:0;box-shadow:inset 0 0 0 1px var(--ring);border-radius:999px;padding:8px 14px;height:44px}
  .iconbtn,.copy{min-width:44px;min-height:44px}
  main,footer{padding-left:16px;padding-right:16px}
  main{padding-top:104px}
  .kv{padding:4px 16px}
  .kv div{grid-template-columns:1fr;gap:2px}
}
</style>
</head>
<body>
<a class="skip" href="#content">${esc(ui.skip)}</a>
<nav class="nav" aria-label="BON">
  <a class="brand" href="../" aria-label="${esc(ui.home)}"><img src="${up}assets/favicon.svg" alt="" width="22" height="22"><span aria-hidden="true">BON</span></a>
  <div class="langs" role="group" aria-label="${esc(ui.langLabel)}">${langs}</div>
  <select class="langsel" aria-label="${esc(ui.langLabel)}">${opts}</select>
  <button class="iconbtn" type="button" id="theme" aria-label="${esc(ui.theme)}"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg></button>
</nav>
<main id="content" tabindex="-1">
<h1>${esc(ui.h1)}</h1>
<p class="lead">${esc(ui.lead)}</p>
<a class="back" href="../">← ${esc(ui.back)}</a>

<section id="token-info" aria-labelledby="h-token-info">
<h2 id="h-token-info">${esc(ui.infoH)}</h2>
<div class="shell"><dl class="kv">
<div><dt>${esc(ui.name)}</dt><dd>BON / ${esc(F.symbol)}</dd></div>
<div><dt>${esc(ui.display)}</dt><dd>${esc(F.displayName)}</dd></div>
<div><dt>${esc(ui.chainId)}</dt><dd>${F.chainId}</dd></div>
<div><dt>${esc(ui.decimals)}</dt><dd>${F.decimals}</dd></div>
<div><dt>${esc(ui.address)}</dt><dd><span class="mono" id="addr">${esc(F.address)}</span>${copyBtn("addr", F.address)}</dd></div>
<div><dt>${esc(ui.explorer)}</dt><dd><a class="addr" href="${esc(F.explorer)}" target="_blank" rel="noopener">${esc(new URL(F.explorer).host)}</a></dd></div>
</dl></div>
<div class="actions">
<button class="btn primary" type="button" id="add-token" data-chain="${chainHex(F.chainId)}" data-address="${esc(F.address)}" data-symbol="${esc(F.symbol)}" data-decimals="${F.decimals}" data-image="${site}/assets/apple-touch-icon.png" ${["msgNowallet", "msgAdded", "msgRejected", "msgNochain", "msgFail"].map(msg).join(" ")} aria-describedby="add-hint add-msg">${esc(ui.addBtn)}</button>
<a class="btn ghost" href="${esc(F.tokenUrl)}" target="_blank" rel="noopener">${esc(ui.explorerBtn)} ↗</a>
</div>
<p class="hint" id="add-hint">${esc(ui.addHint)}</p>
<p class="status" id="add-msg" role="status" aria-live="polite"></p>
</section>

<section id="contracts" aria-labelledby="h-contracts">
<h2 id="h-contracts">${esc(ui.contractsH)}</h2>
<div class="scroll" tabindex="0" role="region" aria-label="${esc(ui.tableRegion)}"><table><thead><tr><th>${esc(ui.contract)}</th><th>${esc(ui.address)}</th></tr></thead><tbody>${rows}</tbody></table></div>
</section>

<section id="faq" aria-labelledby="h-faq">
<h2 id="h-faq">${esc(ui.faqH)}</h2>
${items}
</section>
</main>
<footer><p>${esc(F.foot)}</p></footer>
<script>
(function(){
  ${keepHash.toString()}
  var root=document.documentElement;
  // 언어 바꾸기: 지금 보던 위치(#앵커)를 그대로 가져간다 (질문 id 는 4개 언어가 같다)
  document.querySelectorAll(".langs a").forEach(function(a){a.addEventListener("click",function(){a.href=keepHash(a.getAttribute("href"),location.hash)})});
  var sel=document.querySelector(".langsel");if(sel)sel.addEventListener("change",function(){location.href=keepHash(sel.value,location.hash)});
  // 주소로 들어오면 그 질문을 펼친다
  var open=function(){var h=location.hash.slice(1),d=h&&document.getElementById(h);if(d&&d.tagName==="DETAILS")d.open=true};open();window.addEventListener("hashchange",open);
  document.getElementById("theme").addEventListener("click",function(){
    var dark=root.dataset.theme?root.dataset.theme==="dark":matchMedia("(prefers-color-scheme: dark)").matches;
    root.dataset.theme=dark?"light":"dark";
    try{localStorage.setItem("bon-theme",root.dataset.theme)}catch(e){}
  });
  document.querySelectorAll(".copy").forEach(function(b){
    var label=b.querySelector("span"),orig=label.textContent,msg=document.getElementById(b.getAttribute("aria-describedby"));
    b.addEventListener("click",function(){
      var done=function(ok){
        b.dataset.state=ok?"ok":"fail";label.textContent=ok?b.dataset.ok:b.dataset.fail;
        if(msg)msg.textContent=ok?b.dataset.ok:msg.dataset.hint;
        if(!ok){try{var rg=document.createRange();rg.selectNodeContents(document.getElementById(b.dataset.sel));var s=getSelection();s.removeAllRanges();s.addRange(rg)}catch(e){}}
        setTimeout(function(){b.dataset.state="";label.textContent=orig;if(msg&&ok)msg.textContent=""},ok?1800:6000)};
      if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(b.dataset.copy).then(function(){done(true)},function(){done(false)})}else{done(false)}
    });
  });
  // 지갑에 BON 추가 (EIP-747 wallet_watchAsset). 네트워크 정보(RPC 등)는 여기서 만들지 않고, 지갑에 이미 있는 WANNA Chain 으로 전환만 요청한다.
  var add=document.getElementById("add-token"),st=document.getElementById("add-msg");
  add.addEventListener("click",function(){
    var eth=window.ethereum,d=add.dataset,say=function(k){st.textContent=d[k]};
    if(!eth||typeof eth.request!=="function"){say("msgNowallet");return}
    add.disabled=true;
    eth.request({method:"wallet_switchEthereumChain",params:[{chainId:d.chain}]})
      .then(function(){return eth.request({method:"wallet_watchAsset",params:{type:"ERC20",options:{address:d.address,symbol:d.symbol,decimals:Number(d.decimals),image:d.image}}})})
      .then(function(ok){say(ok?"msgAdded":"msgRejected")},function(e){var c=e&&(e.code||(e.data&&e.data.originalError&&e.data.originalError.code));say(c===4902?"msgNochain":c===4001?"msgRejected":"msgFail")})
      .then(function(){add.disabled=false});
  });
})();
</script>
<script defer src="${up}assets/analytics.js"></script>
</body>
</html>
`;
}

// sitemap: 백서 4쪽 + 토큰 정보 4쪽. lastmod 는 기존 sitemap 의 값을 그대로 쓴다(새 날짜를 만들지 않음)
export function sitemap({ site, path, lastmodOf }) {
  const urls = [...LANGS.map((l) => `${site}/${langDir(l)}`), ...LANGS.map((l) => `${site}/${langDir(l)}${path}`)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => {
    const lm = lastmodOf(u);
    return `  <url><loc>${u}</loc>${lm ? `<lastmod>${lm}</lastmod>` : ""}</url>`;
  }).join("\n")}\n</urlset>\n`;
}
