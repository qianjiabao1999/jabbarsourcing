(function () {
  "use strict";
  var form = document.getElementById("cbm-calculator");
  if (!form) return;
  // 触屏键盘缩小可视区时只移动被遮住的当前输入框；捏合放大、手动滚动均不抢位置。
  var visual = window.visualViewport;
  var nav = document.querySelector("header.site-nav");
  var active, frame;
  function release() {
    cancelAnimationFrame(frame);
    active = null;
    nav?.removeAttribute("data-input-room");
  }
  function keepInputVisible() {
    cancelAnimationFrame(frame);
    if (!active) return;
    frame = requestAnimationFrame(function () {
      if (active !== document.activeElement || (visual && visual.scale !== 1)) return;
      var field = active.getBoundingClientRect();
      if (!field.height) return;
      var offset = visual?.offsetTop || 0, height = visual?.height || innerHeight;
      var compact = height < (nav?.offsetHeight || 0) + field.height + 16;
      nav?.toggleAttribute("data-input-room",compact);
      var top = (compact ? offset : Math.max(nav?.getBoundingClientRect().bottom || 0,offset)) + 8;
      var bottom = offset + height - 8;
      var dy = field.top < top ? field.top - top : Math.max(0,field.bottom - bottom);
      if (Math.abs(dy) >= 1 && bottom-top >= field.height) window.scrollBy({top:dy,behavior:"instant"});
    });
  }
  function track(event) {
    if (event.target.matches("input, select, textarea")) active = event.target;
  }
  form.addEventListener("focusin",track);
  form.addEventListener("pointerdown",track);
  form.addEventListener("focusout",release);
  window.addEventListener("wheel",release,{passive:true});
  window.addEventListener("touchmove",release,{passive:true});
  window.addEventListener("resize",keepInputVisible);
  visual?.addEventListener("resize",keepInputVisible);
  window.addEventListener("keydown",function (event) {
    if (event.key === "PageUp" || event.key === "PageDown") release();
  });
  if (form.contains(document.activeElement)) {
    track({target:document.activeElement});
    keepInputVisible();
  }
})();
