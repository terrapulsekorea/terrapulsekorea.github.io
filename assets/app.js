/* 비교드 — 할인·리뷰 비교 실속 큐레이션
   data/affiliates.json 을 읽어 "오늘의 추천 픽"과 5개 상시 카테고리 그리드를 그리고,
   정렬(최신순·할인율순·리뷰순) · 플랫폼 필터 · 짧은 번호(#1~#4 · 1-1~4-26) 검색 · 딥링크 · 상세 모달(드로어)을 붙입니다.
   2026-12-23 개편: 기본 최신순 정렬, archived(종료 기획전) 숨김, 빈 이미지 플레이스홀더, CTA 문구 강화.
   2026-12-23 카테고리 재편: 상단 탭을 5개 상시 카테고리(digital-tech / seasonal-home / living-food /
   beauty-health / kids-season)로 바꾸고, 기존 상품번호(1-1~4-26)와 섹션 앵커(#1~#4)는 호환용으로 유지합니다.
   2027-01-01 3번 시안(토스·카드뉴스형) 리디자인: 카드에 '왜 골랐는지' 큰 이유·한 줄 설명·메타 칩을 채우고,
   화면 제목은 data/affiliates.json 의 한글 큐레이션명(displayTitle)을 우선 사용합니다. */

(function () {
  "use strict";

  var DATA_URL = "data/affiliates.json";

  /* 플랫폼 표기 — 배지·CTA 문구의 기본값 */
  var PLATFORMS = {
    toss: { label: "토스쇼핑 쉐어링크", short: "토스", shop: "토스쇼핑" },
    aliexpress: { label: "알리익스프레스 어필리에이트", short: "알리", shop: "알리익스프레스" },
    coupang: { label: "쿠팡 파트너스", short: "쿠팡", shop: "쿠팡 파트너스" }
  };

  /* 5개 상시 카테고리 뷰 (2026-12-23 재편) — id는 data/affiliates.json 의 category 값과 같습니다. */
  var VIEW_HASH = {
    all: "",
    "digital-tech": "#digital-tech",
    "seasonal-home": "#seasonal-home",
    "living-food": "#living-food",
    "beauty-health": "#beauty-health",
    "kids-season": "#kids-season"
  };
  /* 예전 섹션 번호(1~4) → 새 카테고리 뷰 (상품번호 앞자리·옛 앵커 호환용) */
  var SECTION_VIEW = {
    "1": "kids-season",
    "2": "digital-tech",
    "3": "all",
    "4": "all"
  };
  /* 예전 앵커(#1~#4 · #curation-*)와 예전 카테고리 id 도 새 뷰로 자연스럽게 매핑합니다.
     #3(알리 가성비 픽)은 전체 뷰 + 알리 플랫폼 필터로 연결합니다. */
  var LEGACY_HASH = {
    "1": { view: "kids-season" },
    "2": { view: "digital-tech" },
    "3": { view: "all", platform: "aliexpress" },
    "4": { view: "all" },
    "curation-kids-christmas": { view: "kids-season" },
    "curation-ai-glasses": { view: "digital-tech" },
    "curation-ali-picks": { view: "all", platform: "aliexpress" },
    "curation-everyday": { view: "all" },
    "kids-christmas": { view: "kids-season" },
    "ai-glasses": { view: "digital-tech" },
    "ali-picks": { view: "all", platform: "aliexpress" },
    "others": { view: "all" },
    "daily-deals": { view: "living-food" },
    "digital-appliances": { view: "digital-tech" },
    "christmas-decor": { view: "kids-season" }
  };

  var main = document.querySelector("main");
  var cardTemplate = document.getElementById("card-template");
  var modalTemplate = document.getElementById("modal-template");
  var grid = document.getElementById("card-grid");
  var emptyState = document.getElementById("empty-state");
  var errorBox = document.getElementById("load-error");
  var statusLine = document.getElementById("result-status");
  var totalCount = document.getElementById("total-count");
  var updatedAt = document.getElementById("updated-at");
  var footerYear = document.getElementById("footer-year");

  var findForm = document.getElementById("find-form");
  var findInput = document.getElementById("find");
  var findStatus = document.getElementById("find-status");
  var findHits = document.getElementById("find-hits");

  var tabs = Array.prototype.slice.call(document.querySelectorAll("[data-theme]"));
  var platformChips = Array.prototype.slice.call(
    document.querySelectorAll("[data-filter-platform]")
  );
  var todayGrid = document.getElementById("today-grid");
  var sortButtons = Array.prototype.slice.call(document.querySelectorAll("[data-sort]"));
  var archivedNote = document.getElementById("archived-note");
  var collectionSection = document.getElementById("collection");
  var collectionTitle = document.getElementById("collection-title");
  var collectionLead = document.getElementById("collection-lead");
  var stepsToggle = document.getElementById("steps-toggle");
  var stepsList = document.getElementById("steps-list");
  var stepsCount = document.querySelector("[data-steps-count]");
  var tabCounts = Array.prototype.slice.call(document.querySelectorAll("[data-tab-count]"));
  var countAll = document.querySelector("[data-count-all]");
  var TODAY_COUNT = 6;

  var state = {
    items: [],
    byNo: {},
    categories: [],
    platform: "all",
    view: "all",
    sort: "latest",
    order: {}
  };

  var modalEl = null;
  var modalTrigger = null;
  var reduceMotion = window.matchMedia
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;

  /* ---------- 유틸 ---------- */

  function platformLabel(platform) {
    return PLATFORMS[platform] ? PLATFORMS[platform].label : platform || "제휴";
  }

  function platformShort(platform) {
    return PLATFORMS[platform] ? PLATFORMS[platform].short : "제휴";
  }

  function platformShop(platform) {
    return PLATFORMS[platform] ? PLATFORMS[platform].shop || PLATFORMS[platform].short : "제휴";
  }

  /* 제휴(광고) 고지문 — 항목별 disclosure, 없으면 플랫폼 표준 문구 (2026-12-29 쿠팡 파트너스 최종승인 반려 반영) */
  var FALLBACK_DISCLOSURES = {
    toss: "[광고] 토스쇼핑 쉐어링크 활동으로 일정액의 수수료를 제공받습니다.",
    aliexpress: "[광고] 알리익스프레스 어필리에이트 활동으로 일정액의 수수료를 제공받습니다.",
    coupang: "[광고] 이 게시물은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다."
  };

  function disclosureFor(item) {
    var own = item && item.disclosure ? String(item.disclosure).trim() : "";
    return (
      own ||
      FALLBACK_DISCLOSURES[item && item.platform] ||
      "[광고] 제휴 링크를 통한 구매 시 일정액의 수수료를 제공받습니다."
    );
  }

  /* 종료 보관(archived) 항목은 목록·검색에서 뺍니다 */
  function isActive(item) {
    return !!(item && !item.archived);
  }

  function activeItems() {
    return state.items.filter(isActive);
  }

  /* "리뷰 5,457" · "누적 판매 50,000+" · "상품평 25,040개" 에서 숫자만 */
  function parseCount(text) {
    if (typeof text !== "string") return 0;
    var match = text.match(/([0-9][0-9,]*)/);
    if (!match) return 0;
    return Number(match[1].replace(/,/g, "")) || 0;
  }

  function reviewScore(item) {
    return parseCount(item.sold);
  }

  /* 정렬 — 기본 latest(최신 등록순 = JSON 배열 뒤에 추가된 순).
     discount: 할인율 높은 순, reviews: 리뷰·누적 판매 많은 순. 동률은 최신순. */
  function sortItems(items) {
    var list = items.slice();
    var mode = state.sort;
    list.sort(function (a, b) {
      var diff = 0;
      if (mode === "discount") {
        diff = (b.discountRate || -1) - (a.discountRate || -1);
      } else if (mode === "reviews") {
        diff = reviewScore(b) - reviewScore(a);
        if (diff === 0) diff = (b.rating || 0) - (a.rating || 0);
      }
      if (diff === 0) diff = (state.order[b.id] || 0) - (state.order[a.id] || 0);
      return diff;
    });
    return list;
  }

  /* 카드 배지 — 할인율·평점처럼 다른 곳에 이미 표시되는 수치와 겹치면 플랫폼 약칭으로 대체 */
  function badgeTextFor(item) {
    var platform = item.platform || "other";
    var fallback = PLATFORMS[platform] ? PLATFORMS[platform].short : "";
    var badge = item.badge && String(item.badge).trim() ? String(item.badge).trim() : "";
    if (!badge) return fallback;
    var rateMatch = badge.match(/^(\d+)%\s*할인$/);
    if (rateMatch && typeof item.discountRate === "number" && Number(rateMatch[1]) === item.discountRate) {
      return fallback;
    }
    var ratingMatch = badge.match(/^(\d+(?:\.\d+)?)★$/);
    if (ratingMatch && typeof item.rating === "number" && Math.abs(Number(ratingMatch[1]) - item.rating) < 0.05) {
      return fallback;
    }
    return badge;
  }

  function ctaHeadline(item) {
    var price = ctaPrice(item);
    if (price) return platformShort(item.platform) + "에서 " + price + " · 최저가 보기";
    return platformShort(item.platform) + "에서 · 실시간 가격 보기";
  }

  function fillPlaceholder(root, item, prefix) {
    if (!root) return;
    var kicker = root.querySelector("[" + prefix + "-kicker]");
    var title = root.querySelector("[" + prefix + "-title]");
    if (kicker) kicker.textContent = platformShop(item.platform);
    if (title) title.textContent = String(item.pick || displayTitle(item) || categoryLabel(item.category) || "").trim();
  }

  function showCardPlaceholder(node, item) {
    var image = node.querySelector(".card__image");
    var ph = node.querySelector("[data-ph]");
    if (image) {
      setHidden(image, true);
      image.removeAttribute("src");
    }
    node.classList.add("has-ph");
    fillPlaceholder(ph, item, "data-ph");
    setHidden(ph, false);
  }

  function categoryEntry(id) {
    for (var i = 0; i < state.categories.length; i += 1) {
      if (state.categories[i].id === id) return state.categories[i];
    }
    return null;
  }

  function categoryLabel(id) {
    var entry = categoryEntry(id);
    return entry ? entry.label : id || "카테고리";
  }

  function formatDate(value) {
    if (!value) return "";
    var parsed = new Date(value);
    if (isNaN(parsed.getTime())) return String(value);
    return parsed.getFullYear() + ". " + (parsed.getMonth() + 1) + ". " + parsed.getDate();
  }

  function formatPrice(item) {
    if (typeof item.price === "number" && isFinite(item.price)) {
      if (item.currency === "USD") return "$" + item.price.toFixed(2);
      return "₩" + Math.round(item.price).toLocaleString("ko-KR");
    }
    if (typeof item.price === "string" && item.price.trim()) {
      return item.price.trim();
    }
    return "";
  }

  /* CTA 문구용 가격 — 알리는 US$ 표기 */
  function ctaPrice(item) {
    if (typeof item.price !== "number" || !isFinite(item.price)) return "";
    if (item.currency === "USD") return "US$" + item.price.toFixed(2);
    return Math.round(item.price).toLocaleString("ko-KR") + "원";
  }

  /* "쿠팡에서 56,680원에 보기" / "알리에서 US$20.71에 보기" / "토스에서 보기" */
  function ctaText(item) {
    if (item.ctaLabel && String(item.ctaLabel).trim()) return String(item.ctaLabel).trim();
    var price = ctaPrice(item);
    return platformShort(item.platform) + (price ? "에서 " + price + "에 보기" : "에서 보기");
  }

  function formatWon(value) {
    if (typeof value !== "number" || !isFinite(value)) return "";
    return "₩" + Math.round(value).toLocaleString("ko-KR");
  }

  /* 정가(취소선) — 통화에 맞춰 표기 (알리익스프레스는 USD) */
  function formatListPrice(item) {
    if (item.currency === "USD") {
      if (typeof item.listPrice !== "number" || !isFinite(item.listPrice)) return "";
      return "$" + item.listPrice.toFixed(2);
    }
    return formatWon(item.listPrice);
  }

  function isAffiliateUrl(url) {
    return typeof url === "string" && /^https?:\/\//i.test(url.trim());
  }

  function setHidden(node, hidden) {
    if (!node) return;
    if (hidden) node.setAttribute("hidden", "");
    else node.removeAttribute("hidden");
  }

  function scrollToNode(node) {
    if (!node) return;
    node.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
  }

  /* ---------- 표시용 큐레이션 이름 · 카드 카피 ---------- */

  /* 화면에 보이는 대표 제목 — data/affiliates.json 의 displayTitle(한글 큐레이션명)을 우선 사용 */
  function displayTitle(item) {
    if (!item) return "";
    var curated = item.displayTitle && String(item.displayTitle).trim();
    return curated || String(item.title || "");
  }

  /* 카드 한 줄 설명 — summary 첫 문장 */
  function descFor(item) {
    var text = String(item.summary || "").trim();
    if (!text) return String(item.target || "").trim();
    var match = text.match(/^([\s\S]*?(?:다\.|요\.|[.!?](?=\s|$)))/);
    var first = (match ? match[1] : text).trim();
    if (first.length > 64) first = first.slice(0, 63).trim() + "…";
    return first;
  }

  /* '왜 골랐는지' 큰 한 줄 — pick 에서 가격·배송 문구를 덜어내고 특징·할인만 남깁니다 */
  function whyTokens(item) {
    var raw = String(item.pick || "").trim();
    var tokens = raw.split(/\s+·\s+/).filter(Boolean);
    var keep = [];
    var sawDiscount = false;
    tokens.forEach(function (tok) {
      var t = tok.trim();
      if (!t) return;
      if (/(\d+)\s*%/.test(t)) {
        sawDiscount = true;
        return;
      }
      if (/(US\$|\$|₩|\d[\d,]*\s*원)/.test(t)) return;
      if (/(로켓배송|로켓 새벽|로켓직구|무료배송|국내\s?발송|국내 배송|도착|배송|수수료|^골드박스$)/.test(t)) return;
      keep.push(t.replace(/^상품평\s+/, "리뷰 "));
    });
    if (!keep.length && sawDiscount && typeof item.discountRate === "number" && item.discountRate > 0) {
      keep.unshift(item.discountRate + "% 할인");
    }
    keep = keep.filter(function (value, index) {
      return keep.indexOf(value) === index;
    });
    var out = [];
    var length = 0;
    for (var i = 0; i < keep.length && i < 3; i += 1) {
      var added = (out.length ? 3 : 0) + keep[i].length;
      if (out.length && length + added > 26) break;
      out.push(keep[i]);
      length += added;
    }
    if (!out.length && typeof item.discountRate === "number" && item.discountRate > 0) {
      out.push(item.discountRate + "% 할인");
    }
    return out;
  }

  function fillWhy(node, item) {
    if (!node) return;
    node.textContent = "";
    var tokens = whyTokens(item);
    tokens.forEach(function (token, index) {
      if (index > 0) node.appendChild(document.createTextNode(" · "));
      var span = document.createElement("span");
      if (index === 0) {
        span.className = /(할인|최저가)/.test(token) ? "why__hl why__hl--red" : "why__hl";
      }
      span.textContent = token;
      node.appendChild(span);
    });
    setHidden(node, tokens.length === 0);
  }

  /* 배송 메타 칩 — delivery 문구에서 짧은 배송 라벨만 */
  function shipChip(item) {
    var delivery = String(item.delivery || "");
    var platform = item.platform;
    if (platform === "coupang") {
      if (/로켓\s*새벽|새벽/.test(delivery)) return "로켓 새벽";
      if (/로켓직구/.test(delivery)) return "로켓직구";
      if (/로켓배송|로켓/.test(delivery)) return "로켓배송";
      if (/무료배송/.test(delivery)) return "쿠팡 · 무료배송";
      return "쿠팡";
    }
    if (platform === "toss") {
      if (/품목별/.test(delivery)) return "토스쇼핑";
      if (/오늘출발/.test(delivery)) return "토스 · 오늘출발";
      if (/내일|오늘|도착/.test(delivery)) return "토스 · 도착 예정";
      if (/무료배송/.test(delivery)) return "토스 · 무료배송";
      return "토스쇼핑";
    }
    if (platform === "aliexpress") {
      if (/국내\s?발송|한국 발송|Ship from Korea/i.test(delivery)) return "알리 · 국내발송";
      if (/무료배송/.test(delivery)) return "알리 · 무료배송";
      if (/해외/.test(delivery)) return "알리 · 해외배송";
      return "알리익스프레스";
    }
    return platformShort(platform);
  }

  /* 평점·리뷰 메타 칩 — sold 문구에서 평점·리뷰 수만 짧게 */
  function shortProof(item) {
    var sold = String(item.sold || "");
    var rating =
      typeof item.rating === "number" && isFinite(item.rating) ? item.rating.toFixed(1) : "";
    if (!rating) {
      var score = sold.match(/평점\s*([0-9]\.[0-9])/) || sold.match(/([0-9]\.[0-9])★/);
      if (score) rating = score[1];
    }
    var parts = [];
    if (rating) parts.push("★ " + rating);
    var review = sold.match(/(?:리뷰|상품평)\s*([0-9]+(?:,[0-9]{3})*\+?(?:~[0-9,]+)?)/);
    if (review) {
      parts.push("리뷰 " + review[1]);
    } else {
      var sales = sold.match(/([0-9]+(?:,[0-9]{3})*K?\+?)\s*판매/);
      if (sales) parts.push(sales[1] + " 판매");
    }
    if (!parts.length && sold) {
      var quoted = sold.match(/'([^']+)'\s*(검색\s*\d+위)/);
      var gold = sold.match(/(골드박스\s*\d+(?:~\d+)?위)/);
      var best = sold.match(/(베스트\s*\d+위)/);
      var low = sold.match(/^(.*?최저가)/);
      if (quoted) parts.push(quoted[1] + " " + quoted[2].replace(/\s+/g, " "));
      else if (gold) parts.push(gold[1].replace(/\s+/g, " "));
      else if (best) parts.push(best[1].replace(/\s+/g, " "));
      else if (low) parts.push(low[1].replace(/\s+/g, " "));
    }
    return parts.join(" · ");
  }

  /* 특징 메타 칩 — 배지가 플랫폼·배송 표기·중복 수치면 뺍니다 */
  function badgeChip(item) {
    var text = badgeTextFor(item);
    var fallback = PLATFORMS[item.platform] ? PLATFORMS[item.platform].short : "";
    if (!text || text === fallback) return "";
    if (/^(로켓|국내발송|알리|토스|쿠팡)/.test(text)) return "";
    if (/리뷰\s*[0-9,]/.test(text)) return "";
    return text;
  }

  /* 사진 타일 위 배지 — 배송 라벨(로켓 내일/새벽/직구, 국내발송)만 남깁니다 */
  function shippingBadge(item) {
    var text = badgeTextFor(item);
    if (!text) return "";
    if (/^(로켓|국내발송)/.test(text)) return text;
    return "";
  }

  /* 카드 최상단 대가성 고지 — [광고] 태그를 굵게 강조해 한 줄 스트립으로 */
  function fillDisclosure(node, text) {
    if (!node) return;
    var full = String(text || "").trim();
    var rest = full.replace(/^\[광고\]\s*/, "");
    node.textContent = "";
    var tag = document.createElement("b");
    tag.className = "card__disclosure-tag";
    tag.textContent = "[광고]";
    node.appendChild(tag);
    node.appendChild(document.createTextNode(" " + rest));
  }

  /* ---------- 카드 ---------- */

  function buildCard(item, options) {
    options = options || {};
    var node = cardTemplate.content.firstElementChild.cloneNode(true);
    var platform = item.platform || "other";
    var priceText = formatPrice(item);
    var no = item.no || "";

    node.setAttribute("data-platform", platform);
    node.setAttribute("data-category-id", item.category || "");
    node.setAttribute("data-id", item.id || "");
    /* 오늘의 추천 픽(미리보기) 카드는 id를 붙이지 않습니다 — 본 그리드 카드와 id 중복 방지 */
    if (no && !options.noId) node.id = no;
    if (options.preview) node.setAttribute("data-preview", "true");

    var image = node.querySelector(".card__image");
    var placeholder = node.querySelector(".card__ph");
    var media = node.querySelector("[data-media]");
    if (media) media.setAttribute("data-fit", item.imageFit === "cut" ? "cut" : "cover");
    if (typeof item.image === "string" && item.image.trim()) {
      image.src = item.image.trim();
      image.alt = displayTitle(item) ? displayTitle(item) + " 상품 이미지" : "";
      setHidden(image, false);
      setHidden(placeholder, true);
      image.addEventListener(
        "error",
        function () {
          showCardPlaceholder(node, item);
        },
        { once: true }
      );
    } else {
      showCardPlaceholder(node, item);
    }

    node.querySelector("[data-no]").textContent = no;

    var badge = node.querySelector("[data-badge]");
    var badgeText = shippingBadge(item);
    if (badgeText) {
      badge.textContent = badgeText;
      var badgeKind = item.badgeKind || platform;
      if (badgeText !== item.badge) badgeKind = platform;
      badge.setAttribute("data-kind", badgeKind);
      setHidden(badge, false);
    }

    var heading = displayTitle(item);

    var title = node.querySelector("[data-title]");
    title.textContent = heading || "제목 없음";
    node.querySelector("[data-open]").setAttribute(
      "aria-label",
      no + "번 " + (heading || "상품") + " 상세 보기"
    );

    var priceNode = node.querySelector("[data-price]");
    if (priceText) {
      priceNode.textContent = priceText;
    } else {
      /* 가격 미확인(토스쇼핑 등) — 지어내지 않고 "실시간 특가 확인"으로 표시 */
      priceNode.textContent = "실시간 특가 확인";
      priceNode.classList.add("is-muted");
    }

    var rate = node.querySelector("[data-rate]");
    if (typeof item.discountRate === "number" && item.discountRate > 0) {
      rate.textContent = item.discountRate + "%";
      setHidden(rate, false);
    }

    var was = node.querySelector("[data-was]");
    var wasText = formatListPrice(item);
    if (wasText) {
      was.textContent = wasText;
      setHidden(was, false);
    }

    fillWhy(node.querySelector("[data-why]"), item);

    var descNode = node.querySelector("[data-desc]");
    if (descNode) descNode.textContent = descFor(item);

    var shipNode = node.querySelector("[data-chip-ship]");
    var shipText = shipChip(item);
    if (shipNode && shipText) {
      var shipTextNode = node.querySelector("[data-chip-ship-text]");
      if (shipTextNode) shipTextNode.textContent = shipText;
      setHidden(shipNode, false);
    }

    var proof = node.querySelector("[data-proof]");
    var proofText = shortProof(item);
    if (proof && proofText) {
      proof.textContent = proofText;
      setHidden(proof, false);
    }

    var badgeChipNode = node.querySelector("[data-chip-badge]");
    var featureText = badgeChip(item);
    if (badgeChipNode && featureText) {
      badgeChipNode.textContent = featureText;
      setHidden(badgeChipNode, false);
    }

    if (item.isSample) setHidden(node.querySelector("[data-sample]"), false);

    /* 카드 안 CTA — "쿠팡에서 38,610원에 보기" 한 줄 파란 버튼 */
    var cardCta = node.querySelector("[data-cta-card]");
    if (isAffiliateUrl(item.url)) {
      cardCta.href = item.url.trim();
      var ctaLabelNode = node.querySelector("[data-cta-card-label]");
      if (ctaLabelNode) ctaLabelNode.textContent = ctaText(item);
      cardCta.setAttribute(
        "aria-label",
        no + "번 " + (heading || "상품") + " — " + ctaHeadline(item) + " (새 창)"
      );
    } else {
      cardCta.remove();
    }

    /* 카드 최상단 제휴(광고) 고지 — 이미지·가격·링크보다 위에 항상 노출 (2026-12-30 2차 반려 반영) */
    var cardDisclosure = node.querySelector("[data-disclosure]");
    if (cardDisclosure) fillDisclosure(cardDisclosure, disclosureFor(item));

    node.querySelector("[data-open]").addEventListener("click", function () {
      openModal(item, node);
    });

    return node;
  }

  /* ---------- 모달 ---------- */

  function fillModal(panel, item) {
    var priceText = formatPrice(item);

    panel.querySelector("[data-modal-no]").textContent = item.no || "";
    panel.querySelector("[data-modal-label]").textContent =
      item.label || categoryLabel(item.category);
    panel.querySelector("[data-modal-title]").textContent =
      (item.no ? item.no + " · " : "") + (displayTitle(item) || "상품");

    var now = panel.querySelector("[data-modal-now]");
    now.textContent = priceText || "실시간 특가 확인";
    panel.querySelector("[data-modal-note]").textContent = item.priceNote || "";

    var rate = panel.querySelector("[data-modal-rate]");
    if (typeof item.discountRate === "number" && item.discountRate > 0) {
      rate.textContent = item.discountRate + "%";
      rate.removeAttribute("hidden");
    }

    var was = panel.querySelector("[data-modal-was]");
    var wasText = formatListPrice(item);
    if (wasText) {
      was.textContent = wasText;
      was.removeAttribute("hidden");
    }

    panel.querySelector("[data-modal-summary]").textContent = item.summary || "";

    var media = panel.querySelector(".modal__media");
    media.setAttribute("data-platform", item.platform || "other");
    media.setAttribute("data-fit", item.imageFit === "cut" ? "cut" : "cover");
    var image = panel.querySelector("[data-modal-image]");
    var ph = panel.querySelector("[data-modal-ph]");
    var showModalPh = function () {
      setHidden(image, true);
      image.removeAttribute("src");
      media.classList.add("has-ph");
      fillPlaceholder(ph, item, "data-modal-ph");
      ph.removeAttribute("hidden");
    };
    if (typeof item.image === "string" && item.image.trim()) {
      image.src = item.image.trim();
      image.alt = displayTitle(item) ? displayTitle(item) + " 상품 이미지" : "";
      image.removeAttribute("hidden");
      image.addEventListener("error", showModalPh, { once: true });
    } else {
      showModalPh();
    }

    var facts = panel.querySelector("[data-modal-facts]");
    var rows = [];
    if (item.target) rows.push(["추천 대상", item.target]);
    if (item.delivery) rows.push(["배송", item.delivery]);
    /* 판매 지표는 핵심 포인트에 같은 숫자가 이미 있으면 반복하지 않습니다 */
    var pointsText = Array.isArray(item.points) ? item.points.join(" ") : "";
    var soldNumber = (String(item.sold || "").match(/[0-9][0-9,]*/) || [""])[0];
    if (item.sold && !(soldNumber && pointsText.indexOf(soldNumber) !== -1)) {
      rows.push(["판매 지표", item.sold]);
    }
    if (rows.length) {
      rows.forEach(function (row) {
        var dt = document.createElement("dt");
        dt.textContent = row[0];
        var dd = document.createElement("dd");
        dd.textContent = row[1];
        facts.appendChild(dt);
        facts.appendChild(dd);
      });
      facts.removeAttribute("hidden");
    }

    var pointsBox = panel.querySelector("[data-modal-points]");
    var list = panel.querySelector("[data-modal-point-list]");
    if (Array.isArray(item.points) && item.points.length) {
      item.points.forEach(function (point) {
        var li = document.createElement("li");
        li.textContent = String(point);
        list.appendChild(li);
      });
      pointsBox.removeAttribute("hidden");
    }

    var caution = panel.querySelector("[data-modal-caution]");
    if (item.caution && String(item.caution).trim()) {
      var strong = document.createElement("strong");
      strong.textContent = "구매 전 확인";
      caution.appendChild(strong);
      caution.appendChild(document.createTextNode(String(item.caution).trim()));
      caution.removeAttribute("hidden");
    }

    var primary = panel.querySelector("[data-affiliate]");
    if (isAffiliateUrl(item.url)) {
      primary.href = item.url.trim();
      panel.querySelector("[data-cta-label]").textContent = ctaHeadline(item);
      primary.setAttribute(
        "aria-label",
        (item.no ? item.no + "번 " : "") +
          (displayTitle(item) || "상품") +
          " — " +
          ctaHeadline(item) +
          " (새 창)"
      );
    } else {
      var inert = document.createElement("span");
      inert.className = "btn btn--primary is-disabled";
      inert.textContent = "제휴 링크 준비 중";
      primary.replaceWith(inert);
    }

    /* 모달 최상단 제휴(광고) 고지 — [광고] 배지는 별도 태그(.ad-tag)로 두고 문구만 채웁니다 (2026-12-30 2차 반려 반영) */
    var modalNote = panel.querySelector("[data-modal-disclosure]");
    if (modalNote) modalNote.textContent = disclosureFor(item).replace(/^\[광고\]\s*/, "");
  }

  function focusableIn(panel) {
    return Array.prototype.slice
      .call(
        panel.querySelectorAll(
          'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])'
        )
      )
      .filter(function (el) {
        return el.offsetParent !== null;
      });
  }

  function onKeydown(event) {
    if (!modalEl) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeModal();
      return;
    }
    if (event.key !== "Tab") return;
    var panel = modalEl.querySelector(".modal__panel");
    var nodes = focusableIn(panel);
    if (!nodes.length) return;
    var first = nodes[0];
    var last = nodes[nodes.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /* 주소창 해시만 조용히 바꿉니다 (공유하면 그 카드로 열림) */
  function setHashSilently(hash) {
    if (!window.history || !window.history.replaceState) return;
    var url = window.location.pathname + window.location.search + (hash || "");
    window.history.replaceState(null, "", url);
  }

  function openModal(item, trigger) {
    if (!item || !modalTemplate) return;
    closeModal(true);

    modalTrigger = trigger || document.activeElement;
    modalEl = modalTemplate.content.firstElementChild.cloneNode(true);

    fillModal(modalEl.querySelector(".modal__panel"), item);

    Array.prototype.slice.call(modalEl.querySelectorAll("[data-close]")).forEach(function (node) {
      node.addEventListener("click", function () {
        closeModal();
      });
    });

    document.body.appendChild(modalEl);
    document.documentElement.classList.add("is-modal-open");
    document.addEventListener("keydown", onKeydown);

    if (item.no) setHashSilently("#" + item.no);

    var panel = modalEl.querySelector(".modal__panel");
    window.requestAnimationFrame(function () {
      modalEl.classList.add("is-open");
      panel.focus();
    });
  }

  function closeModal(immediate) {
    if (!modalEl) return;
    var node = modalEl;
    modalEl = null;
    document.removeEventListener("keydown", onKeydown);
    document.documentElement.classList.remove("is-modal-open");
    node.classList.remove("is-open");

    var remove = function () {
      if (node.parentNode) node.parentNode.removeChild(node);
    };
    if (immediate || reduceMotion) remove();
    else window.setTimeout(remove, 200);

    if (modalTrigger && document.contains(modalTrigger)) {
      var target = modalTrigger.querySelector("[data-open]") || modalTrigger;
      try {
        target.focus({ preventScroll: true });
      } catch (e) {
        target.focus();
      }
    }
    modalTrigger = null;

    setHashSilently(VIEW_HASH[state.view] || "");
  }

  /* ---------- 카테고리 뷰 (전체 + 5개 상시 카테고리) ---------- */

  function scrollTop() {
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  }

  function scrollToCollection() {
    var node = collectionSection || document.getElementById("collection");
    if (node) window.setTimeout(function () { scrollToNode(node); }, 30);
  }

  function renderCollectionHead() {
    var isAll = state.view === "all";
    var entry = isAll ? null : categoryEntry(state.view);
    var total = activeItems().length;
    if (collectionTitle) collectionTitle.textContent = isAll ? "전체 상품" : (entry ? entry.label : categoryLabel(state.view));
    if (collectionLead) {
      collectionLead.textContent = isAll
        ? "5개 카테고리 " + total + "개 상품을 한 번에 봅니다. 상단 탭에서 카테고리별로 좁혀 보세요."
        : (entry && entry.note ? entry.note : "이 카테고리의 상품을 모았습니다.");
    }
  }

  function setView(view, options) {
    options = options || {};
    if (!VIEW_HASH.hasOwnProperty(view)) view = "all";
    state.view = view;
    main.setAttribute("data-view", view);
    hideArchivedNotice();

    tabs.forEach(function (tab) {
      var active = tab.getAttribute("data-theme") === view;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-pressed", active ? "true" : "false");
    });

    if (stepsToggle) stepsToggle.open = false;
    if (state.items.length) {
      renderCollection();
      renderCounts();
    }

    if (options.updateHash !== false) setHashSilently(VIEW_HASH[view] || "");
    if (options.scroll !== false) scrollTop();
  }

  function bindTabs() {
    tabs.forEach(function (tab) {
      tab.addEventListener("click", function () {
        setView(tab.getAttribute("data-theme"));
      });
    });

    Array.prototype.slice.call(document.querySelectorAll('a[href="#about"]')).forEach(function (link) {
      link.addEventListener("click", function (event) {
        if (state.view === "all") return;
        event.preventDefault();
        setView("all", { scroll: false, updateHash: false });
        setHashSilently("#about");
        var about = document.getElementById("about");
        if (about) scrollToNode(about);
      });
    });
  }

  /* ---------- 해시(딥링크) ---------- */

  function normalizeHash(raw) {
    return String(raw || "").replace(/^#/, "").trim();
  }

  function setPlatform(value) {
    state.platform = value;
    setActive(platformChips, "data-filter-platform", state.platform);
  }

  function applyLegacyTarget(target) {
    setPlatform(target.platform || "all");
    setView(target.view, { updateHash: false, scroll: false });
    if (state.items.length) renderCounts();
    scrollToCollection();
  }

  function routeHash(raw) {
    raw = normalizeHash(raw);
    if (!raw) {
      setView("all", { updateHash: false, scroll: false });
      return;
    }

    /* 상품 번호 딥링크: #4-25 → 해당 상품이 속한 새 카테고리 탭에서 카드 강조 + 모달 */
    if (/^[1-4]-\d+$/.test(raw)) {
      var item = state.byNo[raw];
      if (item) {
        jumpToItem(item, true);
        return;
      }
    }

    /* 새 카테고리 뷰 해시: #digital-tech 등 — 해시로 들어오면 플랫폼 필터는 전체로 초기화 */
    if (VIEW_HASH.hasOwnProperty(raw) && raw !== "all") {
      setPlatform("all");
      setView(raw, { updateHash: false, scroll: false });
      if (state.items.length) renderCounts();
      scrollToCollection();
      return;
    }

    /* 예전 섹션 앵커(#1~#4 · #curation-*)와 예전 카테고리 id 호환 */
    if (LEGACY_HASH[raw]) {
      applyLegacyTarget(LEGACY_HASH[raw]);
      return;
    }

    if (raw === "top") {
      /* 맨 위로 — 현재 보고 있는 카테고리 뷰는 그대로 둡니다 */
      window.setTimeout(scrollTop, 30);
      return;
    }

    if (raw === "about" || raw === "ftc-disclosure" || raw === "today") {
      setView("all", { updateHash: false, scroll: false });
      var target = document.getElementById(raw);
      if (target) window.setTimeout(function () { scrollToNode(target); }, 30);
      return;
    }

    setView("all", { updateHash: false, scroll: false });
  }

  function handleHash() {
    routeHash(window.location.hash);
  }

  /* ---------- 번호·이름 검색 ---------- */

  function itemHaystack(item) {
    var parts = [
      item.no,
      displayTitle(item),
      item.title,
      item.label,
      item.pick,
      item.summary,
      platformShort(item.platform),
      platformLabel(item.platform),
      categoryLabel(item.category)
    ];
    if (Array.isArray(item.tags)) parts = parts.concat(item.tags);
    return parts.join(" ").toLowerCase().replace(/\s+/g, " ");
  }

  function normalizeQuery(value) {
    var q = String(value || "").trim().toLowerCase();
    q = q.replace(/^#/, "");
    q = q.replace(/^0+(?=\d)/, "");
    return q;
  }

  function findMatches(value) {
    var query = normalizeQuery(value);
    if (!query) return { type: "empty", items: [], query: "" };

    /* 종료 보관(archived) 항목 — 번호로 찾으면 종료 안내만 합니다 */
    if (/^[1-4]-\d+$/.test(query)) {
      var archivedExact = state.byNo[query];
      if (archivedExact && archivedExact.archived) {
        return { type: "archived", section: query.charAt(0), items: [archivedExact], query: query };
      }
    }

    /* 번호 질의: 1~4 기존 섹션, 1-2 상품 */
    if (/^[1-4]$/.test(query)) {
      return {
        type: "section",
        section: query,
        items: state.items.filter(function (item) { return item.section === query && isActive(item); }),
        query: query
      };
    }
    if (/^[1-4]-\d+$/.test(query)) {
      var exact = state.byNo[query];
      return {
        type: "item",
        section: query.charAt(0),
        items: exact && isActive(exact) ? [exact] : [],
        query: query
      };
    }

    /* 이름 질의 — 모든 토큰이 들어 있어야 합니다 (종료 보관 항목 제외) */
    var tokens = query.split(/\s+/).filter(Boolean);
    var hits = activeItems().filter(function (item) {
      var hay = itemHaystack(item);
      return tokens.every(function (token) { return hay.indexOf(token) !== -1; });
    });
    return { type: "keyword", items: hits, query: query };
  }

  function renderFind(result) {
    findHits.textContent = "";

    if (result.type === "empty") {
      setHidden(findHits, true);
      setHidden(findStatus, true);
      findStatus.textContent = "";
      return;
    }

    setHidden(findStatus, false);

    if (result.type === "archived") {
      var archivedItem = result.items[0];
      findStatus.textContent =
        "‘" + result.query + "’ " + displayTitle(archivedItem) + " — 종료된 기획전이라 목록에 없습니다.";
      setHidden(findHits, true);
      return;
    }

    if (!result.items.length) {
      findStatus.textContent = "‘" + result.query + "’에 맞는 번호나 상품이 없습니다. 예) 4-25, 에어팟, 레고";
      setHidden(findHits, true);
      return;
    }

    if (result.type === "section") {
      findStatus.textContent =
        "번호 " + result.section + " · 상품 " + result.items.length + "개 (" +
        result.items[0].no + "~" + result.items[result.items.length - 1].no + ")";
    } else if (result.items.length === 1) {
      findStatus.textContent = result.items[0].no + " · " + displayTitle(result.items[0]);
    } else {
      findStatus.textContent =
        result.items.length + "개 찾음 — " +
        result.items.slice(0, 6).map(function (item) { return item.no; }).join(", ");
    }

    var list = result.type === "section" ? result.items : result.items.slice(0, 6);
    list.forEach(function (item) {
      var button = document.createElement("button");
      button.type = "button";
      button.className = "find__hit";
      button.innerHTML = "";

      var no = document.createElement("b");
      no.textContent = item.no;
      var title = document.createElement("span");
      title.textContent = displayTitle(item);
      var price = document.createElement("em");
      price.textContent = ctaPrice(item) || platformShort(item.platform);

      button.appendChild(no);
      button.appendChild(title);
      button.appendChild(price);
      button.addEventListener("click", function () {
        jumpToItem(item, true);
      });
      findHits.appendChild(button);
    });

    setHidden(findHits, false);
  }

  function jumpToItem(item, openDetail) {
    if (!item) return;
    setHidden(findHits, true);

    /* 종료 보관된 기획전 딥링크 — 전체 목록의 종료 안내를 보여줍니다 */
    if (item.archived) {
      setView("all", { updateHash: false, scroll: false });
      showArchivedNotice(item);
      setHashSilently("#" + item.no);
      var noteNode = archivedNote || collectionSection;
      if (noteNode) window.setTimeout(function () { scrollToNode(noteNode); }, 30);
      return;
    }

    /* 상품이 속한 새 카테고리 뷰로 이동 */
    var view = VIEW_HASH.hasOwnProperty(item.category) ? item.category : "all";
    if (state.platform !== "all" && item.platform !== state.platform) {
      setPlatform("all");
    }
    setView(view, { updateHash: false, scroll: false });
    if (state.items.length) renderCounts();

    var node = document.getElementById(item.no);
    if (!node) return;

    scrollToNode(node);
    node.classList.add("is-hit");
    window.setTimeout(function () { node.classList.remove("is-hit"); }, 2400);

    if (openDetail) {
      window.setTimeout(function () { openModal(item, node); }, reduceMotion ? 0 : 320);
    }
  }

  function jumpToSection(section) {
    var target = LEGACY_HASH[String(section)];
    if (!target) return;
    applyLegacyTarget(target);
    setHashSilently("#" + section);
  }

  function bindFind() {
    if (!findForm || !findInput) return;

    findForm.addEventListener("submit", function (event) {
      event.preventDefault();
      var result = findMatches(findInput.value);
      if (!result.items.length) {
        renderFind(result);
        return;
      }
      if (result.type === "section") {
        jumpToSection(result.section);
        setHidden(findHits, true);
        return;
      }
      jumpToItem(result.items[0], true);
    });

    findInput.addEventListener("input", function () {
      renderFind(findMatches(findInput.value));
    });

    findInput.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") return;
      findInput.value = "";
      renderFind(findMatches(""));
    });

    document.addEventListener("click", function (event) {
      if (!findHits || findHits.hidden) return;
      if (findHits.contains(event.target) || findForm.contains(event.target)) return;
      setHidden(findHits, true);
    });

    Array.prototype.slice.call(document.querySelectorAll("[data-goto-section]")).forEach(function (link) {
      link.addEventListener("click", function (event) {
        event.preventDefault();
        jumpToSection(link.getAttribute("data-goto-section"));
      });
    });

    /* 푸터 카테고리 바로가기 — 같은 해시여도 다시 그 뷰로 이동 */
    Array.prototype.slice.call(document.querySelectorAll('.footer__nav a[href^="#"]')).forEach(function (link) {
      link.addEventListener("click", function (event) {
        var value = normalizeHash(link.getAttribute("href"));
        if (VIEW_HASH.hasOwnProperty(value) && value !== "all") {
          event.preventDefault();
          routeHash(value);
          setHashSilently(VIEW_HASH[value]);
        } else if (LEGACY_HASH[value]) {
          event.preventDefault();
          routeHash(value);
          setHashSilently("#" + value);
        }
      });
    });
  }

  /* ---------- 필터 · 정렬 ---------- */

  function matchesPlatform(item) {
    return state.platform === "all" || item.platform === state.platform;
  }

  function activeInView(view) {
    return activeItems().filter(function (item) {
      return view === "all" || item.category === view;
    });
  }

  function visibleItems() {
    return activeInView(state.view).filter(matchesPlatform);
  }

  function setActive(chips, attribute, value) {
    chips.forEach(function (chip) {
      var active = chip.getAttribute(attribute) === value;
      chip.classList.toggle("is-active", active);
      chip.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function renderCounts() {
    /* 플랫폼 칩 카운트 — 현재 카테고리 뷰 안에서 플랫폼별로 집계 */
    var scope = activeInView(state.view);
    platformChips.forEach(function (chip) {
      var value = chip.getAttribute("data-filter-platform");
      var count =
        value === "all"
          ? scope.length
          : scope.filter(function (item) {
              return item.platform === value;
            }).length;
      var badge = chip.querySelector('[data-count-platform="' + value + '"]');
      if (badge) badge.textContent = String(count);
      if (value !== "all") chip.disabled = count === 0 && state.platform !== value;
    });

    /* 상단 탭 카운트 — 플랫폼 필터와 무관한 카테고리별 활성 상품 수 (합 = 전체) */
    var total = activeItems().length;
    if (countAll) countAll.textContent = String(total);
    tabCounts.forEach(function (el) {
      var id = el.getAttribute("data-tab-count");
      var count = activeItems().filter(function (item) { return item.category === id; }).length;
      el.textContent = String(count);
    });
  }

  function byNoOrder(a, b) {
    var sa = String(a.no || "").split("-");
    var sb = String(b.no || "").split("-");
    var diff = Number(sa[0]) - Number(sb[0]);
    if (diff !== 0) return diff;
    return Number(sa[1]) - Number(sb[1]);
  }

  /* 번호로 바로 찾기 — 현재 뷰(전체 또는 카테고리)의 상품을 번호 순으로 자동 생성 */
  function renderSteps() {
    if (!stepsList) return;
    var list = activeInView(state.view).slice().sort(byNoOrder);
    stepsList.textContent = "";
    var fragment = document.createDocumentFragment();
    list.forEach(function (item) {
      var li = document.createElement("li");
      var link = document.createElement("a");
      link.href = "#" + item.no;
      var no = document.createElement("b");
      no.textContent = item.no;
      var title = document.createElement("span");
      title.textContent = displayTitle(item) || "";
      link.appendChild(no);
      link.appendChild(title);
      link.addEventListener("click", function (event) {
        event.preventDefault();
        jumpToItem(item, true);
      });
      li.appendChild(link);
      fragment.appendChild(li);
    });
    stepsList.appendChild(fragment);
    if (stepsCount) stepsCount.textContent = list.length + "개";
  }

  function renderCollection() {
    if (!grid) return;
    renderCollectionHead();

    var list = visibleItems();
    var fragment = document.createDocumentFragment();
    grid.textContent = "";
    sortItems(list).forEach(function (item) {
      fragment.appendChild(buildCard(item));
    });
    grid.appendChild(fragment);

    if (emptyState) emptyState.hidden = !(state.items.length > 0 && list.length === 0);

    var parts = [];
    if (state.view !== "all") parts.push(categoryLabel(state.view));
    if (state.platform !== "all") parts.push(platformLabel(state.platform));
    if (statusLine) statusLine.textContent = parts.concat([list.length + "개"]).join(" · ");

    renderSteps();
  }

  /* 오늘의 추천 픽 — 정렬·플랫폼 필터 상태를 그대로 따르는 상단 미리보기 그리드 */
  function renderToday() {
    if (!todayGrid) return;
    var list = sortItems(activeItems().filter(matchesPlatform)).slice(0, TODAY_COUNT);
    var fragment = document.createDocumentFragment();
    todayGrid.textContent = "";
    list.forEach(function (item) {
      fragment.appendChild(buildCard(item, { noId: true, preview: true }));
    });
    todayGrid.appendChild(fragment);
  }

  function renderAll() {
    renderToday();
    renderCollection();
  }

  function renderTotals() {
    var total = activeItems().length;
    if (totalCount) totalCount.textContent = String(total);
    if (countAll) countAll.textContent = String(total);
    Array.prototype.slice.call(document.querySelectorAll("[data-hero-count]")).forEach(function (node) {
      node.textContent = String(total);
    });
  }

  function setSort(mode) {
    if (["latest", "discount", "reviews"].indexOf(mode) === -1) mode = "latest";
    state.sort = mode;
    sortButtons.forEach(function (btn) {
      var active = btn.getAttribute("data-sort") === mode;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });
    renderAll();
  }

  function bindSort() {
    sortButtons.forEach(function (btn) {
      btn.addEventListener("click", function () {
        setSort(btn.getAttribute("data-sort"));
      });
    });
  }

  function bindChips() {
    platformChips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        if (chip.disabled) return;
        setPlatform(chip.getAttribute("data-filter-platform"));
        if (state.items.length) renderCounts();
        renderAll();
      });
    });
  }

  /* ---------- 초기화 ---------- */

  function renderMeta(meta) {
    state.categories = Array.isArray(meta.categories) ? meta.categories : [];
    if (meta.updatedAt) {
      var dateText = formatDate(meta.updatedAt);
      if (updatedAt) {
        updatedAt.textContent = dateText;
        updatedAt.setAttribute("datetime", meta.updatedAt);
      }
      /* 섹션 하단 확인 기준일도 meta.updatedAt 을 따라가 날짜가 어긋나지 않게 합니다 */
      Array.prototype.slice.call(document.querySelectorAll("[data-checked-date]")).forEach(function (node) {
        node.textContent = dateText;
      });
    }
    if (footerYear) footerYear.textContent = String(new Date().getFullYear());
  }

  function showArchivedNotice(item) {
    if (!archivedNote) return;
    archivedNote.textContent =
      (item.no || "") + "번 \"" + (displayTitle(item) || "기획전") + "\"은 종료되어 목록에서 내렸습니다. 다른 실속 픽을 확인해 보세요.";
    archivedNote.hidden = false;
  }

  function hideArchivedNotice() {
    if (archivedNote) archivedNote.hidden = true;
  }

  function showError(error) {
    if (errorBox) errorBox.hidden = false;
    if (emptyState) emptyState.hidden = true;
    if (grid) grid.textContent = "";
    if (statusLine) statusLine.textContent = "목록을 불러오지 못했습니다";
    if (window.console) console.error("[비교드] 데이터 로드 실패:", error);
  }

  bindTabs();
  bindChips();
  bindFind();
  bindSort();
  setView("all", { updateHash: false, scroll: false });

  fetch(DATA_URL, { cache: "no-store" })
    .then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    })
    .then(function (data) {
      state.items = Array.isArray(data.items) ? data.items : [];
      state.byNo = {};
      state.order = {};
      state.items.forEach(function (item, index) {
        if (item && item.no) state.byNo[item.no] = item;
        if (item && item.id) state.order[item.id] = index;
      });

      renderMeta(data.meta || {});
      renderTotals();
      setSort("latest");
      renderCounts();
      handleHash();
    })
    .catch(showError);

  window.addEventListener("hashchange", handleHash);
})();
