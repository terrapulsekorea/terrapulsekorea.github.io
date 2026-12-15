/* 일상픽 랩 — 큐레이션 페이지 렌더링
   data/affiliates.json 을 읽어 카드 그리드를 그리고, 플랫폼·카테고리 두 축의 필터를 붙입니다. */

(function () {
  "use strict";

  var DATA_URL = "data/affiliates.json";
  var PLATFORMS = {
    toss: { label: "토스 쉐어링크", short: "토스" },
    aliexpress: { label: "알리익스프레스 어필리에이트", short: "알리" },
    coupang: { label: "쿠팡 파트너스", short: "쿠팡" }
  };

  /* 카드마다 붙는 제휴(광고) 고지 — 공정위 추천·보증 심사지침상 경제적 대가관계 표시 */
  var CARD_DISCLOSURES = {
    toss: "[광고] 토스쇼핑 쉐어링크 활동으로 일정액의 수수료를 제공받습니다.",
    aliexpress: "[광고] 알리익스프레스 어필리에이트 활동으로 일정액의 수수료를 제공받습니다.",
    coupang: "[광고] 이 포스팅은 쿠팡 파트너스 활동의 일환으로, 이에 따른 일정액의 수수료를 제공받습니다."
  };

  var grid = document.getElementById("card-grid");
  var template = document.getElementById("card-template");
  var emptyState = document.getElementById("empty-state");
  var errorBox = document.getElementById("load-error");
  var starterNote = document.getElementById("starter-note");
  var statusLine = document.getElementById("result-status");
  var totalCount = document.getElementById("total-count");
  var updatedAt = document.getElementById("updated-at");
  var footerYear = document.getElementById("footer-year");

  var platformChips = Array.prototype.slice.call(
    document.querySelectorAll("[data-filter-platform]")
  );
  var categoryChips = Array.prototype.slice.call(
    document.querySelectorAll("[data-filter-category]")
  );

  var state = {
    items: [],
    categories: [],
    platform: "all",
    category: "all"
  };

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
    if (entry) return entry.label;
    return id || "카테고리";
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

  function isAffiliateUrl(url) {
    return typeof url === "string" && /^https?:\/\//i.test(url.trim());
  }

  function buildCard(item) {
    var node = template.content.firstElementChild.cloneNode(true);
    var platform = item.platform || "other";

    node.setAttribute("data-platform", platform);
    node.setAttribute("data-category-id", item.category || "");

    var image = node.querySelector(".card__image");
    if (typeof item.image === "string" && item.image.trim()) {
      image.src = item.image.trim();
      image.alt = item.title ? item.title + " 이미지" : "";
      image.hidden = false;
      node.querySelector(".card__ph").hidden = true;
    } else {
      node.querySelector(".card__ph").textContent = PLATFORMS[platform]
        ? PLATFORMS[platform].short
        : categoryLabel(item.category).slice(0, 2);
    }

    node.querySelector("[data-badge]").textContent = platformLabel(platform);
    node.querySelector("[data-category]").textContent = categoryLabel(item.category);
    node.querySelector("[data-title]").textContent = item.title || "제목 없음";
    node.querySelector("[data-summary]").textContent = item.summary || "";

    /* 평점·누적 판매 — 확인된 값만 그대로 적습니다 */
    var proof = node.querySelector("[data-proof]");
    var proofParts = [];
    if (typeof item.rating === "number" && isFinite(item.rating)) {
      proofParts.push("평점 " + item.rating.toFixed(1));
    }
    if (typeof item.sold === "string" && item.sold.trim()) {
      proofParts.push(item.sold.trim());
    }
    if (proofParts.length) {
      proof.textContent = proofParts.join("  ·  ");
      proof.hidden = false;
    } else {
      proof.remove();
    }

    var sampleTag = node.querySelector("[data-sample]");
    if (item.isSample) {
      sampleTag.hidden = false;
    } else {
      sampleTag.remove();
    }

    var priceValue = node.querySelector("[data-price]");
    var priceText = formatPrice(item);
    if (priceText) {
      priceValue.textContent = priceText;
      priceValue.hidden = false;
    } else {
      priceValue.remove();
    }
    node.querySelector("[data-pricenote]").textContent =
      item.priceNote || (priceText ? "판매처 기준가" : "가격은 링크에서 확인");

    var cta = node.querySelector("[data-affiliate]");
    var ctaLabel = node.querySelector("[data-cta-label]");
    if (isAffiliateUrl(item.url)) {
      cta.href = item.url.trim();
      ctaLabel.textContent = item.ctaLabel || "최저가 확인하기";
      cta.setAttribute(
        "aria-label",
        (item.title || "상품") + " — " + platformLabel(platform) + "에서 보기 (새 창)"
      );
    } else {
      /* 실제 제휴 링크가 없으면 링크로 렌더링하지 않습니다. */
      var inert = document.createElement("span");
      inert.className = "card__cta is-disabled";
      inert.textContent = "제휴 링크 준비 중";
      cta.replaceWith(inert);
    }

    var expiry = node.querySelector("[data-expiry]");
    if (item.expiresAt) {
      expiry.textContent = "~" + formatDate(item.expiresAt) + " 까지 유효";
      expiry.hidden = false;
    } else {
      expiry.remove();
    }

    /* 카드 하단 제휴(광고) 고지 — 모든 카드에 항상 표시 */
    var disclosure = node.querySelector("[data-disclosure]");
    disclosure.textContent =
      (item.disclosure && String(item.disclosure).trim()) || CARD_DISCLOSURES[platform] || "";

    return node;
  }

  function matches(item, key, value) {
    if (value === "all") return true;
    if (key === "platform") return item.platform === value;
    return item.category === value;
  }

  function visibleItems() {
    return state.items.filter(function (item) {
      return matches(item, "platform", state.platform) && matches(item, "category", state.category);
    });
  }

  function scopeFor(key) {
    /* 다른 축의 현재 선택을 반영한 개수 */
    return state.items.filter(function (item) {
      return key === "platform"
        ? matches(item, "category", state.category)
        : matches(item, "platform", state.platform);
    });
  }

  function render() {
    var items = visibleItems();
    var fragment = document.createDocumentFragment();

    grid.textContent = "";
    items.forEach(function (item) {
      fragment.appendChild(buildCard(item));
    });
    grid.appendChild(fragment);

    emptyState.hidden = items.length > 0;

    var parts = [];
    if (state.category !== "all") parts.push(categoryLabel(state.category));
    if (state.platform !== "all") parts.push(platformLabel(state.platform));
    parts.push(items.length + "개");
    statusLine.textContent = parts.join(" · ") + " 항목을 표시합니다.";

    var sampleCount = items.filter(function (item) {
      return item.isSample;
    }).length;
    if (sampleCount > 0) {
      starterNote.hidden = false;
      starterNote.textContent =
        "현재 보이는 카드 " +
        sampleCount +
        "건은 실제 판매 링크 대신 샘플 데이터입니다. 확정된 토스쇼핑 쉐어링크 · 알리익스프레스 어필리에이트 · 쿠팡 파트너스 링크를 data/affiliates.json 에 등록하면 카드가 바로 활성화됩니다.";
    } else {
      starterNote.hidden = true;
    }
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

    totalCount.textContent = "큐레이션 " + state.items.length + "개";
  }

  function setActive(chips, attribute, value) {
    chips.forEach(function (chip) {
      var active = chip.getAttribute(attribute) === value;
      chip.classList.toggle("is-active", active);
      chip.setAttribute("aria-pressed", active ? "true" : "false");
    });
  }

  function setFilter(key, value) {
    state[key] = value;
    setActive(platformChips, "data-filter-platform", state.platform);
    setActive(categoryChips, "data-filter-category", state.category);
    renderCounts();
    render();
  }

  function bindChips(chips, key) {
    chips.forEach(function (chip) {
      chip.addEventListener("click", function () {
        if (chip.disabled) return;
        setFilter(key, chip.getAttribute("data-filter-" + key));
      });
    });
  }

  function renderMeta(meta) {
    state.categories = Array.isArray(meta.categories) ? meta.categories : [];
    if (meta.updatedAt) {
      updatedAt.textContent = formatDate(meta.updatedAt);
      updatedAt.setAttribute("datetime", meta.updatedAt);
    }
    if (footerYear) footerYear.textContent = String(new Date().getFullYear());
  }

  function showError(error) {
    errorBox.hidden = false;
    emptyState.hidden = true;
    grid.textContent = "";
    totalCount.textContent = "목록을 불러오지 못했습니다";
    if (window.console) console.error("[일상픽 랩] 데이터 로드 실패:", error);
  }

  bindChips(platformChips, "platform");
  bindChips(categoryChips, "category");

  fetch(DATA_URL, { cache: "no-store" })
    .then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    })
    .then(function (data) {
      state.items = Array.isArray(data.items) ? data.items : [];
      renderMeta(data.meta || {});
      renderCounts();
      render();
    })
    .catch(showError);
})();
