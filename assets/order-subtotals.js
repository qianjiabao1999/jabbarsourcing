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
  // 订单单位分组，不能将打、包、箱、件或节相加。
  const keys=["fixtures","goods","other","dozen","pack","cartons"];
  const units = {
    zh:"节|件|其他订单|打|包|箱", en:"fixtures|pcs|other orders|dozen|packs|cartons",
    es:"muebles|uds.|otros pedidos|docenas|paquetes|cajas", ar:"وحدة رفوف|قطعة|طلبات أخرى|دستة|عبوة|كراتين",
    fr:"meubles|pièces|autres commandes|douzaines|paquets|cartons", pt:"móveis|un.|outros pedidos|dúzias|pacotes|caixas",
    ru:"секц.|шт.|другие заказы|дюж.|упак.|коробок", de:"Regale|Stk.|andere Bestellungen|Dutzend|Packungen|Kartons",
    it:"scaffali|pz|altri ordini|dozzine|confezioni|cartoni", tr:"raf|adet|diğer siparişler|düzine|paket|koli"
  };
  function unitName(locale,key) {
    return (units[locale.split("-")[0]]||units.en).split("|")[keys.indexOf(key)]||"";
  }
  function quantities(locale, values) {
    if (!values || typeof values !== "object") return "";
    const list=[];
    for (const key of keys) {
      if (!Object.hasOwn(values,key)) continue;
      const n=values[key], name=unitName(locale,key), other=key==="other";
      if (!Number.isFinite(n)||n<0||(!other&&!Number.isSafeInteger(n))) return "";
      const number=n.toLocaleString(locale,{maximumFractionDigits:2});
      const text=other ? name+": "+number : number+" "+name;
      list.push(text);
    }
    return (locale.startsWith("ar") && list.length>1 ? list.map(t=>"\u2067"+t+"\u2069") : list).join(" · ");
  }
  window.JabbarOrderSubtotals={fields, partial, label, quantities, unitName};
}());
