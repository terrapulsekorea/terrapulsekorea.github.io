#!/usr/bin/env node
/**
 * 비교드 — 제휴 페이지 검증 스크립트
 *
 * 확인 항목
 *  1) 최상단 제휴(광고) 고지가 확정적 문구로 들어가 있는지 ("받을 수 있음" 같은 불확실 표현 금지)
 *  2) 제휴 링크가 target="_blank" rel="sponsored nofollow noopener" 로 렌더링되는지
 *  3) data/affiliates.json 의 만료(expired) / 만료 임박(expiring) 항목
 *  4) 5개 상시 카테고리(디지털·테크 / 계절·홈가전 / 생활·주방·식품 / 뷰티·건강 / 키즈·시즌)가 데이터·index.html 탭에 모두 있는지
 *  5) 짧은 번호 체계(#1~#4 섹션 · 1-1~ 상품번호)와 번호/이름 검색창이 페이지에 있는지
 *  6) 제휴 고지가 상단 1회 + 푸터에만 있고, 섹션에는 확인 기준일만 적혔는지
 *  7) 카드·모달 CTA 문구에 판매처와 가격이 들어 있는지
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

/** 공정위 가이드·쿠팡 파트너스 최종승인 권장 문구에 맞춘 확정적 제휴 고지 문장 (2026-12-29)
 *  페이지 최상단 배너에서는 오른쪽 문장을 그대로 첫 문장으로 쓰고, 아래에 토스·알리 제휴 고지를 이어 붙입니다. */
const REQUIRED_DISCLOSURE =
  "이 게시물은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.";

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
  coupang: "[광고] 이 게시물은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다.",
};
/** 5개 상시 카테고리 (2026-12-23 재편) — meta.categories 와 index.html 탭에 모두 있어야 함 */
const REQUIRED_CATEGORIES = [
  { id: "digital-tech", label: "디지털·테크" },
  { id: "seasonal-home", label: "계절·홈가전" },
  { id: "living-food", label: "생활·주방·식품" },
  { id: "beauty-health", label: "뷰티·건강" },
  { id: "kids-season", label: "키즈·시즌" },
];
const EXPIRY_WARN_DAYS = Number(process.env.CHECK_EXPIRY_DAYS || 7);
/** 짧은 번호 체계 — 섹션 4개(#1~#4)와 상품번호 1-1~ */
const REQUIRED_SECTIONS = ["1", "2", "3", "4"];
const LEGACY_SECTION_ANCHORS = [
  "curation-kids-christmas",
  "curation-ai-glasses",
  "curation-ali-picks",
  "curation-everyday",
];
const PLATFORM_SHORT = { toss: "토스", aliexpress: "알리", coupang: "쿠팡" };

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

const countOf = (text, needle) => (needle ? text.split(needle).length - 1 : 0);

/** CTA 문구에 들어가야 하는 가격 표기 */
function ctaPriceText(item) {
  if (typeof item.price !== "number" || !Number.isFinite(item.price)) return "";
  if (item.currency === "USD") return `US$${item.price.toFixed(2)}`;
  return `${Math.round(item.price).toLocaleString("ko-KR")}원`;
}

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

  /* 2026-12-29 추가: 고지 배너는 헤더·탭보다 위, 페이지 맨 첫 영역에 있어야 합니다. */
  const headerStart = html.indexOf("<header");
  if (headerStart !== -1 && disclosureStart > headerStart) {
    error("제휴 고지", "고지 배너가 헤더(<header>) 아래에 있습니다. 페이지 맨 처음에 노출해야 합니다.");
  } else {
    pass("제휴 고지", "고지 배너가 헤더보다 먼저, 페이지 맨 첫 영역에 있습니다.");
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

  if (/class="ftc__tag"[^>]*>\s*광고\s*</.test(block)) {
    pass("제휴 고지", "배너 표시 배지에 '광고'가 적혀 있습니다.");
  } else {
    error("제휴 고지", "배너 표시 배지가 '광고'가 아닙니다.");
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
  /* 2026-12-29 추가: 카드·상세 모달에도 항목별 제휴(광고) 고지문을 그대로 렌더링 */
  if (/data-disclosure/.test(html) && /data-modal-disclosure/.test(html) && /disclosureFor/.test(appJs)) {
    pass("제휴 고지", "카드·상세 모달에 항목별 제휴(광고) 고지문을 렌더링합니다.");
  } else {
    error("제휴 고지", "카드(data-disclosure) 또는 모달(data-modal-disclosure) 고지문 렌더링이 빠졌습니다.");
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

  for (const spec of REQUIRED_CATEGORIES) {
    if (!categories.some((c) => c && c.id === spec.id && c.label === spec.label)) {
      error("카테고리", `상시 카테고리 "${spec.label}"(${spec.id})가 meta.categories 에 없습니다.`);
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
    if (!html.includes(`data-theme="${category.id}"`)) {
      error("카테고리", `index.html 에 카테고리 탭이 없습니다: ${category.id} (${category.label})`);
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

  /* 각 카테고리에 활성 항목이 있는지 (탭이 비어 보이지 않도록) + 카테고리별 건수 요약 */
  const activeCounts = [];
  let activeTotal = 0;
  for (const category of categories) {
    if (!category?.id) continue;
    const count = items.filter((item) => item && !item.archived && item.category === category.id).length;
    activeCounts.push(`${category.label}(${category.id}) ${count}`);
    activeTotal += count;
    if (count === 0) {
      warn("카테고리", `"${category.label}" (${category.id}) 카테고리에 활성 항목이 없습니다.`);
    }
  }
  if (activeCounts.length) {
    pass("카테고리", `활성 ${activeTotal}건 카테고리 분포 — ${activeCounts.join(" / ")}`);
  }
}

/* ------------------------------------------------------------------ */
/* 6) 짧은 번호 체계(#1~#4 · 1-1~) · 번호/이름 검색창                   */
/* ------------------------------------------------------------------ */

let anchorErrors = 0;
for (const n of REQUIRED_SECTIONS) {
  if (!new RegExp(`id="${n}"`).test(html)) {
    anchorErrors += 1;
    error("번호 체계", `섹션 앵커 id="${n}" 가 index.html 에 없습니다.`);
  }
}
for (const legacy of LEGACY_SECTION_ANCHORS) {
  if (!html.includes(`id="${legacy}"`)) {
    anchorErrors += 1;
    error("번호 체계", `예전 앵커 id="${legacy}" 가 사라졌습니다. 기존 링크가 깨집니다.`);
  }
}
if (anchorErrors === 0) {
  pass("번호 체계", "섹션 앵커 #1~#4 와 예전 앵커(호환)가 모두 있습니다.");
}

/* 번호 앞자리(1~4)는 기존 테마 번호를 고정한 호환용 그룹입니다(2026-12-23 카테고리 재편 이후에도 번호는 변경하지 않음).
   - 1: 크리스마스 아이 선물 → 키즈·시즌 고정 (쿠팡)
   - 2: AI 안경 → 디지털·테크 고정 (쿠팡)
   - 3: 알리 가성비 픽 → 알리익스프레스 상품 전용 (카테고리는 5개 중 어느 것이든 가능)
   - 4: 그 외 실속 픽 → 쿠팡·토스 신규 상품 (카테고리는 5개 중 어느 것이든 가능) */
const SECTION_RULES = {
  1: { categories: ["kids-season"], platforms: ["coupang", "toss"] },
  2: { categories: ["digital-tech"], platforms: ["coupang", "toss"] },
  3: { platforms: ["aliexpress"] },
  4: { platforms: ["coupang", "toss"] },
};
const sectionSeq = { 1: [], 2: [], 3: [], 4: [] };
const seenNos = new Set();
let numberErrors = 0;

items.forEach((item, i) => {
  const where = `items[${i}]${item?.id ? ` (${item.id})` : ""}`;
  const no = item?.no;
  if (typeof no !== "string" || !/^[1-4]-\d+$/.test(no)) {
    numberErrors += 1;
    error(where, `no(상품번호)가 "1-1" 형식이 아닙니다: ${String(no)}`);
    return;
  }
  if (seenNos.has(no)) {
    numberErrors += 1;
    error(where, `상품번호가 중복되었습니다: ${no}`);
  }
  seenNos.add(no);

  const section = Number(no.split("-")[0]);
  const seq = Number(no.split("-")[1]);
  sectionSeq[section].push(seq);

  const rule = SECTION_RULES[section];
  if (rule) {
    if (rule.categories && !rule.categories.includes(item.category)) {
      numberErrors += 1;
      error(where, `#${section} 섹션에는 ${rule.categories.join("/")} 카테고리만 넣을 수 있습니다. (현재: ${item.category})`);
    }
    if (rule.platforms && !rule.platforms.includes(item.platform)) {
      numberErrors += 1;
      error(where, `#${section} 섹션에는 ${rule.platforms.join("/")} 플랫폼만 넣을 수 있습니다. (현재: ${item.platform})`);
    }
  }
  if (item.section !== String(section)) {
    numberErrors += 1;
    error(where, `section 값(${String(item.section)})이 번호(${no})와 다릅니다.`);
  }
});

for (const n of REQUIRED_SECTIONS.map(Number)) {
  const seqs = sectionSeq[n].slice().sort((a, b) => a - b);
  if (!seqs.length) {
    numberErrors += 1;
    error("번호 체계", `#${n} 섹션에 상품이 없습니다.`);
    continue;
  }
  const expected = Array.from({ length: seqs.length }, (_, i) => i + 1);
  if (seqs.join(",") !== expected.join(",")) {
    numberErrors += 1;
    error("번호 체계", `#${n} 섹션 번호가 1부터 연속이 아닙니다: ${seqs.join(", ")}`);
  }
}

if (numberErrors === 0) {
  pass("번호 체계", `상품번호 ${seenNos.size}개가 기존 #1~#4 섹션 번호 규칙(1~4 연속·플랫폼/고정 카테고리)에 맞게 붙어 있습니다.`);
}

const appSource = existsSync(appJsPath) ? readFileSync(appJsPath, "utf8") : "";
if (html.includes('id="find"') && /type="search"/.test(html) && /번호/.test(html)) {
  pass("번호 검색", "상단에 번호·상품명 검색창(id=\"find\")이 있습니다.");
} else {
  error("번호 검색", '상단 번호·상품명 검색창(id="find", type="search")을 찾지 못했습니다.');
}
if (/findMatches/.test(appSource) && /byNo/.test(appSource) && /SECTION_VIEW/.test(appSource)) {
  pass("번호 검색", "assets/app.js 가 번호·이름으로 상품을 찾아 해당 카드로 이동합니다.");
} else {
  error("번호 검색", "assets/app.js 에 번호 검색/딥링크 처리(findMatches, byNo, SECTION_VIEW)가 없습니다.");
}

/* ------------------------------------------------------------------ */
/* 7) 제휴 고지 반복 축약                                              */
/* ------------------------------------------------------------------ */

const fullDisclosureCount = countOf(htmlText, REQUIRED_DISCLOSURE);
if (fullDisclosureCount === 4) {
  pass("고지 위치", "확정적 고지 전문은 최상단 배너·푸터·카드 템플릿 최상단·상세 모달 최상단 4곳에 있습니다(2026-12-30 2차 반려 반영).");
} else {
  error(
    "고지 위치",
    `확정적 고지 전문이 ${fullDisclosureCount}곳에 있습니다. 최상단 배너 + 푸터 + 카드 템플릿 + 상세 모달 최상단 4곳이어야 합니다.`
  );
}

/* 2026-12-30 쿠팡 파트너스 2차 반려 반영: 제목 맨 앞 [광고] + 모달·카드 최상단 고지 위치 검증 */
if (/<title>\s*\[광고\]/.test(html)) {
  pass("고지 위치", "페이지 <title> 맨 앞에 [광고] 표기가 있습니다.");
} else {
  error("고지 위치", "페이지 <title> 맨 앞에 [광고] 표기가 없습니다.");
}

const cardTplStart = html.indexOf('<template id="card-template">');
const cardTplEnd = cardTplStart === -1 ? -1 : html.indexOf("</template>", cardTplStart);
const cardTpl = cardTplStart !== -1 && cardTplEnd !== -1 ? html.slice(cardTplStart, cardTplEnd) : "";
const modalTplStart = html.indexOf('<template id="modal-template">');
const modalTplEnd = modalTplStart === -1 ? -1 : html.indexOf("</template>", modalTplStart);
const modalTpl = modalTplStart !== -1 && modalTplEnd !== -1 ? html.slice(modalTplStart, modalTplEnd) : "";

const cardDiscPos = cardTpl.indexOf('class="card__disclosure"');
const cardMediaPos = cardTpl.indexOf('class="card__media"');
const cardCtaPos = cardTpl.indexOf("data-cta-card");
if (cardDiscPos !== -1 && cardMediaPos !== -1 && cardDiscPos < cardMediaPos && cardDiscPos < cardCtaPos) {
  pass("고지 위치", "카드 템플릿의 대가성 문구가 카드 최상단(이미지·가격·CTA보다 위)에 있습니다.");
} else {
  error("고지 위치", "카드 템플릿에서 대가성 문구가 이미지·가격·CTA보다 위에 있지 않습니다.");
}
if (/class="card__title"[^>]*>[\s\S]*?class="ad-tag[^>]*>\s*\[광고\]/.test(cardTpl)) {
  pass("고지 위치", "상품 카드 제목 맨 앞에 [광고] 태그가 있습니다.");
} else {
  error("고지 위치", "상품 카드 제목 맨 앞에 [광고] 태그가 없습니다.");
}

const modalAdPos = modalTpl.indexOf('class="modal__ad"');
const modalLayoutPos = modalTpl.indexOf('class="modal__layout"');
const modalTitlePos = modalTpl.indexOf('id="modal-title"');
if (modalAdPos !== -1 && modalLayoutPos !== -1 && modalTitlePos !== -1 && modalAdPos < modalLayoutPos && modalAdPos < modalTitlePos) {
  pass("고지 위치", "상세 모달의 대가성 문구가 모달 헤더 바로 아래(이미지·상품명·가격·버튼보다 위)에 있습니다.");
} else {
  error("고지 위치", "상세 모달에서 대가성 문구가 최상단(이미지·상품명·가격보다 위)에 있지 않습니다.");
}
if (/id="modal-title"[^>]*>\s*<span class="ad-tag[^>]*>\s*\[광고\]/.test(modalTpl)) {
  pass("고지 위치", "상세 모달 제목 맨 앞에 [광고] 태그가 있습니다.");
} else {
  error("고지 위치", "상세 모달 제목 맨 앞에 [광고] 태그가 없습니다.");
}
if (countOf(modalTpl, 'data-modal-disclosure') === 1) {
  pass("고지 위치", "상세 모달 CTA 아래에 중복 대가성 문구가 없습니다(상단 고지만 유지).");
} else {
  error("고지 위치", "상세 모달 CTA 아래에 대가성 문구가 중복으로 남아 있습니다.");
}

const showcaseNotes = [...html.matchAll(/<p class="showcase__note">([\s\S]*?)<\/p>/g)].map((m) =>
  normalize(stripTags(m[1]))
);
if (!showcaseNotes.length) {
  error("고지 위치", "섹션 하단 확인 기준일 안내(p.showcase__note)를 찾지 못했습니다.");
} else {
  let noteErrors = 0;
  showcaseNotes.forEach((text, i) => {
    if (!text.includes("확인 기준")) {
      noteErrors += 1;
      error("고지 위치", `showcase__note[${i}] 에 확인 기준일이 없습니다: "${text.slice(0, 60)}"`);
    }
    if (text.includes("쿠팡 파트너스 활동의 일환")) {
      noteErrors += 1;
      error("고지 위치", `섹션마다 제휴 고지 전문이 반복됩니다 (showcase__note[${i}]).`);
    }
  });
  if (noteErrors === 0) {
    pass("고지 위치", `섹션 ${showcaseNotes.length}곳은 '확인 기준' 한 줄만 적혀 있습니다.`);
  }
}

/* ------------------------------------------------------------------ */
/* 8) CTA 문구 — 판매처 + 가격                                         */
/* ------------------------------------------------------------------ */

let ctaErrors = 0;
let ctaChecked = 0;
items.forEach((item, i) => {
  const where = `items[${i}]${item?.no ? ` (${item.no})` : ""}`;
  const label = normalize(item?.ctaLabel || "");
  if (!label) {
    ctaErrors += 1;
    error(where, "ctaLabel 이 없습니다. 판매처와 가격이 보이는 문구를 넣으세요.");
    return;
  }
  ctaChecked += 1;
  const short = PLATFORM_SHORT[item.platform];
  if (short && !label.includes(`${short}에서`)) {
    ctaErrors += 1;
    error(where, `CTA 문구에 판매처(${short})가 없습니다: "${label}"`);
  }
  const priceText = ctaPriceText(item);
  if (priceText && !label.includes(priceText)) {
    ctaErrors += 1;
    error(where, `CTA 문구에 가격(${priceText})이 없습니다: "${label}"`);
  }
  if (!priceText && /(US\$|원에 보기)/.test(label)) {
    ctaErrors += 1;
    error(where, `가격 미확인 상품에 CTA 가격이 적혀 있습니다: "${label}"`);
  }
});
if (ctaErrors === 0) {
  pass("CTA", `${ctaChecked}개 CTA 에 판매처와 가격이 함께 적혀 있습니다.`);
}

if (/data-cta-card/.test(html) && (html.match(/data-affiliate/g) || []).length >= 2) {
  pass("CTA", "카드 안 CTA와 상세 모달 CTA가 각각 제휴 링크로 연결됩니다.");
} else {
  error("CTA", "카드 CTA(data-cta-card) 또는 모달 CTA(data-affiliate)를 찾지 못했습니다.");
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
