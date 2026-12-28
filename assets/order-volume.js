(function () {
  "use strict";
  const orderLabels = {
    en: ["Order analysis","File","Product rows","Unique products","Total quantity","Total cartons","Total volume","Total weight","Order value","Container estimate","Not provided","currency pending","LCL / trial shipment","40HQ","About {n} × 40HQ"],
    zh: ["订单自动统计结果","文件","商品行数","商品种类","总数量","总箱数","总体积","总重量","订单金额","集装箱装载估算","表格未提供","币种待确认","适合拼箱或小批量试单","40英尺高柜","约需 {n} 个40英尺高柜"],
    es: ["Análisis del pedido","Archivo","Filas de producto","Productos distintos","Cantidad total","Cajas totales","Volumen total","Peso total","Valor del pedido","Estimación del contenedor","No indicado","moneda pendiente","LCL / envío de prueba","40HQ","Aprox. {n} × 40HQ"],
    ar: ["تحليل الطلب","الملف","صفوف المنتجات","المنتجات المختلفة","إجمالي الكمية","إجمالي الكراتين","إجمالي الحجم","إجمالي الوزن","قيمة الطلب","تقدير الحاوية","غير متوفر","العملة بانتظار التأكيد","LCL / شحنة تجريبية","40HQ","حوالي {n} × 40HQ"],
    fr: ["Analyse de la commande","Fichier","Lignes produit","Produits distincts","Quantité totale","Nombre total de cartons","Volume total","Poids total","Valeur de la commande","Estimation du conteneur","Non indiqué","devise à confirmer","LCL / envoi d’essai","40HQ","Environ {n} × 40HQ"],
    pt: ["Análise do pedido","Arquivo","Linhas de produto","Produtos distintos","Quantidade total","Total de caixas","Volume total","Peso total","Valor do pedido","Estimativa de contêiner","Não informado","moeda a confirmar","LCL / envio de teste","40HQ","Aprox. {n} × 40HQ"],
    ru: ["Анализ заказа","Файл","Строки товаров","Уникальные товары","Общее количество","Всего коробок","Общий объем","Общий вес","Стоимость заказа","Расчет контейнера","Не указано","валюта не подтверждена","LCL / пробная отправка","40HQ","Примерно {n} × 40HQ"],
    de: ["Bestellanalyse","Datei","Produktzeilen","Unterschiedliche Produkte","Gesamtmenge","Kartons gesamt","Gesamtvolumen","Gesamtgewicht","Bestellwert","Containerschätzung","Nicht angegeben","Währung ausstehend","LCL / Testsendung","40HQ","Etwa {n} × 40HQ"],
    it: ["Analisi dell’ordine","File","Righe prodotto","Prodotti distinti","Quantità totale","Cartoni totali","Volume totale","Peso totale","Valore dell’ordine","Stima del container","Non indicato","valuta da confermare","LCL / spedizione di prova","40HQ","Circa {n} × 40HQ"],
    tr: ["Sipariş analizi","Dosya","Ürün satırları","Farklı ürünler","Toplam miktar","Toplam koli","Toplam hacim","Toplam ağırlık","Sipariş tutarı","Konteyner tahmini","Belirtilmemiş","para birimi onayı bekliyor","LCL / deneme sevkiyatı","40HQ","Yaklaşık {n} × 40HQ"],
  };

  const phrases = {
    zh: ["已知体积小计","有体积的商品行","资料不足，无法估柜","含 5% 预留","旧报告，体积完整性未核实"],
    en: ["Known volume subtotal","Rows with volume","Insufficient data for a container estimate","With 5% buffer","Legacy report: volume coverage unverified"],
    es: ["Subtotal del volumen conocido","Filas con volumen","Datos insuficientes para estimar el contenedor","Con 5 % de reserva","Informe anterior: cobertura de volumen sin verificar"],
    ar: ["المجموع الجزئي للحجم المعروف","الصفوف ذات الحجم","البيانات غير كافية لتقدير الحاويات","مع احتياط 5%","تقرير سابق: لم يُتحقق من اكتمال الحجم"],
    fr: ["Sous-total du volume connu","Lignes avec volume","Données insuffisantes pour estimer le conteneur","Avec 5 % de marge","Ancien rapport : couverture du volume non vérifiée"],
    pt: ["Subtotal do volume conhecido","Linhas com volume","Dados insuficientes para estimar o contêiner","Com 5% de reserva","Relatório anterior: cobertura do volume não verificada"],
    ru: ["Сумма известных объёмов","Строки с объёмом","Недостаточно данных для расчёта контейнеров","С запасом 5%","Старый отчёт: полнота объёма не проверена"],
    de: ["Zwischensumme bekannter Volumen","Zeilen mit Volumen","Keine Containerschätzung: Angaben fehlen","Mit 5 % Puffer","Älterer Bericht: Vollständigkeit nicht geprüft"],
    it: ["Subtotale del volume noto","Righe con volume","Dati insufficienti per stimare i container","Con il 5% di margine","Rapporto precedente: completezza del volume non verificata"],
    tr: ["Bilinen hacim ara toplamı","Hacmi bilinen satırlar","Konteyner tahmini için veri yetersiz","%5 pay ile","Eski rapor: hacim verilerinin tamlığı doğrulanmadı"]
  };
  function percentText(value) {
    if (!(value > 0)) return "0%";
    if (value >= 100) return "100%";
    if (value < 1) return "<1%";
    if (value > 99) return ">99%";
    return Math.round(value) + "%";
  }
  function metric(value, locale, digits) {
    if (value > 0 && value < .001) {
      return value < .000001 ? "< " + (.000001).toLocaleString(locale,{maximumFractionDigits:6})
        : value.toLocaleString(locale,{maximumSignificantDigits:3});
    }
    return value.toLocaleString(locale,{maximumFractionDigits:digits});
  }
  function loadVolume(value, locale) {
    const num = n => n.toLocaleString(locale, {maximumFractionDigits:3});
    return value > 0 && value < 0.001 ? "<" + num(0.001) : value > 67.999 && value < 68 ? "<" + num(68) : num(value);
  }
  function terms(locale) { return phrases[locale.split("-")[0]] || phrases.en; }
  function assess(locale, rows, covered, net) {
    const t = terms(locale), coverageKnown = Number.isSafeInteger(rows) && rows >= 0 &&
      Number.isSafeInteger(covered) && covered >= 0 && covered <= rows;
    const coverage = coverageKnown ? t[1] + ": " + covered.toLocaleString(locale) + "/" + rows.toLocaleString(locale) : t[4];
    const complete = coverageKnown && rows > 0 && covered === rows && Number.isFinite(net) && net > 0 && Number.isFinite(net * 1.05);
    const buffer = complete ? net * 1.05 : null;
    return { complete, buffer, coverage, known: t[0], unavailable: t[2], bufferLabel: t[3],
      count: complete ? Math.max(1, Math.ceil((buffer - 1e-7) / 68)) : 0 };
  }
  function format(locale, d, scope) {
    const t = orderLabels[locale.split("-")[0]] || orderLabels.en;
    const finite = n => n === null || typeof n === "number" && Number.isFinite(n);
    if (typeof d.file !== "string" || !Array.isArray(d.values) || d.values.length !== 6 || !d.values.every(finite) ||
        !Array.isArray(d.amounts) || !d.amounts.every(a=>a && typeof a.currency === "string" && finite(a.value))) return "";
    const num = (n,digits) => n === null ? t[10] : digits === 3 ? metric(n,locale,digits) : n.toLocaleString(locale,{maximumFractionDigits:digits});
    const state = assess(locale, d.values[0], d.coveredRows, d.values[4]);
    const values = d.values.map((n,i)=>num(n,[0,0,2,2,3,2][i]) + (n === null ? "" : i === 4 ? " m³" : i === 5 ? " kg" : ""));
    const amount = d.amounts.map(a=>(a.currency ? a.currency+" " : "") + num(a.value,2) + (a.currency ? "" : " · "+t[11])).join(" / ");
    const container = !state.complete ? state.unavailable : state.buffer <= 8 ? t[12] : state.count === 1 ? t[13] : t[14].replace("{n}",state.count.toLocaleString(locale));
    if (d.coverage && !window.JabbarOrderSubtotals) return "";
    if (d.quantities) {
      values[2] = window.JabbarOrderSubtotals?.quantities?.(locale,d.quantities);
      if (!values[2]) return "";
    }
    const lines = [t[0],...[d.file || t[10],...values,amount || t[10],container + (scope || "")].map((v,i)=>{
      const title=i === 5 && !state.complete ? state.known : t[i+1];
      return (d.coverage ? window.JabbarOrderSubtotals.label(locale,i+1,d.values[0],d.coverage,title) : title)+": "+v;
    })];
    lines.push(state.coverage);
    if (state.complete) lines.push(state.bufferLabel + ": " + num(state.buffer,3) + " m³");
    if (state.count > 0 && state.buffer > 8) {
      const tail = Math.min(68, Math.max(0,state.buffer - (state.count - 1)*68));
      const usage = "40HQ #" + state.count + ": " + percentText(tail/68*100);
      lines.push(locale.split("-")[0] === "ar" ? "\u2066" + usage + "\u2069" : usage);
    }
    return lines.join("\n");
  }
  window.JabbarOrderVolume = { assess, format, percentText, loadVolume, metric, templates:orderLabels, terms };
}());
