/* 일상픽 랩 블로그 — 카테고리 필터 */
(function () {
  var tabs = Array.prototype.slice.call(document.querySelectorAll("[data-cat-filter]"));
  var cards = Array.prototype.slice.call(document.querySelectorAll(".post-card[data-cat]"));
  var status = document.getElementById("post-status");
  var empty = document.getElementById("post-empty");
  if (!tabs.length || !cards.length) return;

  function apply(cat) {
    var shown = 0;
    var label = "전체";
    cards.forEach(function (card) {
      var match = cat === "all" || card.getAttribute("data-cat") === cat;
      card.hidden = !match;
      if (match) shown += 1;
    });
    tabs.forEach(function (tab) {
      var on = tab.getAttribute("data-cat-filter") === cat;
      tab.classList.toggle("is-active", on);
      tab.setAttribute("aria-pressed", on ? "true" : "false");
      if (on) label = tab.getAttribute("data-cat-label") || label;
    });
    if (status) status.textContent = label + " 글 " + shown + "편";
    if (empty) empty.hidden = shown !== 0;
  }

  tabs.forEach(function (tab) {
    tab.addEventListener("click", function () {
      var cat = tab.getAttribute("data-cat-filter");
      apply(cat);
      if (history.replaceState) {
        history.replaceState(null, "", cat === "all" ? location.pathname : "#" + cat);
      }
    });
  });

  var hash = (location.hash || "").replace("#", "");
  if (hash && tabs.some(function (t) { return t.getAttribute("data-cat-filter") === hash; })) {
    apply(hash);
  }
})();
