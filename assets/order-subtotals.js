(function () {
  "use strict";
  // 来源不完整时，网页、询价和导出使用相同的小计标题及行数。
  const labels = {
    zh:["已知数量小计","已知箱数小计","已知重量小计","已知金额小计","行"],
    en:["Known quantity subtotal","Known cartons subtotal","Known weight subtotal","Known amount subtotal","rows"],
    es:["Subtotal de unidades","Subtotal de cajas","Subtotal de peso","Subtotal del importe","filas"],
    ar:["مجموع الكمية المتاحة","مجموع الكراتين المتاحة","مجموع الوزن المتاح","مجموع المبالغ المتاحة","صفوف"],
    fr:["Sous-total des quantités","Sous-total des cartons","Sous-total du poids","Sous-total des montants","lignes"],
    pt:["Subtotal de unidades","Subtotal de caixas","Subtotal do peso","Subtotal dos valores","linhas"],
    ru:["Сумма указанных количеств","Учтено коробок","Учтённый вес","Учтённая сумма","строк"],
    de:["Teilmenge","Erfasste Kartons","Erfasstes Gewicht","Erfasster Teilbetrag","Zeilen"],
    it:["Subtotale quantità","Subtotale cartoni","Subtotale peso","Subtotale importi","righe"],
    tr:["Bilinen miktar ara toplamı","Bilinen koli ara toplamı","Bilinen ağırlık ara toplamı","Bilinen tutar ara toplamı","satır"]
  };
  const fields = ["quantityRows","cartonRows","weightRows","amountRows"];
  function partial(metrics) {
    const result={};
    for (const key of fields) {
      if (metrics[key]>0 && metrics[key]<metrics.productRows) result[key]=metrics[key];
    }
    return Object.keys(result).length ? result : null;
  }
  function label(locale, index, rows, coverage, fallback) {
    const i=[4,5,7,8].indexOf(index);
    if (i<0 || !coverage || coverage[fields[i]]==null) return fallback;
    const count=coverage[fields[i]];
    const t=labels[locale.split("-")[0]] || labels.en;
    const fraction=Number.isSafeInteger(count) && count>0 && count<rows
      ? count.toLocaleString(locale)+"/"+rows.toLocaleString(locale) : "?";
    return t[i]+" ("+fraction+" "+t[4]+")";
  }
  // 货架按节、商品按件；普通订单没有这两种单位的保证，不跨口径相加。
  const units = {
    zh:["节","件","其他订单"], en:["fixtures","pcs","other orders"], es:["muebles","uds.","otros pedidos"],
    ar:["وحدة رفوف","قطعة","طلبات أخرى"], fr:["meubles","pièces","autres commandes"],
    pt:["móveis","un.","outros pedidos"], ru:["секц.","шт.","другие заказы"],
    de:["Regale","Stk.","andere Bestellungen"], it:["scaffali","pz","altri ordini"], tr:["raf","adet","diğer siparişler"]
  };
  function quantities(locale, values) {
    if (!values || typeof values !== "object") return "";
    const lang=locale.split("-")[0], names=units[lang]||units.en;
    const list=[];
    for (const [i,key] of ["fixtures","goods","other"].entries()) {
      if (!Object.hasOwn(values,key)) continue;
      const n=values[key];
      if (!Number.isFinite(n)||n<0||(i!==2&&!Number.isSafeInteger(n))) return "";
      const number=n.toLocaleString(locale,{maximumFractionDigits:2});
      const text=i===2 ? names[i]+": "+number : number+" "+names[i];
      list.push(lang==="ar" ? "\u2067"+text+"\u2069" : text);
    }
    return list.join(" · ");
  }
  window.JabbarOrderSubtotals={fields, partial, label, quantities};
}());
