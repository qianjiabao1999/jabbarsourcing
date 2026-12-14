// 章节按钮与滚动区域占用不同的触摸区域。只移动横向列表，不触发下层链接。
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
      var items = links.map(function (a) { return a.getBoundingClientRect(); });
      // 以最近一项的边缘对齐；跨语言使用物理坐标，兼容负 scrollLeft。
      var deltas = items.map(function (r) {
        return sign < 0 ? bounds.left - r.left : r.right - bounds.right;
      }).filter(function (n) { return n > 1; });
      var step = Math.min.apply(null, deltas);
      if (Number.isFinite(step)) rail.scrollLeft += sign * step;
    });
    rail.before(b);
    return b;
  });
  function sync() {
    if (!rail.clientWidth) return;
    var style = getComputedStyle(rail);
    var available = rail.clientWidth + parseFloat(style.marginLeft) + parseFloat(style.marginRight);
    // 200% 文字放大时优先保留至少 44px 的滑动区，极窄情况下不画无处安放的箭头。
    strip.toggleAttribute("data-scroll-controls", available >= 92 && rail.scrollWidth > available + 1);
    buttons.forEach(function (b, i) {
      b.setAttribute("aria-disabled", String(!rail.hasAttribute(i ? "data-more-right" : "data-more-left")));
    });
  }
  new MutationObserver(sync).observe(rail, { attributes:true, attributeFilter:["data-more-right","data-more-left"] });
  if ("ResizeObserver" in window) {
    var observer = new ResizeObserver(sync);
    observer.observe(strip);
    observer.observe(rail);
    links.forEach(function (a) { observer.observe(a); });
  } else window.addEventListener("resize", sync);
  sync();
})();
