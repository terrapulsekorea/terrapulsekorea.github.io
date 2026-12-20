/* 비교드 블로그 — 카테고리 · 인기 태그 · 키워드 검색 필터 */
(function () {
  var tabs = Array.prototype.slice.call(document.querySelectorAll("[data-cat-filter]"));
  var tagButtons = Array.prototype.slice.call(document.querySelectorAll("[data-tag-filter]"));
  var cards = Array.prototype.slice.call(document.querySelectorAll(".post-card[data-cat]"));
  var searchInput = document.getElementById("blog-search");
  var status = document.getElementById("post-status");
  var empty = document.getElementById("post-empty");
  var resetBtn = document.getElementById("filter-reset");
  if (!cards.length) return;

  var state = { cat: "all", tag: "", q: "" };

  function getTags(card) {
    return (card.getAttribute("data-tags") || "")
      .split(/\s+/)
      .filter(function (t) { return t.length > 0; });
  }

  function getText(card) {
    var title = card.querySelector(".post-card__title");
    var desc = card.querySelector(".post-card__desc");
    return (
      (title ? title.textContent : "") +
      " " +
      (desc ? desc.textContent : "") +
      " " +
      (card.getAttribute("data-tags") || "")
    ).toLowerCase();
  }

  function catLabel(id) {
    for (var i = 0; i < tabs.length; i += 1) {
      if (tabs[i].getAttribute("data-cat-filter") === id) {
        return tabs[i].getAttribute("data-cat-label") || "전체";
      }
    }
    return "전체";
  }

  function apply() {
    var shown = 0;
    var q = state.q.trim().toLowerCase();

    cards.forEach(function (card) {
      var matchCat = state.cat === "all" || card.getAttribute("data-cat") === state.cat;
      var matchTag = !state.tag || getTags(card).indexOf(state.tag) !== -1;
      var matchQ = !q || getText(card).indexOf(q) !== -1;
      var match = matchCat && matchTag && matchQ;
      card.hidden = !match;
      if (match) shown += 1;
    });

    tabs.forEach(function (tab) {
      var on = tab.getAttribute("data-cat-filter") === state.cat;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-pressed", on ? "true" : "false");
    });

    tagButtons.forEach(function (btn) {
      var on = btn.getAttribute("data-tag-filter") === state.tag;
      btn.classList.toggle("is-active", on);
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });

    if (status) {
      var label = catLabel(state.cat);
      if (state.tag) label += " · #" + state.tag;
      if (q) label += " · “" + state.q.trim() + "”";
      status.textContent = label + " 글 " + shown + "편";
    }
    if (empty) empty.hidden = shown !== 0;
    if (resetBtn) resetBtn.hidden = !(state.cat !== "all" || state.tag || state.q.trim());
  }

  function syncHash() {
    if (!history.replaceState) return;
    var hash = "";
    if (state.tag) hash = "#tag-" + encodeURIComponent(state.tag);
    else if (state.cat !== "all") hash = "#" + state.cat;
    try {
      history.replaceState(null, "", hash || location.pathname);
    } catch (e) {
      /* file:// 등에서는 무시 */
    }
  }

  tabs.forEach(function (tab) {
    tab.addEventListener("click", function () {
      state.cat = tab.getAttribute("data-cat-filter") || "all";
      apply();
      syncHash();
    });
  });

  tagButtons.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var tag = btn.getAttribute("data-tag-filter") || "";
      state.tag = state.tag === tag ? "" : tag;
      apply();
      syncHash();
    });
  });

  if (searchInput) {
    searchInput.addEventListener("input", function () {
      state.q = searchInput.value || "";
      apply();
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener("click", function () {
      state = { cat: "all", tag: "", q: "" };
      if (searchInput) searchInput.value = "";
      apply();
      syncHash();
    });
  }

  var rawHash = decodeURIComponent((location.hash || "").replace(/^#/, ""));
  if (rawHash.indexOf("tag-") === 0) {
    state.tag = rawHash.slice(4);
  } else if (tabs.some(function (t) { return t.getAttribute("data-cat-filter") === rawHash; })) {
    state.cat = rawHash;
  }
  apply();
})();
