(() => {
  "use strict";
  const root = document.getElementById("store-network"),
    all = (s) => Array.from(root.querySelectorAll(s)),
    get = (s) => root.querySelector(s);
  if (!root) return;
  const { language, version, t, lists } = JSON.parse(get(".locator-data").textContent);
  const file = (name) => "/assets/store-map/" + name + "?v=" + version;
  const count = (key, n) => t[key].replace("{n}", n);
  const stores = (n) => (n === 1 ? t.single : n === 2 ? t.pair : count("stores", n));
  const content = (tag, classes, text) => {
    const el = document.createElement(tag);
    el.className = classes;
    if (text) el.textContent = text;
    return el;
  };
  const button = (cls, description) => {
    const el = content("button", cls);
    el.type = "button";
    // 可见文字即按钮名称，完整的行政区路径作为补充说明。
    if (description) el.setAttribute("aria-description", description);
    return el;
  };
  const box = get(".locator-viewport"),
    route = get(".locator-route span"),
    index = get(".locator-rows"),
    layer = get(".locator-pins"),
    loader = get(".locator-loading");
  const cluster = button("locator-cluster", t.zoomIn);
  cluster.hidden = true;
  cluster.onclick = () => {
    const moveFocus = cluster.matches(":focus-visible");
    reset();
    if (moveFocus) (pins[selected]?.tag || pins[0]?.tag)?.focus({ preventScroll: true });
  };
  const reduced = matchMedia("(prefers-reduced-motion:reduce)");
  const labels = (r) => r.path;
  const place = (r) => t[r.id];
  const path = (r) => labels(r).join(" · ");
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
  const flags = new Set(["ao", "ng", "ge"]);
  function addFlag(node, name) {
    if (!flags.has(name)) return;
    const flag = content("img", "loc-flag");
    flag.alt = "";
    flag.setAttribute("aria-hidden", "true");
    flag.width = 24;
    flag.height = 18;
    flag.loading = "lazy";
    flag.decoding = "async";
    flag.fetchPriority = "low";
    flag.src = file(name + ".svg");
    node.prepend(flag);
  }
  const screens = all("[data-view]"),
    activeGroup = (row) => row.group;
  const describe = (parts, summary = t.cityOnly) => {
    route.replaceChildren();
    for (const t of parts) {
      if (route.firstChild) route.append(content("i", "", language === "ar" ? "‹" : "›"));
      route.append(document.createTextNode(t));
    }
    get(".locator-route small").textContent = summary;
  };

  function groupsFor(data) {
    const groups = new Map();
    for (const [j, r] of data.entries()) {
      const name = activeGroup(r);
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push(j);
    }
    return groups;
  }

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
    if (selected >= 0) describe(labels(rows[selected]));
    else if (expanded)
      describe(
        scope ? [t.china, t[expanded]] : [t[expanded]],
        stores(groups.get(expanded).length) + " · " + t.cityOnly,
      );
    else describe(scope ? [t.china] : [t.overall, t.world], stores(rows.length) + " · " + t.cityOnly);
    paint();
  }
  // 只记公开地图的稳定 ID 和视角；客户资料与询价目的地不参与地图恢复。
  const mapKey = "jabbarStoreMapV1", views = [];
  let camera, pendingZoom = 0, zoomGoal;
  window.jabbarMapReading = () => {
    const { top, bottom } = root.getBoundingClientRect();
    const line = (innerHeight + (document.querySelector(".site-nav")?.getBoundingClientRect().bottom || 0)) / 2;
    return top <= line && bottom >= line;
  };
  function snapshot() {
    const view = { id: rows[selected]?.id, group: expanded, mode: geoState };
    if (geoState === "moving") {
      const { center, zoom } = map ? { center: map.getCenter().toArray(), zoom: map.getZoom() } : viewParams();
      view.camera = [center[0], center[1], zoom];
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
    const reading = window.jabbarMapReading();
    if (!reading && (!updateEntry || !views.length && geoState === "all")) return;
    snapshot();
    const state = { scope, views, at: Date.now(), reading };
    if (updateEntry) {
      try { history.replaceState({ ...history.state, [mapKey]: state }, ""); } catch {}
      try { entry(state); } catch {}
    }
    try { if (state.reading) sessionStorage.setItem(mapKey, JSON.stringify(state)); } catch {}
  }
  function previous() {
    try {
      const nav = performance.getEntriesByType("navigation")[0]?.type;
      const handoff = location.hash === "#" + root.id && document.referrer && new URL(document.referrer).origin === location.origin;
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
    groups = groupsFor(rows);
    selected = Math.max(
      0,
      rows.findIndex((r) => r.id === (scope ? "yiwu" : "luanda")),
    );
    expanded = activeGroup(rows[selected]);
    geoState = "all";
    if (view && ["all", "city", "group", "moving"].includes(view.mode)) {
      const id = rows.findIndex((r) => r.id === view.id);
      if ((!view.id || id >= 0) && (!view.group || groups.has(view.group))) {
        selected = id;
        expanded = id >= 0 ? activeGroup(rows[id]) : view.group || "";
        if (view.mode === "city" && id >= 0 || view.mode === "group" && expanded) geoState = view.mode;
        const c = view.camera;
        if (view.mode === "moving" && Array.isArray(c) && c.length === 3 && c.every(Number.isFinite) &&
            Math.abs(c[0]) <= 180 && Math.abs(c[1]) <= 86 && c[2] >= -1.5 && c[2] <= 13) {
          geoState = "moving";
          camera = { center: c.slice(0, 2), zoom: c[2] };
        }
      }
    }
    root.dataset.scope = scope ? "cn" : "world";
    screens.forEach((a, i) => a.setAttribute("aria-pressed", i === scope));
    get(".locator-groups").replaceChildren(
      content("strong", "", scope ? t.groupRegion : t.groupCountry),
      content("span", "", count(scope ? "regions" : "countries", groups.size) + " · " + stores(rows.length)),
    );
    index.replaceChildren();
    for (const [name, ids] of groups) {
      const section = content("div", "locator-group"),
        head = button("locator-head", t[name] + " · " + stores(ids.length)),
        children = content("div", "locator-children");
      children.id = "locations-" + scope + "-" + ids[0];
      head.dataset.group = name;
      head.setAttribute("aria-controls", children.id);
      children.setAttribute("role", "group");
      children.setAttribute("aria-label", t[name]);
      head.append(
        document.createTextNode(t[name]),
        content("small", "", ids.length > 1 ? stores(ids.length) : place(rows[ids[0]])),
        content("i", ""),
      );
      if (!scope) addFlag(head, name);
      head.onclick = () => {
        const opened = expanded === name;
        if (opened) {
          reset();
          return;
        }
        expanded = name;
        selected = -1;
        pendingZoom = 0;
        camera = null;
        geoState = "group";
        drawState();
        details();
      };
      for (const j of ids) {
        const row = rows[j],
          leaf = button("locator-leaf", path(row));
        leaf.dataset.leaf = j;
        leaf.dataset.store = row.id;
        const words = content("div", ""),
          sub = row.sub;
        if (sub) words.append(content("span", "", sub));
        words.append(content("b", "", [place(row), row.branch].filter(Boolean).join(" · ")));
        leaf.append(words);
        if (row.name !== place(row)) {
          const roman = content("em", "", row.name);
          roman.dir = "ltr";
          leaf.append(roman);
        }
        leaf.onclick = () => {
          choose(j);
          reveal(leaf);
        };
        children.append(leaf);
      }
      section.append(head, children);
      index.append(section);
    }
    cluster.hidden = true;
    if (scope) {
      cluster.setAttribute("aria-description", t.zoomIn + " · " + t.china);
      cluster.replaceChildren(content("span", "", stores(rows.length)), content("i", "", "+"));
    }
    layer.replaceChildren(cluster);
    pins = rows.map((row, j) => {
      const el = content("div", "locator-pin"),
        dot = content("span", "locator-spot"),
        tag = button("locator-tag", path(row)),
        line = content("span", "locator-ray");
      dot.setAttribute("aria-hidden", "true");
      el.dataset.store = row.id;
      tag.title = t.detail;
      tag.append(content("small", "", t[row.group]), content("span", "", place(row)));
      if (!scope) addFlag(tag.firstElementChild, row.group);
      dot.onclick = tag.onclick = () => choose(j);
      el.append(line, dot, tag);
      layer.append(el);
      return { el, dot, tag, line, row, j };
    });
    // 先收起非活动目录，再测量地图；切换前后最终高度相同不会触发 ResizeObserver。
    drawState();
    fitControls();
    if (nearMap && geoState !== "all") details();
  }
  const tabletop = matchMedia("(vertical-viewport-segments:2)");
  function reveal(action) {
    const top = box.getBoundingClientRect().top;
    const edge = document.querySelector(".site-nav")?.getBoundingClientRect().bottom;
    const safe = Math.min(innerHeight * 0.35, Math.max(12, edge || 0)) + 8;
    if (action.matches(":focus-visible")) return;
    if (tabletop.matches) {
      const high = window.viewport?.segments?.[0]?.bottom || innerHeight / 2;
      const target = Math.max(safe, high - box.offsetHeight - 8);
      if (Math.abs(top - target) > 2) window.scrollBy({ top: top - target, behavior: "instant" });
    } else if (top < safe - 12 && getComputedStyle(box.parentElement).display !== "grid") {
      window.scrollBy({ top: top - safe, behavior: reduced.matches ? "instant" : "smooth" });
    }
  }
  function choose(j) {
    pendingZoom = 0;
    camera = null;
    selected = j;
    expanded = activeGroup(rows[j]);
    geoState = "city";
    drawState();
    details();
  }

  function reset() {
    closeDetail();
    pendingZoom = 0;
    camera = null;
    selected = -1;
    expanded = "";
    geoState = "all";
    drawState();
  }
  const source = get(".locator-source"),
    zoomControl = get(".locator-zoom"),
    resetControl = get(".locator-reset");
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const north = (lat) => 0.5 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI);
  const latitude = (y) => (Math.atan(Math.sinh((0.5 - y) * 2 * Math.PI)) * 180) / Math.PI;
  const pixel = (v) => v + "px";
  const small = matchMedia("(max-width:640px)");
  let nearMap = !("IntersectionObserver" in window) || location.hash === "#store-network";
  let projection,
    step = 0,
    pan = [0, 0];

  // 概览与交互图使用相同的 Web Mercator 投影。图片可以按视口裁剪，坐标不随标签移动。
  function overviewLayout() {
    const W = box.clientWidth,
      H = canvas.clientHeight;
    if (!W || !H) return;
    const id = (scope ? "cn" : "world") + (small.matches ? "-s" : "") + "-" + language;
    let img = overview.firstElementChild;
    if (!img || img.dataset.view !== id) {
      img = content("img", "");
      img.alt = "";
      img.decoding = "async";
      img.loading = "lazy";
      img.fetchPriority = "low";
      img.dataset.view = id;
      overview.replaceChildren(img);
    }
    if (nearMap && !img.hasAttribute("src")) img.src = file("overviews/" + id + ".webp");
    let size,
      width,
      height,
      x = 0,
      y = north(18);
    if (scope) {
      const [w, h, z] = small.matches ? [660, 650, 4.25] : [1112, 1060, 5];
      const native = 512 * 2 ** z;
      size = Math.max(
        (native * W) / w,
        (native * H) / h,
        Math.min((W * 0.65 * 360) / 7.46, (H * 0.7 * 360) / 7.25),
      );
      width = (w * size) / native;
      height = (h * size) / native;
      x = 117.37;
      y = north(30.26);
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
      const bounds = points.reduce((a, b) => a.extend(b), new window.maplibregl.LngLatBounds());
      return map.cameraForBounds(bounds, {
        padding: { top: 64, left: Math.min(95, W * 0.24), bottom: 72, right: Math.min(105, W * 0.24) },
        maxZoom: 7.25,
      });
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
    if (next) map.jumpTo({ ...next, bearing: 0, pitch: 0 });
    paint();
  }

  function paint() {
    if (!projection || !pins.length) return;
    if (projection.W !== box.clientWidth || projection.H !== canvas.clientHeight) overviewLayout();
    const W = box.clientWidth,
      H = box.clientHeight,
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
    cluster.hidden = !grouped;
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
    for (const { x, y } of hits) mask.push([x - 12, y - 12, x + 12, y + 12]);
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
        const a = [cx - w - 4, cy - h - 4, cx + w + 4, cy + h + 4],
          collision = mask.reduce((sum, b) => sum + overlap(a, b), 0);
        const penalty = collision * 50 + i * 5 + Math.hypot(cx - x, cy - y) * 0.05;
        if (!best || best.penalty > penalty) best = { cx, cy, a, penalty, collision };
      }
      if (best.collision > 0) {
        // 优先让标签避开其他标签、点位、控件和地图署名。
        const xs = new Set([x, best.cx, w + 6, W - w - 6]),
          ys = new Set([y, best.cy, h + 6, H - floor - 4 - h]);
        for (const [left, top, right, bottom] of mask) {
          xs.add(left - w - 5);
          xs.add(right + w + 5);
          ys.add(top - h - 5);
          ys.add(bottom + h + 5);
        }
        let score = Infinity;
        for (const cx of xs)
          for (const cy of ys) {
            if (cx < w + 6 || cx > W - w - 6 || cy < h + 6 || cy > H - floor - 4 - h) continue;
            const a = [cx - w - 4, cy - h - 4, cx + w + 4, cy + h + 4];
            const pen = Math.hypot(cx - x, cy - y) + ((cx - x) * dx < 0 ? 20 : 0) + ((cy - y) * dy < 0 ? 20 : 0);
            if (pen >= score || mask.some((b) => overlap(a, b) > 0)) continue;
            best = { cx, cy, a };
            score = pen;
          }
      }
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
  let engine,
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
        .then(([, style]) => style.prepareMap(window.maplibregl, language, t, file))
        .catch((error) => {
          engine = null;
          throw error;
        });
    }
    return engine;
  }
  function closeDetail() {
    ++request;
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
    overview.hidden = false;
    pan = [0, 0];
    step = 0;
  }
  function fail(ticket) {
    if (ticket !== request) return;
    const pending = step,
      offset = pan;
    closeDetail();
    step = pending;
    pan = offset;
    const retry = button("");
    retry.textContent = t.retry;
    retry.onclick = () => {
      if (retry.matches(":focus-visible")) resetControl.focus({ preventScroll: true });
      details();
    };
    loader.replaceChildren(document.createTextNode(t.offline), retry);
    loader.hidden = false;
    paint();
  }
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
    loader.textContent = t.loading;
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
        overview.hidden = true;
        paint();
      }, () => fail(ticket));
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
      const level = map.isZooming() && zoomGoal != null ? zoomGoal : map.getZoom();
      zoomGoal = clamp(level + delta, -1.5, 13);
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
  const header = document.querySelector("header.site-nav");
  const spread = matchMedia("(horizontal-viewport-segments:2)");
  const layoutId = () => innerWidth + "/" + spread.matches + "/" + tabletop.matches;
  let layout = layoutId(), anchor = null, adjusting = 0;
  const safeTop = () => Math.max(0, header?.getBoundingClientRect().bottom || 0) + 8;
  function trackReading() {
    if (adjusting || layout !== layoutId()) return;
    const rect = box.getBoundingClientRect(), top = safeTop();
    const middle = rect.top + rect.height / 2;
    anchor = middle >= top && middle < innerHeight && window.jabbarMapReading()
      ? (middle - top) / Math.max(1, innerHeight - top) : null;
    // 只看概览、不点城市也会产生地图锚点。首次真正读到时记录该条目。
    if (anchor !== null && location.hash === "#" + root.id && !history.state?.[mapKey]) remember();
  }
  function stopAligning() {
    cancelAnimationFrame(adjusting);
    adjusting = 0;
  }
  function reflow() {
    if (layout === layoutId()) return;
    layout = layoutId();
    stopAligning();
    if (anchor === null) return;
    const until = performance.now() + 360;
    function align() {
      const rect = box.getBoundingClientRect(), top = safeTop();
      const bottom = tabletop.matches ? (window.viewport?.segments?.[0]?.bottom || innerHeight / 2) - 8 : innerHeight - 8;
      const room = bottom - top - rect.height;
      const ideal = (innerHeight - top) * anchor - rect.height / 2;
      const y = top + (tabletop.matches ? room : room < 0 ? room / 2 : clamp(ideal, 0, room));
      const shift = rect.top - y;
      if (Math.abs(shift) > 1) window.scrollBy({ top: shift, behavior: "instant" });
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
    if (a && a.origin === location.origin && a.pathname !== location.pathname && !e.defaultPrevented) remember();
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
      if (last?.reading) sessionStorage.setItem(mapKey + "Y", JSON.stringify([last.at,scrollY,window.jabbarMapReading()]));
    } catch {}
    remember(false);
  });
  // WebKit 立即刷新时可能在 pageshow 之后恢复到上一次滚动前的位置。
  // 只在同一次地图选择、已离开地图却被恢复到地图时纠偏，不接管别处的历史记录。
  if (saved?.reading) window.addEventListener("pageshow", (event) => {
    if (event.persisted) return;
    if (performance.getEntriesByType("navigation")[0]?.type === "reload") {
      try {
        const [time,y,reading] = JSON.parse(sessionStorage.getItem(mapKey + "Y"));
        if (time === saved.at && !reading) adjusting = requestAnimationFrame(() => {
          adjusting = requestAnimationFrame(() => {
            adjusting = 0;
            // 带地图锚点时 WebKit 在 pageshow 之后才开始平滑滚动，不能等它抵达地图再取消。
            const stale = location.hash === "#" + root.id;
            if (stale || window.jabbarMapReading()) window.scrollTo({top:y,behavior:"instant"});
            // 保留其他历史字段和查询参数，不让换语和报价返回再沿用已离开的地图锚点。
            if (stale) try {history.replaceState(history.state,"",location.href.split("#")[0])} catch {}
          });
        });
      } catch {}
      return;
    }
    requestAnimationFrame(() => {
      if (!window.jabbarMapReading()) root.scrollIntoView({ block: "start", behavior: "instant" });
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
    for (const el of [box, source, zoomControl, resetControl]) resize.observe(el);
  } else window.addEventListener("resize", fitControls);
  small.addEventListener?.("change", fitControls);
  document.fonts?.ready.then(fitControls);
})();
