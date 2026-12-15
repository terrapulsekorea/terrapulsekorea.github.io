#!/usr/bin/env node
/**
 * 일상픽 랩 — 제휴 페이지 검증 스크립트
 *
 * 확인 항목
 *  1) 최상단 제휴(광고) 고지가 확정적 문구로 들어가 있는지 ("받을 수 있음" 같은 불확실 표현 금지)
 *  2) 제휴 링크가 target="_blank" rel="sponsored nofollow noopener" 로 렌더링되는지
 *  3) data/affiliates.json 의 만료(expired) / 만료 임박(expiring) 항목
 *  4) 스타터 카테고리(생필품 특가 / 디지털·가전)가 데이터와 index.html 필터에 모두 있는지
 *
 * 사용법: node scripts/check-affiliates.mjs
 * 종료 코드: 오류가 있으면 1, 경고만 있으면 0
 */

import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const INDEX_PATH = path.join(ROOT, "index.html");
const DATA_PATH = path.join(ROOT, "data", "affiliates.json");

/** 금융위원회·공정위 가이드에 맞춘 확정적 제휴 고지 문구 */
const REQUIRED_DISCLOSURE =
  "이 페이지의 제휴 링크를 통해 구매가 이루어지면 토스쇼핑 쉐어링크, 쿠팡 파트너스 또는 알리익스프레스 어필리에이트 활동의 일환으로 이에 따른 일정액의 수수료를 제공받습니다.";

/** 불확실한 표현 — 고지 문구로는 사용할 수 없음 */
const UNCERTAIN_PATTERNS = [
  { re: /받을\s*수\s*있/, label: '"받을 수 있음/있습니다" (불확실)' },
  { re: /받을\s*수도\s*있/, label: '"받을 수도 있음" (불확실)' },
  { re: /지급\s*받을\s*수/, label: '"지급받을 수 있음" (불확실)' },
  { re: /제공\s*받을\s*수/, label: '"제공받을 수 있음" (불확실)' },
  { re: /받는\s*경우가\s*있/, label: '"받는 경우가 있음" (불확실)' },
  { re: /수수료\s*(?:를|가)?\s*발생\s*할\s*수/, label: '"수수료가 발생할 수 있음" (불확실)' },
];

const REQUIRED_REL_TOKENS = ["sponsored", "nofollow", "noopener"];
const AFFILIATE_DOMAINS = [
  "toss.shopping",
  "toss.im",
  "coupang.com",
  "coupang.net",
  "s.click.aliexpress.com",
  "aliexpress.com",
];
const VALID_PLATFORMS = ["toss", "aliexpress", "coupang"];
/** 플랫폼별 카드 하단 고지 문구 — 상품 카드에 항상 노출되어야 함 */
const PLATFORM_DISCLOSURES = {
  toss: "[광고] 토스쇼핑 쉐어링크 활동으로 일정액의 수수료를 제공받습니다.",
  aliexpress: "[광고] 알리익스프레스 어필리에이트 활동으로 일정액의 수수료를 제공받습니다.",
  coupang: "[광고] 이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.",
};
/** 스타터 카테고리 — index.html 필터와 meta.categories 에 모두 있어야 함 */
const REQUIRED_CATEGORIES = ["생필품 특가", "디지털·가전"];
const EXPIRY_WARN_DAYS = Number(process.env.CHECK_EXPIRY_DAYS || 7);

const results = [];
const error = (scope, message) => results.push({ level: "error", scope, message });
const warn = (scope, message) => results.push({ level: "warn", scope, message });
const pass = (scope, message) => results.push({ level: "pass", scope, message });

const stripTags = (html) =>
  html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, " ")
    .trim();

const normalize = (text) => String(text).replace(/\s+/g, " ").trim();

/** "YYYY-MM-DD" 는 로컬 날짜로, 그 밖의 값은 Date 파서로 해석 */
function parseDate(value) {
  if (typeof value !== "string") return null;
  const dateOnly = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (dateOnly) {
    const [, y, m, d] = dateOnly;
    return new Date(Number(y), Number(m) - 1, Number(d));
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function startOfToday() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

const daysBetween = (from, to) => Math.round((to.getTime() - from.getTime()) / 86400000);
const fmtDate = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

const isAffiliateHost = (host) => AFFILIATE_DOMAINS.some((d) => host === d || host.endsWith("." + d));

/* ------------------------------------------------------------------ */
/* 1) 파일 존재                                                        */
/* ------------------------------------------------------------------ */

for (const [label, file] of [
  ["index.html", INDEX_PATH],
  ["data/affiliates.json", DATA_PATH],
  ["assets/style.css", path.join(ROOT, "assets", "style.css")],
  ["assets/app.js", path.join(ROOT, "assets", "app.js")],
]) {
  if (existsSync(file)) pass(label, "파일이 있습니다.");
  else error(label, "파일이 없습니다. 저장소 구조를 확인하세요.");
}

if (results.some((r) => r.level === "error")) {
  report();
}

const html = readFileSync(INDEX_PATH, "utf8");
const rawJson = readFileSync(DATA_PATH, "utf8");

/* ------------------------------------------------------------------ */
/* 2) 최상단 제휴 고지                                                 */
/* ------------------------------------------------------------------ */

const disclosureStart = html.indexOf('id="ftc-disclosure"');
if (disclosureStart === -1) {
  error("제휴 고지", '최상단 고지 블록(id="ftc-disclosure")을 찾을 수 없습니다.');
} else {
  const mainStart = html.indexOf("<main");
  if (mainStart !== -1 && disclosureStart > mainStart) {
    error("제휴 고지", "고지 배너가 본문(<main>) 뒤에 있습니다. 최상단에 노출해야 합니다.");
  } else {
    pass("제휴 고지", "본문 앞 최상단에 고지 배너가 있습니다.");
  }

  const sectionEnd = html.indexOf("</section>", disclosureStart);
  const block = html.slice(disclosureStart, sectionEnd === -1 ? html.length : sectionEnd);
  const blockText = normalize(stripTags(block));

  if (blockText.includes(REQUIRED_DISCLOSURE)) {
    pass("제휴 고지", "확정적 고지 문구가 배너 안에 그대로 들어 있습니다.");
  } else {
    error(
      "제휴 고지",
      `배너에 필수 고지 문구가 정확히 들어 있지 않습니다. 다음 문장을 그대로 넣으세요: "${REQUIRED_DISCLOSURE}"`
    );
  }
}

/* ------------------------------------------------------------------ */
/* 3) 불확실 표현 금지                                                 */
/* ------------------------------------------------------------------ */

const htmlText = normalize(stripTags(html));
let uncertainFound = 0;
for (const { re, label } of UNCERTAIN_PATTERNS) {
  const inHtml = re.test(htmlText);
  const inJson = re.test(normalize(rawJson));
  if (inHtml || inJson) {
    uncertainFound += 1;
    error("고지 표현", `불확실한 고지 표현이 남아 있습니다: ${label} — "${re.source}"`);
  }
}
if (uncertainFound === 0) {
  pass("고지 표현", "불확실한 수수료 고지 표현이 없습니다.");
}

/* ------------------------------------------------------------------ */
/* 4) 제휴 링크 속성                                                   */
/* ------------------------------------------------------------------ */

const anchorTags = html.match(/<a\b[^>]*>/gi) || [];
let affiliateAnchors = 0;
let affiliateAnchorErrors = 0;
let externalWithoutRel = 0;

for (const tag of anchorTags) {
  const hrefMatch = tag.match(/href\s*=\s*"([^"]*)"/i);
  const href = hrefMatch ? hrefMatch[1].trim() : "";
  const relMatch = tag.match(/rel\s*=\s*"([^"]*)"/i);
  const relTokens = relMatch ? relMatch[1].toLowerCase().split(/\s+/).filter(Boolean) : [];
  const hasAffiliateFlag = /\bdata-affiliate\b/i.test(tag);
  const isExternal = /^https?:\/\//i.test(href);
  const isAffiliate = hasAffiliateFlag || (isExternal && isAffiliateHost(hostOf(href)));

  if (isAffiliate) {
    affiliateAnchors += 1;
    const missing = REQUIRED_REL_TOKENS.filter((t) => !relTokens.includes(t));
    const hasBlank = /target\s*=\s*"_blank"/i.test(tag);
    if (missing.length || !hasBlank) {
      affiliateAnchorErrors += 1;
      const problems = [];
      if (missing.length) problems.push(`rel 에 ${missing.join(", ")} 누락`);
      if (!hasBlank) problems.push('target="_blank" 없음');
      error("제휴 링크", `${problems.join(" / ")} — ${tag.slice(0, 150)}…`);
    }
  } else if (isExternal && !relMatch) {
    externalWithoutRel += 1;
    warn("외부 링크", `rel 속성이 없는 외부 링크입니다(제휴 링크는 아님): ${href}`);
  }
}

if (affiliateAnchors === 0) {
  warn("제휴 링크", '제휴 링크 앵커(<a data-affiliate …>)를 찾지 못했습니다. 카드 템플릿을 확인하세요.');
} else if (affiliateAnchorErrors === 0) {
  pass("제휴 링크", `${affiliateAnchors}개 제휴 링크가 모두 target="_blank" rel="sponsored nofollow noopener" 입니다.`);
}

/* 렌더링 스크립트도 같은 속성으로 링크를 만들도록 확인 */
const appJsPath = path.join(ROOT, "assets", "app.js");
if (existsSync(appJsPath)) {
  const appJs = readFileSync(appJsPath, "utf8");
  const usesTemplate = /card-template/.test(appJs);
  if (usesTemplate) {
    pass("렌더링", "assets/app.js 가 index.html 의 카드 템플릿(제휴 링크 속성 포함)을 복제해 렌더링합니다.");
  } else if (REQUIRED_REL_TOKENS.every((t) => appJs.toLowerCase().includes(t))) {
    pass("렌더링", "assets/app.js 의 링크 생성부에 sponsored / nofollow / noopener 가 포함되어 있습니다.");
  } else {
    error("렌더링", "assets/app.js 가 제휴 링크를 rel=\"sponsored nofollow noopener\" 없이 만들 수 있습니다.");
  }
  if (!/data\/affiliates\.json/.test(appJs)) {
    error("렌더링", "assets/app.js 가 data/affiliates.json 을 읽지 않습니다.");
  }
}

/* ------------------------------------------------------------------ */
/* 5) 데이터 검증 + 만료 확인                                          */
/* ------------------------------------------------------------------ */

let data;
try {
  data = JSON.parse(rawJson);
  pass("데이터", "data/affiliates.json 이 올바른 JSON 입니다.");
} catch (e) {
  error("데이터", `data/affiliates.json 파싱 실패: ${e.message}`);
  report();
}

const metaDisclosure = normalize(data?.meta?.disclosure || "");
if (metaDisclosure === normalize(REQUIRED_DISCLOSURE)) {
  pass("데이터", "meta.disclosure 가 확정적 고지 문구와 일치합니다.");
} else {
  error("데이터", "meta.disclosure 가 필수 고지 문구와 다릅니다. index.html 과 같은 문장을 넣으세요.");
}

if (!data?.meta?.updatedAt) {
  warn("데이터", "meta.updatedAt 이 없습니다. 마지막 갱신일을 적어 두세요.");
}

/* 스타터 카테고리 (플랫폼 필터와 별개 축) */
const categories = Array.isArray(data?.meta?.categories) ? data.meta.categories : [];
const categoryIds = [];
if (!categories.length) {
  error("카테고리", "meta.categories 가 없습니다. 스타터 카테고리(생필품 특가 / 디지털·가전)를 정의하세요.");
} else {
  const seenCategoryIds = new Set();
  categories.forEach((category, i) => {
    if (!category || typeof category !== "object") {
      error("카테고리", `meta.categories[${i}] 가 객체가 아닙니다.`);
      return;
    }
    if (!category.id || typeof category.id !== "string") {
      error("카테고리", `meta.categories[${i}] 에 id 가 없습니다.`);
      return;
    }
    if (seenCategoryIds.has(category.id)) {
      error("카테고리", `카테고리 id 가 중복되었습니다: ${category.id}`);
    }
    seenCategoryIds.add(category.id);
    categoryIds.push(category.id);
    if (!category.label || typeof category.label !== "string") {
      error("카테고리", `meta.categories[${i}] (${category.id}) 에 label 이 없습니다.`);
    }
  });

  for (const label of REQUIRED_CATEGORIES) {
    if (!categories.some((c) => c && c.label === label)) {
      error("카테고리", `스타터 카테고리 "${label}" 가 meta.categories 에 없습니다.`);
    }
  }

  /* index.html 의 카테고리 필터 버튼과 라벨이 meta 와 맞는지 */
  if (!/data-filter-category="all"/.test(html)) {
    error("카테고리", 'index.html 에 카테고리 "전체" 필터 버튼(data-filter-category="all")이 없습니다.');
  }
  for (const category of categories) {
    if (!category?.id) continue;
    if (!html.includes(`data-filter-category="${category.id}"`)) {
      error("카테고리", `index.html 에 카테고리 필터 버튼이 없습니다: ${category.id} (${category.label})`);
    }
  }
  const chipsUsePlatformAxis = /data-filter-platform="all"/.test(html);
  if (!chipsUsePlatformAxis) {
    error("플랫폼 필터", 'index.html 에 플랫폼 "전체" 필터 버튼(data-filter-platform="all")이 없습니다.');
  }
  if (!chipsUsePlatformAxis || categories.every((c) => c?.id && html.includes(`data-filter-category="${c.id}"`))) {
    pass("카테고리", `플랫폼·카테고리 두 축의 필터가 index.html 과 데이터에서 일치합니다 (카테고리 ${categoryIds.length}개).`);
  }
}

const items = Array.isArray(data?.items) ? data.items : [];
if (!items.length) {
  error("데이터", "items 배열이 비어 있습니다. 최소 1개 이상이어야 페이지가 렌더링됩니다.");
}

const seenIds = new Set();
const today = startOfToday();
let expiredCount = 0;
let expiringCount = 0;
let sampleCount = 0;

items.forEach((item, i) => {
  const where = `items[${i}]${item?.id ? ` (${item.id})` : ""}`;

  if (!item || typeof item !== "object") {
    error(where, "항목이 객체가 아닙니다.");
    return;
  }
  if (!item.id || typeof item.id !== "string") {
    error(where, "id 가 없습니다.");
  } else if (seenIds.has(item.id)) {
    error(where, `id 가 중복되었습니다: ${item.id}`);
  } else {
    seenIds.add(item.id);
  }
  if (!item.title || typeof item.title !== "string") error(where, "title 이 없습니다.");
  if (!VALID_PLATFORMS.includes(item.platform)) {
    error(where, `platform 은 ${VALID_PLATFORMS.join(" / ")} 중 하나여야 합니다. (현재: ${String(item.platform)})`);
  }
  if (!item.category || typeof item.category !== "string") {
    error(where, "category 가 없습니다. meta.categories 의 id 를 넣으세요.");
  } else if (categoryIds.length && !categoryIds.includes(item.category)) {
    error(where, `알 수 없는 category 입니다: ${item.category} (가능: ${categoryIds.join(", ")})`);
  }
  if (typeof item.summary !== "string" || !item.summary.trim()) {
    warn(where, "summary 가 비어 있습니다.");
  }

  /* 카드마다 붙는 제휴(광고) 고지 */
  const expectedDisclosure = PLATFORM_DISCLOSURES[item.platform];
  const itemDisclosure = normalize(item.disclosure || "");
  if (!itemDisclosure) {
    error(where, "카드 하단 제휴(광고) 고지문(disclosure)이 없습니다.");
  } else if (!/^\[광고\]/.test(itemDisclosure)) {
    error(where, '카드 고지문은 "[광고]" 로 시작해야 합니다.');
  } else if (expectedDisclosure && itemDisclosure !== normalize(expectedDisclosure)) {
    warn(where, `카드 고지문이 ${item.platform} 표준 문구와 다릅니다: "${itemDisclosure}"`);
  }

  /* 알리익스프레스는 USD 판매가 + 환율 안내 (허위 최저가·쿠폰 표기 금지) */
  if (item.platform === "aliexpress") {
    if (item.currency !== "USD") {
      error(where, "알리익스프레스 상품은 currency 를 USD 로 적고 USD 판매가를 표시하세요.");
    }
    if (typeof item.price !== "number" || !isFinite(item.price) || item.price <= 0) {
      error(where, "알리익스프레스 상품은 확인된 USD 판매가(price)를 숫자로 적어야 합니다.");
    }
    if (typeof item.priceNote !== "string" || !/환율/.test(item.priceNote)) {
      warn(where, "priceNote 에 환율 변동 안내가 필요합니다.");
    }
  }

  if (item.url !== null && item.url !== undefined) {
    if (typeof item.url !== "string" || !/^https?:\/\//i.test(item.url)) {
      error(where, "url 은 null 이거나 http(s) 주소여야 합니다.");
    } else if (!isAffiliateHost(hostOf(item.url))) {
      warn(where, `제휴 도메인(${AFFILIATE_DOMAINS.join(", ")})이 아닌 링크입니다: ${item.url}`);
    }
  }

  if (typeof item.isSample === "boolean" && item.isSample) {
    sampleCount += 1;
    if (item.url) error(where, "샘플 항목에는 실제 제휴 링크(url)를 넣지 마세요.");
    if (item.price !== null && item.price !== undefined) {
      error(where, "샘플 항목에는 확정되지 않은 가격을 넣지 마세요.");
    }
  }

  if (item.expiresAt === null || item.expiresAt === undefined) {
    return;
  }
  const expiry = parseDate(item.expiresAt);
  if (!expiry) {
    error(where, `expiresAt 형식을 해석할 수 없습니다: ${String(item.expiresAt)} (YYYY-MM-DD 권장)`);
    return;
  }
  const remaining = daysBetween(today, expiry);
  if (remaining < 0) {
    expiredCount += 1;
    error(where, `만료된 항목입니다 (expiresAt ${fmtDate(expiry)}, ${-remaining}일 지남). 목록에서 내리세요.`);
  } else if (remaining <= EXPIRY_WARN_DAYS) {
    expiringCount += 1;
    warn(where, `만료 임박 (expiresAt ${fmtDate(expiry)}, ${remaining}일 남음). 링크·가격을 다시 확인하세요.`);
  }
});

if (items.length) {
  pass("데이터", `항목 ${items.length}개 스키마 확인 완료 (샘플 ${sampleCount}개).`);
  pass(
    "만료 확인",
    `만료 ${expiredCount}건, 만료 임박(${EXPIRY_WARN_DAYS}일 이내) ${expiringCount}건.`
  );

  /* 각 카테고리에 항목이 있는지 (필터 버튼이 비어 보이지 않도록) */
  for (const category of categories) {
    if (!category?.id) continue;
    const count = items.filter((item) => item && item.category === category.id).length;
    if (count === 0) {
      warn("카테고리", `"${category.label}" (${category.id}) 카테고리에 항목이 없습니다.`);
    }
  }
}

report();

/* ------------------------------------------------------------------ */
/* 출력                                                                */
/* ------------------------------------------------------------------ */

function report() {
  const useColor = process.stdout.isTTY;
  const c = (code, text) => (useColor ? `\u001b[${code}m${text}\u001b[0m` : text);
  const icon = {
    pass: c("32", "✓"),
    warn: c("33", "▲"),
    error: c("31", "✗"),
  };

  let lastScope = "";
  for (const r of results) {
    if (r.scope !== lastScope) {
      lastScope = r.scope;
      process.stdout.write(`\n${c("1", r.scope)}\n`);
    }
    process.stdout.write(`  ${icon[r.level]} ${r.message}\n`);
  }

  const errors = results.filter((r) => r.level === "error");
  const warns = results.filter((r) => r.level === "warn");

  process.stdout.write("\n" + "─".repeat(52) + "\n");
  if (errors.length) {
    process.stdout.write(
      c("31", `✗ 검증 실패 — 오류 ${errors.length}건, 경고 ${warns.length}건`) + "\n"
    );
    process.exit(1);
  }
  if (warns.length) {
    process.stdout.write(
      c("33", `▲ 검증 통과 (경고 ${warns.length}건 — 배포 전 확인 권장)`) + "\n"
    );
  } else {
    process.stdout.write(c("32", "✓ 검증 통과 — 모든 항목 이상 없음") + "\n");
  }
  process.exit(0);
}
