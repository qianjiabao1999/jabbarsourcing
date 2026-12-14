// 仅按用户选择生成空白工作簿，不读取上传的文件、询价或本机草稿。
(function (scope) {
  "use strict";
  // 依次为示例页名、商品、件数、箱数、装箱量、两种基数、三轴、两种重量、件价、币种、示例品名与说明。
  var fields = {
    zh: ["示例（无需填写）","商品名称","数量 (件)","箱数","每箱件数","外箱","单件","长","宽","高","每箱毛重","单件重量","每件单价","币种","水杯","只填写第一页。数量填总件数，单价按件，币种使用三位代码。"],
    en: ["Example only","Product","Quantity (pcs)","Cartons","Pieces per carton","Carton","Item","Length","Width","Height","Weight per carton","Unit weight","Price per piece","Currency","Cup","Fill in the first sheet only. Use total pieces, price per piece and a three-letter currency code."],
    es: ["Solo ejemplo","Producto","Cantidad (piezas)","Cajas","Piezas por caja","Caja","Pieza","Largo","Ancho","Alto","Peso por caja","Peso unitario","Precio por pieza","Moneda","Vaso","Completa solo la primera hoja. Indica el total de piezas, el precio por pieza y el código de moneda de tres letras."],
    ar: ["مثال فقط","اسم المنتج","الكمية (قطعة)","عدد الكراتين","عدد القطع في الكرتون","كرتون","قطعة","الطول","العرض","الارتفاع","وزن الكرتون","وزن الوحدة","السعر لكل قطعة","العملة","كوب","املأ الورقة الأولى فقط. أدخل إجمالي القطع وسعر القطعة ورمز العملة المكوّن من ثلاثة أحرف."],
    fr: ["Exemple uniquement","Produit","Quantité (pièces)","Nombre de cartons","Pièces par carton","Carton","Pièce","Longueur","Largeur","Hauteur","Poids par carton","Poids unitaire","Prix par pièce","Devise","Gobelet","Remplissez uniquement la première feuille. Indiquez le nombre total de pièces, le prix par pièce et le code devise à trois lettres."],
    pt: ["Apenas exemplo","Produto","Quantidade (unidades)","Caixas","Unidades por caixa","Caixa","Unidade","Comprimento","Largura","Altura","Peso por caixa","Peso unitário","Preço por unidade","Moeda","Copo","Preencha apenas a primeira folha. Indique o total de unidades, o preço por unidade e o código da moeda com três letras."],
    ru: ["Только пример","Товар","Количество (шт)","Коробки","Штук в коробке","Коробка","Штука","Длина","Ширина","Высота","Вес коробки","Вес единицы","Цена за единицу","Валюта","Стакан","Заполните только первый лист. Укажите общее количество штук, цену за единицу и трёхбуквенный код валюты."],
    de: ["Nur Beispiel","Produkt","Menge (Stück)","Kartons","Stück pro Karton","Karton","Stück","Länge","Breite","Höhe","Gewicht pro Karton","Stückgewicht","Preis pro Stück","Währung","Becher","Nur das erste Blatt ausfüllen. Gesamtstückzahl, Stückpreis und dreistelligen Währungscode angeben."],
    it: ["Solo esempio","Prodotto","Quantità (pezzi)","Cartoni","Pezzi per cartone","Cartone","Pezzo","Lunghezza","Larghezza","Altezza","Peso per cartone","Peso unitario","Prezzo per pezzo","Valuta","Bicchiere","Compila solo il primo foglio. Indica i pezzi totali, il prezzo per pezzo e il codice valuta di tre lettere."],
    tr: ["Yalnızca örnek","Ürün adı","Miktar (adet)","Koli sayısı","Koli içi adet","Koli","Adet","Uzunluk","Genişlik","Yükseklik","Koli ağırlığı","Birim ağırlık","Birim fiyat","Para birimi","Bardak","Yalnızca ilk sayfayı doldurun. Toplam adedi, birim fiyatı ve üç harfli para birimi kodunu girin."]
  };

  scope.createPurchaseTemplate = function (XLSX, lang, carton, title) {
    var t = fields[lang] || fields.en;
    var headers = [t[1], "SKU", t[2]];
    var example = [t[14], "JS-01", 240];
    if (carton) {
      headers.push(t[3], t[4]);
      example.push(10, 24);
    }
    var basis = t[carton ? 5 : 6];
    t.slice(7, 10).forEach(function (axis) {
      headers.push(basis + (lang === "zh" ? "" : " · ") + axis + " (cm)");
    });
    headers.push(t[carton ? 10 : 11] + " (kg)", t[12], t[13]);
    example.push.apply(example, carton ? [60, 40, 30, 12, 2, "USD"] : [10, 10, 12, 0.45, 2, "USD"]);

    var book = XLSX.utils.book_new();
    var form = XLSX.utils.aoa_to_sheet([headers]);
    form["!cols"] = headers.map(function (name, index) {
      return { wch: Math.max(index === 0 ? 30 : 16, name.length * (lang === "zh" ? 2 : 1.3) + 5) };
    });
    XLSX.utils.book_append_sheet(book, form, title);
    // 示例纵排且数字为说明文本，避免导入时把示例当作订单行。
    var guide = XLSX.utils.aoa_to_sheet([[t[0], t[15]]].concat(headers.map(function (name, index) {
      return [name, String(example[index])];
    })));
    guide["!cols"] = [{ wch: 36 }, { wch: 68 }];
    guide["!rows"] = [{ hpt: 44 }];
    XLSX.utils.book_append_sheet(book, guide, t[0]);
    if (lang === "ar") book.Workbook = { Views: [{ RTL: true }] };
    return XLSX.write(book, { type: "array", bookType: "xlsx", compression: true });
  };
})(self);
