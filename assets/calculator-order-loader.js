(function () {
  var root = document.querySelector("[data-order-analyzer]");
  if (!root || root.getAttribute("data-order-loader-bound") === "true") return;

  var VERSION = "order-20261224a";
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
      pendingDropFiles = Array.prototype.slice.call(event.dataTransfer.files, 0, 10);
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
        coverage.src = "/assets/order-subtotals.js?v=subtotals-20261212b";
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
    dependency.src = "/assets/order-volume.js?v=volume-20261220a";
    dependency.onload = function () {
      if (window.JabbarOrderVolume && window.JabbarOrderVolume.percentText) startRuntime();
      else showLoadError();
    };
    dependency.onerror = showLoadError;
    document.head.appendChild(dependency);
  }

  showLoadPrompt();
  document.addEventListener("DOMContentLoaded", function () {
    var form = document.getElementById("cbm-calculator");
    if (!form?.cbmLanguageEntry?.excel) return;
    var notice = document.createElement("p");
    notice.className = "order-analyzer__status";
    notice.setAttribute("role", "status");
    notice.setAttribute("data-excel-reselect", "");
    notice.textContent = ({
      zh: "切换语言后，请重新选择 Excel 文件。原文件只在本地处理，不会保存。",
      en: "Select your Excel file again after switching languages. Files are processed locally and not saved.",
      es: "Al cambiar de idioma, vuelve a elegir el Excel. El archivo se procesa localmente y no se guarda.",
      ar: "بعد تغيير اللغة، اختر ملف Excel مرة أخرى. تتم معالجته محليًا ولا يُحفظ.",
      fr: "Après le changement de langue, sélectionnez à nouveau le fichier Excel. Il est traité localement et non enregistré.",
      pt: "Após mudar de idioma, selecione o Excel novamente. O arquivo é processado localmente e não é salvo.",
      ru: "После смены языка выберите файл Excel заново. Файл обрабатывается локально и не сохраняется.",
      de: "Bitte die Excel-Datei nach dem Sprachwechsel erneut auswählen. Sie wird nur lokal verarbeitet und nicht gespeichert.",
      it: "Dopo il cambio di lingua seleziona di nuovo il file Excel. Viene elaborato in locale e non viene salvato.",
      tr: "Dil değişti. Excel dosyasını tekrar seçin. Dosya yerel olarak işlenir ve kaydedilmez."
    })[language];
    root.before(notice);
  }, { once: true });
  intentEvents.forEach(function (name) {
    root.addEventListener(name, loadAnalyzer, name === "touchstart" ? { passive: true } : false);
  });
  preloadDragEvents.forEach(function (name) {
    root.addEventListener(name, handlePreloadDrag);
  });
})();
