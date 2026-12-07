(function () {
  "use strict";

  var lang = (document.documentElement.lang || "en").slice(0, 2).toLowerCase();
  var labels = {
    zh: ["语言", "关闭提示", "已从体积工具带入计算结果，请确认并补充询盘信息。"],
    en: ["Language", "Dismiss notice", "Your calculator result has been added. Review it and complete your inquiry."],
    es: ["Idioma", "Cerrar aviso", "El resultado de la calculadora se ha añadido. Revísalo y completa tu solicitud."],
    ar: ["اللغة", "إغلاق التنبيه", "تمت إضافة نتيجة الحاسبة. راجعها وأكمل تفاصيل طلبك."],
    fr: ["Langue", "Fermer l’avis", "Le résultat du calculateur a été ajouté. Vérifiez-le et complétez votre demande."],
    pt: ["Idioma", "Fechar aviso", "O resultado da calculadora foi adicionado. Revise e complete sua consulta."],
    ru: ["Язык", "Закрыть уведомление", "Результат расчета добавлен. Проверьте его и заполните запрос."],
    de: ["Sprache", "Hinweis schließen", "Das Rechnergebnis wurde übernommen. Prüfen und vervollständigen Sie Ihre Anfrage."],
    it: ["Lingua", "Chiudi avviso", "Il risultato del calcolatore è stato aggiunto. Controllalo e completa la richiesta."],
    tr: ["Dil", "Bildirimi kapat", "Hesaplama sonucu eklendi. Sonucu kontrol edip talebinizi tamamlayın."]
  };
  var copy = labels[lang] || labels.en;

  function element(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function initCalculatorPrefillNotice() {
    var form = document.querySelector('.js-inquiry-form[data-calculator-prefill="true"]');
    if (!form || form.querySelector(".calculator-prefill-notice")) return;
    var notice = element("div", "calculator-prefill-notice");
    notice.setAttribute("role", "status");
    var dismiss = element("button", "calculator-prefill-notice-dismiss", "×");
    dismiss.type = "button";
    dismiss.setAttribute("aria-label", copy[1]);
    dismiss.title = copy[1];
    dismiss.addEventListener("click", function () { notice.remove(); });
    notice.appendChild(element("span", "calculator-prefill-notice-text", copy[2]));
    notice.appendChild(dismiss);
    form.insertBefore(notice, form.firstChild);
  }

  function routeForLocale(locale) {
    var path = window.location.pathname
      .replace(/\/index\.html$/, "/")
      .replace(/^\/(?:en|es|ar|fr|pt|ru|de|it|tr)(?=\/)/, "");
    var prefix = locale === "zh" ? "" : "/" + locale;
    if (/\/inquiry\/$/.test(path)) return prefix + "/inquiry/";
    if (/\/calculator\/$/.test(path)) return prefix + "/calculator/";
    if (/\/website-privacy-policy\.html$/.test(path)) return prefix + "/website-privacy-policy.html";
    return prefix + "/";
  }

  function footerSection(select) {
    var section = window.jabbarLanguageSection;
    if (!section) return function () { return ""; };
    if (!window.jabbarHomeReading) return function () { return section(); };
    var scrolled = false, tabSection = null;
    function current() {
      var anchor = section();
      if (!window.jabbarReadingEntry?.phone?.matches) return anchor;
      var live = section(true), rect = select.getBoundingClientRect();
      // 已在联系区并看得到下拉框时，当前页脚优先于地址里的旧章节；
      // 键盘 Tab 的情况仍由下方 tabSection 保留聚焦前的位置。
      if (live === "#contact" && rect.top < innerHeight && rect.bottom > document.querySelector("header.site-nav").getBoundingClientRect().bottom) return live;
      // 初始锚点定位及原生控件的焦点滚动都不是买家改选章节。
      if (!scrolled && anchor) {
        var answer = /^#faq(?:$|-item-)/.test(anchor) && document.querySelector("#faq .faq-item[open]:not([hidden])");
        return answer && /^faq-item-[1-9]$/.test(answer.id) ? "#" + answer.id : anchor;
      }
      return live;
    }
    function moved(e) { if (e.target !== select) { scrolled = true; tabSection = null; } }
    window.addEventListener("wheel", moved, {passive:true});
    window.addEventListener("touchmove", moved, {passive:true});
    window.addEventListener("hashchange", function () { scrolled = false; tabSection = null; });
    document.addEventListener("pointerdown", function () { tabSection = null; }, true);
    document.addEventListener("focusin", function (e) { if (e.target !== select) tabSection = null; }, true);
    document.addEventListener("keydown", function (e) {
      if (e.key === "Tab") tabSection = current();
      else if (/^(?:Page|Arrow)(?:Up|Down)$|^(?:Home|End| )$/.test(e.key)) moved(e);
    }, true);
    return function () { return tabSection === null ? current() : tabSection; };
  }

  function initFooterTools() {
    var footerInner = document.querySelector(".site-footer-inner");
    if (!footerInner || footerInner.querySelector(".site-footer-tools")) return;
    var languages = [
      ["zh", "中文"], ["en", "English"], ["es", "Español"], ["ar", "العربية"], ["fr", "Français"],
      ["pt", "Português"], ["ru", "Русский"], ["de", "Deutsch"], ["it", "Italiano"], ["tr", "Türkçe"]
    ];
    var tools = element("div", "site-footer-tools");
    var languageControl = element("label", "site-footer-language");
    var select = element("select", "site-footer-language-select");
    var guide = !!footerInner.closest("[data-english-only-guide]");
    var label = guide ? "Homepage language" : copy[0];
    select.setAttribute("aria-label", label);
    languages.forEach(function (item) {
      var option = element("option", "", item[1]);
      option.value = item[0];
      option.lang = item[0] === "zh" ? "zh-CN" : item[0];
      option.dir = item[0] === "ar" ? "rtl" : "ltr";
      option.selected = item[0] === lang;
      select.appendChild(option);
    });
    languageControl.appendChild(element("span", "site-footer-language-label", label));
    languageControl.appendChild(select);
    tools.appendChild(languageControl);
    if (guide) {
      if (!window.jabbarGuideLanguages) return;
      window.jabbarGuideLanguages(tools, select, element, routeForLocale);
    } else {
      var context = footerSection(select);
      select.addEventListener("change", function () {
        var destination = routeForLocale(select.value);
        if (destination !== window.location.pathname) window.location.assign(destination + context());
      });
    }
    var contacts = footerInner.querySelector(".bottom-contact-block");
    if (contacts) footerInner.insertBefore(tools, contacts);
    else footerInner.appendChild(tools);
  }

  initCalculatorPrefillNotice();
  initFooterTools();
})();
