(() => {
  "use strict";
  const root = document.getElementById("store-network"),
    all = (s) => Array.from(root.querySelectorAll(s)),
    get = (s) => root.querySelector(s);
  if (!root || !get(".locator-list")) return;
  const { language, version, t, lists, counts } = JSON.parse(get(".locator-data").textContent);
  const file = (name) => "/assets/store-map/" + name + "?v=" + version;
  const box = get(".locator-viewport"),
    route = get(".locator-route span"),
    index = get(".locator-tree"),
    layer = get(".locator-pins"),
    loader = get(".locator-loading"),
    retry = get(".locator-loading button"),
    empty = get(".locator-empty");
  let cluster;
  const reduced = matchMedia("(prefers-reduced-motion:reduce)");

  let map,
    scope = 0,
    selected = -1,
    expanded = "",
    pins = [],
    rows = [],
    groups,
    geoState = "all",
    available = false;
  const overview = get(".locator-overview"),
    canvas = get(".locator-map");
  const screens = all("[data-view]");
  const describe = (parts, summary = t.cityOnly) => {
    route.replaceChildren();
    for (const label of parts) {
      const part = document.createElement("bdi");
      if (route.firstChild) part.appendChild(document.createElement("i")).textContent = language === "ar" ? "‹" : "›";
      part.append(label);
      route.append(part);
    }
    get(".locator-route small").textContent = summary;
  };

  function drawState() {
    for (const [i, pin] of pins.entries()) {
      const pressed = i === selected;
      pin.el.dataset.active = String(pressed);
      pin.tag.setAttribute("aria-pressed", pressed);
    }
    for (const item of index.querySelectorAll("[data-group]")) {
      const visible = expanded === item.dataset.group;
      item.setAttribute("aria-expanded", String(visible));
      item.nextElementSibling.hidden = !visible;
    }
    for (const item of index.querySelectorAll("[data-leaf]"))
      item.setAttribute("aria-pressed", +item.dataset.leaf === selected);
    if (selected >= 0) describe(rows[selected].path);
    else if (expanded)
      describe(
        scope ? [t.china, t[expanded]] : [t[expanded]],
        counts[groups.get(expanded).length] + " · " + t.cityOnly,
      );
    else describe(scope ? [t.china] : [t.overall, t.world], counts[rows.length] + " · " + t.cityOnly);
    paint();
  }
  // 只记公开地图的稳定 ID 和视角；客户资料与询价目的地不参与地图恢复。
  const header = document.querySelector("header.site-nav");
  const headerEdge = () => header?.getBoundingClientRect().bottom || 0;
  const mapHash = () => location.hash === "#" + root.id;
  const mapKey = "jabbarStoreMapV1", views = [];
  let camera, pendingZoom = 0, zoomGoal;
  const readingMap = window.jabbarMapReading = () => {
    const { top, bottom } = root.getBoundingClientRect();
    const line = (innerHeight + headerEdge()) / 2;
    return top <= line && bottom >= line;
  };
  const zoomLevel = () => zoomGoal != null && map.isZooming() ? zoomGoal : map.getZoom();
  const currentCamera = () => ({ center: map.getCenter().toArray(), zoom: zoomLevel() });
  function snapshot() {
    // 引擎加载中保存未执行的级差，动画中保存目标级别，不能保存中间帧。
    const view = { id: rows[selected]?.id, group: expanded, mode: geoState, pendingZoom };
    if (geoState === "moving") {
      const { center, zoom } = map ? currentCamera() : viewParams();
      view.camera = [...center, zoom];
    }
    views[scope] = view;
  }
  // 深层前进/后退时一些浏览器不保留 history.state。按历史条目区分同一 URL 的不同门店。
  function entry(state) {
    const id = window.navigation?.currentEntry?.key;
    if (!id) return;
    const key = mapKey + "Entries";
    const list = JSON.parse(sessionStorage.getItem(key) || "[]");
    if (!state) return list.find(([k]) => k === id)?.[1];
    const keep = list.filter(([k, v]) => k !== id && Date.now() - v.at < 1800000);
    sessionStorage.setItem(key, JSON.stringify([[id, state], ...keep.slice(0, 11)]));
  }
  function remember(updateEntry = true) {
    const reading = readingMap();
    if (!reading && (!updateEntry || !views.length && geoState === "all")) return;
    snapshot();
    const state = { scope, views, at: Date.now(), reading };
    if (updateEntry) {
      try { history.replaceState({ ...history.state, [mapKey]: state }, ""); } catch {}
      try { entry(state); } catch {}
    }
    try { if (state.reading) sessionStorage.setItem(mapKey, JSON.stringify(state)); } catch {}
  }
  const nav = performance.getEntriesByType("navigation")[0]?.type;
  function previous() {
    try {
      const handoff = mapHash() && document.referrer && new URL(document.referrer).origin === location.origin;
      const back = nav === "back_forward" || nav === "reload";
      const state = history.state?.[mapKey] || (back && entry()) ||
        ((handoff || back && !location.hash && !window.navigation) && JSON.parse(sessionStorage.getItem(mapKey)));
      if (state && [0, 1].includes(state.scope) && Array.isArray(state.views) && state.views.length <= 2 &&
          Number.isFinite(state.at) && state.at <= Date.now() && Date.now() - state.at < 1800000) return state;
    } catch {}
  }
  function startScope(next, view) {
    closeDetail();
    pendingZoom = 0;
    camera = null;
    scope = next;
    rows = lists[next];
    groups = new Map();
    rows.forEach(({group}, j) => {
      if (!groups.has(group)) groups.set(group, []);
      groups.get(group).push(j);
    });
    selected = Math.max(
      0,
      rows.findIndex((r) => r.id === (scope ? "yiwu" : "luanda")),
    );
    expanded = rows[selected].group;
    geoState = "all";
    if (view && ["all", "city", "group", "moving"].includes(view.mode)) {
      const id = rows.findIndex((r) => r.id === view.id);
      if ((!view.id || id >= 0) && (!view.group || groups.has(view.group))) {
        selected = id;
        expanded = id >= 0 ? rows[id].group : view.group || "";
        if (view.mode === "city" && id >= 0 || view.mode === "group" && expanded) geoState = view.mode;
        const c = view.camera;
        if (view.mode === "moving" && Array.isArray(c) && c.length === 3 && c.every(Number.isFinite) &&
            Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 86 && c[2] >= -1.5 && c[2] <= 13) {
          geoState = "moving";
          camera = { center: c.slice(0, 2), zoom: c[2] };
        }
        if (geoState !== "all" && Number.isInteger(view.pendingZoom)) pendingZoom = clamp(view.pendingZoom, -15, 15);
      }
    }
    root.dataset.scope = scope ? "cn" : "world";
    screens.forEach((a, i) => a.setAttribute("aria-pressed", i === scope));
    index.replaceChildren(all(".locator-list")[scope].content.cloneNode(true));
    for (const head of all("[data-group]")) {
      const name = head.dataset.group;
      head.onclick = () => expanded === name ? reset() : choose(-1, name);
    }
    for (const leaf of all("[data-leaf]")) leaf.onclick = () => {
      choose(+leaf.dataset.leaf);
      reveal(leaf);
    };
    layer.replaceChildren(all(".locator-markers")[scope].content.cloneNode(true));
    cluster = get(".locator-cluster");
    if (cluster) cluster.onclick = () => {
      const moveFocus = cluster.matches(":focus-visible");
      reset();
      if (moveFocus) pins[0].tag.focus({ preventScroll: true });
    };
    pins = all(".locator-pin").map((el, j) => {
      const [line, dot, tag] = el.children;
      dot.onclick = tag.onclick = () => choose(j);
      return { el, dot, tag, line, row: rows[j], j };
    });
    // 先收起非活动目录，再测量地图；切换前后最终高度相同不会触发 ResizeObserver。
    drawState();
    fitControls();
    if (nearMap && geoState !== "all") details();
  }
  const tabletop = matchMedia("(vertical-viewport-segments:2)");
  // 上下折屏把加载及重试放在下屏目录前，切换详图不挤压上屏的标记。
  function placeLoader() {
    const target = tabletop.matches ? box.parentElement : box;
    if (loader.parentElement === target) return;
    const focusedRetry = document.activeElement === retry;
    target.prepend(loader);
    if (focusedRetry) retry.focus({ preventScroll: true });
  }
  placeLoader();
  tabletop.addEventListener?.("change", placeLoader);
  const safeTop = () => Math.max(0, headerEdge()) + 8;
  const safeBottom = () => (tabletop.matches ? window.viewport?.segments?.[0]?.bottom || innerHeight / 2 : innerHeight) - 8;
  function scrollMap(top, smooth = false) {
    if (Math.abs(top) > 1) window.scrollBy({ top, behavior: smooth && !reduced.matches ? "smooth" : "instant" });
  }
  // 窄上屏或横屏放不下全图时，保留选中城市的标签和圆点触控区，不追踪手动平移的镜头。
  function keepPin(shift, top, bottom) {
    const pin = pins[selected];
    if (!scope || geoState !== "city" || !pin || pin.el.hidden) return shift;
    const name = pin.tag.getBoundingClientRect(), dot = pin.dot.getBoundingClientRect();
    return Math.min(Math.min(name.top, dot.top) - top, Math.max(shift, Math.max(name.bottom, dot.bottom) - bottom));
  }
  function reveal(action) {
    const rect = box.getBoundingClientRect(), top = safeTop(), bottom = safeBottom();
    if (action.matches(":focus-visible")) return;
    if (!tabletop.matches && getComputedStyle(box.parentElement).display === "grid") {
      // 双栏优先露出整个图面；矮窗口以选中的标记为准，不把键盘焦点移出屏幕。
      const target = rect.height > bottom - top && pins[selected] ? pins[selected].tag.getBoundingClientRect() : rect;
      const shift = Math.min(target.top - top, Math.max(0, target.bottom - bottom));
      scrollMap(shift);
    } else {
      if (tabletop.matches) scrollMap(keepPin(rect.bottom - bottom, top, bottom));
      else if (scope && rect.height > bottom - top) scrollMap(keepPin(rect.top - top, top, bottom), true);
      else if (rect.top < top - 12) scrollMap(rect.top - top, true);
    }
  }
  function choose(j, group = rows[j]?.group) {
    pendingZoom = 0;
    camera = null;
    selected = j;
    expanded = group;
    geoState = j >= 0 ? "city" : group ? "group" : "all";
    drawState();
    if (group) details();
  }

  function reset() {
    closeDetail();
    choose(-1, "");
  }
  const source = get(".locator-source"),
    zoomControl = get(".locator-zoom"),
    resetControl = get(".locator-reset");
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const north = (lat) => 0.5 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI);
  const latitude = (y) => (Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI)) * 180) / Math.PI;
  const pixel = (v) => v + "px";
  const small = matchMedia("(max-width:640px)");
  let nearMap = !("IntersectionObserver" in window) || mapHash();
  let projection,
    step = 0,
    pan = [0, 0];

  // 概览与交互图使用相同的 Web Mercator 投影。图片可以按视口裁剪，坐标不随标签移动。
  const retryOverview = empty.lastElementChild;
  let attempts = 0;
  function showPicture() {
    const broken = !available && overview.firstElementChild?.hidden;
    empty.hidden = !broken;
    layer.hidden = broken;
    overview.hidden = available || broken;
  }
  retryOverview.onclick = () => {
    if (empty.hidden || retryOverview.disabled) return;
    if (retryOverview.matches(":focus-visible")) resetControl.focus({ preventScroll: true });
    overviewLayout(true);
  };
  function overviewLayout(retrying = false) {
    const W = box.clientWidth,
      H = canvas.clientHeight;
    if (!W || !H) return;
    const id = (scope ? "cn" : "world") + (small.matches ? "-s" : "") + "-" + language;
    let img = overview.firstElementChild;
    if (retrying || img?.dataset.view !== id) {
      img = new Image();
      img.alt = "";
      img.decoding = "async";
      img.loading = retrying ? "eager" : "lazy";
      img.hidden = retryOverview.disabled = retrying;
      img.onload = img.onerror = event => {
        // 旧区域或旧尺寸的响应不能覆盖新图。
        if (overview.firstElementChild !== img) return;
        img.hidden = event.type === "error";
        retryOverview.disabled = false;
        showPicture();
        paint();
      };
      img.fetchPriority = "low";
      img.dataset.view = id;
      overview.replaceChildren(img);
      showPicture();
    }
    if (nearMap && !img.hasAttribute("src")) img.src = file("overviews/" + id + ".webp") + (retrying ? "&retry=" + ++attempts : "");
    let size,
      width,
      height,
      x = 0,
      y = north(18);
    if (scope) {
      // 两档 OpenFreeMap 概览使用同一投影：960×1280 / 4096，600×800 / 2560。
      // 保持经纬比例，兼顾西北的乌鲁木齐和东南的顺昌，四周为标签及控件留白。
      size = Math.max(W * 64 / 15, H * 3.2, Math.min(W * 7.6, (H - 108) * 16));
      width = size * 15 / 64;
      height = size * 5 / 16;
      x = 108.2;
      y = north(35.72);
    } else {
      size = width = height = Math.max(W, H);
      y = clamp(y, H / 2 / size, 1 - H / 2 / size);
    }
    Object.assign(img.style, {
      width: pixel(width),
      height: pixel(height),
      left: pixel((W - width) / 2),
      top: pixel(H / 2 - (scope ? 0.5 : y) * height),
    });
    projection = { size, x, y, W, H };
  }
  function projected([lon, lat]) {
    if (available) return map.project([lon, lat]);
    const { W, H, size, x, y } = projection;
    return { x: W / 2 + ((lon - x) * size) / 360, y: H / 2 + (north(lat) - y) * size };
  }
  function fitControls() {
    const floor = source.offsetHeight;
    box.style.setProperty("--source-height", floor + "px");
    canvas.style.bottom = overview.style.bottom = floor > 25 ? floor + "px" : "";
    box.style.minHeight = floor > 25 ? Math.max(440, Math.min(675, (scope ? 560 : 380) + floor)) + "px" : "";
    // 折叠屏首次点“查找门店”也以图面为锚点。仅定义原生锚点留白，不追着手指滚动。
    root.style.scrollMarginTop = tabletop.matches
      ? pixel(safeBottom() + root.getBoundingClientRect().top - box.getBoundingClientRect().bottom) : "";
    overviewLayout();
    if (map) {
      map.resize();
      if (geoState !== "moving") position();
    }
    paint();
  }

  function viewParams() {
    const { W, H, x, y, size } = projection;
    if (geoState === "moving" && camera) return camera;
    if (geoState === "city" && selected >= 0) return { center: rows[selected].at, zoom: W < 510 ? 8.05 : 9 };
    if (geoState === "group" && expanded) {
      const points = groups.get(expanded).map((j) => rows[j].at);
      if (points.length === 1) return { center: points[0], zoom: scope ? 6.7 : 4.4 };
      return groupView(map,points,W);
    }
    const zoom = Math.log2(size / 512);
    return {
      center: [clamp(x - (pan[0] * 360) / size, -180, 180), latitude(clamp(y - pan[1] / size, 0, 1))],
      zoom: clamp(zoom + step, Math.log2(H / 512), 13),
    };
  }
  function position() {
    if (!map || !projection) return;
    const next = viewParams();
    // 先用城市或省份求中心，再应用底图加载期间的缩放。切换目标会取消旧请求。
    if (next && pendingZoom) {
      next.zoom = clamp(next.zoom + pendingZoom, -1.5, 13);
      pendingZoom = 0;
      geoState = "moving";
    }
    if (next) {
      zoomGoal = null;
      map.jumpTo({ ...next, bearing: 0, pitch: 0 });
    }
    paint();
  }

  function paint(tight) {
    if (!projection || !pins.length) return;
    // MapLibre 的 move 回调会传事件；只有主动紧排才收窄标签间的缓冲区。
    const gap = tight === true ? 1 : 4;
    if (projection.W !== box.clientWidth || projection.H !== canvas.clientHeight) overviewLayout();
    const W = box.clientWidth,
      H = layer.parentElement.clientHeight,
      compact = W < 535,
      floor = Math.max(source.offsetHeight, 20);
    const left = resetControl.offsetLeft + resetControl.offsetWidth + 5,
      edge = resetControl.offsetTop + resetControl.offsetHeight + 4;
    const right = zoomControl.offsetLeft - 4,
      top = zoomControl.offsetTop - 4;
    const hits = pins
      .map((p) => {
        const { x, y } = projected(p.row.at),
          out = x < -2 || y < -2 || x > W + 2 || y > H - floor;
        p.el.hidden = out;
        p.el.style.left = x + "px";
        p.el.style.top = y + "px";
        return { ...p, x, y, out };
      })
      .filter((p) => !p.out);
    const xs = hits.map((p) => p.x),
      ys = hits.map((p) => p.y);
    const minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minY = Math.min(...ys),
      maxY = Math.max(...ys);
    const grouped =
      scope === 1 &&
      hits.length === rows.length &&
      hits.length > 1 &&
      Math.max(maxX - minX, maxY - minY) < (compact ? 76 : 104);
    if (cluster) cluster.hidden = !grouped;
    if (grouped) {
      for (const hit of hits) hit.el.hidden = true;
      const w = cluster.offsetWidth / 2 + 8,
        h = cluster.offsetHeight / 2 + 8;
      const x = clamp((minX + maxX) / 2, w, W - w);
      const y = clamp((minY + maxY) / 2, x - w < left ? edge + h : h, x + w > right ? top - h : H - floor - h);
      cluster.style.left = x + "px";
      cluster.style.top = y + "px";
      return;
    }
    const mask = [
      [0, 0, left, edge],
      [right, top, W, H],
      [0, H - floor, W, H],
    ];
    // 仅收紧相邻圆点，避免选中的透明热区抢走旁边门店的点击。保留完整标签按钮。
    for (const { x, y, dot } of hits) {
      const k = scope ? Math.min(...hits.map(p => p.dot === dot ? 1 : Math.hypot(x - p.x, y - p.y) / 18)) : 1;
      dot.style.transform = k < 1 ? "translate(-50%,-50%) scale(" + k + ")" : "";
      const radius = (compact && gap === 1 ? 11 : 12) * k;
      mask.push([x - radius, y - radius, x + radius, y + radius]);
    }
    const overlap = (a, b) =>
      Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) *
      Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    for (const hit of hits) {
      hit.w = hit.tag.offsetWidth / 2;
      hit.h = hit.tag.offsetHeight / 2;
    }
    for (const { tag, line, x, y, row, w, h } of hits) {
      const [dx, dy] = row.dir;
      const horizontal = w + (compact ? 14 : 38),
        vertical = h + (compact ? 12 : 29);
      let best;
      for (const [i, [sx, sy]] of [
        [dx, dy],
        [dx, 0],
        [0, dy || -1],
        [-dx, dy],
        [dx, -dy],
        [0, 1],
        [0, -1],
        [-dx, 0],
        [-dx, -dy],
        [0, -1.6],
        [0, 1.6],
        [dx * 1.6, 0],
        [-dx * 1.6, 0],
      ].entries()) {
        const cx = clamp(x + horizontal * sx, w + 6, W - w - 6),
          cy = clamp(y + vertical * sy, h + 6, H - floor - 4 - h);
        const a = [cx - w - gap, cy - h - gap, cx + w + gap, cy + h + gap],
          collision = mask.reduce((sum, b) => sum + overlap(a, b), 0);
        const penalty = collision * 50 + i * 5 + Math.hypot(cx - x, cy - y) * 0.05;
        if (!best || best.penalty > penalty) best = { cx, cy, a, penalty, collision };
      }
      if (best.collision > 0) {
        // 优先让标签避开其他标签、点位、控件和地图署名。
        const xs = new Set([x, best.cx, w + 6, W - w - 6]),
          ys = new Set([y, best.cy, h + 6, H - floor - 4 - h]);
        for (const [left, top, right, bottom] of mask) {
          xs.add(left - w - gap - 1);
          xs.add(right + w + gap + 1);
          ys.add(top - h - gap - 1);
          ys.add(bottom + h + gap + 1);
        }
        let score = Infinity;
        for (const cx of xs)
          for (const cy of ys) {
            if (cx < w + 6 || cx > W - w - 6 || cy < h + 6 || cy > H - floor - 4 - h) continue;
            const a = [cx - w - gap, cy - h - gap, cx + w + gap, cy + h + gap];
            const pen = Math.hypot(cx - x, cy - y) + ((cx - x) * dx < 0 ? 20 : 0) + ((cy - y) * dy < 0 ? 20 : 0);
            if (pen >= score || mask.some((b) => overlap(a, b) > 0)) continue;
            best = { cx, cy, a };
            score = pen;
          }
      }
      // 当前面几个标签占满默认留白，按实测字宽重新排一次；不改坐标、字号和点击区。
      if (best.collision && gap === 4) return paint(true);
      const ax = best.cx - x,
        ay = best.cy - y;
      tag.style.left = ax + "px";
      tag.style.top = ay + "px";
      line.style.width = Math.hypot(ax, ay) + "px";
      line.style.transform = "rotate(" + Math.atan2(ay, ax) + "rad)";
      mask.push(best.a);
    }
  }

  // 浏览首页、切换概览不加载 WebGL 或第三方瓦片。用户点选分组、城市或操作地图时才加载。
  let groupView, engine,
    request = 0,
    styleFailures = 0,
    timer,
    loading = false;
  function loadEngine() {
    if (!engine) {
      const lib = window.maplibregl
        ? Promise.resolve()
        : new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = file("maplibre-gl-5.15.0.js");
            script.onload = resolve;
            script.onerror = () => {
              script.remove();
              reject(new Error("MapLibre"));
            };
            document.head.append(script);
          });
      // WebKit 会缓存失败的模块请求。只在样式模块失败后换重试地址，正常访问复用版本缓存。
      const styleUrl = file("style.js") + (styleFailures ? "&retry=" + styleFailures : "");
      const styles = import(styleUrl).catch((error) => {
        styleFailures++;
        throw error;
      });
      engine = Promise.all([lib, styles])
        .then(([, style]) => {
          groupView = style.groupView;
          return style.prepareMap(window.maplibregl, language, t, file);
        })
        .catch((error) => {
          engine = null;
          throw error;
        });
    }
    return engine;
  }
  function closeDetail(keep = false) {
    ++request;
    zoomGoal = null;
    clearTimeout(timer);
    loading = false;
    available = false;
    canvas.removeAttribute("data-ready");
    canvas.setAttribute("aria-hidden", "true");
    const old = map;
    map = null;
    old?.remove();
    canvas.replaceChildren();
    loader.hidden = true;
    showPicture();
    if (!keep) {
      pan = [0, 0];
      step = 0;
    }
  }
  function fail(ticket) {
    if (ticket !== request) return;
    // 销毁交互图之前保留最终镜头，避免重试时所选门店仍在、视角却回到全球。
    if (map && geoState === "moving") camera = currentCamera();
    closeDetail(true);
    retry.hidden = false;
    loader.firstElementChild.textContent = t.brief;
    loader.hidden = false;
    paint();
  }
  retry.onclick = () => {
    if (loader.hidden || retry.hidden) return;
    if (retry.matches(":focus-visible")) resetControl.focus({ preventScroll: true });
    details();
  };
  function watch(ticket) {
    clearTimeout(timer);
    timer = setTimeout(() => fail(ticket), 15000);
  }
  async function details() {
    if (map) {
      watch(request);
      position();
      return;
    }
    if (loading) return;
    const ticket = ++request;
    loading = true;
    loader.firstElementChild.textContent = t.loading;
    retry.hidden = true;
    loader.hidden = false;
    watch(ticket);
    try {
      const createMap = await loadEngine();
      if (ticket !== request) return;
      const center = selected >= 0 ? rows[selected].at : [projection.x, latitude(projection.y)];
      map = createMap(canvas, center, (instance) => {
        if (ticket !== request) return;
        clearTimeout(timer);
        available = true;
        loading = false;
        loader.hidden = true;
        canvas.dataset.ready = "";
        canvas.removeAttribute("aria-hidden");
        instance.getCanvas().tabIndex = 0;
        showPicture();
        paint();
      }, () => fail(ticket), () => rows[selected]?.at, () => [rows, resetControl, zoomControl, source]);
      map.on("move", paint);
      map.on("moveend", () => {
        if (ticket === request && geoState === "moving") scheduleSave();
      });
      map.on("movestart", (event) => {
        if (event.originalEvent) {
          geoState = "moving";
          zoomGoal = null;
        }
        watch(ticket);
      });
      position();
    } catch {
      fail(ticket);
    }
  }
  function zoom(delta) {
    if (map) {
      geoState = "moving";
      // 连点时以前一次目标为准，而不是取动画中间帧。
      zoomGoal = clamp(zoomLevel() + delta, -1.5, 13);
      map.zoomTo(zoomGoal, { duration: reduced.matches ? 0 : 230 });
    } else if (geoState === "city" || geoState === "group" || camera) {
      pendingZoom = clamp(pendingZoom + delta, -15, 15);
      details();
    } else {
      geoState = "moving";
      step = clamp(step + delta, -6, 10);
      details();
    }
  }

  screens.forEach((b, i) => {
    b.lastElementChild.textContent = lists[i].length;
    b.onclick = () => {
      if (i !== scope) {
        snapshot();
        startScope(i, views[i]);
      }
      if (tabletop.matches) reveal(b);
    };
  });
  resetControl.onclick = reset;
  all(".locator-zoom button").forEach((el, i) => (el.onclick = () => zoom(i ? -1 : 1)));
  overview.ondblclick = () => zoom(1);
  // 单指上下滑动始终交给网页；鼠标首次拖动和双指拖动的位移保留到详图就绪。
  let drag;
  overview.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "touch" || e.button !== 0) return;
    overview.setPointerCapture(e.pointerId);
    drag = [e.clientX, e.clientY];
  });
  overview.addEventListener("pointerup", (e) => {
    if (!drag || e.pointerType === "touch") return;
    const [x, y] = drag;
    drag = null;
    const delta = [e.clientX - x, e.clientY - y];
    if (Math.hypot(...delta) < 5) return;
    pan = delta;
    geoState = "moving";
    details();
  });
  overview.addEventListener("pointercancel", () => {
    drag = null;
  });
  let fingers;
  const mid = (points) => [
    (points[0].clientX + points[1].clientX) / 2,
    (points[0].clientY + points[1].clientY) / 2,
    Math.hypot(points[1].clientX - points[0].clientX, points[1].clientY - points[0].clientY),
  ];
  overview.addEventListener(
    "touchstart",
    (e) => {
      if (e.touches.length === 2) fingers = mid(e.touches);
    },
    { passive: true },
  );
  overview.addEventListener(
    "touchmove",
    (e) => {
      if (e.touches.length !== 2 || !fingers) return;
      if (e.cancelable) e.preventDefault();
      const [x, y, d] = mid(e.touches);
      pan = [x - fingers[0], y - fingers[1]];
      step = clamp(Math.log2(Math.max(1, d) / Math.max(1, fingers[2])), -4, 4);
    },
    { passive: false },
  );
  overview.addEventListener("touchend", () => {
    if (!fingers) return;
    fingers = null;
    geoState = "moving";
    details();
  });
  overview.addEventListener("touchcancel", () => {
    fingers = null;
  });
  get(".locator-card").hidden = false;
  get(".locator-directory").hidden = true;
  const saved = previous();
  if (saved) views.push(...saved.views);
  const initial = saved?.scope || 0;
  startScope(initial, views[initial]);
  // 只跟随正在阅读的图面；不能在浏览其他章节时因切屏又被带回地图。
  const spread = matchMedia("(horizontal-viewport-segments:2)");
  const layoutId = () => innerWidth + "/" + spread.matches + "/" + tabletop.matches;
  let layout = layoutId(), anchor = null, adjusting = 0;
  // 仅跟随切屏前仍可见的键盘焦点。手动离开后以用户当前阅读位置为准。
  let focused;
  index.addEventListener("focusin", trackReading);
  function trackReading() {
    if (adjusting || layout !== layoutId()) return;
    const rect = box.getBoundingClientRect(), top = safeTop();
    focused = index.contains(document.activeElement) && document.activeElement.matches(":focus-visible") ? document.activeElement : null;
    if (focused) {
      const row = focused.getBoundingClientRect();
      if (row.bottom <= top || row.top >= innerHeight) focused = null;
    }
    const middle = rect.top + rect.height / 2;
    anchor = middle >= top && middle < innerHeight && readingMap() && !readingMap.pending?.()
      ? (middle - top) / Math.max(1, innerHeight - top) : null;
    // 只看概览、不点城市也会产生地图锚点。首次真正读到时记录该条目。
    if (anchor !== null && mapHash() && !history.state?.[mapKey]) remember();
  }
  let manual = false;
  function stopAligning(event) {
    if (event && event.type !== "keydown") focused = null;
    if (manual) { history.scrollRestoration = "auto"; manual = false; }
    cancelAnimationFrame(adjusting);
    adjusting = 0;
  }
  function reflow() {
    if (layout === layoutId()) return;
    layout = layoutId();
    stopAligning();
    const row = focused === document.activeElement && focused;
    if (!row && anchor === null) return;
    const until = performance.now() + 360;
    function align() {
      const rect = box.getBoundingClientRect(), top = safeTop();
      const room = safeBottom() - top - rect.height;
      const ideal = (innerHeight - top) * anchor - rect.height / 2;
      const y = top + (tabletop.matches ? room : room < 0 ? room / 2 : clamp(ideal, 0, room));
      if (row) {
        if (row !== document.activeElement) return stopAligning();
        const r = row.getBoundingClientRect();
        scrollMap(Math.min(r.top - top, Math.max(0, r.bottom - innerHeight + 8)));
      } else scrollMap(room < 0 ? keepPin(rect.top - y, top, safeBottom()) : rect.top - y);
      if (performance.now() < until) adjusting = requestAnimationFrame(align);
      else { adjusting = 0; trackReading(); }
    }
    adjusting = requestAnimationFrame(align);
  }
  window.addEventListener("resize", reflow);
  for (const query of [spread, tabletop]) query.addEventListener?.("change", reflow);
  for (const event of ["scroll", "pageshow"]) window.addEventListener(event, trackReading, { passive: true });
  for (const event of ["wheel", "pointerdown", "touchstart", "keydown", "pagehide"]) {
    window.addEventListener(event, stopAligning, { capture: true, passive: true });
  }
  trackReading();
  document.addEventListener("click", (e) => {
    const a = e.target.closest?.("a[href]");
    if (a && !e.defaultPrevented && a.origin === location.origin) {
      if (a.pathname !== location.pathname) remember();
      // 同页章节会先跳转再发 scroll；切屏时不能拿上帧的地图位置抢回视口。
      else anchor = null;
    }
  });
  let saveTimer;
  function scheduleSave() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(remember, 160);
  }
  root.addEventListener("click", scheduleSave);
  // WebKit 后退时 pagehide 已可能指向下一条历史。离页只更新本标签的临时记录。
  window.addEventListener("pagehide", () => {
    clearTimeout(saveTimer);
    try {
      const last = history.state?.[mapKey];
      if (last) sessionStorage.setItem(mapKey + "Y", JSON.stringify([last.at,scrollY,readingMap()]));
    } catch {}
    remember(false);
  });
  // WebKit 会在 pageshow 后把刚刚回到顶部的页面恢复到旧的地图位置。
  // 仅同一条目在顶部刷新时，提前关闭原生恢复；两帧后或主动操作时立即交还。
  if (saved && nav === "reload") {
    try {
      const [time,y,reading] = JSON.parse(sessionStorage.getItem(mapKey + "Y"));
      if (time === saved.at && !reading && (!location.hash || mapHash())) {
        const stale = mapHash();
        if (stale) history.replaceState(history.state,"",location.href.split("#")[0]);
        if (y === 0 && history.scrollRestoration === "auto") {
          history.scrollRestoration = "manual";
          manual = true;
        }
        window.addEventListener("pageshow", () => {
          adjusting = requestAnimationFrame(() => {
            adjusting = requestAnimationFrame(() => {
              stopAligning();
              if (stale || readingMap()) window.scrollTo({top:y,behavior:"instant"});
            });
          });
        }, {once:true});
      }
    } catch {}
  } else if (saved?.reading) window.addEventListener("pageshow", (event) => {
    if (!event.persisted) requestAnimationFrame(() => {
      if (!readingMap()) root.scrollIntoView({ block: "start", behavior: "instant" });
    });
  }, { once: true });
  if (!nearMap) {
    const wake = () => {
      if (nearMap) return;
      nearMap = true;
      observer.disconnect();
      overviewLayout();
      if (geoState !== "all") details();
    };
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) wake();
      },
      { rootMargin: "480px 0px" },
    );
    observer.observe(root);
    root.addEventListener("focusin", wake, { once: true });
    root.addEventListener("pointerdown", wake, { once: true });
  }
  if ("ResizeObserver" in window) {
    // 来源栏换行时会改变地图高度。等本轮测量完成再排版，避免在回调中反复更改被观察区域。
    let fitFrame = 0;
    const resize = new ResizeObserver(() => {
      if (fitFrame) return;
      fitFrame = requestAnimationFrame(() => {
        fitFrame = 0;
        fitControls();
      });
    });
    for (const el of [box, canvas, source, zoomControl, resetControl]) resize.observe(el);
  }
  // 横竖屏、窄窗切换时在首帧同步标签，容器内部变化仍由观察器兜底。
  window.addEventListener("resize", fitControls);
  small.addEventListener?.("change", fitControls);
  document.fonts?.ready.then(fitControls);
})();
