(function () {
  "use strict";

  var lang = (document.documentElement.lang || "en").slice(0, 2).toLowerCase();
  var labels = {
    zh: {
      scan: "手机扫码直聊", reply: "在线 · 24 小时内回复",
      cbmTitle: "集装箱装载示意", quoteWithResult: "用此结果获取报价",
      calculatorModes: "选择计算方式", quickMode: "快速计算", excelMode: "Excel 订单分析", calculatorOptional: "产品与补充信息（可选）",
      socialFilter: "按平台筛选账号",
      faqPrompt: "选择问题查看答案", faq: ["佣金", "起订量", "验货", "付款", "报价时效", "拼柜", "代发", "样品", "售后"]
    },
    en: {
      scan: "Scan to chat", reply: "Online · replies within 24h",
      cbmTitle: "Container loading illustration", quoteWithResult: "Get a quote with this result",
      calculatorModes: "Choose calculation mode", quickMode: "Quick calculation", excelMode: "Excel order analysis", calculatorOptional: "Product and extra details (optional)",
      socialFilter: "Filter accounts by platform",
      faqPrompt: "Choose a topic to view its answer", faq: ["Commission", "MOQ", "Inspection", "Payment", "Quote time", "Consolidation", "Dropshipping", "Samples", "After-sales"]
    },
    es: {
      scan: "Escanea para chatear", reply: "En línea · respuesta en 24 h",
      cbmTitle: "Ilustración de carga del contenedor", quoteWithResult: "Solicitar cotización con este resultado",
      calculatorModes: "Elegir modo de cálculo", quickMode: "Cálculo rápido", excelMode: "Análisis de Excel", calculatorOptional: "Producto y detalles extra (opcional)",
      socialFilter: "Filtrar cuentas por plataforma",
      faqPrompt: "Elige un tema para ver la respuesta", faq: ["Comisión", "Pedido mínimo", "Inspección", "Pago", "Plazo de cotización", "Consolidación", "Envío directo", "Muestras", "Posventa"]
    },
    ar: {
      scan: "امسح للدردشة", reply: "متصل · نرد خلال 24 ساعة",
      cbmTitle: "رسم توضيحي لتحميل الحاوية", quoteWithResult: "اطلب عرض سعر بهذه النتيجة",
      calculatorModes: "اختر طريقة الحساب", quickMode: "حساب سريع", excelMode: "تحليل طلبات Excel", calculatorOptional: "المنتج وتفاصيل إضافية (اختياري)",
      socialFilter: "تصفية الحسابات حسب المنصة",
      faqPrompt: "اختر سؤالاً لعرض الإجابة", faq: ["العمولة", "الحد الأدنى", "الفحص", "الدفع", "مدة عرض السعر", "الشحن المجمع", "الشحن المباشر", "العينات", "ما بعد البيع"]
    },
    fr: {
      scan: "Scannez pour discuter", reply: "En ligne · réponse sous 24 h",
      cbmTitle: "Illustration du chargement du conteneur", quoteWithResult: "Demander un devis avec ce résultat",
      calculatorModes: "Choisir le mode de calcul", quickMode: "Calcul rapide", excelMode: "Analyse Excel", calculatorOptional: "Produit et précisions (facultatif)",
      socialFilter: "Filtrer les comptes par plateforme",
      faqPrompt: "Choisissez un sujet pour voir la réponse", faq: ["Commission", "MOQ", "Inspection", "Paiement", "Délai de devis", "Groupage", "Livraison directe", "Échantillons", "SAV"]
    },
    pt: {
      scan: "Escaneie para conversar", reply: "Online · resposta em até 24 h",
      cbmTitle: "Ilustração do carregamento do contêiner", quoteWithResult: "Pedir cotação com este resultado",
      calculatorModes: "Escolher modo de cálculo", quickMode: "Cálculo rápido", excelMode: "Análise de Excel", calculatorOptional: "Produto e detalhes extras (opcional)",
      socialFilter: "Filtrar contas por plataforma",
      faqPrompt: "Escolha um tema para ver a resposta", faq: ["Comissão", "Pedido mínimo", "Inspeção", "Pagamento", "Prazo da cotação", "Consolidação", "Dropshipping", "Amostras", "Pós-venda"]
    },
    ru: {
      scan: "Сканируйте для чата", reply: "Онлайн · ответим в течение 24 ч",
      cbmTitle: "Схема загрузки контейнера", quoteWithResult: "Запросить расчёт с этим результатом",
      calculatorModes: "Выбор режима расчета", quickMode: "Быстрый расчет", excelMode: "Анализ Excel", calculatorOptional: "Товар и дополнительные данные (необязательно)",
      socialFilter: "Фильтр аккаунтов по платформе",
      faqPrompt: "Выберите тему, чтобы увидеть ответ", faq: ["Комиссия", "Мин. заказ", "Проверка", "Оплата", "Срок расчёта", "Сборный груз", "Дропшиппинг", "Образцы", "Рекламации"]
    },
    de: {
      scan: "Zum Chatten scannen", reply: "Online · Antwort innerhalb 24 Std.",
      cbmTitle: "Darstellung der Containerbeladung", quoteWithResult: "Mit diesem Ergebnis Angebot anfragen",
      calculatorModes: "Berechnungsart wählen", quickMode: "Schnellberechnung", excelMode: "Excel-Analyse", calculatorOptional: "Produkt und Zusatzangaben (optional)",
      socialFilter: "Konten nach Plattform filtern",
      faqPrompt: "Thema auswählen und Antwort anzeigen", faq: ["Provision", "Mindestmenge", "Prüfung", "Zahlung", "Angebotszeit", "Sammelversand", "Dropshipping", "Muster", "Reklamation"]
    },
    it: {
      scan: "Scansiona per chattare", reply: "Online · risposta entro 24 ore",
      cbmTitle: "Illustrazione del carico del container", quoteWithResult: "Richiedi un preventivo con questo risultato",
      calculatorModes: "Scegli modalità di calcolo", quickMode: "Calcolo rapido", excelMode: "Analisi Excel", calculatorOptional: "Prodotto e dettagli extra (facoltativi)",
      socialFilter: "Filtra account per piattaforma",
      faqPrompt: "Scegli un argomento per vedere la risposta", faq: ["Commissione", "Ordine minimo", "Ispezione", "Pagamento", "Tempi preventivo", "Consolidamento", "Dropshipping", "Campioni", "Post-vendita"]
    },
    tr: {
      scan: "Sohbet için tarayın", reply: "Çevrimiçi · 24 saat içinde yanıt",
      cbmTitle: "Konteyner yükleme görseli", quoteWithResult: "Bu sonuçla teklif iste",
      calculatorModes: "Hesaplama yöntemini seçin", quickMode: "Hızlı hesaplama", excelMode: "Excel analizi", calculatorOptional: "Ürün ve ek ayrıntılar (isteğe bağlı)",
      socialFilter: "Platforma göre hesapları filtrele",
      faqPrompt: "Yanıtı görmek için bir konu seçin", faq: ["Komisyon", "Minimum sipariş", "Denetim", "Ödeme", "Teklif süresi", "Konsolidasyon", "Stoksuz satış", "Numune", "Satış sonrası"]
    }
  };
  var copy = labels[lang] || labels.en;
  var ATTRIBUTION_KEY = "jabbarAttributionV1";
  var UTM_KEYS = {
    utm_source: "utm_source",
    utm_medium: "utm_medium",
    utm_campaign: "utm_campaign",
    utm_term: "utm_term",
    utm_content: "utm_content"
  };
  var reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  var reducedMotion = reducedMotionQuery.matches;
  var reducedMotionSubscribers = [];

  function onReducedMotionChange(callback) {
    reducedMotionSubscribers.push(callback);
  }

  function syncReducedMotion(event) {
    reducedMotion = Boolean(event.matches);
    reducedMotionSubscribers.slice().forEach(function (callback) { callback(reducedMotion); });
  }

  if (typeof reducedMotionQuery.addEventListener === "function") {
    reducedMotionQuery.addEventListener("change", syncReducedMotion);
  } else if (typeof reducedMotionQuery.addListener === "function") {
    reducedMotionQuery.addListener(syncReducedMotion);
  }

  function createElement(tag, className, text) {
    var element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== undefined) element.textContent = text;
    return element;
  }

  function normalizeAttributionValue(value, maximum) {
    if (typeof value !== "string") return "";
    return value
      .replace(/[\u0000-\u001f\u007f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, maximum);
  }

  function safeLandingPath(value) {
    var path = normalizeAttributionValue(value, 160);
    path = path.replace(/\/index\.html$/, "/");
    if (/^\/(?:(?:en|es|ar|fr|pt|ru|de|it|tr)\/)?(?:inquiry\/|calculator\/)?$/.test(path)) return path;
    if (["/privacy-policy.html", "/website-privacy-policy.html", "/support.html", "/404.html"].indexOf(path) !== -1) return path;
    return "/other";
  }

  function sanitizeAttribution(record) {
    record = record && typeof record === "object" ? record : {};
    var sanitized = {
      landing_path: safeLandingPath(record.landing_path || window.location.pathname),
      referrer_host: normalizeAttributionValue(record.referrer_host || "", 253).toLowerCase(),
      utm_source: "",
      utm_medium: "",
      utm_campaign: "",
      utm_term: "",
      utm_content: ""
    };
    Object.keys(UTM_KEYS).forEach(function (key) {
      sanitized[key] = normalizeAttributionValue(record[key] || "", 100);
    });
    return sanitized;
  }

  function externalReferrerHost() {
    if (!document.referrer) return "";
    try {
      var referrerHost = new URL(document.referrer).hostname.toLowerCase();
      var currentHost = window.location.hostname.toLowerCase();
      if (!referrerHost || referrerHost === currentHost) return "";
      if (/(^|\.)jabbarsourcing\.com$/.test(referrerHost) && /(^|\.)jabbarsourcing\.com$/.test(currentHost)) return "";
      return normalizeAttributionValue(referrerHost, 253);
    } catch (error) {
      return "";
    }
  }

  function captureAttribution() {
    try {
      var stored = window.sessionStorage.getItem(ATTRIBUTION_KEY);
      if (stored) {
        var existing = sanitizeAttribution(JSON.parse(stored));
        window.sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(existing));
        return existing;
      }
    } catch (error) {}

    var attribution = {
      landing_path: safeLandingPath(window.location.pathname),
      referrer_host: externalReferrerHost(),
      utm_source: "",
      utm_medium: "",
      utm_campaign: "",
      utm_term: "",
      utm_content: ""
    };
    try {
      var query = new URLSearchParams(window.location.search);
      Object.keys(UTM_KEYS).forEach(function (key) {
        attribution[key] = normalizeAttributionValue(query.get(UTM_KEYS[key]) || "", 100);
      });
      window.sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(attribution));
    } catch (error) {}
    return attribution;
  }

  function withAttribution(params, attribution) {
    var output = Object.assign({}, params);
    var sanitized = sanitizeAttribution(attribution);
    Object.keys(sanitized).forEach(function (key) {
      output[key] = sanitized[key];
    });
    return output;
  }

  var pageAttribution = captureAttribution();
  window.jabbarCaptureAttribution = captureAttribution;

  function socialPlatformKey(group) {
    if (!group) return "unknown";
    if (group.dataset.socialPlatform) return group.dataset.socialPlatform;
    var match = String(group.className || "").match(/social-platform-group-([a-z0-9-]+)/i);
    return match ? match[1].toLowerCase() : "unknown";
  }

  function initAnalyticsEvents() {
    if (typeof window.jabbarTrack !== "function") {
      window.jabbarTrack = function (eventName, params) {
        if (typeof window.gtag !== "function") return;
        window.gtag("event", eventName, params || {});
      };
    }

    var calculatorPage = document.querySelector("main.calculator-page");
    var inquiryForm = document.querySelector(".js-inquiry-form");
    var social = document.querySelector(".social-platform-groups");

    if (social) {
      social.addEventListener("click", function (event) {
        var card = event.target.closest("a.team-card[href]");
        if (!card || !social.contains(card)) return;
        var group = card.closest(".social-platform-group");
        var grid = card.parentElement;
        var cards = grid ? Array.prototype.filter.call(grid.children, function (child) {
          return child.classList.contains("team-card");
        }) : [];
        var handleNode = card.querySelector(".team-handle");
        var handle = handleNode ? handleNode.textContent.trim() : "";
        window.jabbarTrack("social_profile_click", withAttribution({
          locale: lang,
          source_path: safeLandingPath(window.location.pathname),
          platform: socialPlatformKey(group),
          handle: handle.slice(0, 100),
          position: Math.max(1, cards.indexOf(card) + 1)
        }, pageAttribution));
      });

      if ("IntersectionObserver" in window) {
        var socialObserver = new IntersectionObserver(function (entries) {
          if (!entries.some(function (entry) { return entry.isIntersecting; })) return;
          window.jabbarTrack("social_accounts_view", withAttribution({
            locale: lang,
            source_path: safeLandingPath(window.location.pathname)
          }, pageAttribution));
          socialObserver.disconnect();
        }, { threshold: 0.24 });
        socialObserver.observe(social);
      }
    }

    if (!inquiryForm) {
      document.addEventListener("click", function (event) {
        var quoteLink = event.target.closest("a[href]");
        if (!quoteLink || quoteLink.classList.contains("calculator-inquiry-cta")) return;
        var destination;
        try { destination = new URL(quoteLink.href, window.location.href); } catch (error) { return; }
        if (destination.origin !== window.location.origin || !/\/inquiry\/$/.test(destination.pathname)) return;
        var placement = quoteLink.classList.contains("site-nav-quote")
          ? "navigation"
          : quoteLink.classList.contains("inquiry-entry-card-cta") ? "hero" : "other";
        window.jabbarTrack("quote_click", withAttribution({
          locale: lang,
          source_path: safeLandingPath(window.location.pathname),
          placement: placement
        }, pageAttribution));
      }, true);
    }

    if (!calculatorPage) return;
    document.addEventListener("click", function (event) {
      var whatsappLink = event.target.closest('a[href*="wa.me"], a[data-app-link^="whatsapp:"], .contact-whatsapp');
      if (!whatsappLink) return;
      window.jabbarTrack("contact_whatsapp", {
        page_type: "calculator"
      });
    }, true);
  }

  function initCalculatorModes() {
    var panel = document.querySelector(".calculator-panel");
    var analyzer = panel && panel.querySelector("[data-order-analyzer]");
    var manualLabel = panel && panel.querySelector(".calculator-manual-label");
    var form = panel && panel.querySelector("#cbm-calculator");
    var results = document.querySelector(".calculator-results");
    if (!panel || !analyzer || !manualLabel || !form || !results || panel.querySelector(".calculator-mode-tabs")) return;

    var fieldGrid = form.querySelector(".calculator-form-grid");
    var optionalFields = ["product", "weight", "note"].map(function (name) {
      var control = form.elements.namedItem(name);
      var field = control && control.closest(".calculator-field");
      if (field) field.classList.add("calculator-field-" + name);
      return field;
    }).filter(Boolean);
    ["length", "width", "height", "unit", "qty"].forEach(function (name) {
      var control = form.elements.namedItem(name);
      var field = control && control.closest(".calculator-field");
      if (!field || !fieldGrid) return;
      field.classList.add("calculator-field-" + name);
      fieldGrid.appendChild(field);
    });
    if (fieldGrid && optionalFields.length) {
      var optionalDetails = createElement("details", "calculator-optional-details");
      var optionalSummary = createElement("summary", "calculator-optional-summary", copy.calculatorOptional);
      var optionalFieldGroup = createElement("div", "calculator-optional-fields");
      optionalDetails.appendChild(optionalSummary);
      optionalDetails.appendChild(optionalFieldGroup);
      optionalFields.forEach(function (field) { optionalFieldGroup.appendChild(field); });
      fieldGrid.insertAdjacentElement("afterend", optionalDetails);
      optionalDetails.open = optionalFields.some(function (field) {
        var control = field.querySelector("input, textarea, select");
        return control && String(control.value || "").trim().length > 0;
      });
    }

    var tabs = createElement("div", "calculator-mode-tabs");
    tabs.setAttribute("role", "tablist");
    tabs.setAttribute("aria-orientation", "horizontal");
    tabs.setAttribute("aria-label", copy.calculatorModes);

    var quickButton = createElement("button", "calculator-mode-tab is-active", copy.quickMode);
    quickButton.type = "button";
    quickButton.id = "calculator-mode-quick-tab";
    quickButton.setAttribute("role", "tab");
    quickButton.setAttribute("aria-selected", "true");
    quickButton.setAttribute("aria-controls", "calculator-mode-quick");
    quickButton.dataset.calculatorMode = "quick";
    if (lang === "de") {
      quickButton.setAttribute("aria-label", "Manuell · " + copy.quickMode);
      quickButton.textContent = "Manuell";
    }

    var excelButton = createElement("button", "calculator-mode-tab", copy.excelMode);
    excelButton.type = "button";
    excelButton.id = "calculator-mode-excel-tab";
    excelButton.setAttribute("role", "tab");
    excelButton.setAttribute("aria-selected", "false");
    excelButton.setAttribute("aria-controls", "calculator-mode-excel");
    excelButton.setAttribute("tabindex", "-1");
    excelButton.dataset.calculatorMode = "excel";

    tabs.appendChild(quickButton);
    tabs.appendChild(excelButton);

    var quickPanel = createElement("section", "calculator-mode-panel calculator-mode-panel-quick");
    quickPanel.id = "calculator-mode-quick";
    quickPanel.setAttribute("role", "tabpanel");
    quickPanel.setAttribute("aria-labelledby", quickButton.id);
    quickPanel.appendChild(manualLabel);
    quickPanel.appendChild(form);

    var excelPanel = createElement("section", "calculator-mode-panel calculator-mode-panel-excel");
    excelPanel.id = "calculator-mode-excel";
    excelPanel.setAttribute("role", "tabpanel");
    excelPanel.setAttribute("aria-labelledby", excelButton.id);
    excelPanel.hidden = true;
    excelPanel.appendChild(analyzer);

    panel.prepend(excelPanel);
    panel.prepend(quickPanel);
    panel.prepend(tabs);

    var buttons = [quickButton, excelButton];
    function activate(mode, shouldFocus, shouldTrack) {
      var excelActive = mode === "excel";
      quickPanel.hidden = excelActive;
      excelPanel.hidden = !excelActive;
      results.hidden = excelActive;
      panel.classList.toggle("is-excel-mode", excelActive);
      buttons.forEach(function (button) {
        var selected = button.dataset.calculatorMode === mode;
        button.classList.toggle("is-active", selected);
        button.setAttribute("aria-selected", String(selected));
        button.setAttribute("tabindex", selected ? "0" : "-1");
        if (selected && shouldFocus) button.focus();
      });
      if (shouldTrack) {
        window.jabbarTrack("calculator_mode_change", withAttribution({
          locale: lang,
          source_path: safeLandingPath(window.location.pathname),
          mode: mode
        }, pageAttribution));
      }
    }

    buttons.forEach(function (button, index) {
      button.addEventListener("click", function () {
        activate(button.dataset.calculatorMode, false, true);
      });
      button.addEventListener("keydown", function (event) {
        if (["ArrowLeft", "ArrowRight", "Home", "End"].indexOf(event.key) === -1) return;
        event.preventDefault();
        var forwardKey = document.documentElement.dir === "rtl" ? "ArrowLeft" : "ArrowRight";
        var targetIndex = event.key === "Home" ? 0 : event.key === "End" ? buttons.length - 1
          : event.key === forwardKey ? (index + 1) % buttons.length : (index - 1 + buttons.length) % buttons.length;
        activate(buttons[targetIndex].dataset.calculatorMode, true, true);
      });
    });

    form.restoreExcel = function () { activate("excel", false, false); };
    activate("quick", false, false);
  }

  function initCalculatorInquiryBridge() {
    var form = document.getElementById("cbm-calculator");
    var results = document.querySelector(".calculator-results");
    if (!form || !results || results.querySelector(".calculator-inquiry-cta")) return;

    var inquiryPath = lang === "zh" ? "/inquiry/" : "/" + lang + "/inquiry/";
    var quoteLink = createElement("a", "calculator-inquiry-cta", copy.quoteWithResult);
    quoteLink.href = inquiryPath;
    quoteLink.hidden = true;
    results.appendChild(quoteLink);

    var lastResult = null;

    function hasCurrentResult() {
      return lastResult && !results.hidden && results.dataset.resultState === "ready";
    }

    window.addEventListener("jabbar:calc-result", function (event) {
      if (!event.detail || !event.detail.message) return;
      lastResult = event.detail;
      quoteLink.hidden = false;
    });

    quoteLink.addEventListener("click", function (event) {
      if (!hasCurrentResult()) {
        event.preventDefault();
        return;
      }
      if (!window.jabbarQuoteHandoff?.(event)) return;
      if (!window.jabbarCalculatorTransfer?.save(event, "jabbarCalcResult", {
          savedAt: Date.now(),
          message: lastResult.message,
          report: lastResult.report,
          product: lastResult.product || "",
          quantity: lastResult.quantity || "",
          totalCbm: Number(lastResult.totalCbm) || 0,
          bufferedCbm: Number(lastResult.bufferedCbm) || 0,
          container: lastResult.container || ""
        })) {
        event.preventDefault();
        return;
      }
      window.jabbarTrack("calculator_inquiry", {
        page_type: "calculator",
        locale: document.documentElement.lang || lang
      });
    });

    form.addEventListener("submit", function () {
      if (!hasCurrentResult()) return;
      var submittedResult = lastResult;
      window.requestAnimationFrame(function () {
        window.jabbarTrack("calculator_result", {
          method: "manual",
          locale: document.documentElement.lang || lang,
          total_cbm: Number(Number(submittedResult.totalCbm || 0).toFixed(3))
        });
        if (!results.hidden && window.matchMedia("(max-width: 900px)").matches) {
          results.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
        }
      });
    });

    var copyButton = form.querySelector("[data-copy-result]");
    if (copyButton) {
      copyButton.addEventListener("click", function () {
        if (!hasCurrentResult()) return;
        window.requestAnimationFrame(function () {
          window.jabbarTrack("calculator_copy", {
            page_type: "calculator",
            locale: document.documentElement.lang || lang
          });
        });
      });
    }
  }

  function initTrustStamps() {
    var row = document.querySelector(".stamp-row");
    if (!row) return;
    var stamps = Array.prototype.slice.call(row.querySelectorAll(".stamp"));
    if (!stamps.length) return;

    if (reducedMotion || !("IntersectionObserver" in window)) {
      stamps.forEach(function (stamp) { stamp.classList.add("land"); });
      return;
    }

    stamps.forEach(function (stamp) { stamp.classList.add("pre"); });
    var observer = new IntersectionObserver(function (entries) {
      if (!entries.some(function (entry) { return entry.isIntersecting; })) return;
      stamps.forEach(function (stamp, index) {
        window.setTimeout(function () { stamp.classList.add("land"); }, index * 180);
      });
      observer.disconnect();
    }, { threshold: 0.4 });
    observer.observe(row);
  }
  function initScrollProgress() {
    var isHome = Boolean(document.querySelector("main > .team:not(.inquiry-page)"));
    var isCalculator = Boolean(document.querySelector("main.calculator-page"));
    var nav = document.querySelector(".site-nav");
    if ((!isHome && !isCalculator) || !nav || nav.querySelector(".site-scroll-progress")) return;

    var progress = createElement("div", "site-scroll-progress");
    progress.setAttribute("aria-hidden", "true");
    progress.appendChild(createElement("span", "site-scroll-progress-fill"));
    nav.appendChild(progress);
    var fill = progress.firstElementChild;
    var frame = 0;

    function update() {
      frame = 0;
      var maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      var value = maxScroll ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 1;
      fill.style.transform = "scaleX(" + value + ")";
    }
    function schedule() {
      if (frame) return;
      frame = window.requestAnimationFrame(update);
    }
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    schedule();
  }

  function initWhatsappQr() {
    if (!window.matchMedia("(hover: hover) and (pointer: fine) and (min-width: 1024px)").matches) return;
    var triggers = Array.prototype.slice.call(document.querySelectorAll('a[href*="wa.me/"], a[data-web-link*="wa.me/"]'));
    if (!triggers.length) return;

    var card = createElement("aside", "whatsapp-qr-card");
    card.id = "whatsapp-qr-preview";
    card.setAttribute("role", "tooltip");
    card.hidden = true;
    var image = document.createElement("img");
    image.src = "/assets/whatsapp-qr.svg?v=20260712a";
    image.alt = copy.scan;
    image.width = 96;
    image.height = 96;
    var text = createElement("div", "whatsapp-qr-copy");
    text.appendChild(createElement("strong", "", copy.scan));
    var status = createElement("span", "whatsapp-qr-status");
    status.appendChild(createElement("i", "", ""));
    status.appendChild(document.createTextNode(copy.reply));
    text.appendChild(status);
    card.appendChild(image);
    card.appendChild(text);
    document.body.appendChild(card);

    var openTimer = 0;
    var closeTimer = 0;
    var active = null;

    function clearTimers() {
      window.clearTimeout(openTimer);
      window.clearTimeout(closeTimer);
    }
    function positionCard(trigger) {
      var rect = trigger.getBoundingClientRect();
      var box = card.getBoundingClientRect();
      var nav = document.querySelector(".site-nav");
      var navBottom = nav ? nav.getBoundingClientRect().bottom : 68;
      var safeTop = Math.max(8, navBottom + 8);
      var top = rect.top - box.height - 12;
      if (top < safeTop) top = rect.bottom + 12;
      top = Math.max(safeTop, Math.min(window.innerHeight - box.height - 8, top));
      var left = Math.min(window.innerWidth - box.width - 8, Math.max(8, rect.left + rect.width / 2 - box.width / 2));
      card.style.top = top + "px";
      card.style.left = left + "px";
    }
    function show(trigger, delay) {
      clearTimers();
      active = trigger;
      openTimer = window.setTimeout(function () {
        card.hidden = false;
        positionCard(trigger);
        window.requestAnimationFrame(function () { card.classList.add("is-visible"); });
      }, delay);
    }
    function hide(delay) {
      window.clearTimeout(openTimer);
      closeTimer = window.setTimeout(function () {
        card.classList.remove("is-visible");
        card.hidden = true;
        active = null;
      }, delay);
    }

    triggers.forEach(function (trigger) {
      var describedBy = (trigger.getAttribute("aria-describedby") || "").split(/\s+/).filter(Boolean);
      if (describedBy.indexOf(card.id) === -1) describedBy.push(card.id);
      trigger.setAttribute("aria-describedby", describedBy.join(" "));
      trigger.addEventListener("mouseenter", function () { show(trigger, 400); });
      trigger.addEventListener("mouseleave", function () { hide(200); });
      trigger.addEventListener("focusin", function () { show(trigger, 0); });
      trigger.addEventListener("focusout", function () { hide(100); });
    });
    card.addEventListener("mouseenter", clearTimers);
    card.addEventListener("mouseleave", function () { hide(200); });
    document.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && !card.hidden) hide(0);
    });
    window.addEventListener("scroll", function () { if (active && !card.hidden) hide(0); }, { passive: true });
    window.addEventListener("resize", function () { if (active && !card.hidden) positionCard(active); }, { passive: true });
  }

  function prepareCounter(strong) {
    var original = strong.textContent.trim();
    // 成立年份只作读屏包装，不递增。
    var metricCard = strong.closest(".company-metric-card");
    var staticValue = Boolean(metricCard && metricCard.matches(":first-child"));
    var numberElement = strong.querySelector(".company-metric-number") || strong.querySelector("bdi");
    var token = "";
    var explicitTarget = numberElement ? numberElement.getAttribute("data-counter-value") || "" : "";

    if (numberElement) {
      token = numberElement.textContent.trim();
      if (!/^\d+$/.test(explicitTarget) && !/[0-9٠-٩۰-۹]/.test(token)) return null;
    } else {
      var walker = document.createTreeWalker(strong, NodeFilter.SHOW_TEXT);
      var node;
      var match;
      while ((node = walker.nextNode())) {
        match = node.nodeValue.match(/\d(?:[\d,.]*\d)?/);
        if (match) break;
      }
      if (!node || !match) return null;
      token = match[0];
      numberElement = createElement("span", "company-metric-number num-mono", token);
      var before = node.nodeValue.slice(0, match.index);
      var after = node.nodeValue.slice(match.index + token.length);
      var parent = node.parentNode;
      if (before) parent.insertBefore(document.createTextNode(before), node);
      parent.insertBefore(numberElement, node);
      if (after) parent.insertBefore(document.createTextNode(after), node);
      parent.removeChild(node);
    }

    var normalizedDigits = token.replace(/[٠-٩۰-۹]/g, function (digit) {
      var code = digit.charCodeAt(0);
      return String(code >= 0x0660 && code <= 0x0669 ? code - 0x0660 : code - 0x06f0);
    }).replace(/[^0-9]/g, "");
    var target = Number(explicitTarget || normalizedDigits);
    if (!target) return null;
    numberElement.classList.add("company-metric-number", "num-mono");
    strong.removeAttribute("aria-label");
    var visual = createElement("span", "company-metric-visual");
    visual.setAttribute("aria-hidden", "true");
    while (strong.firstChild) visual.appendChild(strong.firstChild);
    strong.appendChild(visual);
    strong.appendChild(createElement("span", "sr-only", original));
    if (!staticValue) numberElement.textContent = "0";
    return {
      element: numberElement,
      staticValue: staticValue,
      original: token,
      target: target,
      grouped: explicitTarget ? numberElement.getAttribute("data-counter-grouped") === "true" : /[,.٬\s\u00a0\u202f]/.test(token),
      locale: numberElement.getAttribute("data-counter-locale") || document.documentElement.lang || "en"
    };
  }

  function animateCounter(counter) {
    if (counter.staticValue) return;
    var start = performance.now();
    function step(now) {
      var elapsed = Math.min(1, (now - start) / 1200);
      var eased = 1 - Math.pow(1 - elapsed, 3);
      var value = Math.round(counter.target * eased);
      counter.element.textContent = value.toLocaleString(counter.locale, { useGrouping: counter.grouped });
      if (elapsed < 1) window.requestAnimationFrame(step);
      else counter.element.textContent = counter.original;
    }
    window.requestAnimationFrame(step);
  }

  function initGalleryMarquee() {
    var gallery = document.querySelector(".sourcing-gallery");
    if (!gallery) return;

    var desktopQuery = window.matchMedia("(min-width: 768px)");
    var tracks = Array.prototype.slice.call(gallery.querySelectorAll(".gallery-track"));
    var lastGalleryInputWasPointer = false;

    gallery.addEventListener("pointerdown", function () {
      lastGalleryInputWasPointer = true;
    }, { capture: true, passive: true });
    document.addEventListener("keydown", function () {
      lastGalleryInputWasPointer = false;
    }, true);

    tracks.forEach(function (track) {
      if (track.dataset.galleryLoopInitialized === "1") return;
      var originals = Array.prototype.filter.call(track.children, function (frame) {
        return frame.classList.contains("gallery-frame") && frame.dataset.galleryClone !== "true";
      });
      if (originals.length < 2) return;

      track.dataset.galleryLoopInitialized = "1";
      track.dataset.galleryOriginalCount = String(originals.length);
      function cloneGalleryFrame(frame, side) {
        var clone = frame.cloneNode(true);
        clone.dataset.galleryClone = "true";
        clone.dataset.galleryCloneSide = side;
        clone.setAttribute("aria-hidden", "true");
        clone.setAttribute("inert", "");
        Array.prototype.forEach.call(clone.querySelectorAll("img"), function (image) {
          image.alt = "";
          image.loading = "lazy";
          image.decoding = "async";
          image.setAttribute("fetchpriority", "low");
        });
        return clone;
      }

      var beforeClones = document.createDocumentFragment();
      var afterClones = document.createDocumentFragment();
      originals.forEach(function (frame) {
        beforeClones.appendChild(cloneGalleryFrame(frame, "before"));
        afterClones.appendChild(cloneGalleryFrame(frame, "after"));
      });
      track.insertBefore(beforeClones, originals[0]);
      track.appendChild(afterClones);

      var rail = track.closest(".gallery-rail");
      var resizeFrame = 0;
      var mobileFrame = 0;
      var mobileResumeTimer = 0;
      var mobileLastTimestamp = 0;
      var mobileLoopDistance = 0;
      var mobileAutoPosition = 0;
      var mobilePaused = false;
      var mobileInView = true;
      var mobilePointerActive = false;
      var mobileKeyboardActive = false;
      var mobileManualScrollCandidateAt = 0;
      var preservedMobilePhaseRatio = 0;

      function mobileLoopPhase(position, distance) {
        if (!distance) return 0;
        return ((position - distance) % distance + distance) % distance;
      }

      function clearMobileResumeTimer() {
        if (!mobileResumeTimer) return;
        window.clearTimeout(mobileResumeTimer);
        mobileResumeTimer = 0;
      }

      function stopMobileLoop() {
        if (mobileFrame) window.cancelAnimationFrame(mobileFrame);
        mobileFrame = 0;
        mobileLastTimestamp = 0;
      }

      function normalizeMobilePosition(position) {
        if (!rail || !mobileLoopDistance) return;
        mobileAutoPosition = mobileLoopDistance + mobileLoopPhase(position, mobileLoopDistance);
        rail.scrollLeft = mobileAutoPosition;
        var renderedPosition = rail.scrollLeft;
        if (renderedPosition < mobileLoopDistance || renderedPosition >= mobileLoopDistance * 2) {
          mobileAutoPosition = mobileLoopDistance + mobileLoopPhase(renderedPosition, mobileLoopDistance);
          rail.scrollLeft = mobileAutoPosition;
        }
      }

      function runMobileLoop(timestamp) {
        mobileFrame = 0;
        if (desktopQuery.matches || reducedMotion || !mobileInView || !rail || !mobileLoopDistance) {
          mobileLastTimestamp = 0;
          return;
        }

        if (!mobileLastTimestamp) mobileLastTimestamp = timestamp;
        var elapsed = Math.min(250, Math.max(0, timestamp - mobileLastTimestamp));
        mobileLastTimestamp = timestamp;
        if (!mobilePaused && !document.hidden) {
          if (Math.abs(rail.scrollLeft - mobileAutoPosition) > 2) mobileAutoPosition = rail.scrollLeft;
          normalizeMobilePosition(mobileAutoPosition + elapsed * 0.055);
        }
        mobileFrame = window.requestAnimationFrame(runMobileLoop);
      }

      function startMobileLoop() {
        if (desktopQuery.matches || reducedMotion || !mobileInView || !rail || !mobileLoopDistance || mobileFrame) return;
        mobileLastTimestamp = 0;
        mobileFrame = window.requestAnimationFrame(runMobileLoop);
      }

      function pauseMobileLoop() {
        if (desktopQuery.matches || reducedMotion) return;
        mobilePaused = true;
        if (rail) mobileAutoPosition = rail.scrollLeft;
        clearMobileResumeTimer();
      }

      function beginMobilePointerInteraction() {
        if (desktopQuery.matches || reducedMotion) return;
        mobilePointerActive = true;
        mobileKeyboardActive = false;
        pauseMobileLoop();
      }

      function endMobilePointerInteraction() {
        if (desktopQuery.matches || reducedMotion) return;
        mobilePointerActive = false;
        if (rail) mobileAutoPosition = rail.scrollLeft;
        resumeMobileLoopSoon();
      }

      function pauseMobileLoopForKeyboard() {
        if (!lastGalleryInputWasPointer) {
          mobileKeyboardActive = true;
          pauseMobileLoop();
        }
      }

      function resumeMobileLoopForKeyboard() {
        if (!lastGalleryInputWasPointer) {
          mobileKeyboardActive = false;
          resumeMobileLoopSoon();
        }
      }

      function resumeMobileLoopSoon() {
        clearMobileResumeTimer();
        mobileResumeTimer = window.setTimeout(function () {
          mobileResumeTimer = 0;
          if (desktopQuery.matches || reducedMotion || mobilePointerActive || mobileKeyboardActive || !rail) return;
          normalizeMobilePosition(rail ? rail.scrollLeft : mobileAutoPosition);
          mobilePaused = false;
          startMobileLoop();
        }, 2200);
      }

      function adoptManualMobilePosition() {
        if (desktopQuery.matches || reducedMotion || !rail) return;
        if (!mobilePaused && Math.abs(rail.scrollLeft - mobileAutoPosition) > 2) {
          var candidateNow = window.performance && typeof window.performance.now === "function"
            ? window.performance.now()
            : Date.now();
          if (mobileManualScrollCandidateAt && candidateNow - mobileManualScrollCandidateAt < 320) {
            pauseMobileLoop();
          } else {
            mobileManualScrollCandidateAt = candidateNow;
          }
        }
        if (!mobilePaused) return;
        mobileManualScrollCandidateAt = 0;
        mobileAutoPosition = rail.scrollLeft;
        if (!mobilePointerActive && !mobileKeyboardActive) resumeMobileLoopSoon();
      }

      if (rail) {
        rail.addEventListener("pointerdown", beginMobilePointerInteraction, { passive: true });
        rail.addEventListener("pointerup", endMobilePointerInteraction, { passive: true });
        rail.addEventListener("pointercancel", endMobilePointerInteraction, { passive: true });
        rail.addEventListener("touchstart", beginMobilePointerInteraction, { passive: true });
        rail.addEventListener("touchend", endMobilePointerInteraction, { passive: true });
        rail.addEventListener("touchcancel", endMobilePointerInteraction, { passive: true });
        rail.addEventListener("scroll", adoptManualMobilePosition, { passive: true });
        rail.addEventListener("wheel", function () {
          pauseMobileLoop();
          resumeMobileLoopSoon();
        }, { passive: true });
        rail.addEventListener("focusin", pauseMobileLoopForKeyboard);
        rail.addEventListener("focusout", resumeMobileLoopForKeyboard);
      }

      if ("IntersectionObserver" in window && rail) {
        var mobileVisibilityObserver = new IntersectionObserver(function (entries) {
          mobileInView = entries.some(function (entry) { return entry.isIntersecting; });
          if (mobileInView) startMobileLoop();
          else stopMobileLoop();
        }, { rootMargin: "120px 0px" });
        mobileVisibilityObserver.observe(rail);
      }

      function syncLoop() {
        if (resizeFrame) window.cancelAnimationFrame(resizeFrame);
        var previousDistance = mobileLoopDistance;
        if (previousDistance && rail) {
          preservedMobilePhaseRatio = mobileLoopPhase(rail.scrollLeft, previousDistance) / previousDistance;
        }
        var previousPhaseRatio = preservedMobilePhaseRatio;
        resizeFrame = window.requestAnimationFrame(function () {
          resizeFrame = 0;
          track.classList.remove("is-gallery-loop-ready");
          track.classList.remove("is-gallery-mobile-loop-ready");
          track.style.removeProperty("--gallery-loop-distance");
          track.style.removeProperty("--gallery-loop-duration");
          mobileLoopDistance = 0;
          stopMobileLoop();
          clearMobileResumeTimer();
          if (reducedMotion) {
            mobilePaused = false;
            mobilePointerActive = false;
            mobileKeyboardActive = false;
            if (rail) rail.scrollLeft = 0;
            return;
          }

          var firstOriginal = originals[0];
          var firstBeforeClone = track.querySelector('[data-gallery-clone-side="before"]');
          var firstAfterClone = track.querySelector('[data-gallery-clone-side="after"]');
          if (!firstOriginal || !firstBeforeClone || !firstAfterClone) return;
          var distance = firstAfterClone.offsetLeft - firstOriginal.offsetLeft;
          var beforeDistance = firstOriginal.offsetLeft - firstBeforeClone.offsetLeft;
          if (!Number.isFinite(distance) || distance <= 0) return;
          if (!Number.isFinite(beforeDistance) || Math.abs(beforeDistance - distance) > 1) return;

          track.style.setProperty("--gallery-loop-distance", (-distance).toFixed(2) + "px");
          track.style.setProperty("--gallery-loop-duration", Math.max(28, distance / 72).toFixed(2) + "s");
          if (desktopQuery.matches) {
            mobilePaused = false;
            mobilePointerActive = false;
            mobileKeyboardActive = false;
            if (rail) rail.scrollLeft = 0;
            track.classList.add("is-gallery-loop-ready");
          } else {
            mobileLoopDistance = distance;
            mobileAutoPosition = distance + previousPhaseRatio * distance;
            normalizeMobilePosition(mobileAutoPosition);
            track.classList.add("is-gallery-mobile-loop-ready");
            startMobileLoop();
            if (mobilePaused && !mobilePointerActive && !mobileKeyboardActive) resumeMobileLoopSoon();
          }
        });
      }

      if (typeof desktopQuery.addEventListener === "function") desktopQuery.addEventListener("change", syncLoop);
      else if (typeof desktopQuery.addListener === "function") desktopQuery.addListener(syncLoop);
      window.addEventListener("resize", syncLoop, { passive: true });
      onReducedMotionChange(syncLoop);
      syncLoop();
    });
  }

  function initHomepageMotion() {
    var home = document.querySelector("main > .team:not(.inquiry-page)");
    if (!home) return;

    var metrics = Array.prototype.slice.call(document.querySelectorAll(".company-metric-card strong"));
    var counters = new Map();
    var sharedObserver = null;

    if (!reducedMotion && "IntersectionObserver" in window) {
      sharedObserver = new IntersectionObserver(function (entries, observer) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          if (counters.has(entry.target)) animateCounter(counters.get(entry.target));
          else entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      }, { threshold: 0.15 });
    }

    if (sharedObserver) {
      [".sourcing-gallery", ".company-intro", ".work-process", ".testimonials", ".faq-section", ".social-platform-groups"].forEach(function (selector) {
        document.querySelectorAll(selector).forEach(function (section) {
          sharedObserver.observe(section);
        });
      });
      metrics.forEach(function (strong) {
        var counter = prepareCounter(strong);
        if (!counter) return;
        counters.set(strong, counter);
        sharedObserver.observe(strong);
      });
    }

  }

  function initFaqTags() {
    var faq = document.querySelector(".faq-section");
    if (!faq || faq.querySelector(".faq-quick-tags")) return;
    var items = Array.prototype.slice.call(faq.querySelectorAll(".faq-list > .faq-item"));
    if (items.length !== copy.faq.length) return;
    faq.classList.add("is-faq-focused");
    items.forEach(function (item) {
      item.open = false;
      item.hidden = true;
    });

    var tags = createElement("div", "faq-quick-tags");
    tags.setAttribute("role", "group");
    tags.setAttribute("aria-label", faq.querySelector("h2") ? faq.querySelector("h2").textContent : "FAQ");
    var prompt = createElement("p", "faq-quick-tags-label", copy.faqPrompt);
    items.forEach(function (item, index) {
      var id = "faq-item-" + (index + 1);
      item.id = id;
      var button = createElement("button", "faq-quick-tag", copy.faq[index]);
      button.type = "button";
      button.setAttribute("aria-controls", id);
      button.setAttribute("aria-expanded", "false");
      tags.appendChild(button);

      item.addEventListener("toggle", function () {
        button.setAttribute("aria-expanded", String(item.open));
        button.classList.toggle("is-active", item.open);
      });
      button.addEventListener("click", function () {
        items.forEach(function (other) {
          var selected = other === item;
          other.hidden = !selected;
          other.open = selected;
        });
        var position = window.location.hash + ":" + window.scrollY;
        window.requestAnimationFrame(function () {
          if (window.location.hash + ":" + window.scrollY === position) item.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "center" });
        });
        var summary = item.querySelector("summary");
        summary.classList.remove("faq-summary-flash");
        void summary.offsetWidth;
        summary.classList.add("faq-summary-flash");
        window.setTimeout(function () { summary.classList.remove("faq-summary-flash"); }, 620);
      });
    });

    var heading = faq.querySelector(".section-heading");
    if (heading) {
      heading.insertAdjacentElement("afterend", prompt);
      prompt.insertAdjacentElement("afterend", tags);
    } else {
      faq.insertBefore(tags, faq.firstChild);
      faq.insertBefore(prompt, tags);
    }
  }

  function initNavigationDisclosures() {
    var languageMenu = document.querySelector(".site-nav-language");
    var mobileMenu = document.querySelector(".site-nav-mobile-menu");
    var menus = [languageMenu, mobileMenu].filter(Boolean);
    if (!menus.length) return;

    var panel = languageMenu?.querySelector(".language-options");
    if (panel && window.ResizeObserver) new ResizeObserver(function () {
      var option = panel.querySelector("a:focus");
      if (!languageMenu.open || !option) return;
      var item = option.getBoundingClientRect(), box = panel.getBoundingClientRect();
      panel.scrollTop += Math.min(0, item.top - box.top - 4) || Math.max(0, item.bottom - box.bottom + 4);
    }).observe(panel);

    function setMenuOpen(menu, open, restoreFocus) {
      var summary = menu.querySelector("summary");
      if (!summary) return;
      menu.open = Boolean(open);
      summary.setAttribute("aria-expanded", String(menu.open));
      if (restoreFocus) summary.focus({ preventScroll: true });
    }

    function closeMenusExcept(current) {
      menus.forEach(function (menu) {
        if (menu !== current && menu.open) setMenuOpen(menu, false, false);
      });
    }

    menus.forEach(function (menu) {
      var summary = menu.querySelector("summary");
      if (!summary) return;
      summary.setAttribute("aria-expanded", String(menu.open));
      summary.addEventListener("click", function (event) {
        event.preventDefault();
        if (!menu.open) closeMenusExcept(menu);
        setMenuOpen(menu, !menu.open, false);
      });
      menu.addEventListener("toggle", function () {
        summary.setAttribute("aria-expanded", String(menu.open));
        if (menu.open) closeMenusExcept(menu);
      });
      var tabbing = false;
      menu.addEventListener("keydown", function (event) { tabbing = event.key === "Tab"; });
      menu.addEventListener("keyup", function () { tabbing = false; });
      menu.addEventListener("focusout", function (event) {
        if (menu.open && (event.relatedTarget || tabbing) && !menu.contains(event.relatedTarget)) setMenuOpen(menu, false, false);
        tabbing = false;
      });
    });

    if (mobileMenu) {
      mobileMenu.addEventListener("click", function (event) {
        var link = event.target.closest(".site-nav-mobile-panel a[href]");
        if (link && mobileMenu.contains(link)) setMenuOpen(mobileMenu, false, false);
      });
    }

    document.addEventListener("click", function (event) {
      var current = event.target.closest && event.target.closest(".site-nav-language a[aria-current]");
      if (current && current.href === location.href && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
        event.preventDefault();
        setMenuOpen(languageMenu, false, true);
        return;
      }
      if (menus.some(function (menu) { return menu.contains(event.target); })) return;
      closeMenusExcept();
    });

    document.addEventListener("keydown", function (event) {
      if (event.key !== "Escape") return;
      var openMenu = menus.find(function (menu) { return menu.open; });
      if (!openMenu) return;
      event.preventDefault();
      setMenuOpen(openMenu, false, true);
    });
  }

  function initLanguageContext() {
    var route = /^\/(?:(?:en|es|ar|fr|pt|ru|de|it|tr)\/)?(inquiry\/|)$/;
    var page = window.location.pathname.replace(/\/index\.html$/, "/").match(route);
    if (!page) return;
    var allowedSections = page[1] ? ["inquiry", "contact"] : ["team", "services", "store-network", "how-it-works", "reviews", "faq", "social-accounts", "contact"];
    var menu = document.querySelector(".site-nav-language");
    if (!menu) return;
    var links = menu.querySelectorAll(".language-options a[href]");

    function sectionHash(reading) {
      var id = reading && window.jabbarHomeReading ? window.jabbarHomeReading() : location.hash.slice(1);
      return (allowedSections.includes(id) || !page[1] && /^faq-item-[1-9]$/.test(id)) && document.getElementById(id) ? "#" + id : "";
    }

    function updateLanguageLinks(event) {
      var hash = sectionHash(event && event.type !== "hashchange");
      links.forEach(function (link) {
        var target = link.pathname.match(route);
        if (link.origin === location.origin && target?.[1] === page[1]) {
          link.setAttribute("href", link.pathname + (link.hasAttribute("aria-current") ? sectionHash() : hash));
        }
      });
    }

    updateLanguageLinks();
    window.addEventListener("hashchange", updateLanguageLinks);
    if (window.jabbarHomeReading) menu.querySelector("summary").addEventListener("click", updateLanguageLinks);
    window.jabbarLanguageSection = sectionHash;
  }

  function initSocialAccountDisclosure() {
    var social = document.querySelector(".social-platform-groups");
    if (!social) return;

    var groups = Array.prototype.slice.call(social.querySelectorAll(".social-platform-group"));
    var previewLimit = 4;
    var disclosureLabels = {
      zh: ["查看全部 {count} 个账号", "收起其余账号"],
      en: ["View all {count} accounts", "Show fewer accounts"],
      es: ["Ver las {count} cuentas", "Mostrar menos cuentas"],
      ar: ["عرض جميع الحسابات ({count})", "عرض حسابات أقل"],
      fr: ["Voir les {count} comptes", "Afficher moins de comptes"],
      pt: ["Ver todas as {count} contas", "Mostrar menos contas"],
      ru: ["Показать все аккаунты ({count})", "Показать меньше аккаунтов"],
      de: ["Alle {count} Konten anzeigen", "Weniger Konten anzeigen"],
      it: ["Mostra tutti i {count} account", "Mostra meno account"],
      tr: ["{count} hesabın tümünü göster", "Daha az hesap göster"]
    };
    var labels = disclosureLabels[lang] || disclosureLabels.en;

    groups.forEach(function (group) {
      group.dataset.socialPlatform = socialPlatformKey(group);
    });

    groups.forEach(function (group, index) {
      group.hidden = groups.length > 1 && index !== 0;
      group.classList.remove("has-social-overflow", "is-social-expanded");
      Array.prototype.forEach.call(group.querySelectorAll(".team-card"), function (card) {
        card.hidden = false;
        card.classList.remove("is-social-card-collapsed");
      });
      Array.prototype.forEach.call(group.querySelectorAll(".social-platform-toggle"), function (toggle) {
        toggle.remove();
      });

      var cards = Array.prototype.slice.call(group.querySelectorAll(".team-card"));
      var grid = group.querySelector(".team-grid");
      if (!grid || cards.length <= previewLimit) return;
      grid.id = grid.id || "social-accounts-" + group.dataset.socialPlatform;
      var toggle = createElement("button", "social-platform-toggle");
      toggle.type = "button";
      toggle.setAttribute("aria-controls", grid.id);
      group.classList.add("has-social-overflow");
      group.appendChild(toggle);

      function setExpanded(expanded, focusNewAccount) {
        if (!expanded && cards.slice(previewLimit).some(function (card) { return card.contains(document.activeElement); })) {
          toggle.focus({ preventScroll: true });
        }
        cards.forEach(function (card, cardIndex) {
          var collapsed = !expanded && cardIndex >= previewLimit;
          card.hidden = collapsed;
          card.classList.toggle("is-social-card-collapsed", collapsed);
        });
        group.classList.toggle("is-social-expanded", expanded);
        toggle.setAttribute("aria-expanded", String(expanded));
        toggle.textContent = expanded ? labels[1] : labels[0].replace("{count}", String(cards.length));
        if (expanded && focusNewAccount) {
          cards[previewLimit].focus({ preventScroll: true });
          cards[previewLimit].scrollIntoView({ block: "nearest", behavior: "auto" });
        }
      }

      toggle.addEventListener("click", function () {
        var expanded = toggle.getAttribute("aria-expanded") !== "true";
        // WebKit 点击后也保留焦点。
        toggle.focus({ preventScroll: true });
        setExpanded(expanded, document.activeElement === toggle);
        // 收起时保持按钮可见。
        if (!expanded) toggle.scrollIntoView({ block: "nearest", behavior: "auto" });
      });
      setExpanded(false, false);
    });

    var existingFilters = social.querySelector(".social-platform-filters");
    if (existingFilters) existingFilters.remove();

    if (groups.length > 1) {
      var filters = createElement("div", "social-platform-filters");
      filters.setAttribute("role", "group");
      filters.setAttribute("aria-label", copy.socialFilter);
      var filterItems = groups.map(function (group) {
        var title = group.querySelector(".social-platform-title");
        group.id = group.id || "social-platform-" + group.dataset.socialPlatform;
        return {
          key: group.dataset.socialPlatform,
          label: title ? title.textContent.trim() : group.dataset.socialPlatform,
          panelId: group.id
        };
      });

      function selectPlatform(selected, trackSelection) {
        Array.prototype.forEach.call(filters.querySelectorAll(".social-platform-filter"), function (candidate) {
          var active = candidate.dataset.socialFilter === selected;
          candidate.classList.toggle("is-active", active);
          candidate.setAttribute("aria-pressed", String(active));
        });
        groups.forEach(function (group) {
          group.hidden = group.dataset.socialPlatform !== selected;
        });
        social.classList.add("is-social-filtered");
        if (!trackSelection) return;
        window.jabbarTrack("social_platform_filter", withAttribution({
          locale: lang,
          source_path: safeLandingPath(window.location.pathname),
          platform: selected
        }, pageAttribution));
      }

      filterItems.forEach(function (item) {
        var button = createElement("button", "social-platform-filter", item.label);
        button.type = "button";
        button.dataset.socialFilter = item.key;
        button.setAttribute("aria-pressed", "false");
        button.setAttribute("aria-controls", item.panelId);
        button.addEventListener("click", function () {
          selectPlatform(button.dataset.socialFilter, true);
        });
        filters.appendChild(button);
      });

      var heading = social.querySelector(".social-accounts-heading") || social.querySelector(".section-heading");
      if (heading) heading.insertAdjacentElement("afterend", filters);
      else social.prepend(filters);

      selectPlatform(filterItems[0].key, false);
    }
  }

  function initFooterMapNavigation() {
    var links = Array.prototype.slice.call(document.querySelectorAll(".site-footer-location-link[data-apple-map-url]"));
    if (!links.length) return;
    var userAgent = navigator.userAgent || "";
    var isAppleTouchDevice = /iPhone|iPad|iPod/i.test(userAgent)
      || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    if (!isAppleTouchDevice) return;
    links.forEach(function (link) {
      var appleMapUrl = link.getAttribute("data-apple-map-url");
      if (appleMapUrl) link.setAttribute("href", appleMapUrl);
    });
  }

  function initFooterUtilities() {
    if (document.querySelector('script[data-footer-utilities]')) return;
    var script = document.createElement("script");
    script.src = "/assets/site-footer-tools.js?v=footer-20261207a";
    script.async = true;
    script.setAttribute("data-footer-utilities", "");
    document.head.appendChild(script);
  }

  function initHomeUtilities() {
    if (!document.querySelector(".shipment-ticker")) return;
    if (document.querySelector('script[data-home-utilities]')) return;
    var script = document.createElement("script");
    script.src = "/assets/site-home-enhancements.js?v=home-20261207a";
    script.async = true;
    script.setAttribute("data-home-utilities", "");
    document.head.appendChild(script);
  }

  initAnalyticsEvents();
  initCalculatorModes();
  initCalculatorInquiryBridge();
  initTrustStamps();
  initHomeUtilities();
  initScrollProgress();
  initGalleryMarquee();
  initHomepageMotion();
  initNavigationDisclosures();
  var fold = matchMedia("(vertical-viewport-segments:2)");
  function loadFold() { import("/assets/fold-focus.js?v=fold-20261226a").catch(function () {}); }
  if (fold.matches) loadFold();
  else if (fold.addEventListener) fold.addEventListener("change", loadFold, { once: true });
  initLanguageContext();
  initFaqTags();
  initSocialAccountDisclosure();
  initFooterUtilities();
  initFooterMapNavigation();
  initWhatsappQr();
})();
