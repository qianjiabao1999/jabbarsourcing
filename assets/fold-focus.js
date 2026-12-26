// 只在浏览器报告上下双屏时矫正焦点。普通手机的键盘升降和手动滚动保持原样。
function initFoldFocus() {
  var table = window.matchMedia("(vertical-viewport-segments: 2)");
  var frame = 0;
  function keepClear() {
    if (!table.matches || frame) return;
    frame = requestAnimationFrame(function () {
      frame = 0;
      var el = document.activeElement;
      if (!table.matches || !el || !el.matches("input, textarea, select, summary, button, a[href]")) return;
      if (el.closest("header.site-nav, dialog, .contact-modal")) return;
      var segments = window.viewport && window.viewport.segments;
      var style = getComputedStyle(document.documentElement);
      var end = segments && segments[0] ? segments[0].bottom : parseFloat(style.getPropertyValue("--upper-edge"));
      var start = segments && segments[1] ? segments[1].top : parseFloat(style.getPropertyValue("--lower-edge"));
      var rect = el.getBoundingClientRect();
      if (!(end > 0 && start >= end && rect.height > 0 && rect.bottom > end - 6 && rect.top < start + 6)) return;
      var nav = document.querySelector(".site-nav");
      var limit = Math.max(0, nav ? nav.getBoundingClientRect().bottom : 0);
      var up = rect.bottom - end + 12, down = rect.top - start - 12;
      var canMoveUp = rect.top - up >= limit + 4 && scrollY + up <= document.documentElement.scrollHeight - innerHeight;
      var canMoveDown = scrollY + down >= 0 && rect.bottom - down <= innerHeight;
      if (canMoveUp || canMoveDown) {
        window.scrollBy({ top: canMoveUp && (!canMoveDown || up < -down) ? up : down, behavior: "instant" });
      }
    });
  }
  keepClear();
  document.addEventListener("focusin", keepClear);
  window.addEventListener("resize", keepClear);
  if (table.addEventListener) table.addEventListener("change", keepClear);
}

initFoldFocus();
