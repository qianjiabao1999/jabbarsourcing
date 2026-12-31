// 章节翻页，不遮挡链接。
(function () {
  "use strict";
  var rail = document.querySelector(".home-page .phone-chapters");
  if (!rail) return;
  var strip = rail.parentElement;
  rail.id = rail.id || "phone-chapters";
  var links = Array.from(rail.querySelectorAll("a"));
  var copy = {
    zh:["上一组栏目","下一组栏目"], en:["Previous sections","More sections"],
    es:["Secciones anteriores","Más secciones"], ar:["الأقسام السابقة","المزيد من الأقسام"],
    fr:["Rubriques précédentes","Autres rubriques"], pt:["Seções anteriores","Mais seções"],
    ru:["Предыдущие разделы","Другие разделы"], de:["Vorherige Abschnitte","Weitere Abschnitte"],
    it:["Sezioni precedenti","Altre sezioni"], tr:["Önceki bölümler","Diğer bölümler"]
  };
  var lang = document.documentElement.lang.split("-")[0];
  var rtl = document.documentElement.dir === "rtl";
  var buttons = [-1, 1].map(function (sign) {
    var b = document.createElement("button");
    var side = sign < 0 ? "left" : "right";
    b.type = "button";
    b.className = "chapter-shift chapter-shift-" + side;
    b.setAttribute("aria-label", (copy[lang] || copy.en)[Number((sign > 0) !== rtl)]);
    b.setAttribute("aria-controls", rail.id);
    b.addEventListener("click", function () {
      if (b.getAttribute("aria-disabled") === "true") return;
      rail.removeAttribute("data-swipe");
      var bounds = rail.getBoundingClientRect();
      if (strip.hasAttribute("data-paged")) {
        // 整页定位，避免逐次取整累积偏移。
        var page = Math.round(rail.scrollLeft / bounds.width) + sign;
        rail.scrollLeft = Math.round(page * bounds.width);
        return;
      }
      var items = links.map(function (a) { return a.getBoundingClientRect(); });
      // 物理坐标兼容 RTL。
      var deltas = items.map(function (r) {
        return sign < 0 ? bounds.left - r.left : r.right - bounds.right;
      }).filter(function (n) { return n > 1; });
      var step = Math.min.apply(null, deltas);
      if (Number.isFinite(step)) rail.scrollLeft += sign * step;
    });
    rail.before(b);
    return b;
  });
  var lastPage;
  function sync() {
    if (!rail.clientWidth) return;
    var style = getComputedStyle(rail);
    var available = rail.clientWidth + parseFloat(style.marginLeft) + parseFloat(style.marginRight);
    // 放大时保留 44px 滑动区，按实际字宽分组。
    var narrow = lang !== "zh" && innerWidth <= 430 && available >= 92;
    strip.toggleAttribute("data-scroll-controls", narrow || available >= 92 && rail.scrollWidth > available + 1);
    var bounds = rail.getBoundingClientRect(), width = bounds.width;
    var range = document.createRange();
    var sizes = links.map(function (a) {
      range.selectNodeContents(a);
      return Math.max(44, Math.ceil(range.getBoundingClientRect().width) + 4);
    });
    var pages = narrow && Math.max(...sizes) <= width;
    strip.toggleAttribute("data-paged", pages);
    links.forEach(function (a, i) {
      var j = [1,0,2,4,3][i];
      var pair = i !== j && sizes[i] + sizes[j] <= width;
      a.toggleAttribute("data-page-end", pages && pair && i > j);
      a.style.flexBasis = !pages ? "" : pair ? (width + sizes[i] - sizes[j]) / 2 + "px" : "100%";
    });
    var active = rail.querySelector("a:focus") || rail.querySelector("[aria-current]");
    var key = pages && active && [width,active.hash,sizes].join();
    if (key && key !== lastPage && !rail.hasAttribute("data-swipe")) {
      var r = active.getBoundingClientRect();
      rail.scrollLeft = Math.round(Math.floor((rail.scrollLeft + r.left + r.width / 2 - bounds.left) / width) * width);
    }
    lastPage = key;
    buttons.forEach(function (b, i) {
      b.setAttribute("aria-disabled", String(!rail.hasAttribute(i ? "data-more-right" : "data-more-left")));
    });
  }
  rail.addEventListener("focusin",sync);
  new MutationObserver(sync).observe(rail, { attributes:true, subtree:true, attributeFilter:["data-more-right","data-more-left","aria-current"] });
  if ("ResizeObserver" in window) {
    // 避免在同一轮观察中重设被观察的栏目宽度。
    var observer = new ResizeObserver(function () { requestAnimationFrame(sync); });
    observer.observe(strip);
    observer.observe(rail);
    links.forEach(function (a) { observer.observe(a); });
  } else window.addEventListener("resize", sync);
  sync();
})();
