/* 비교드 — 할인·리뷰 비교 실속 큐레이션
   data/affiliates.json 을 읽어 "오늘의 추천 픽"과 테마별 그리드를 그리고,
   정렬(최신순·할인율순·리뷰순) · 짧은 번호(#1~#4 · 1-1~4-26) 검색 · 딥링크 · 상세 모달(드로어)을 붙입니다.
   2026-12-23 개편: 기본 최신순 정렬, archived(종료 기획전) 숨김, 빈 이미지 플레이스홀더, CTA 문구 강화. */

(function () {
  "use strict";

  var DATA_URL = "data/affiliates.json";

  /* 플랫폼 표기 — 배지·CTA 문구의 기본값 */
  var PLATFORMS = {
    toss: { label: "토스쇼핑 쉐어링크", short: "토스", shop: "토스쇼핑" },
    aliexpress: { label: "알리익스프레스 어필리에이트", short: "알리", shop: "알리익스프레스" },
    coupang: { label: "쿠팡 파트너스", short: "쿠팡", shop: "쿠팡 파트너스" }
  };

  /* 테마 번호 ↔ 뷰 */
  var SECTION_VIEW = {
    "1": "kids-christmas",
    "2": "ai-glasses",
    "3": "ali-picks",
    "4": "others"
  };
  var VIEW_SECTION = {
    "kids-christmas": "1",
    "ai-glasses": "2",
    "ali-picks": "3",
    others: "4"
  };
  var VIEW_HASH = {
    all: "",
    "kids-christmas": "#1",
    "ai-glasses": "#2",
    "ali-picks": "#3",
    others: "#4"
  };
  /* 예전 앵커(#curation-*)도 같은 자리로 보냅니다 */
  var HASH_VIEW = {
    "1": "kids-christmas",
    "2": "ai-glasses",
    "3": "ali-picks",
    "4": "others",
    "#1": "kids-christmas",
    "#2": "ai-glasses",
    "#3": "ali-picks",
    "#4": "others",
    "curation-kids-christmas": "kids-christmas",
    "curation-ai-glasses": "ai-glasses",
    "curation-ali-picks": "ali-picks",
    "curation-everyday": "others",
    "#curation-kids-christmas": "kids-christmas",
    "#curation-ai-glasses": "ai-glasses",
    "#curation-ali-picks": "ali-picks",
    "#curation-everyday": "others"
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
  var categoryChips = Array.prototype.slice.call(
    document.querySelectorAll("[data-filter-category]")
  ).filter(function (chip) {
    return !chip.hasAttribute("data-theme");
  });
  var curationGrids = Array.prototype.slice.call(document.querySelectorAll("[data-grid]"));

  /* 상단 큐레이션 섹션이 따로 그리는 카테고리 — 아래 목록에서는 뺍니다 */
  var curationCategories = curationGrids.map(function (node) {
    return node.getAttribute("data-grid");
  });

  var todayGrid = document.getElementById("today-grid");
  var sortButtons = Array.prototype.slice.call(document.querySelectorAll("[data-sort]"));
  var archivedNote = document.getElementById("archived-note");
  var stepsCount = document.querySelector("[data-steps-count]");
  var countAll = document.querySelector("[data-count-all]");
  var TODAY_COUNT = 10;

  var state = {
    items: [],
    byNo: {},
    categories: [],
    platform: "all",
    category: "all",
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
    if (title) title.textContent = String(item.pick || item.title || categoryLabel(item.category) || "").trim();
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

  function isCurationCategory(id) {
    return curationCategories.indexOf(id) !== -1;
  }

  function formatDate(value) {
    if (!value) return "";
    var parsed = new Date(value);
    if (isNaN(parsed.getTime())) return String(value);
    return parsed.getFullYear() + ". " + (parsed.getMonth() + 1) + ". " + parsed.getDate() + ".";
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
    if (typeof item.image === "string" && item.image.trim()) {
      image.src = item.image.trim();
      image.alt = item.title ? item.title + " 상품 이미지" : "";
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
    var badgeText = badgeTextFor(item);
    if (badgeText) {
      badge.textContent = badgeText;
      var badgeKind = item.badgeKind || platform;
      if (badgeText !== item.badge) badgeKind = platform;
      badge.setAttribute("data-kind", badgeKind);
      setHidden(badge, false);
    }

    node.querySelector("[data-label]").textContent = item.label || categoryLabel(item.category);

    var title = node.querySelector("[data-title]");
    title.textContent = item.title || "제목 없음";
    node.querySelector("[data-open]").setAttribute(
      "aria-label",
      no + "번 " + (item.title || "상품") + " 상세 보기"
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

    var pick = node.querySelector("[data-pick]");
    if (item.pick && String(item.pick).trim()) {
      pick.textContent = String(item.pick).trim();
      setHidden(pick, false);
    }

    var proof = node.querySelector("[data-proof]");
    var proofParts = [];
    if (typeof item.rating === "number" && isFinite(item.rating)) {
      proofParts.push("★ " + item.rating.toFixed(1));
    }
    if (typeof item.sold === "string" && item.sold.trim()) {
      proofParts.push(item.sold.trim());
    }
    if (proofParts.length) {
      proof.textContent = proofParts.join("  ·  ");
      setHidden(proof, false);
    }

    if (item.isSample) setHidden(node.querySelector("[data-sample]"), false);

    /* 카드 안 CTA — "최저가 보기" / 가격 미확인은 "실시간 가격 보기" */
    var cardCta = node.querySelector("[data-cta-card]");
    if (isAffiliateUrl(item.url)) {
      var priceLabel = ctaPrice(item);
      cardCta.href = item.url.trim();
      var ctaHead = node.querySelector("[data-cta-card-head]");
      var ctaBody = node.querySelector("[data-cta-card-label]");
      if (priceLabel) {
        ctaHead.textContent = platformShort(item.platform) + " · " + priceLabel;
        ctaBody.textContent = "최저가 보기";
      } else {
        ctaHead.textContent = platformShop(item.platform);
        ctaBody.textContent = "실시간 가격 보기";
      }
      cardCta.setAttribute(
        "aria-label",
        no + "번 " + (item.title || "상품") + " — " + ctaHeadline(item) + " (새 창)"
      );
    } else {
      cardCta.remove();
    }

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
      (item.no ? item.no + " · " : "") + (item.title || "상품");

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
      image.alt = item.title ? item.title + " 상품 이미지" : "";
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
          (item.title || "상품") +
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
    else window.setTimeout(remove, 180);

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

  /* ---------- 테마 뷰 ---------- */

  function scrollTop() {
    window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  }

  function setView(view, options) {
    options = options || {};
    if (!VIEW_HASH.hasOwnProperty(view)) view = "all";
    state.view = view;
    main.setAttribute("data-view", view);
    if (view !== "others") hideArchivedNotice();

    tabs.forEach(function (tab) {
      var active = tab.getAttribute("data-theme") === view;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-pressed", active ? "true" : "false");
    });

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
        var about = document.getElementById("about");
        if (about) scrollToNode(about);
      });
    });
  }

  /* ---------- 해시(딥링크) ---------- */

  function normalizeHash(raw) {
    return String(raw || "").replace(/^#/, "").trim();
  }

  function handleHash() {
    var raw = normalizeHash(window.location.hash);
    if (!raw) {
      setView("all", { updateHash: false, scroll: false });
      return;
    }

    /* 상품 번호 딥링크: #1-2 */
    if (/^[1-4]-\d+$/.test(raw)) {
      var item = state.byNo[raw];
      if (item) {
        jumpToItem(item, true);
        return;
      }
    }

    if (HASH_VIEW[raw]) {
      var view = HASH_VIEW[raw];
      setView(view, { updateHash: false, scroll: false });
      var sectionNo = VIEW_SECTION[view];
      var node = sectionNo ? document.getElementById(sectionNo) : null;
      if (node) window.setTimeout(function () { scrollToNode(node); }, 30);
      return;
    }

    if (raw === "about" || raw === "ftc-disclosure") {
      setView("all", { updateHash: false, scroll: false });
      var target = document.getElementById(raw);
      if (target) window.setTimeout(function () { scrollToNode(target); }, 30);
      return;
    }

    setView("all", { updateHash: false, scroll: false });
  }

  /* ---------- 번호·이름 검색 ---------- */

  function itemHaystack(item) {
    var parts = [
      item.no,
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

    /* 번호 질의: 1~4 테마, 1-2 상품 */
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
        "‘" + result.query + "’ " + archivedItem.title + " — 종료된 기획전이라 목록에 없습니다.";
      setHidden(findHits, true);
      return;
    }

    if (!result.items.length) {
      findStatus.textContent = "‘" + result.query + "’에 맞는 번호나 상품이 없습니다. 예) 1-2, 01, 에어팟, 레고";
      setHidden(findHits, true);
      return;
    }

    if (result.type === "section") {
      findStatus.textContent =
        "테마 " + result.section + " · 상품 " + result.items.length + "개 (" +
        result.items[0].no + "~" + result.items[result.items.length - 1].no + ")";
    } else if (result.items.length === 1) {
      findStatus.textContent = result.items[0].no + " · " + result.items[0].title;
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
      title.textContent = item.title;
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
    var view = SECTION_VIEW[item.section] || "all";
    setView(view, { updateHash: false, scroll: false });
    setHidden(findHits, true);

    /* 종료 보관된 기획전 딥링크 — 해당 섹션으로 이동해 종료 안내를 보여줍니다 */
    if (item.archived) {
      var sectionNode = document.getElementById(item.section);
      showArchivedNotice(item);
      setHashSilently("#" + item.no);
      if (sectionNode) scrollToNode(sectionNode);
      return;
    }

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
    var view = SECTION_VIEW[section];
    if (!view) return;
    setView(view, { updateHash: false, scroll: false });
    var node = document.getElementById(section);
    if (node) window.setTimeout(function () { scrollToNode(node); }, 30);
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

    Array.prototype.slice.call(document.querySelectorAll('.footer__nav a[href^="#"]')).forEach(function (link) {
      link.addEventListener("click", function (event) {
        var value = normalizeHash(link.getAttribute("href"));
        if (!SECTION_VIEW[value]) return;
        event.preventDefault();
        jumpToSection(value);
      });
    });
  }

  /* ---------- 필터 · 정렬 ---------- */

  function matches(item, key, value) {
    if (value === "all") return true;
    if (key === "platform") return item.platform === value;
    return item.category === value;
  }

  function mainItems() {
    return state.items.filter(function (item) {
      return isActive(item) && !isCurationCategory(item.category);
    });
  }

  function visibleItems() {
    return mainItems().filter(function (item) {
      return matches(item, "platform", state.platform) && matches(item, "category", state.category);
    });
  }

  function scopeFor(key) {
    return mainItems().filter(function (item) {
      return key === "platform"
        ? matches(item, "category", state.category)
        : matches(item, "platform", state.platform);
    });
  }

  function setActive(chips, attribute, value) {
    chips.forEach(function (chip) {
      var active = chip.getAttribute(attribute) === value;
      chip.classList.toggle("is-active", active);
      chip.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function renderCounts() {
    var platformScope = scopeFor("platform");
    platformChips.forEach(function (chip) {
      var value = chip.getAttribute("data-filter-platform");
      var count =
        value === "all"
          ? platformScope.length
          : platformScope.filter(function (item) {
              return item.platform === value;
            }).length;
      var badge = chip.querySelector('[data-count-platform="' + value + '"]');
      if (badge) badge.textContent = String(count);
      if (value !== "all") chip.disabled = count === 0 && state.platform !== value;
    });

    var categoryScope = scopeFor("category");
    categoryChips.forEach(function (chip) {
      var value = chip.getAttribute("data-filter-category");
      var count =
        value === "all"
          ? categoryScope.length
          : categoryScope.filter(function (item) {
              return item.category === value;
            }).length;
      var badge = chip.querySelector('[data-count-category="' + value + '"]');
      if (badge) badge.textContent = String(count);
      if (value !== "all") chip.disabled = count === 0 && state.category !== value;
    });
  }

  function renderOthers() {
    if (!grid) return;
    var items = visibleItems();
    var fragment = document.createDocumentFragment();
    grid.textContent = "";
    sortItems(items).forEach(function (item) {
      fragment.appendChild(buildCard(item));
    });
    grid.appendChild(fragment);

    if (emptyState) emptyState.hidden = items.length > 0;

    var parts = [];
    if (state.category !== "all") parts.push(categoryLabel(state.category));
    if (state.platform !== "all") parts.push(platformLabel(state.platform));
    if (statusLine) statusLine.textContent = parts.concat([items.length + "개"]).join(" · ");
  }

  function renderCuration() {
    curationGrids.forEach(function (node) {
      var key = node.getAttribute("data-grid");
      var fragment = document.createDocumentFragment();
      node.textContent = "";
      var list = activeItems().filter(function (item) {
        return item.category === key;
      });
      sortItems(list).forEach(function (item) {
        fragment.appendChild(buildCard(item));
      });
      node.appendChild(fragment);
    });
  }

  /* 오늘의 추천 픽 — 정렬 상태를 그대로 따르는 상단 미리보기 그리드 */
  function renderToday() {
    if (!todayGrid) return;
    var list = sortItems(activeItems()).slice(0, TODAY_COUNT);
    var fragment = document.createDocumentFragment();
    todayGrid.textContent = "";
    list.forEach(function (item) {
      fragment.appendChild(buildCard(item, { noId: true, preview: true }));
    });
    todayGrid.appendChild(fragment);
  }

  function renderAll() {
    renderToday();
    renderCuration();
    renderOthers();
  }

  function renderTotals() {
    var total = activeItems().length;
    if (totalCount) totalCount.textContent = String(total);
    if (countAll) countAll.textContent = String(total);
    if (stepsCount) {
      var seqs = activeItems()
        .filter(function (item) { return item.section === "4"; })
        .map(function (item) { return Number(String(item.no || "").split("-")[1]); })
        .filter(function (n) { return isFinite(n); });
      if (seqs.length) {
        stepsCount.textContent = "4-" + Math.min.apply(null, seqs) + " ~ 4-" + Math.max.apply(null, seqs);
      }
    }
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
        state.platform = chip.getAttribute("data-filter-platform");
        setActive(platformChips, "data-filter-platform", state.platform);
        renderCounts();
        renderOthers();
      });
    });

    categoryChips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        if (chip.disabled) return;
        state.category = chip.getAttribute("data-filter-category");
        setActive(categoryChips, "data-filter-category", state.category);
        renderCounts();
        renderOthers();
      });
    });
  }

  /* ---------- 초기화 ---------- */

  function renderMeta(meta) {
    state.categories = Array.isArray(meta.categories) ? meta.categories : [];
    if (meta.updatedAt) {
      if (updatedAt) {
        updatedAt.textContent = formatDate(meta.updatedAt);
        updatedAt.setAttribute("datetime", meta.updatedAt);
      }
    }
    if (footerYear) footerYear.textContent = String(new Date().getFullYear());
  }

  function showArchivedNotice(item) {
    if (!archivedNote) return;
    archivedNote.textContent =
      (item.no || "") + "번 \"" + (item.title || "기획전") + "\"은 종료되어 목록에서 내렸습니다. 다른 실속 픽을 확인해 보세요.";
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
