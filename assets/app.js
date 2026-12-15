/* 일상픽 랩 — 무신사 큐레이션 스타일 쇼케이스
   data/affiliates.json 을 읽어 테마별 그리드를 그리고,
   카드 클릭 시 상세 모달(드로어)을 엽니다. */

(function () {
  "use strict";

  var DATA_URL = "data/affiliates.json";

  /* 플랫폼 표기 — 배지가 없는 항목의 기본값 */
  var PLATFORMS = {
    toss: { label: "토스쇼핑 쉐어링크", short: "토스" },
    aliexpress: { label: "알리익스프레스 어필리에이트", short: "알리" },
    coupang: { label: "쿠팡 파트너스", short: "쿠팡" }
  };

  /* 카드·모달에 붙는 제휴(광고) 고지 — 공정위 추천·보증 심사지침상 경제적 대가관계 표시 */
  var CARD_DISCLOSURES = {
    toss: "[광고] 토스쇼핑 쉐어링크 활동으로 일정액의 수수료를 제공받습니다.",
    aliexpress: "[광고] 알리익스프레스 어필리에이트 활동으로 일정액의 수수료를 제공받습니다.",
    coupang: "[광고] 이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다."
  };

  var VIEW_HASH = {
    all: "",
    "kids-christmas": "#curation-kids-christmas",
    "ai-glasses": "#curation-ai-glasses",
    "ali-picks": "#curation-ali-picks",
    others: "#curation-everyday"
  };
  var HASH_VIEW = {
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
  var heroCount = document.getElementById("hero-count");
  var updatedAt = document.getElementById("updated-at");
  var footerYear = document.getElementById("footer-year");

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

  var state = {
    items: [],
    categories: [],
    platform: "all",
    category: "all",
    view: "all"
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

  /* ---------- 카드 ---------- */

  function buildCard(item) {
    var node = cardTemplate.content.firstElementChild.cloneNode(true);
    var platform = item.platform || "other";
    var priceText = formatPrice(item);

    node.setAttribute("data-platform", platform);
    node.setAttribute("data-category-id", item.category || "");
    node.setAttribute("data-id", item.id || "");

    var image = node.querySelector(".card__image");
    var placeholder = node.querySelector(".card__ph");
    if (typeof item.image === "string" && item.image.trim()) {
      image.src = item.image.trim();
      image.alt = item.title ? item.title + " 상품 이미지" : "";
      setHidden(image, false);
      setHidden(placeholder, true);
    } else {
      placeholder.textContent = item.pick || categoryLabel(item.category);
    }

    var badge = node.querySelector("[data-badge]");
    var badgeText = item.badge || (PLATFORMS[platform] ? PLATFORMS[platform].short : "");
    if (badgeText) {
      badge.textContent = badgeText;
      badge.setAttribute("data-kind", item.badgeKind || platform);
      setHidden(badge, false);
    }

    node.querySelector("[data-label]").textContent = item.label || categoryLabel(item.category);

    var title = node.querySelector("[data-title]");
    title.textContent = item.title || "제목 없음";
    node.querySelector("[data-open]").setAttribute(
      "aria-label",
      (item.title || "상품") + " 상세 보기"
    );

    var priceNode = node.querySelector("[data-price]");
    if (priceText) {
      priceNode.textContent = priceText;
    } else {
      priceNode.textContent = "가격은 링크에서";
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

    node.querySelector("[data-open]").addEventListener("click", function () {
      openModal(item, node);
    });

    return node;
  }

  /* ---------- 모달 ---------- */

  function fillModal(panel, item) {
    var priceText = formatPrice(item);

    panel.querySelector("[data-modal-label]").textContent =
      item.label || categoryLabel(item.category);
    panel.querySelector("[data-modal-title]").textContent = item.title || "상품";

    var now = panel.querySelector("[data-modal-now]");
    now.textContent = priceText || "가격은 링크에서";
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

    var pick = panel.querySelector("[data-modal-pick]");
    if (item.pick) {
      pick.textContent = "에디터 픽 · " + item.pick;
      pick.removeAttribute("hidden");
    }

    panel.querySelector("[data-modal-summary]").textContent = item.summary || "";

    var image = panel.querySelector("[data-modal-image]");
    var ph = panel.querySelector("[data-modal-ph]");
    if (typeof item.image === "string" && item.image.trim()) {
      image.src = item.image.trim();
      image.alt = item.title ? item.title + " 상품 이미지" : "";
      image.removeAttribute("hidden");
    } else {
      ph.textContent = item.pick || categoryLabel(item.category);
      ph.removeAttribute("hidden");
    }

    var facts = panel.querySelector("[data-modal-facts]");
    var rows = [];
    if (item.target) rows.push(["추천 대상", item.target]);
    if (item.delivery) rows.push(["배송", item.delivery]);
    if (item.sold) rows.push(["판매 지표", item.sold]);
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

    panel.querySelector("[data-modal-disclosure]").textContent =
      (item.disclosure && String(item.disclosure).trim()) ||
      CARD_DISCLOSURES[item.platform] ||
      "";

    var primary = panel.querySelector("[data-affiliate]");
    var secondary = panel.querySelector("[data-link2]");
    if (isAffiliateUrl(item.url)) {
      var href = item.url.trim();
      primary.href = href;
      secondary.href = href;
      panel.querySelector("[data-cta-label]").textContent = item.ctaLabel || "구매 링크 열기";
      primary.setAttribute(
        "aria-label",
        (item.title || "상품") + " — " + platformLabel(item.platform) + "에서 보기 (새 창)"
      );
      secondary.setAttribute("aria-label", (item.title || "상품") + " — 구매 링크 열기 (새 창)");
    } else {
      var inert = document.createElement("span");
      inert.className = "btn btn--primary is-disabled";
      inert.textContent = "제휴 링크 준비 중";
      primary.replaceWith(inert);
      secondary.remove();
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

    tabs.forEach(function (tab) {
      var active = tab.getAttribute("data-theme") === view;
      tab.classList.toggle("is-active", active);
      tab.setAttribute("aria-pressed", active ? "true" : "false");
    });

    if (options.updateHash !== false) {
      var hash = VIEW_HASH[view];
      var url = window.location.pathname + window.location.search + hash;
      if (window.history && window.history.replaceState) {
        window.history.replaceState(null, "", url);
      }
    }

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
        setView("all", { scroll: false });
        var about = document.getElementById("about");
        if (about) about.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
      });
    });

    window.addEventListener("hashchange", function () {
      var view = HASH_VIEW[window.location.hash];
      if (view) setView(view, { updateHash: false });
      else if (!window.location.hash) setView("all", { updateHash: false, scroll: false });
    });
  }

  /* ---------- 필터 ---------- */

  function matches(item, key, value) {
    if (value === "all") return true;
    if (key === "platform") return item.platform === value;
    return item.category === value;
  }

  function mainItems() {
    return state.items.filter(function (item) {
      return !isCurationCategory(item.category);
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
    items.forEach(function (item) {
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
      state.items.forEach(function (item) {
        if (item.category === key) fragment.appendChild(buildCard(item));
      });
      node.appendChild(fragment);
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

  function showError(error) {
    if (errorBox) errorBox.hidden = false;
    if (emptyState) emptyState.hidden = true;
    if (grid) grid.textContent = "";
    if (statusLine) statusLine.textContent = "목록을 불러오지 못했습니다";
    if (window.console) console.error("[일상픽 랩] 데이터 로드 실패:", error);
  }

  bindTabs();
  bindChips();

  var initialView = HASH_VIEW[window.location.hash] || "all";
  setView(initialView, { updateHash: false, scroll: false });

  fetch(DATA_URL, { cache: "no-store" })
    .then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    })
    .then(function (data) {
      state.items = Array.isArray(data.items) ? data.items : [];

      renderMeta(data.meta || {});
      renderCuration();
      renderCounts();
      renderOthers();

      var count = String(state.items.length);
      if (totalCount) totalCount.textContent = count;
      if (heroCount) heroCount.textContent = count;
    })
    .catch(showError);
})();
