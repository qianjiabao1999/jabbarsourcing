// 只在用户选择后写入。弹窗只显示有效草稿的箱数，不显示联系方式、文件名或备注。
(() => {
  "use strict";
  const locale = document.documentElement.lang.split("-")[0];
  const retry = {
    zh: "未能暂存估算。请允许浏览器使用会话存储后重试，或先复制结果。",
    en: "Could not save the estimate. Allow session storage and try again, or copy the result.",
    es: "No se pudo guardar la estimación. Permite el almacenamiento de sesión y vuelve a intentarlo o copia el resultado.",
    ar: "تعذّر حفظ التقدير. اسمح بتخزين الجلسة وحاول مجددًا أو انسخ النتيجة.",
    fr: "Estimation non enregistrée. Autorisez le stockage de session et réessayez ou copiez le résultat.",
    pt: "Não foi possível salvar a estimativa. Permita o armazenamento da sessão e tente novamente ou copie o resultado.",
    ru: "Не удалось сохранить расчёт. Разрешите хранение данных сеанса и повторите или скопируйте результат.",
    de: "Berechnung nicht gespeichert. Sitzungsspeicher zulassen und erneut versuchen oder Ergebnis kopieren.",
    it: "Impossibile salvare la stima. Consenti la memorizzazione di sessione e riprova o copia il risultato.",
    tr: "Tahmin kaydedilemedi. Oturum depolamasına izin verip tekrar deneyin veya sonucu kopyalayın."
  };
  function describe(box) {
    const keep = box.querySelector("[data-quote-keep]");
    if (!keep) return;
    keep.hidden = true;
    try {
      const draft = JSON.parse(sessionStorage.getItem("jabbarInquiryDraftV1"));
      const age = Date.now() - draft?.savedAt;
      if (draft?.version !== 1 || !draft.fields || !(age >= 0 && age < 1800000) ||
          typeof draft.estimate !== "string" || !draft.estimate.trim()) return;
      const report = draft.estimateReport;
      const n = report?.kind === "order" ? report.values?.[3] : report?.qty;
      keep.querySelector("bdi").textContent = Number.isSafeInteger(n) && n > 0 ?
        " · " + document.querySelector('label[for="qty"]').textContent + ": " + n.toLocaleString(locale) : "";
      keep.hidden = false;
    } catch (_) {}
  }

  function save(event, key, data, target) {
    const link = target || event.currentTarget;
    const old = document.getElementById("calculator-transfer-warning");
    old?.remove();
    try {
      const raw = JSON.stringify(data);
      sessionStorage.setItem(key,raw);
      if (sessionStorage.getItem(key) !== raw) throw new Error();
      setTimeout(() => {
        try {
          if (event.defaultPrevented && sessionStorage.getItem(key) === raw) sessionStorage.removeItem(key);
        } catch (_) {}
      },0);
      return true;
    } catch (_) {
      event.preventDefault();
      const warning = document.createElement("p");
      warning.id = "calculator-transfer-warning";
      warning.setAttribute("role","alert");
      warning.tabIndex = -1;
      warning.textContent = retry[locale] || retry.en;
      link.after(warning);
      warning.focus({ preventScroll:true });
      warning.scrollIntoView({ block:"center" });
      return false;
    }
  }
  window.jabbarCalculatorTransfer = {describe,save};
})();
