(function () {
  var root = document.querySelector("[data-order-analyzer]");
  if (!root || root.getAttribute("data-order-loader-bound") === "true") return;

  var VERSION = "order-20261231b";
  var SCRIPT_URL = "/assets/calculator-order-analyzer.js?v=" + VERSION;
  var language = (document.documentElement.lang || "en").slice(0, 2).toLowerCase();
  var labels = {
    zh: { name: "Excel 订单分析", intro: "需要时再加载分析工具，订单表只在此浏览器中处理。", load: "打开 Excel 订单分析", loading: "正在加载…", error: "Excel 订单分析工具加载失败。请检查网络后重试。", retry: "重试加载" },
    en: { name: "Excel order analyzer", intro: "Load the analyzer when needed. Your workbook is processed only in this browser.", load: "Open Excel order analyzer", loading: "Loading…", error: "The Excel order analyzer could not load. Check your connection and try again.", retry: "Try again" },
    es: { name: "Analizador de pedidos Excel", intro: "Carga el analizador cuando lo necesites. El archivo se procesa solo en este navegador.", load: "Abrir analizador de Excel", loading: "Cargando…", error: "No se pudo cargar el analizador de Excel. Comprueba la conexión e inténtalo de nuevo.", retry: "Reintentar" },
    ar: { name: "محلل طلبات Excel", intro: "حمّل أداة التحليل عند الحاجة. تتم معالجة الملف داخل هذا المتصفح فقط.", load: "فتح محلل Excel", loading: "جارٍ التحميل…", error: "تعذر تحميل أداة تحليل Excel. تحقق من الاتصال ثم حاول مرة أخرى.", retry: "إعادة المحاولة" },
    fr: { name: "Analyseur de commandes Excel", intro: "Chargez l’analyseur au besoin. Le fichier est traité uniquement dans ce navigateur.", load: "Ouvrir l’analyseur Excel", loading: "Chargement…", error: "Impossible de charger l’analyseur Excel. Vérifiez votre connexion et réessayez.", retry: "Réessayer" },
    pt: { name: "Analisador de pedidos Excel", intro: "Carregue o analisador quando precisar. O arquivo é processado apenas neste navegador.", load: "Abrir analisador de Excel", loading: "Carregando…", error: "Não foi possível carregar o analisador de Excel. Verifique a conexão e tente novamente.", retry: "Tentar novamente" },
    ru: { name: "Анализатор заказов Excel", intro: "Загрузите анализатор при необходимости. Файл обрабатывается только в этом браузере.", load: "Открыть анализатор Excel", loading: "Загрузка…", error: "Не удалось загрузить анализатор Excel. Проверьте подключение и повторите попытку.", retry: "Повторить" },
    de: { name: "Excel-Bestellanalyse", intro: "Laden Sie die Analyse bei Bedarf. Die Datei wird nur in diesem Browser verarbeitet.", load: "Excel-Analyse öffnen", loading: "Wird geladen…", error: "Die Excel-Analyse konnte nicht geladen werden. Prüfen Sie die Verbindung und versuchen Sie es erneut.", retry: "Erneut versuchen" },
    it: { name: "Analizzatore ordini Excel", intro: "Carica l’analizzatore quando serve. Il file viene elaborato solo in questo browser.", load: "Apri analizzatore Excel", loading: "Caricamento…", error: "Impossibile caricare l’analizzatore Excel. Controlla la connessione e riprova.", retry: "Riprova" },
    tr: { name: "Excel sipariş analiz aracı", intro: "Analiz aracını gerektiğinde yükleyin. Dosya yalnızca bu tarayıcıda işlenir.", load: "Excel analiz aracını aç", loading: "Yükleniyor…", error: "Excel analiz aracı yüklenemedi. Bağlantınızı kontrol edip tekrar deneyin.", retry: "Tekrar dene" }
  };
  var copy = labels[language] || labels.en;
  var loading = false;
  var loaded = false;
  var failedScript = null;
  var pendingDropFiles = [];
  var intentEvents = ["pointerenter", "pointerdown", "touchstart", "click"];
  var preloadDragEvents = ["dragenter", "dragover", "drop"];

  root.setAttribute("data-order-loader-bound", "true");
  root.setAttribute("role", "region");
  root.setAttribute("aria-label", copy.name);
  root.setAttribute("aria-busy", "false");
  root.classList.add("order-analyzer");

  function showLoadPrompt() {
    root.innerHTML = "";

    var header = document.createElement("header");
    header.className = "order-analyzer__header";
    var title = document.createElement("h2");
    title.textContent = copy.name;
    var intro = document.createElement("p");
    intro.className = "order-analyzer__intro";
    intro.textContent = copy.intro;
    header.appendChild(title);
    header.appendChild(intro);

    var loadButton = document.createElement("button");
    loadButton.className = "order-analyzer__apply";
    loadButton.type = "button";
    loadButton.setAttribute("data-order-load", "");
    loadButton.textContent = copy.load;
    var actions = document.createElement("div");
    actions.className = "order-analyzer__actions";
    actions.appendChild(loadButton);

    root.appendChild(header);
    root.appendChild(actions);
  }

  function removeIntentListeners() {
    intentEvents.forEach(function (name) { root.removeEventListener(name, loadAnalyzer); });
  }

  function removePreloadDragListeners() {
    preloadDragEvents.forEach(function (name) { root.removeEventListener(name, handlePreloadDrag); });
  }

  function hasDraggedFiles(event) {
    var transfer = event && event.dataTransfer;
    if (!transfer) return false;
    if (transfer.files && transfer.files.length) return true;
    if (!transfer.types) return false;
    if (typeof transfer.types.contains === "function" && transfer.types.contains("Files")) return true;
    return Array.prototype.indexOf.call(transfer.types, "Files") !== -1;
  }

  function handlePreloadDrag(event) {
    if (!hasDraggedFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer && event.type === "dragover") {
      try { event.dataTransfer.dropEffect = "copy"; } catch (error) {}
    }
    if (event.type === "drop" && event.dataTransfer && event.dataTransfer.files.length) {
      pendingDropFiles = Array.from(event.dataTransfer.files);
    }
    loadAnalyzer();
  }

  function replayPendingDrop() {
    if (!pendingDropFiles.length) return;
    var instance = root.__jabbarOrderAnalyzer;
    if (!instance || typeof instance.parseFiles !== "function") return;
    var files = pendingDropFiles.slice();
    pendingDropFiles = [];
    var replay = instance.parseFiles(files, "drop");
    if (replay && typeof replay.catch === "function") replay.catch(function () {});
  }

  function finishLoading() {
    if (!window.JabbarOrderAnalyzer || typeof window.JabbarOrderAnalyzer.init !== "function") {
      showLoadError();
      return;
    }
    loading = false;
    loaded = true;
    root.setAttribute("aria-busy", "false");
    root.removeAttribute("aria-label");
    removeIntentListeners();
    var moveFocus = document.activeElement === root;
    window.JabbarOrderAnalyzer.init();
    var upload = root.querySelector("[data-order-file]");
    if (moveFocus && upload) upload.focus({ preventScroll: true });
    removePreloadDragListeners();
    replayPendingDrop();
  }

  function showLoadError() {
    var moveFocus = document.activeElement === root;
    // 失败后只允许显式重试，避免指针移入时按钮先于点击被替换。
    removeIntentListeners();
    loading = false;
    loaded = false;
    root.setAttribute("aria-busy", "false");
    if (failedScript && failedScript.parentNode) failedScript.parentNode.removeChild(failedScript);
    failedScript = null;
    root.innerHTML = "";

    var status = document.createElement("p");
    status.className = "order-analyzer__status is-error";
    status.setAttribute("data-state", "error");
    status.setAttribute("role", "alert");
    status.textContent = copy.error;

    var retry = document.createElement("button");
    retry.className = "order-analyzer__apply";
    retry.type = "button";
    retry.textContent = copy.retry;
    retry.addEventListener("click", loadAnalyzer, { once: true });

    var actions = document.createElement("div");
    actions.className = "order-analyzer__actions";
    actions.appendChild(retry);

    root.appendChild(status);
    root.appendChild(actions);
    if (moveFocus) retry.focus({ preventScroll: true });
  }

  function loadAnalyzer() {
    if (loaded) return;
    if (root.contains(document.activeElement) && document.activeElement.tagName === "BUTTON") {
      // 下载期间把焦点停在不会被重新渲染的节点；用户移开后不再抢回。
      root.setAttribute("tabindex", "-1");
      root.focus({ preventScroll: true });
    }
    if (loading) return;
    if (window.JabbarOrderAnalyzer && typeof window.JabbarOrderAnalyzer.init === "function") {
      finishLoading();
      return;
    }

    loading = true;
    root.setAttribute("aria-busy", "true");
    var loadButton = root.querySelector("[data-order-load]");
    if (loadButton) {
      // 保留键盘焦点；loading 已防止重复加载。只在原按钮仍有焦点时移交到上传控件。
      loadButton.setAttribute("aria-disabled", "true");
      loadButton.textContent = copy.loading;
    }
    function startRuntime() {
      if (!window.JabbarOrderSubtotals) {
        var coverage = document.createElement("script");
        failedScript = coverage;
        coverage.src = "/assets/order-subtotals.js?v=subtotals-20261231b";
        coverage.onload = function () {
          if (window.JabbarOrderSubtotals) startRuntime();
          else showLoadError();
        };
        coverage.onerror = showLoadError;
        document.head.appendChild(coverage);
        return;
      }
      var script = document.createElement("script");
      failedScript = script;
      script.src = SCRIPT_URL;
      script.async = true;
      script.setAttribute("data-order-analyzer-runtime", "");
      script.addEventListener("load", finishLoading, { once: true });
      script.addEventListener("error", showLoadError, { once: true });
      document.head.appendChild(script);
    }
    if (window.JabbarOrderVolume && window.JabbarOrderVolume.percentText) { startRuntime(); return; }
    // 旧标签页可能没有这个依赖；成功后再初始化分析，下载失败沿用已有重试入口。
    if (window.JabbarContainerVisual && window.JabbarContainerVisual.ensureVolumePolicy) {
      window.JabbarContainerVisual.ensureVolumePolicy().then(startRuntime, showLoadError);
      return;
    }
    var dependency = document.createElement("script");
    failedScript = dependency;
    dependency.src = "/assets/order-volume.js?v=volume-20261228a";
    dependency.onload = function () {
      if (window.JabbarOrderVolume && window.JabbarOrderVolume.percentText) startRuntime();
      else showLoadError();
    };
    dependency.onerror = showLoadError;
    document.head.appendChild(dependency);
  }

  showLoadPrompt();
  // 报价页仅交回页签和时间。不能把它交给手算表单当作箱规数据。
  var form = document.getElementById("cbm-calculator");
  var fromQuote = form?.cbmLanguageEntry?.excel === true;
  if (fromQuote) delete form.cbmLanguageEntry;
  var lastExcel = history.state?.jabbarExcelAt;
  var elapsed = Date.now() - lastExcel;
  var restoring = /^(?:back_forward|reload)$/.test(performance.getEntriesByType("navigation")[0]?.type);
  if (fromQuote || (restoring && Number.isFinite(lastExcel) && elapsed >= 0 && elapsed < 1800000)) {
    form?.restoreExcel?.();
    fromQuote = true;
  }
  // 原生返回若命中往返缓存，沿用页面本身；重建文档时只回到正确的页签。
  window.addEventListener("pagehide", function () {
    try {
      var state = { ...history.state };
      if (document.querySelector("#calculator-mode-excel:not([hidden])")) state.jabbarExcelAt = Date.now();
      else if (state.jabbarExcelAt) delete state.jabbarExcelAt;
      else return;
      history.replaceState(state, "");
    } catch (_) {}
  });
  document.addEventListener("DOMContentLoaded", function () {
    if (!fromQuote && !form?.cbmLanguageEntry?.excel) return;
    var notice = document.createElement("div");
    notice.className = "order-analyzer__status";
    notice.setAttribute("data-excel-reselect", "");
    var text = document.createElement("span");
    text.id = "excel-reselect-status";
    text.textContent = ({
      zh: "请重新选择本机文件。订单只在浏览器内处理，网站不保存原文件。",
      en: "Please reselect your local file. The workbook is processed in your browser and not saved.",
      es: "Vuelve a elegir el archivo local. Solo se procesa en este navegador y no se guarda.",
      ar: "اختر الملف المحلي مجددًا. تتم معالجته في المتصفح فقط ولا يُحفظ.",
      fr: "Choisissez à nouveau le fichier local. Il est traité dans le navigateur et n’est pas conservé.",
      pt: "Selecione o arquivo local novamente. Ele é processado no navegador e não é salvo.",
      ru: "Выберите файл на устройстве заново. Он обрабатывается в браузере и не сохраняется.",
      de: "Bitte die lokale Datei erneut wählen. Sie wird nur im Browser verarbeitet und nicht gespeichert.",
      it: "Seleziona di nuovo il file locale. Viene elaborato nel browser e non viene salvato.",
      tr: "Yerel dosyayı tekrar seçin. Dosya yalnızca tarayıcıda işlenir ve kaydedilmez."
    })[language];
    var reselect = document.createElement("button");
    reselect.type = "button";
    reselect.setAttribute("aria-describedby", text.id);
    reselect.className = "order-analyzer__apply";
    reselect.textContent = ({
      zh:"重新选择 Excel 文件", en:"Choose Excel file again", es:"Volver a elegir Excel", ar:"اختيار ملف Excel مجددًا",
      fr:"Resélectionner le fichier Excel", pt:"Escolher o Excel novamente", ru:"Выбрать Excel заново",
      de:"Excel-Datei erneut wählen", it:"Seleziona di nuovo il file Excel", tr:"Excel dosyasını tekrar seç"
    })[language];
    // 文件选择必须来自本次点击，不能等待网络加载完再触发。
    var picker = document.createElement("input");
    picker.type = "file";
    picker.multiple = true;
    picker.hidden = true;
    picker.accept = ".xlsx,.xls,.xlsm,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv";
    reselect.addEventListener("click", function () {
      if (root.getAttribute("aria-busy") === "true") return;
      (root.querySelector("[data-order-file]") || picker).click();
    });
    picker.addEventListener("change", function () {
      if (!picker.files.length) return;
      pendingDropFiles = Array.from(picker.files);
      picker.value = "";
      if (loaded) replayPendingDrop();
      else loadAnalyzer();
    });
    notice.append(text, reselect, picker);
    root.before(notice);
    // 重选按钮在上传区上方；就地显示超量、文件错误和进度，保留分析器原有的朗读区。
    var hint = text.textContent;
    var feedback = new MutationObserver(function () {
      if (!notice.isConnected) return feedback.disconnect();
      var status = root.querySelector(".order-analyzer__status");
      var busy = root.getAttribute("aria-busy") === "true";
      var error = status?.classList.contains("is-error");
      reselect.setAttribute("aria-disabled", String(busy));
      notice.classList.toggle("is-error", !!error);
      text.textContent = error ? status.textContent : busy ? status?.textContent || copy.loading : hint;
    });
    feedback.observe(root, {subtree:true, childList:true, attributes:true, attributeFilter:["aria-busy"]});
    // 返回长表时，浏览器可能把原来明细区的滚动量还给空白页。仅在重建时校正一次。
    var cancel = new AbortController();
    var stop = function () { cancel.abort(); };
    ["pointerdown", "touchstart", "wheel", "keydown"].forEach(function (type) {
      window.addEventListener(type, stop, { capture: true, passive: true, signal: cancel.signal });
    });
    window.addEventListener("pageshow", function (event) {
      if (event.persisted) return stop();
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          if (cancel.signal.aborted) return;
          stop();
          if (!reselect.isConnected || !reselect.offsetHeight || location.hash) return;
          var r = reselect.getBoundingClientRect();
          var top = Math.max(0, document.querySelector("header.site-nav")?.getBoundingClientRect().bottom || 0);
          var bottom = window.viewport?.segments?.[0]?.bottom || innerHeight;
          if (r.top < top || r.bottom > bottom) {
            window.scrollBy({top: (r.top + r.bottom - top - bottom) / 2, behavior:"instant"});
          }
        });
      });
    }, { once: true, signal: cancel.signal });
  }, { once: true });
  intentEvents.forEach(function (name) {
    root.addEventListener(name, loadAnalyzer, name === "touchstart" ? { passive: true } : false);
  });
  preloadDragEvents.forEach(function (name) {
    root.addEventListener(name, handlePreloadDrag);
  });
})();
