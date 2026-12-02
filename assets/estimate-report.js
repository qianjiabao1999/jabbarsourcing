(function () {
  "use strict";
  const note = globalThis.document?.currentScript?.dataset.volumeScope;
  const scope = note ? " · " + note : "";
  const labels = {
    zh: ["CBM 体积估算结果","产品","尺寸","箱数","单箱体积","总体积","含 5% 预留","装柜建议","总重量","备注","未填写","适合拼箱或小批量试单","40英尺高柜装载约","需要约 {n} 个40英尺高柜"],
    en: ["CBM estimate result","Product","Dimensions","Cartons","CBM / carton","Total CBM","With 5% buffer","Container suggestion","Total weight","Notes","Not provided","Suitable for LCL or trial order","40HQ about","About {n} x 40HQ needed"],
    es: ["Resultado estimado CBM","Producto","Dimensiones","Cajas","CBM / caja","CBM total","Con 5% reserva","Sugerencia de contenedor","Peso total","Notas","Sin dato","Adecuado para LCL o pedido de prueba","40HQ aprox.","Se necesitan aprox. {n} x 40HQ"],
    ar: ["نتيجة تقدير CBM","المنتج","الأبعاد","عدد الكراتين","CBM لكل كرتون","إجمالي CBM","مع احتياط 5%","اقتراح الحاوية","الوزن الإجمالي","ملاحظات","غير محدد","مناسب للشحن المجمع أو طلب تجريبي","40HQ حوالي","تحتاج تقريبًا {n} × 40HQ"],
    fr: ["Résultat estimation CBM","Produit","Dimensions","Cartons","CBM / carton","CBM total","Avec 5% de marge","Suggestion conteneur","Poids total","Notes","Non renseigné","Adapté au groupage ou test","40HQ env.","Environ {n} x 40HQ nécessaires"],
    pt: ["Resultado estimado CBM","Produto","Dimensões","Caixas","CBM / caixa","CBM total","Com 5% de reserva","Sugestão de contêiner","Peso total","Observações","Não informado","Adequado para LCL ou pedido teste","40HQ aprox.","Cerca de {n} x 40HQ necessários"],
    ru: ["Результат расчёта CBM","Товар","Размеры","Коробок","CBM / коробка","Общий CBM","С запасом 5%","Рекомендация","Общий вес","Примечания","Не указано","Подходит для LCL или пробного заказа","40HQ примерно","Нужно примерно {n} x 40HQ"],
    de: ["CBM-Schätzung","Produkt","Abmessungen","Kartons","CBM / Karton","Gesamt-CBM","Mit 5% Puffer","Container-Empfehlung","Gesamtgewicht","Notizen","Nicht angegeben","Geeignet für LCL oder Testbestellung","40HQ ca.","Ca. {n} x 40HQ nötig"],
    it: ["Risultato stima CBM","Prodotto","Dimensioni","Cartoni","CBM / cartone","CBM totale","Con 5% margine","Suggerimento container","Peso totale","Note","Non indicato","Adatto a LCL o ordine prova","40HQ circa","Servono circa {n} x 40HQ"],
    tr: ["CBM hesaplama sonucu","Ürün","Ölçüler","Karton","CBM / karton","Toplam CBM","%5 pay ile","Konteyner önerisi","Toplam ağırlık","Notlar","Girilmedi","LCL veya deneme siparişi için uygun","40HQ yaklaşık","Yaklaşık {n} x 40HQ gerekir"],
  };
  // 旧草稿无法证明每一商品行都有体积。保留原来文件名/金额，旧柜型不作结论。
  function legacyOrder(locale, text) {
    const {templates: orderLabels, terms} = window.JabbarOrderVolume || {};
    if (!orderLabels || !terms) return text;
    const lines = text.split("\n"), t = orderLabels[locale.split("-")[0]] || orderLabels.en, q = terms(locale);
    const old = Object.values(orderLabels).find(row => row[0] === lines[0] &&
      (lines.length === 10 || lines.length === 11) && lines[1]?.startsWith(row[1]+": "));
    if (!old) return text;
    const sourceTerms = terms(Object.keys(orderLabels).find(key => orderLabels[key] === old));
    const result = [t[0]];
    for(let i=1;i<10;i++) {
      const prefix = (i===6 && lines[i].startsWith(sourceTerms[0]+": ") ? sourceTerms[0] : old[i]) + ": ";
      if (!lines[i].startsWith(prefix)) return text;
      let value = lines[i].slice(prefix.length);
      if (i>1 && value === old[10]) value = t[10];
      if (i===8) value = value.split(" · "+old[11]).join(" · "+t[11]);
      if (i===9) value = q[2];
      result.push((i===6 ? q[0] : t[i])+": "+value);
    }
    if (lines.length===11 && lines[10]!==sourceTerms[4]) return text;
    result.push(q[4]);
    return result.join("\n");
  }
  function helpers(locale) {
    const lang = locale.split("-")[0], t = labels[lang] || labels.en;
    const isolate = v => lang === "ar" ? "\u2066" + v + "\u2069" : String(v);
    const recommendation = v => lang === "ar" ? v.replace(/[<>]?[0-9]+(?:HQ|%)?/g, isolate) : v;
    return { t, isolate, recommendation };
  }
  function format(locale, d, product) {
    if (d && d.kind === "order") return window.JabbarOrderVolume?.format(locale,d,scope) || "";
    if (!d || !Array.isArray(d.dims) || d.dims.length !== 3 || ![...d.dims,d.per,d.total,d.buffer].every(n => Number.isFinite(n) && n > 0) ||
        !Number.isSafeInteger(d.qty) || d.qty < 1 || !["cm","in"].includes(d.unit) ||
        !(d.kg === null || Number.isFinite(d.kg) && d.kg >= 0) || typeof d.note !== "string") return "";
    const { t, isolate, recommendation } = helpers(locale);
    const small = (v, digits) => {
      const floor = 10 ** -digits, opt = { maximumFractionDigits: digits };
      return v > 0 && v < floor ? "< " + floor.toLocaleString(locale, opt) : v.toLocaleString(locale,
        v > 0 && v < 0.001 ? { maximumSignificantDigits: 3 } : opt);
    };
    const volume = v => isolate((v < 0.001 ? small(v, 6) : v.toLocaleString(locale, { minimumFractionDigits:3, maximumFractionDigits:3 })) + " m³");
    // 老标签页可能混用旧版或没有共享脚本；手填报告不可因此丢失。
    const percent = window.JabbarOrderVolume?.percentText || (n => n > 99 && n < 100 ? ">99%" : Math.round(n) + "%");
    const container = d.buffer <= 8 ? t[11] : d.buffer <= 68 ? t[12] + " " + percent(d.buffer / 68 * 100) :
      t[13].replace("{n}", String(Math.ceil(d.buffer / 68)));
    return [t[0], t[1] + ": " + (product || "-"), t[2] + ": " + isolate(d.dims.join(" × ") + " " + d.unit),
      t[3] + ": " + isolate(d.qty), t[4] + ": " + volume(d.per), t[5] + ": " + volume(d.total), t[6] + ": " + volume(d.buffer),
      t[7] + " (" + t[6] + "): " + recommendation(container) + scope,
      t[8] + ": " + (d.kg === null ? t[10] : isolate(small(d.kg,3) + " kg")), t[9] + ": " + (d.note || "-")].join("\n");
  }
  // 旧草稿仅迁移可确认的固定模板；不猜测未知格式。
  function legacy(locale, text) {
    if (!text) return text;
    const lines = text.split("\n"), matches = row => row[0] === lines[0] && lines[1]?.startsWith(row[1]+": ") && lines[2]?.startsWith(row[2]+": ");
    const src = Object.values(labels).find(matches);
    const { t, isolate, recommendation } = helpers(locale);
    if (!src) return legacyOrder(locale,text);
    if (src === t || lines.length < 10) return text;
    const key = (row,i) => i === 7 ? row[7] + " (" + row[6] + ")" : row[i];
    const vals = [""];
    for(let i=1;i<=9;i++) {
      const prefix = key(src,i) + ": ";
      if (!lines[i].startsWith(prefix)) return text;
      vals.push(lines[i].slice(prefix.length));
    }
    // 仅处置系统字段；产品/备注及其多行内容逐字保留。
    for(let i=2;i<=8;i++) vals[i] = vals[i].replace(/[\u2066\u2069]/g, "");
    if (vals[7] === src[11]) vals[7] = t[11];
    else if (vals[7].startsWith(src[12] + " ") && /^(?:\d+|<1|>99)%$/.test(vals[7].slice(src[12].length+1))) vals[7] = t[12] + vals[7].slice(src[12].length);
    else {
      const [first,last] = src[13].split("{n}");
      if (!vals[7].startsWith(first) || !vals[7].endsWith(last)) return text;
      const n = vals[7].slice(first.length, last ? -last.length : undefined);
      if (!/^\d+(?:\.\d+)?(?:e\+\d+)?$/i.test(n)) return text;
      vals[7] = t[13].replace("{n}",n);
    }
    for(let i=2;i<=6;i++) vals[i] = isolate(vals[i]);
    vals[7] = recommendation(vals[7]); vals[8] = vals[8] === src[10] ? t[10] : isolate(vals[8]);
    return [t[0], ...vals.slice(1).map((v,i)=>key(t,i+1) + ": " + v), ...lines.slice(10)].join("\n");
  }
  window.jabbarEstimateReport = { format, legacy };
}());
