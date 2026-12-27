// 首页只跟踪阅读中的章节。地图由定位器独立处理；这里与 FAQ 共用一次对齐。
(() => {
  "use strict";
  const memo = window.jabbarReadingEntry;
  if (!memo || !window.jabbarHomeReading) return;
  const book = matchMedia("(horizontal-viewport-segments: 2)");
  const table = matchMedia("(vertical-viewport-segments: 2)");
  const touch = matchMedia("(pointer: coarse)");
  const layout = () => innerWidth + "/" + book.matches + "/" + table.matches;
  const active = () => memo.phone.matches || touch.matches || book.matches || table.matches;
  const header = document.querySelector("header.site-nav");
  const line = () => header.getBoundingClientRect().bottom + 12;

  memo.followHome = (pick) => {
    let view = layout(), enabled = active(), anchor, frame, moving, fixed;
    // 平滑滚动只是路过地图，不把经过的那一帧当作读图位置。
    const pending = () => anchor?.until > performance.now();
    if (window.jabbarMapReading) window.jabbarMapReading.pending = pending;
    const moved = () => fixed != null && Math.abs(scrollY - fixed) > 1;
    function choose(el) {
      stop();
      // 原生平滑滚动沿途会经过其他章，显式选中的目标优先；手势立即解除。
      anchor = {el, until:performance.now() + 1600};
    }
    function snapshot() {
      anchor = null;
      if (!enabled || !scrollY || document.querySelector("dialog[open], .contact-modal.is-open") || window.jabbarMapReading?.()) return;
      const el = pick();
      if (!el || el.id === "team") return;
      const rect = el.getBoundingClientRect(), y = line();
      if (rect.bottom <= y || rect.top >= innerHeight) return;
      // 标题在上方时保留章内进度，避免从长评价或社媒列表中途跳回开头。
      const progress = rect.top < y - 20 && !el.closest("#faq") ? (y - rect.top) / rect.height : 0;
      // 联系区在页末，向上滚动后按离页底的距离还原。
      const bottom = el.matches(".site-footer") ? document.documentElement.scrollHeight - innerHeight - scrollY : null;
      anchor = { el, progress, bottom };
    }
    function stop() {
      cancelAnimationFrame(moving);
      moving = 0;
      fixed = null;
      anchor = null;
    }
    function align(el, progress = 0, bottom = null) {
      stop();
      anchor = { el, progress, bottom };
      const until = performance.now() + 360;
      function place() {
        if (view !== layout()) return schedule();
        if (moved()) return refresh();
        const rect = el.getBoundingClientRect();
        const dy = rect.top + rect.height * progress - line();
        const limit = document.documentElement.scrollHeight - innerHeight;
        const to = Math.max(0, Math.min(limit, bottom === null ? scrollY + dy : limit - bottom));
        if (Math.abs(to - scrollY) > 1) scrollTo({top:to, behavior:"instant"});
        fixed = scrollY;
        if (performance.now() < until) moving = requestAnimationFrame(place);
        else moving = 0;
      }
      place();
    }
    function sample() {
      frame = 0;
      if (view !== layout()) {
        view = layout();
        const wasActive = enabled;
        enabled = active();
        if ((wasActive || enabled) && anchor?.el.isConnected) return align(anchor.el, anchor.progress, anchor.bottom);
      }
      refresh();
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(sample);
    }
    addEventListener("resize", schedule);
    for (const query of [book, table]) query.addEventListener?.("change", schedule);
    function refresh() {
      if (layout() !== view) return schedule();
      if (moved()) stop();
      if (fixed == null && !pending()) snapshot();
    }
    addEventListener("scroll", refresh, {passive:true});
    addEventListener("focusin", e => {
      if (e.target.matches?.("input,textarea,select")) {
        stop();
        schedule();
      }
    });
    for (const event of ["touchstart","touchmove","wheel","pointerdown","keydown","pagehide"]) {
      addEventListener(event, e => {
        if ((event === "pointerdown" || event === "touchstart") && e.target.closest?.(".phone-quote,.site-nav-language")) return;
        stop();
        // 最后一次触摸、按键未必还会引发 scroll。下一帧只记录新位置，不滚回旧锚点。
        if (event !== "pagehide") schedule();
      }, {passive:true, capture:true});
    }
    function current(includeTarget) {
      if (moved()) return null;
      return fixed != null || (includeTarget && pending()) ? anchor?.el : null;
    }
    return { active, stop, align, sample, refresh, choose, current };
  };
})();
