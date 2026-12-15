/* TerraPulse Pick — 큐레이션 페이지 렌더링
   data/affiliates.json 을 읽어 카드 그리드를 그리고 플랫폼 필터를 붙입니다. */

(function () {
  "use strict";

  var DATA_URL = "data/affiliates.json";
  var PLATFORMS = {
    toss: { label: "토스 쉐어링크", short: "토스" },
    coupang: { label: "쿠팡 파트너스", short: "쿠팡" }
  };
  var WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

  var grid = document.getElementById("card-grid");
  var template = document.getElementById("card-template");
  var emptyState = document.getElementById("empty-state");
  var errorBox = document.getElementById("load-error");
  var starterNote = document.getElementById("starter-note");
  var statusLine = document.getElementById("result-status");
  var totalCount = document.getElementById("total-count");
  var updatedAt = document.getElementById("updated-at");
  var footerYear = document.getElementById("footer-year");
  var chips = Array.prototype.slice.call(document.querySelectorAll("[data-filter]"));

  var state = { items: [], filter: "all" };

  function platformLabel(platform) {
    return PLATFORMS[platform] ? PLATFORMS[platform].label : platform || "제휴";
  }

  function formatDate(value) {
    if (!value) return "";
    var parsed = new Date(value);
    if (isNaN(parsed.getTime())) return String(value);
    return parsed.getFullYear() + ". " + (parsed.getMonth() + 1) + ". " + parsed.getDate() + ".";
  }

  function formatPrice(item) {
    if (typeof item.price === "number" && isFinite(item.price)) {
      var symbol = item.currency === "USD" ? "$" : "₩";
      return symbol + Math.round(item.price).toLocaleString("ko-KR");
    }
    if (typeof item.price === "string" && item.price.trim()) {
      return item.price.trim();
    }
    return "";
  }

  function isAffiliateUrl(url) {
    if (typeof url !== "string") return false;
    return /^https?:\/\//i.test(url.trim());
  }

  function buildCard(item) {
    var node = template.content.firstElementChild.cloneNode(true);
    var platform = item.platform || "other";
    var label = platformLabel(platform);

    node.setAttribute("data-platform", platform);

    var image = node.querySelector(".card__image");
    if (typeof item.image === "string" && item.image.trim()) {
      image.src = item.image.trim();
      image.alt = item.title ? item.title + " 이미지" : "";
      image.hidden = false;
      node.querySelector(".card__ph").hidden = true;
    } else {
      node.querySelector(".card__ph").textContent = PLATFORMS[platform] ? PLATFORMS[platform].short : "PICK";
    }

    node.querySelector("[data-badge]").textContent = label;

    var sampleTag = node.querySelector("[data-sample]");
    if (item.isSample) {
      sampleTag.hidden = false;
    } else {
      sampleTag.remove();
    }

    node.querySelector("[data-category]").textContent = item.category || label;
    node.querySelector("[data-title]").textContent = item.title || "제목 없음";
    node.querySelector("[data-summary]").textContent = item.summary || "";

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
      cta.setAttribute("aria-label", (item.title || "상품") + " — " + label + "에서 보기 (새 창)");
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

    return node;
  }

  function visibleItems() {
    if (state.filter === "all") return state.items;
    return state.items.filter(function (item) {
      return item.platform === state.filter;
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
    statusLine.textContent = items.length + "개 항목을 표시합니다.";

    var sampleCount = state.items.filter(function (item) {
      return item.isSample;
    }).length;
    if (sampleCount > 0) {
      starterNote.hidden = false;
      starterNote.textContent =
        "현재 목록에는 실제 판매 링크 대신 샘플 카드 " +
        sampleCount +
        "건이 표시됩니다. 확정된 토스쇼핑 쉐어링크 · 쿠팡 파트너스 링크를 data/affiliates.json 에 등록하면 카드가 바로 활성화됩니다.";
    } else {
      starterNote.hidden = true;
    }
  }

  function renderCounts() {
    chips.forEach(function (chip) {
      var key = chip.getAttribute("data-filter");
      var count =
        key === "all"
          ? state.items.length
          : state.items.filter(function (item) {
              return item.platform === key;
            }).length;
      var badge = chip.querySelector('[data-count="' + key + '"]');
      if (badge) badge.textContent = String(count);

      /* 해당 플랫폼 항목이 없으면 필터를 비활성화합니다. */
      if (key !== "all") {
        chip.disabled = count === 0 && state.filter !== key;
      }
    });

    totalCount.textContent = "큐레이션 " + state.items.length + "개";
  }

  function setFilter(next) {
    state.filter = next;
    chips.forEach(function (chip) {
      var active = chip.getAttribute("data-filter") === next;
      chip.classList.toggle("is-active", active);
      chip.setAttribute("aria-pressed", active ? "true" : "false");
    });
    renderCounts();
    render();
  }

  function renderMeta(meta) {
    if (meta && meta.updatedAt) {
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
    if (window.console) console.error("[TerraPulse Pick] 데이터 로드 실패:", error);
  }

  chips.forEach(function (chip) {
    chip.addEventListener("click", function () {
      if (chip.disabled) return;
      setFilter(chip.getAttribute("data-filter"));
    });
  });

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
