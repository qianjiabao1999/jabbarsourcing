/*
 * Jabbar Sourcing order workbook parser.
 * Runs as a Web Worker in production and exposes the same core on window for
 * the no-Worker fallback used by older browsers.
 */
(function (scope) {
  "use strict";

  var VERSION = "order-20261231b";
  var MAX_ROWS = 10000;
  var MAX_COLUMNS = 100;
  var XLSX_URL = "/assets/vendor/xlsx.full.min.js?v=0.20.3";
  var isWorker = typeof WorkerGlobalScope !== "undefined" && scope instanceof WorkerGlobalScope;

  var FIELD_DEFINITIONS = [
    { key: "cartonWeight", words: [
      "每箱重量", "单箱重量", "每箱毛重", "单箱毛重", "每箱净重", "每箱重", "箱重", "重量/箱", "單箱重量",
      "weight per carton", "weight per box", "weight per ctn", "carton weight", "box weight", "ctn weight",
      "weight/carton", "weight/ctn", "weight/box", "kg/ctn", "kg/carton", "kg/box", "g.w./ctn", "gw/ctn",
      "peso por caja", "وزن الكرتون", "الوزن لكل كرتون", "poids par carton", "peso por caixa", "вес коробки",
      "вес на коробку", "gewicht pro karton", "kartongewicht", "peso per cartone", "koli ağırlığı", "koli başına ağırlık"
    ] },
    { key: "cartonVolume", words: [
      "每箱体积", "单箱体积", "每箱體積", "單箱體積", "体积/箱", "箱体积",
      "volume per carton", "volume per box", "volume per ctn", "carton volume", "ctn volume", "box volume",
      "volume/carton", "volume/ctn", "volume/box", "cbm/ctn", "cbm/carton", "cbm per carton", "cbm per ctn",
      "m3/ctn", "m³/ctn", "m3/carton", "m³/carton", "m3/box", "m³/box", "cbm/box", "cbm per box",
      "volumen por caja", "حجم الكرتون", "الحجم لكل كرتون", "volume par carton",
      "volume por caixa", "объем коробки", "объём коробки", "объем на коробку", "volumen pro karton", "kartonvolumen",
      "volume per cartone", "koli hacmi", "koli başına hacim"
    ] },
    // 装箱规格、计价单位和整行件数是不同字段，不能只按 quantity / price 匹配。
    { key: "piecesPerPack", words: ["每包件数", "每包数量", "件/包", "pieces per pack", "units per pack", "pcs per pack", "pieces/pack", "pcs/pack", "piezas por paquete", "pièces par paquet", "unidades por pacote", "stück pro packung", "pezzi per confezione", "paket içi adet", "шт/упаковка", "عدد القطع في العبوة"] },
    { key: "piecesPerCarton", words: [
      "每箱件数", "每箱数量", "每箱件數", "每箱數量", "每箱装量", "装箱量", "件/箱", "个/箱",
      "quantity per carton", "quantity per box", "qty per carton", "qty per box", "qty/ctn", "qty/carton", "qty/box",
      "quantity per ctn", "qty per ctn", "quantity/ctn", "quantity/carton", "quantity/box",
      "pcs per ctn", "pieces per ctn", "pieces/ctn", "pieces/carton", "pieces/box", "units per ctn", "units/ctn",
      "pcs/ctn", "pcs/carton", "pcs/box", "pieces per carton", "pieces per box", "pcs per carton", "pcs per box", "units per carton", "units per box",
      "unidades por caja", "cantidad por caja", "piezas por caja", "عدد القطع في الكرتون", "الكمية لكل كرتون",
      "quantité par carton", "pièces par carton", "unités par carton", "unidades por caixa", "quantidade por caixa",
      "штук в коробке", "количество в коробке", "шт/кор", "stück pro karton", "menge pro karton", "stücke je karton",
      "pezzi per cartone", "quantità per cartone", "koli içi adet", "koli başına adet"
    ] },
    { key: "cartonPrice", words: [
      "每箱单价", "每箱价格", "每箱單價", "每箱價格", "箱单价", "箱价", "单价/箱",
      "price per carton", "price per box", "price per ctn", "price/ctn", "price/carton", "price/box", "carton price", "box price", "ctn price",
      "precio por caja", "سعر الكرتون", "السعر لكل كرتون", "prix par carton", "preço por caixa",
      "цена за коробку", "preis pro karton", "kartonpreis", "prezzo per cartone", "koli fiyatı", "koli başına fiyat"
    ] },
    { key: "totalWeight", words: ["总重量", "总重", "total weight", "gross weight total", "peso total", "poids total", "peso total", "общий вес", "итоговый вес", "gesamtgewicht", "peso totale", "toplam ağırlık", "الوزن الإجمالي"] },
    { key: "totalVolume", words: ["总体积", "总体積", "total volume", "volume total", "volumen total", "volume total", "volume total", "общий объем", "общий объём", "gesamtvolumen", "volume totale", "toplam hacim", "الحجم الإجمالي"] },
    { key: "unitWeight", words: ["单件重量", "单重", "每件重量", "单位重量", "重量", "unit weight", "weight per unit", "weight", "peso unitario", "peso", "poids unitaire", "poids", "peso unitário", "вес единицы", "вес", "stückgewicht", "gewicht", "peso unitario", "peso", "birim ağırlık", "ağırlık", "وزن الوحدة", "الوزن"] },
    { key: "unitVolume", words: ["单件体积", "单体积", "每件体积", "单位体积", "体积", "體積", "unit volume", "volume per unit", "volume", "volumen unitario", "volumen", "volume unitaire", "volume", "volume unitário", "объем единицы", "объём единицы", "объем", "объём", "stückvolumen", "volumen", "volume unitario", "volume", "birim hacim", "hacim", "حجم الوحدة", "الحجم"] },
    { key: "unitPrice", words: ["单价", "单位价格", "unit price", "price per unit", "price", "precio unitario", "precio", "prix unitaire", "prix", "preço unitário", "preço", "цена за единицу", "цена", "einzelpreis", "preis", "prezzo unitario", "prezzo", "birim fiyat", "fiyat", "سعر الوحدة", "السعر"] },
    { key: "amount", words: ["小计", "金额", "合计金额", "总价", "line total", "subtotal", "amount", "total price", "importe", "subtotal", "montant", "sous total", "valor", "subtotal", "сумма", "итого", "gesamtbetrag", "zwischensumme", "importo", "subtotale", "ara toplam", "tutar", "المجموع الفرعي", "المبلغ"] },
    { key: "cartons", words: ["箱数", "纸箱数", "件箱", "cartons", "carton count", "boxes", "number of cartons", "cajas", "cartones", "nombre de cartons", "colis", "caixas", "коробки", "коробов", "kartons", "kartonanzahl", "cartoni", "koli", "koli sayısı", "كراتين", "عدد الكراتين"] },
    { key: "qty", words: ["数量", "採購數量", "采购数量", "订购数量", "件数", "qty", "quantity", "units", "cantidad", "quantité", "quantidade", "количество", "menge", "quantità", "adet", "miktar", "الكمية", "عدد"] },
    { key: "product", words: ["商品名称", "产品名称", "商品", "产品", "品名", "货品", "物品", "product name", "product", "item name", "item", "goods", "nombre del producto", "producto", "artículo", "article", "nom du produit", "produit", "article", "nome do produto", "produto", "наименование товара", "наименование", "товар", "продукт", "produktname", "produkt", "artikel", "nome prodotto", "prodotto", "articolo", "ürün adı", "ürün", "malzeme", "اسم المنتج", "المنتج", "الصنف"] },
    { key: "sku", words: ["sku", "货号", "貨號", "款号", "商品编号", "商品编码", "编号", "产品编码", "product code", "item code", "article no", "reference", "referencia", "référence", "código", "артикул", "номер товара", "artikelnummer", "codice articolo", "ürün kodu", "رمز المنتج"] },
    { key: "length", words: ["箱长", "长", "长度", "length", "largo", "longueur", "comprimento", "длина", "länge", "lunghezza", "uzunluk", "الطول"] },
    { key: "width", words: ["箱宽", "宽", "宽度", "width", "ancho", "largeur", "largura", "ширина", "breite", "larghezza", "genişlik", "العرض"] },
    { key: "height", words: ["箱高", "高", "高度", "height", "alto", "hauteur", "altura", "высота", "höhe", "altezza", "yükseklik", "الارتفاع"] },
    { key: "currency", words: ["币种", "货币", "currency", "moneda", "devise", "moeda", "валюта", "währung", "valuta", "para birimi", "العملة"] },
    { key: "weightUnit", words: ["重量单位", "weight unit", "unidad de peso", "unité de poids", "unidade de peso", "единица веса", "gewichtseinheit", "unità di peso", "ağırlık birimi", "وحدة الوزن"] },
    { key: "volumeUnit", words: ["体积单位", "volume unit", "unidad de volumen", "unité de volume", "unidade de volume", "единица объема", "volumeneinheit", "unità di volume", "hacim birimi", "وحدة الحجم"] },
    { key: "dimensionUnit", words: ["尺寸单位", "dimension unit", "unidad de medida", "unité de mesure", "unidade de medida", "единица размера", "maßeinheit", "unità di misura", "ölçü birimi", "وحدة القياس"] },
    { key: "image", words: ["图片", "照片", "图", "image", "photo", "picture", "imagen", "foto", "image", "photo", "imagem", "foto", "изображение", "фото", "bild", "foto", "immagine", "görsel", "fotoğraf", "صورة"] }
  ];

  var SUMMARY_WORDS = /^(?:(?:订单|訂單|order)\s*)?(?:合计|合計|总计|總計|小计|小計|總和|总和|汇总|彙總|summary|grand\s+total|total(?:\s+(?:g[eé]n[eé]ral|geral|global))?|subtotal|sum|suma\s+total|gesamt(?:\s*summe)?|summe|totale(?:\s+(?:complessivo|generale))?|итого|итог|общи[ий]\s+итог|всего|المجموع(?:\s+الكلي)?|الإجمالي(?:\s+الكلي)?|genel\s+toplam|toplam)(?:\s*(?:数量|數量|金额|金額|重量|体积|體積|箱数|箱數|quantity|amount|weight|volume|cartons?))?(?:\s*(?:共|共计|共計|total)?\s*[0-9.,，]+\s*(?:款|项|項|种|種|件|行|products?|items?|rows?)?)?$/i;
  var EXPLICIT_UNIT_WEIGHT_HEADERS = [
    "单件重量", "单重", "每件重量", "单位重量", "unit weight", "weight per unit",
    "peso unitario", "poids unitaire", "peso unitário", "вес единицы", "stückgewicht",
    "birim ağırlık", "وزن الوحدة"
  ];
  var EXPLICIT_UNIT_VOLUME_HEADERS = [
    "单件体积", "单体积", "每件体积", "单位体积", "unit volume", "volume per unit",
    "volumen unitario", "volume unitaire", "volume unitário", "объем единицы", "объём единицы",
    "stückvolumen", "volume unitario", "birim hacim", "حجم الوحدة"
  ];
  var BARCODE_HEADER_WORDS = [
    "商品条码", "商品條碼", "商品条形码", "商品條形碼", "条码", "條碼", "条形码", "條形碼",
    "barcode", "bar code", "product barcode", "codigo de barras", "código de barras", "code barres",
    "code-barres", "código de barras", "штрихкод", "штрих код", "strichcode", "strich code",
    "codice a barre", "barkod", "باركود", "الرمز الشريطي"
  ];
  var IMAGE_HEADER_WORDS = [
    "商品图片", "商品圖片", "产品图片", "產品圖片", "商品图", "商品圖", "产品图", "產品圖", "图片", "圖片", "照片",
    "product image", "product photo", "item image", "item photo", "image", "photo", "picture",
    "imagen", "foto", "image produit", "photo produit", "imagem", "фото", "изображение", "produktbild",
    "bild", "immagine", "görsel", "fotoğraf", "صورة"
  ];

  function normalize(value) {
    return String(value == null ? "" : value)
      .normalize ? String(value == null ? "" : value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[\s\u00a0_\-–—:：/\\|()[\]{}（）]+/g, " ").replace(/\s+/g, " ").trim() : String(value == null ? "" : value).toLowerCase().trim();
  }

  function normalizeProductKey(value) {
    var text = String(value == null ? "" : value);
    if (text.normalize) text = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return text.toLowerCase()
      .replace(/[\s\u00a0_\-–—:：/\\|()[\]{}（）.,，。;；'"“”‘’!?！？@#$%^&*+=~`<>《》]+/g, "")
      .trim();
  }

  function isSummaryValue(value) {
    var text = normalize(value);
    return Boolean(text && SUMMARY_WORDS.test(text));
  }

  function hasExplicitUnitMeaning(value, kind) {
    var text = normalize(value);
    var phrases = kind === "weight" ? EXPLICIT_UNIT_WEIGHT_HEADERS : EXPLICIT_UNIT_VOLUME_HEADERS;
    return Boolean(text && phrases.some(function (phrase) { return text.indexOf(normalize(phrase)) !== -1; }));
  }

  function columnName(index) {
    var name = "";
    for (var n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name;
    return name;
  }

  // 单字表头只允许紧随单位，不能把“长度说明”“最高价”等列当成外箱尺寸。
  function shortAxis(label) {
    var m = /^([长宽高])\s*(?:[(（\[]?\s*(?:[a-z]+|毫米|厘米|米|英寸)\s*[)）\]]?)?$/i.exec(String(label).trim());
    return m && ({ "长":"length", "宽":"width", "高":"height" })[m[1]];
  }

  function matchHeaderDetail(value) {
    var text = normalize(value);
    if (!text) return null;
    // 单独的采购单位列不能被“数量”、“单价”、重量或尺寸单位抢占。
    if (/^(?:(?:采购|采购数量|商品|计量|数量|订购|採購|數量|計量|訂購)?[单單]位|(?:qty|quantity|order|purchase|sales?) unit|unit(?: of measure(?:ment)?)?|u\.?o\.?m\.?|u m|unidad(?: de cantidad)?|unite(?: de quantite)?|unidade(?: de quantidade)?|ед\.?(?: изм\.?)?|единица(?: измерения| количества)?|(?:mengen)?einheit|unita(?: di quantita)?|(?:miktar )?birim[iı]?|(?:ال)?وحدة(?: الكمية)?)$/.test(text))
      return { key:"qtyUnit", score:3000 };
    var axis = shortAxis(value);
    if (axis) return { key: axis, score: 950 };
    if (/^(?:ctns?|no\.? of cartons|箱數|(?:qty|quantity) (?:ctns?|cartons?|boxes))$/.test(text)) return { key: "cartons", score: 3000 };
    if (dimensionBasis(value)) {
      var dimension = FIELD_DEFINITIONS.find(function (def) {
        return AXES.indexOf(def.key) !== -1 && def.words.some(function (word) { return text.indexOf(normalize(word)) !== -1; });
      });
      if (dimension && !/重量|价格|单价|weight|price|volume/i.test(text)) return { key: dimension.key, score: 2500 };
    }
    // Image columns are display-only data. Resolve them before generic product
    // words so Product Image / 商品图片 never becomes the product-name column.
    if (IMAGE_HEADER_WORDS.some(function (word) { return text.indexOf(normalize(word)) !== -1; })) return { key: "image", score: 2500 };
    // Barcode columns are identifiers, never product names. Check them before
    // generic words such as 商品 / product so compound headers like 商品条码
    // and Product Barcode cannot be captured by the product-name mapping.
    if (BARCODE_HEADER_WORDS.some(function (word) { return text.indexOf(normalize(word)) !== -1; })
      || /(^|\s)(?:ean(?:8|13)?|upc(?:a|e)?|gtin(?:8|12|13|14)?)(?:\s|$)/.test(text)) return { key: "sku", score: 2500 };
    // “Unit price (USD/CTN)”中间隔着币种，不能回退成每件价格。
    if (/(?:\/|／|\bper\s+)\s*(?:ctns?|cartons?|boxes|box|箱)(?!\p{L})/iu.test(value)) {
      if (detectWeightUnit(value)) return { key: "cartonWeight", score: 2500 };
      if (detectVolumeUnit(value)) return { key: "cartonVolume", score: 2500 };
      var currency = detectCurrency(value, "header");
      if (/\bprice\b|单价|單價/i.test(value) || currency && currency !== "UNKNOWN")
        return { key: "cartonPrice", score: 2500 };
    }
    // 无 "Price" 的纯币种表头也要检查分母；不认识的计价单位进入待确认。
    var currencyRatio = /^(?:[a-z]{3}|[$€£¥￥]|美元|人民币)\s*[\/／]/i.test(String(value).trim()) &&
      recognisedCodes.has(detectCurrency(value, "header"));
    if (currencyRatio || /(?:USD|EUR|CNY|RMB|美元|人民币|[$€£¥￥])\s*[\/／]\s*\d+|(?:\d{1,9}|百|千)\s*[件只个]\s*(?:单价|价格)|每(?:公斤|千克)价格|سعر\s+لكل|başına\s+fiyat/iu.test(value))
      return { key: "unitPrice", score: 2400 };
    var best = null;
    FIELD_DEFINITIONS.forEach(function (definition) {
      definition.words.forEach(function (word) {
        var normalizedWord = normalize(word);
        var exact = text === normalizedWord;
        var partial = !exact && (normalizedWord.length >= 3 || (/[\u3400-\u9fff]/.test(normalizedWord) && normalizedWord.length >= 2)) && text.indexOf(normalizedWord) !== -1;
        if (!exact && !partial) return;
        var packing = definition.key === "piecesPerCarton" || /^carton(?:Price|Weight|Volume)$/.test(definition.key);
        var score = (exact ? 3000 : packing ? 2000 : 1000) + normalizedWord.length;
        if (!best || score > best.score) best = { key: definition.key, score: score };
      });
    });
    return best;
  }

  function matchHeader(value) {
    var match = matchHeaderDetail(value);
    return match ? match.key : null;
  }

  function isBlank(value) {
    return value == null || String(value).trim() === "";
  }

  function nativeDigits(text) {
    return text.replace(/[０-９]/g, function (digit) { return String(digit.charCodeAt(0) - 0xff10); })
      .replace(/．/g, ".").replace(/，/g, ",")
      .replace(/[٠-٩]/g, function (digit) { return String(digit.charCodeAt(0) - 0x660); })
      .replace(/[۰-۹]/g, function (digit) { return String(digit.charCodeAt(0) - 0x6f0); });
  }

  function numericDetails(value, strictQuantity) {
    if (typeof value === "number") return { value: Number.isFinite(value) ? value : null, ambiguous: false };
    if (value == null) return { value: null, ambiguous: false };
    var original = String(value).trim();
    if (!original || /^[-—–/]$/.test(original)) return { value: null, ambiguous: false };

    var parenthesizedNegative = /^\(.*\)$/.test(original);
    var source = nativeDigits(original).replace(/。/g, ".");
    // 格内换行通常是两个数量。只有明确的三位空格分组才允许去掉空格。
    if (/\d\s+\d/.test(source)) {
      var grouped = source.match(/\d[\d.,٫٬\s]*\d/)[0];
      if (!/^[1-9]\d{0,2}(?:[ \u00a0\u202f]\d{3})+(?:[.,٫]\d+)?$/.test(grouped)) {
        return { value: null, ambiguous: true };
      }
    }
    var compact = source
      .replace(/[−—–]/g, "-")
      .replace(/[()]/g, "")
      .replace(/[\s\u00a0\u202f]/g, "");
    // Extract the numeric token instead of retaining arbitrary E/e letters.
    // This keeps scientific notation (1E+3) while EUR 30 no longer becomes E30.
    var match = compact.match(/[+-]?(?:\d[\d.,٫٬]*|[.,٫]\d+)(?:[eE][+-]?\d+)?/);
    if (!match) return { value: null, ambiguous: false };
    // 可接受“12 pcs”，但区间与多个数字不是一个可合计的数量。
    if (strictQuantity && (match.index !== 0 || /[\d+\-*/]/.test(compact.slice(match[0].length)))) return { value: null, ambiguous: false };
    if (/[٫٬]/.test(match[0])) {
      // 阿语小数点和分组符的含义明确，不能把 ١٫٢٣٤ 当成 1234。
      if (!/^[+-]?(?:(?:\d{1,3}(?:٬\d{3})+|\d+)(?:٫\d+)?|٫\d+)(?:[eE][+-]?\d+)?$/.test(match[0])) return { value: null, ambiguous: true };
      var localized = Number(match[0].replace(/٬/g, "").replace("٫", "."));
      return { value: Number.isFinite(localized) ? (parenthesizedNegative ? -Math.abs(localized) : localized) : null, ambiguous: false };
    }
    if (/[.,]{2}/.test(match[0]) || (/[.,]$/.test(match[0]) && /[.,]/.test(match[0].slice(0, -1)))) {
      return { value: null, ambiguous: true };
    }
    var token = match[0].replace(/[.,]+$/, "");
    if (!token) return { value: null, ambiguous: false };

    var exponentMatch = token.match(/([eE][+-]?\d+)$/);
    var exponent = exponentMatch ? exponentMatch[1] : "";
    var mantissa = exponent ? token.slice(0, -exponent.length) : token;
    var sign = "";
    if (/^[+-]/.test(mantissa)) {
      sign = mantissa.charAt(0);
      mantissa = mantissa.slice(1);
    }
    var commaCount = (mantissa.match(/,/g) || []).length;
    var dotCount = (mantissa.match(/\./g) || []).length;
    var ambiguous = false;
    var normalizedMantissa = mantissa;

    if (commaCount && dotCount) {
      // 不能把 1,23.45 之类的错误分组猜成 123.45。
      if (!/^(?:\d{1,3}(?:,\d{3})+\.\d+|\d{1,3}(?:\.\d{3})+,\d+)$/.test(mantissa)) {
        return { value: null, ambiguous: true };
      }
      var decimalSeparator = mantissa.lastIndexOf(",") > mantissa.lastIndexOf(".") ? "," : ".";
      var groupingSeparator = decimalSeparator === "," ? "." : ",";
      normalizedMantissa = mantissa.split(groupingSeparator).join("");
      if (decimalSeparator === ",") normalizedMantissa = normalizedMantissa.replace(",", ".");
      if ((normalizedMantissa.match(/\./g) || []).length > 1) ambiguous = true;
    } else if (commaCount) {
      if (commaCount === 1) {
        var commaParts = mantissa.split(",");
        if (commaParts[1].length === 3 && /^\d{1,3}$/.test(commaParts[0])) {
          // 1,234 can mean one thousand two hundred thirty-four or 1.234.
          // Use the grouping interpretation provisionally but block export.
          normalizedMantissa = commaParts.join("");
          ambiguous = true;
        } else normalizedMantissa = commaParts[0] + "." + commaParts[1];
      } else if (/^\d{1,3}(?:,\d{3})+$/.test(mantissa)) normalizedMantissa = mantissa.replace(/,/g, "");
      else {
        return { value: null, ambiguous: true };
      }
    } else if (dotCount === 1) {
      var dotParts = mantissa.split(".");
      if (dotParts[1].length === 3 && /^\d{1,3}$/.test(dotParts[0])) {
        // 1.234 can mean one thousand two hundred thirty-four or 1.234.
        // Use the grouping interpretation provisionally but block export.
        normalizedMantissa = dotParts.join("");
        ambiguous = true;
      }
    } else if (dotCount > 1) {
      if (/^\d{1,3}(?:\.\d{3})+$/.test(mantissa)) normalizedMantissa = mantissa.replace(/\./g, "");
      else {
        return { value: null, ambiguous: true };
      }
    }

    if (!normalizedMantissa || normalizedMantissa === ".") return { value: null, ambiguous: ambiguous };
    var result = Number(sign + normalizedMantissa + exponent);
    if (!Number.isFinite(result)) return { value: null, ambiguous: ambiguous };
    if (parenthesizedNegative) result = -Math.abs(result);
    return { value: result, ambiguous: ambiguous };
  }

  function numeric(value) {
    return numericDetails(value).value;
  }

  function textValue(value) {
    if (isBlank(value)) return "";
    return String(value).trim();
  }

  // 明确的货币代码与没有提供币种是两种情况。UNKNOWN 只用于无法识别的明示币种。
  var recognisedCodes = new Set("CNY USD EUR GBP RUB TRY AED SAR JPY CAD AUD NGN CHF INR BRL ZAR KES GHS TZS UGX MXN NZD HKD SGD TWD KRW SEK NOK DKK PLN CZK HUF IDR MYR PHP THB VND XAF XOF".split(" "));
  if (typeof Intl !== "undefined" && typeof Intl.supportedValuesOf === "function") {
    Intl.supportedValuesOf("currency").forEach(function (code) { recognisedCodes.add(code); });
  }
  // 货币符号和科学计数法可与单个数值共存；区间、多个金额不能只取第一个数。
  function moneyDetails(value) {
    if (typeof value === "string") {
      var text = nativeDigits(value).trim().replace(/(\d)[eE][+-]?\d+/g, "$1");
      if (/\d[\d.,٫٬]*\s*[-–—−~～至到+/×*…:]/.test(text) ||
          /\d\s+(?!\d{3}(?!\d))\d/.test(text) ||
          /\d[\d.,٫٬]*\s*(?:to|or|bis|à|a|hasta|إلى|до)\s*\D*\d/iu.test(text) ||
          /\d\s*[^\d.,٫٬\s]+\s*\d/.test(text)) return { value:null, ambiguous:false, multiple:true };
    }
    return numericDetails(value);
  }

  // m3、cm3 和 ft3 的指数不是第二个数量。单元格内出现区间时不取下限估算。
  function measureDetails(value) {
    if (typeof value !== "string") return numericDetails(value);
    var text = nativeDigits(value).replace(/(cm|ft|mm|m)\^?3\b/gi, "$1")
      .replace(/(\d)[eE][+-]?\d+/g, "$1");
    if (/\d\s*[^\d.,，。٫٬\s]\D*\d|\d\s+(?!\d{3}(?!\d))\d/u.test(text))
      return { value: null, ambiguous: false, multiple: true };
    return numericDetails(value);
  }

  function detectCurrency(value, role) {
    var text = String(value == null ? "" : value).toUpperCase();
    if (!text.trim()) return null;
    var codes = text.match(/[A-Z]+/g) || [];
    var recognised = codes.filter(function (code) { return recognisedCodes.has(code); });
    // 更具体的复合符号优先于裸美元符号。代码与显式符号冲突时不推断。
    var dollars = { R:"BRL", BR:"BRL", C:"CAD", CA:"CAD", A:"AUD", AU:"AUD", HK:"HKD", S:"SGD", SG:"SGD", NZ:"NZD", US:"USD", MX:"MXN", NT:"TWD" };
    var namedDollar = /(?:^|[^A-Z])([A-Z]{1,4})\s*\$/.exec(text);
    if (namedDollar && namedDollar[1] !== "USD") {
      var code = dollars[namedDollar[1]] || (recognisedCodes.has(namedDollar[1]) ? namedDollar[1] : null);
      if (!code) return "UNKNOWN";
      recognised.push(code);
    }
    if (text.includes("€")) recognised.push("EUR");
    if (recognised.length) return recognised.every(function (code) { return code === recognised[0]; }) ? recognised[0] : "UNKNOWN";
    if (/₦/.test(text)) return "NGN";
    // Match named foreign currencies before the generic Chinese 元 suffix.
    if (/\bUSD\b|US\$|美元|美金/.test(text)) return "USD";
    if (/\bEUR\b|€|欧元|歐元/.test(text)) return "EUR";
    if (/\bGBP\b|£|英镑|英鎊/.test(text)) return "GBP";
    if (/\bRUB\b|₽|卢布|盧布/.test(text)) return "RUB";
    if (/\bTRY\b|₺|土耳其里拉/.test(text)) return "TRY";
    if (/\bAED\b|迪拉姆/.test(text)) return "AED";
    if (/\bSAR\b|沙特里亚尔|沙特里亞爾/.test(text)) return "SAR";
    if (/\bJPY\b|円|日元|日圆|日圓/.test(text)) return "JPY";
    if (/\bCAD\b|加元/.test(text)) return "CAD";
    if (/\bAUD\b|澳元/.test(text)) return "AUD";
    if (/\b(CNY|RMB)\b|人民币|人民幣|[¥￥]|(?:^|[^\p{L}])元(?:$|[^\p{L}])/u.test(text)) return "CNY";
    // 未知货币代码不可因为同一单元格带有 $ 而变成 USD。
    if (role === "field" && /^[A-Z]{3}$/.test(text.trim())) return "UNKNOWN";
    if (role === "header" && /[(（\[]\s*[A-Z]{3,8}\s*[)）\]]|\b(?:AMOUNT|PRICE|VALUE)\s+[A-Z]{3,8}$|[\p{L}]元/u.test(text)) return "UNKNOWN";
    if (role === "value" && /\p{L}/u.test(nativeDigits(text).replace(/(\d)[Ee][+-]?\d+/g,"$1"))) return "UNKNOWN";
    if (/\$/.test(text)) return "USD";
    if (role === "field" || /\p{Sc}/u.test(text)) return "UNKNOWN";
    return null;
  }

  function detectWeightUnit(value) {
    var text = normalize(nativeDigits(String(value == null ? "" : value))).replace(/(\d)(?=[a-z公斤千克磅吨噸])/g, "$1 ");
    if (/(^|\s)(kg|kgs|kilogram|kilograms|公斤|千克)(\s|$)/.test(text)) return "kg";
    if (/(^|\s)(lb|lbs|pound|pounds|磅)(\s|$)/.test(text)) return "lb";
    if (/(^|\s)(t|ton|tons|tonne|tonnes|吨|噸)(\s|$)/.test(text)) return "t";
    if (/(^|\s)(g|gram|grams|克)(\s|$)/.test(text)) return "g";
    return null;
  }

  function detectVolumeUnit(value) {
    var text = normalize(nativeDigits(String(value == null ? "" : value))).replace(/[³]/g, "3").replace(/(\d)(?=[a-z])/g, "$1 ");
    if (/\b(?:ml|milliliters?|millilitres?)\b|毫升/.test(text)) return "cm3";
    if (/\b(cbm|m3|cubic meter|cubic metre)\b|立方米/.test(text)) return "m3";
    if (/\b(cm3|cc|cubic centimeter|cubic centimetre)\b|立方厘米/.test(text)) return "cm3";
    if (/\b(l|liter|litre|liters|litres)\b|升/.test(text)) return "l";
    if (/\b(ft3|cubic foot|cubic feet)\b/.test(text)) return "ft3";
    return null;
  }

  function detectDimensionUnit(value) {
    var text = normalize(value).replace(/[0-9٠-٩۰-۹](?=[a-z])/g, " ");
    if (/(?:千米|公里|分米|微米|纳米|英尺|英里)/.test(text)) return "UNKNOWN";
    if (/\b(mm|millimeters?|millimetres?)\b|毫米/.test(text)) return "mm";
    if (/\b(cm|centimeters?|centimetres?)\b|厘米/.test(text)) return "cm";
    if (/\b(m|meters?|metres?)\b|米/.test(text)) return "m";
    if (/\b(in|inch|inches)\b|英寸/.test(text)) return "in";
    return null;
  }

  // 仅凭“数量”一列不能把外箱长宽高当成单件；单件尺寸同理。
  function dimensionBasis(label) {
    var s = normalize(label);
    if (/箱|纸箱|كرتون|короб|(?:^| )(?:ctns?|cartons?|box(?:es)?|cajas?|caixas?|kartons?|cartone|koli)\b/u.test(s)) return "cartons";
    if (/单件|單件|每件|商品|产品|產品|单品|قطعة|штук|(?:^| )(?:units?|items?|pieces?|pcs?|products?|piezas?|unidades?|pezzo|stuck|adet)\b/u.test(s)) return "quantity";
    return "";
  }

  function quantityKind(value) {
    var text = normalize(value);
    if (/(?:^|\s)(?:dozens?|doz|dz|douzaines?|dutzend|docenas?|duzias?|dozzin[ae]|duzine)(?:$|\s)|打|دستة|дюжин/u.test(text)) return "dozen";
    if (/(?:^|\s)(?:packs?|packets?|packages?|pkgs?|paquetes?|paquets?|pacotes?|packung(?:en)?|confezioni|paket)(?:$|\s)|包|упаков|عبوة/u.test(text)) return "pack";
    if (/(?:^|\s)(?:kgs?|kilograms?|g|lb[s]?|pairs?|sets?|bags?|rolls?|m|meters?|litres?|liters?|ctns?|cartons?|box(?:es)?)(?:$|\s)|公斤|千克|克|双|套|捆|箱|кг|كغ/u.test(text)) return "other";
    if (/(?:^|\s)(?:pcs?\.?|pieces?|units?|items?|piezas?|unidades?|stuck|pezzi|adet)(?:$|\s)|件|个|只|шт|قطعة/u.test(text) ||
        orderUnit(text.split(" ").pop()) === "goods") return "piece";
    return "";
  }

  function countSuffix(raw) {
    return typeof raw === "string" ? nativeDigits(raw).replace(/^[+\-\s\d.,٫٬，。]+(?:e[+-]?\d+)?/i,"").trim() : "";
  }

  // 只认整个单位标签，不在未知单位或一串说明中猜测“件”。
  function orderUnit(value) {
    var unit = normalize(value).replace(/\.$/,"");
    if (/^(?:件|个|個|只|pcs?|pieces?|units?|items?|ea|uds?|piezas?|unidades?|قطعة|قطع|un|шт|штук[аи]?|stk|stuck|pz|pezz[io]|adet)$/u.test(unit)) return "goods";
    if (/^(?:节|節|fixtures?|muebles|وحدة رفوف|meubles|moveis|секц|regale|scaffali|raf)$/u.test(unit)) return "fixtures";
    if (/^(?:打|dozens?|doz|dz|douzaines?|dutzend|docenas?|duzias?|dozzin[ae]|duzine|دستة|дюж(?:ин[аы]?)?)$/u.test(unit)) return "dozen";
    if (/^(?:包|packs?|packets?|packages?|pkgs?|paquetes?|paquets?|pacotes?|packung(?:en)?|confezioni|paket|упак(?:ов(?:ка|ки|ок))?|عبوة)$/u.test(unit)) return "pack";
    if (/^(?:箱|纸箱|紙箱|ctns?|cartons?|box(?:es)?|cajas?|cartones|كرتون|كراتين|colis|caixas?|короб(?:ка|ки|ок|ов)?|kartons?|carton[ei]|koli)$/u.test(unit)) return "cartons";
    return "";
  }

  // 数字提取本身无法区分 10 箱与 10 kg。只接受与该列计数口径一致的单位。
  function packingDetails(raw, cartons) {
    var parsed = numericDetails(raw, true);
    var suffix = normalize(countSuffix(raw)).replace(/\.$/, "");
    if (suffix && orderUnit(suffix) !== (cartons ? "cartons" : "goods")) parsed.value = null;
    return parsed;
  }

  function pieceCount(raw, kind, count, packSize) {
    if (count == null) return null;
    // 明示在单元格里的单位比列默认更具体（例：数量列中写 "20 dozen"）。
    var suffix = countSuffix(raw);
    var unit = suffix ? ({goods:"piece",dozen:"dozen",pack:"pack"})[orderUnit(suffix)] || "other" : kind;
    if (unit === "other" || suffix && kind && kind !== "piece" && kind !== unit) return null;
    if (unit === "piece" && !Number.isSafeInteger(count)) return null;
    if (!unit || unit === "piece") return count;
    var factor = unit === "dozen" ? 12 : packSize;
    if (!Number.isSafeInteger(factor) || factor <= 0 || !Number.isSafeInteger(count * factor)) return null;
    return count * factor;
  }

  var AXES = ["length", "width", "height"];
  function headerDimension(value) {
    var unit = detectDimensionUnit(value);
    if (unit) return unit;
    // 带有未识别的单位注释不是“未提供单位”；禁止悄悄退回厘米。
    return /[(（\[]\s*[^)）\]]+\s*[)）\]]|\b(?:ft|feet|foot|yd|yards?|km|dm)\b/i.test(value || "") ? "UNKNOWN" : null;
  }
  function axisUnits(row, mapping, labels, fallback) {
    var rowText = textValue(valueAt(row, mapping, "dimensionUnit"));
    var rowUnit = rowText ? detectDimensionUnit(rowText) || "UNKNOWN" : null;
    var specified = AXES.map(function (axis, i) {
      var raw = textValue(valueAt(row, mapping, axis));
      var cell = detectDimensionUnit(raw);
      if (!cell && /[^\d\s.,٫٬，。()＋+−—–/-]/.test(nativeDigits(raw).replace(/[eE][+-]?\d+/g, ""))) cell = "UNKNOWN";
      return cell || labels[i] || rowUnit;
    });
    // 各列对自己的单位负责；只有三列均未标注才使用默认设置。
    return specified.some(Boolean) ? specified : [fallback, fallback, fallback];
  }

  function weightMultiplier(unit) {
    return unit === "g" ? 0.001 : unit === "lb" ? 0.45359237 : unit === "t" ? 1000 : 1;
  }

  // 先确定这行实际使用哪一列，再从该单元格、该列表头或同行的单位列读取。
  // 合计与单件列不共享默认单位。显式的单位无法辨认时，不套用 kg 或 m³。
  function measureUnit(row, mapping, field, headers, kind, fallback, display) {
    var detect = kind === "weight" ? detectWeightUnit : detectVolumeUnit;
    var raw = display || valueAt(row, mapping, field);
    var label = headers[field];
    var inline = typeof raw === "string" && detect(raw);
    if (inline) return inline;
    if (typeof raw === "string" && /\p{L}/u.test(raw.replace(/[\d٠-٩۰-۹][eE][+-]?\d+/g, ""))) return "UNKNOWN";
    var declared = detect(label);
    if (declared) return declared;
    var unitColumn = textValue(valueAt(row, mapping, kind + "Unit"));
    if (unitColumn) return detect(unitColumn) || "UNKNOWN";
    if (/[(（\[]\s*[^)）\]]+\s*[)）\]]|\b(?:oz|mg|yd3|mm3|gal)\b/i.test(label)) return "UNKNOWN";
    var suffix = kind === "weight" ? "Weight" : "Volume";
    if (["unit","total","carton"].some(function (prefix) { return detect(headers[prefix + suffix]); })) return "UNKNOWN";
    return fallback;
  }

  function volumeMultiplier(unit) {
    return unit === "cm3" ? 0.000001 : unit === "l" ? 0.001 : unit === "ft3" ? 0.0283168466 : 1;
  }

  function dimensionMultiplier(unit) {
    return unit === "mm" ? 0.001 : unit === "cm" ? 0.01 : unit === "in" ? 0.0254 : 1;
  }

  // 由 build:planner 生成。先按表格签名识别，再按完整列名读取；
  // 不让通用分析器把陈列柜数、模型尺寸或方案用量推断成客户订单。
  var STOCK_LABELS = {
    "modelCode": [
      "模型编号",
      "Model ID",
      "ID de modelo",
      "رمز النموذج",
      "Réf. du modèle",
      "ID do modelo",
      "Код модели",
      "Modell-ID",
      "ID modello",
      "Model kodu"
    ],
    "modelType": [
      "实物款型",
      "Fixture",
      "Modelo",
      "الطراز",
      "Modèle",
      "Modelo",
      "Модель",
      "Modell",
      "Modello",
      "Model"
    ],
    "stockGoods": [
      "商品",
      "Product",
      "Producto",
      "المنتج",
      "Article",
      "Produto",
      "Товар",
      "Artikel",
      "Prodotto",
      "Ürün"
    ],
    "plannedQty": [
      "方案用量",
      "Plan quantity",
      "Cantidad del plano",
      "كمية المخطط",
      "Quantité du plan",
      "Quantidade do projeto",
      "По проекту",
      "Planmenge",
      "Quantità da progetto",
      "Plan miktarı"
    ],
    "stockOrder": [
      "计划采购量",
      "Planned order qty",
      "Cantidad prevista",
      "كمية الشراء المخططة",
      "Quantité à commander",
      "Qtd. a encomendar",
      "План закупки",
      "Geplante Bestellmenge",
      "Qtà da ordinare",
      "Planlanan sipariş"
    ],
    "stockSample": [
      "层板陈列（组）",
      "Shelf samples",
      "Muestras en balda",
      "عينات الرفوف",
      "Échantillons en rayon",
      "Amostras na prateleira",
      "Образцы на полках",
      "Regalmuster",
      "Campioni su ripiano",
      "Raftaki örnekler"
    ],
    "stockRackCount": [
      "陈列柜数",
      "Racks used",
      "Estanterías usadas",
      "عدد الوحدات المستخدمة",
      "Meubles utilisés",
      "Estantes usadas",
      "Стеллажей занято",
      "Belegte Regale",
      "Scaffali usati",
      "Kullanılan raflar"
    ],
    "stockSummary": [
      "商品汇总",
      "Product totals",
      "Total de productos",
      "ملخص المنتجات",
      "Totaux des articles",
      "Total de produtos",
      "Итоги по товарам",
      "Artikelsummen",
      "Totali articoli",
      "Ürün toplamları"
    ],
    "stockFixtures": [
      "货架用量",
      "Fixture totals",
      "Totales de mobiliario",
      "إجمالي التجهيزات",
      "Totaux du mobilier",
      "Totais de mobiliário",
      "Оборудование",
      "Regalbedarf",
      "Totali arredi",
      "Raf ihtiyacı"
    ],
    "stockByRack": [
      "逐柜明细",
      "By rack",
      "Por estantería",
      "التفاصيل حسب الوحدة",
      "Par meuble",
      "Por estante",
      "По стеллажам",
      "Nach Regal",
      "Per scaffale",
      "Rafa göre"
    ],
    "stockLevelsList": [
      "分层陈列",
      "By level",
      "Por nivel",
      "حسب الرف",
      "Par niveau",
      "Por nível",
      "По полкам",
      "Nach Ebene",
      "Per ripiano",
      "Kata göre"
    ],
    "stockMap": [
      "编号平面图",
      "Numbered plan",
      "Plano numerado",
      "مخطط مرقّم",
      "Plan numéroté",
      "Planta numerada",
      "План с номерами",
      "Nummernplan",
      "Pianta numerata",
      "Numaralı plan"
    ],
    "stockNotes": [
      "备注",
      "Notes",
      "Notas",
      "ملاحظات",
      "Notes",
      "Notas",
      "Заметки",
      "Notizen",
      "Note",
      "Notlar"
    ],
    "reserveTill": [
      "收银区预留 · 不采购",
      "Reserved checkout · not for purchase",
      "Caja reservada · sin compra",
      "مساحة محجوزة للمحاسبة · دون شراء",
      "Caisse réservée · hors achat",
      "Caixa reservado · sem compra",
      "Зона кассы · без закупки",
      "Kassenfläche · kein Kauf",
      "Spazio cassa · escluso dall’ordine",
      "Kasa yeri · satın alma yok"
    ],
    "checkout": [
      "收银台",
      "Checkout",
      "Caja",
      "المحاسبة",
      "Caisse",
      "Caixa",
      "Касса",
      "Kasse",
      "Cassa",
      "Kasa"
    ],
    "endAccessory": [
      "端头配件",
      "End accessories",
      "Accesorios de cabecera",
      "ملحقات الأطراف",
      "Accessoires de bout",
      "Acessórios de ponta",
      "Торцевые элементы",
      "Stirnseitenzubehör",
      "Accessori terminali",
      "Uç aksesuarları"
    ],
    "stockReview": [
      "需复核",
      "To review",
      "Por revisar",
      "للمراجعة",
      "À vérifier",
      "A rever",
      "Проверить",
      "Zu prüfen",
      "Da verificare",
      "İncelenecek"
    ],
    "fixtureSize": [
      "宽 × 深 × 高 (mm)",
      "W × D × H (mm)",
      "An. × F. × Al. (mm)",
      "عرض × عمق × ارتفاع (mm)",
      "L × P × H (mm)",
      "L × P × A (mm)",
      "Ш × Г × В (mm)",
      "B × T × H (mm)",
      "L × P × H (mm)",
      "En × D × Y (mm)"
    ]
  }; // stock-labels

  function stockSheet(rows) {
    var labels = STOCK_LABELS;
    var title = rows.slice(0, 4).flat().map(textValue).find(function (v) { return /^Jabbar Sourcing\s*\/\s*/i.test(v); });
    var name = title && title.replace(/^Jabbar Sourcing\s*\/\s*/i, "");
    if (name && ["stockByRack","stockLevelsList","stockMap"].some(function (key) { return labels[key].includes(name); })) {
      return { kind:"reference", row:3, mapping:{} };
    }
    var known = name && (labels.stockSummary.includes(name) || labels.stockFixtures.includes(name));
    for (var i = 0; i < Math.min(30, rows.length); i++) {
      var cells = (rows[i] || []).map(textValue);
      var indices = function (key) {
        return cells.reduce(function (acc,v,j) { if (labels[key].includes(v)) acc.push(j); return acc; }, []);
      };
      var ids = indices("modelCode"), order = indices("stockOrder");
      var goods = indices("stockGoods"), fixtures = indices("modelType");
      var itemSheet = indices("stockRackCount").length && indices("stockSample").length;
      var rackSheet = indices("plannedQty").length && fixtures.length;
      if (!(known && (goods.length || fixtures.length || order.length)) &&
          !(ids.length && (itemSheet || rackSheet || order.length && (goods.length || fixtures.length)))) continue;
      var product = fixtures.concat(goods), mapping = {};
      if (product.length === 1) mapping.product = product[0];
      if (ids.length === 1) mapping.sku = ids[0];
      if (order.length === 1) mapping.qty = order[0];
      var sizes = fixtures.length ? indices("fixtureSize") : [];
      // 保留无尺寸和复核栏的旧精简表；新版删掉或改名尺寸列不能当作旧表静默导入。
      var valid = product.length === 1 && order.length === 1 && ids.length <= 1 && sizes.length <= 1 &&
        !(fixtures.length && !sizes.length && indices("stockReview").length);
      var notes = indices("stockNotes");
      return { kind:valid ? (fixtures.length ? "fixtures" : "goods") : "ambiguous", row:i,
        fixtureSize:valid ? sizes[0] : null,
        noteChoices:valid && notes.length > 1 ? notes : [],
        notes:valid && notes.length === 1 ? notes[0] : null, mapping:valid ? mapping : {} };
    }
    return known ? {kind:"ambiguous",row:3,mapping:{}} : null;
  }

  // 字母前缀、分隔符和前导零均可能区分货号。掩码、缩放及超出 Excel 数值精度的货号须回查原表。
  function displaySku(value, display, badFormat, format) {
    if (typeof value !== "number") return textValue(value);
    if (badFormat || !Number.isSafeInteger(value) || Math.abs(value) >= 1e15) return null;
    if (format && format !== "General") {
      // 引号内的数字可能恰好等于原值；只包含固定文字、缩放和科学计数的掩码不能证明货号无损。
      var parts = format.replace(/"[^"]*"|\\.|\[[^\]]*\]/g,"").split(";");
      var mask = parts[value === 0 ? 2 : value < 0 ? 1 : 0] ?? parts[0];
      if (!/[0#?]/.test(mask) || /[0#?],+(?![0#?])|e[+-]?0/i.test(mask)) return null;
    }
    if (display == null) return textValue(value);
    var shown = textValue(display);
    return nativeDigits(shown).replace(/\D/g,"").includes(String(Math.abs(value))) ? shown : null;
  }

  // 备货表和普通订单共用显示检查，不能用格式掩盖金额、单位冲突或数量缩放。
  function countFormatIssue(cell, raw, address, badFormat, expectedUnit) {
    // Excel 的货币格式可保留数值 10，但显示 $10.00；绝不按件数处理或做汇率换算。
    var format = String(cell?.z || "").replace(/\[\$-[\da-f]+\]/gi, "");
    var display = textValue(cell?.w ?? raw);
    var suffix = countSuffix(display), unit = normalize(suffix).replace(/\.$/,"");
    if (detectCurrency(format,"format") || detectCurrency(display,"format") ||
        /^(?:руб(?:ль|ля|лей)?|р|долл|tl|lira|yu[aá]n|ريال|درهم|د\.?\s?ا[\u0654\u0655]?|ر\.?\s?س)$/iu.test(unit)) {
      return {address:address,kind:"currency",quantity:null,raw:display.slice(0,64)};
    }
    // 自定义格式可把原始数字 50 显示为 50 箱、50 kg。核对单位，不从显示字符串重算数量。
    if (unit && !badFormat && (typeof raw === "number" || /\d/.test(nativeDigits(display)))) {
      if (orderUnit(unit) !== expectedUnit) return {address:address,kind:"stockUnit",quantity:null,raw:display.slice(0,64)};
    }
    if (typeof raw === "number" && !badFormat && format && format !== "General") {
      if (cell.w == null) return {address:address,kind:"stockScale",quantity:null,raw:format.slice(0,40) + " · " + raw};
      // 例如 0,"件" 把 10000 显示为 10 件。两个数都不能替用户选定。
      var shown = nativeDigits(display).slice(0,display.length - suffix.length).trim().replace(/٬/g,",").replace(/٫/g,".");
      if (raw === 0 && /^[-—–]?$/.test(shown)) shown = "0";
      if (Number.isFinite(raw) && (!/^[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d*)?(?:e[+-]?\d+)?$/i.test(shown) ||
          Number(shown.replace(/,/g,"")) !== raw)) {
        return {address:address,kind:"stockScale",quantity:null,raw:display.slice(0,40) + " ≠ " + raw};
      }
    }
  }

  // 本站备货表按整件、整节采购；通用订单仍按原单位解析，不执行表内公式。
  function stockCell(cell, raw, address, badFormat, stockKind) {
    var kind = "", value = null;
    if (cell?.t === "e") kind = "error";
    else if (cell?.f && (cell.t === "z" || cell.v == null || isBlank(raw))) kind = "uncalculated";
    else if (!isBlank(raw)) {
      var issue = countFormatIssue(cell,raw,address,badFormat,stockKind);
      if (issue) return issue;
      var parsed = numericDetails(raw, true);
      value = parsed.value;
      if (badFormat || parsed.ambiguous || !Number.isSafeInteger(value) || value < 0 || value > 999999 ||
          !Number.isSafeInteger(parsed.value) || parsed.value !== value) kind = "integer";
    }
    return {address:address,kind:kind,quantity:kind ? null : value,
      raw:kind ? textValue(cell?.t === "e" ? cell.w || "#ERROR" : kind === "uncalculated" ? "" : raw).slice(0,64) : ""};
  }

  // 只在名称和编号列识别带单位的小计；备注和含有 total 的商品不参与。
  function stockSummaryLabel(value) {
    var label = normalize(nativeDigits(value)).replace(/[\u064b-\u065f\u0640]/g,"").replace(/\.$/, "");
    if (isSummaryValue(label)) return true;
    var base = label.replace(/\s*(?:件|节|節|个|個|套|pcs?|pieces?|units?|fixtures?|ea|uds?|piezas|muebles|unidades|قطعة|قطع|وحدة رفوف|meubles|un|moveis|шт|штук|секц|stk|stuck|regale|pz|pezzi|scaffali|adet|raf)\.?$/, "");
    base = base.replace(/\s+(?:(?:order|purchase|planned)\s+)?(?:qty|quantity)$/,"");
    return isSummaryValue(base) || /^(?:qty total|combined total|suma|сумма|مجموع|الاجمالي(?: الكلي)?)$/.test(base) ||
      /^(?:page (?:\d+ )?(?:sub ?)?total|sub total|totale? (?:de (?:la )?|da |di |della )?(?:page|pagina)|sous total|seitensumme|seiten gesamt|zwischensumme|итого (?:на |по )?страниц[аеыу]|(?:مجموع|الاجمالي|اجمالي) الصفحة|sayfa toplam[ıi])$/.test(base) ||
      /^(?:本|当|當|此|分|第\d+)[页頁](?:数量|數量|采购|採購)?(?:合计|合計|总计|總計|小计|小計)$/.test(base.replace(/\s+/g,"")) ||
      /^(?:(?:货架|貨架|商品|计划|計劃|全部)?(?:采购|採購|订购|訂購)?(?:数量|數量|量)?(?:合计|合計|总计|總計|小计|小計)|(?:总|總)(?:采购|採購)?(?:数量|數量|件数|件數|量))$/.test(base.replace(/\s+/g,""));
  }

  // 不执行表内公式。对采购量列的求和范围用前缀和独立复核；范围不明、旧缓存不能静默跳过。
  function matchesStockSum(formula, column, first, totals, value) {
    var m = /^=?\s*(?:SUM\(|SUBTOTAL\(\s*(?:9|109)\s*[,;])\s*\$?([A-Z]+)\$?(\d+)\s*:\s*\$?([A-Z]+)\$?(\d+)\s*\)\s*$/i.exec(formula);
    if (!m || m[1].toUpperCase() !== column || m[3].toUpperCase() !== column) return false;
    var from = Number(m[2]) - first, end = Number(m[4]) - first + 1;
    return from >= 0 && end > from && end < totals.length && value === totals[end] - totals[from];
  }

  function findHeaderRow(rows) {
    var best = { index: 0, score: -1, matches: 0 };
    var limit = Math.min(30, rows.length);
    for (var rowIndex = 0; rowIndex < limit; rowIndex += 1) {
      var seen = {};
      var nonempty = 0;
      (rows[rowIndex] || []).forEach(function (cell) {
        if (!isBlank(cell)) nonempty += 1;
        var match = matchHeader(cell);
        if (match) seen[match] = true;
      });
      var matches = Object.keys(seen).length;
      var score = matches * 10 + Math.min(nonempty, 8);
      if (matches >= 2 && score > best.score) best = { index: rowIndex, score: score, matches: matches };
      else if (best.score < 0 && nonempty > 1) best = { index: rowIndex, score: nonempty, matches: 0 };
    }
    return best.index;
  }

  function createMapping(headers) {
    var mapping = {};
    var scores = {};
    var ambiguousPieceCount = null;
    var explicitQuantity = null;
    headers.forEach(function (header) {
      var normalizedHeader = normalize(header.label);
      if (["件数", "件數"].indexOf(normalizedHeader) !== -1 && !ambiguousPieceCount) {
        ambiguousPieceCount = header;
      }
      if (["数量", "數量", "商品数量", "商品數量", "采购数量", "採購數量", "订购数量", "訂購數量"].indexOf(normalizedHeader) !== -1) {
        if (!explicitQuantity || normalizedHeader.length > normalize(explicitQuantity.label).length) explicitQuantity = header;
      }
      var match = matchHeaderDetail(header.label);
      if (!match || match.key === "image") return;
      if (mapping[match.key] == null || match.score > scores[match.key]) {
        mapping[match.key] = header.index;
        scores[match.key] = match.score;
      }
    });
    // In Chinese packing lists, 件数 commonly represents the carton count
    // while 数量 is the product-unit quantity. Keep legacy 件数-only sheets
    // mapped as quantity, but disambiguate when both headers are present.
    if (ambiguousPieceCount && explicitQuantity && ambiguousPieceCount.index !== explicitQuantity.index) {
      mapping.qty = explicitQuantity.index;
      if (mapping.cartons == null) mapping.cartons = ambiguousPieceCount.index;
    }
    return mapping;
  }

  function worksheetContentBounds(sheet, XLSX) {
    var maxRow = -1;
    var maxColumn = -1;
    function hasContent(cell) {
      if (!cell) return false;
      if (cell.f) return true;
      var value = cell.v != null ? cell.v : cell.w;
      return !isBlank(value);
    }
    var dense = sheet && sheet["!data"];
    if (Array.isArray(dense)) {
      Object.keys(dense).forEach(function (rowKey) {
        if (!/^\d+$/.test(rowKey)) return;
        var rowIndex = Number(rowKey);
        var row = dense[rowIndex];
        if (!Array.isArray(row)) return;
        Object.keys(row).forEach(function (columnKey) {
          if (!/^\d+$/.test(columnKey) || !hasContent(row[Number(columnKey)])) return;
          maxRow = Math.max(maxRow, rowIndex);
          maxColumn = Math.max(maxColumn, Number(columnKey));
        });
      });
    } else {
      Object.keys(sheet || {}).forEach(function (address) {
        if (address.charAt(0) === "!" || !/^[A-Z]+[1-9][0-9]*$/i.test(address) || !hasContent(sheet[address])) return;
        var decoded = XLSX.utils.decode_cell(address);
        maxRow = Math.max(maxRow, decoded.r);
        maxColumn = Math.max(maxColumn, decoded.c);
      });
    }
    return { maxRow: maxRow, maxColumn: maxColumn };
  }

  function worksheetCell(sheet, XLSX, rowIndex, columnIndex) {
    var dense = sheet && sheet["!data"];
    if (Array.isArray(dense)) return dense[rowIndex] && dense[rowIndex][columnIndex];
    return sheet && sheet[XLSX.utils.encode_cell({ r: rowIndex, c: columnIndex })];
  }

  // 数字本身负责计算，Excel 格式只提供币种证据；绝不重解析四舍五入后的显示数值。
  function numericCurrency(cell) {
    if (!cell || cell.t !== "n" || typeof cell.w !== "string") return null;
    var label = cell.w.replace(/[\s\u00a0]+/g, " ").trim();
    if (!/\p{Sc}|(?:^|[^A-Za-z])[A-Z]{3}(?:$|[^A-Za-z])|美元|人民币|欧元/u.test(label)) return null;
    return detectCurrency(label, "value");
  }
  function formatEvidence(rowEntry, mapping, key) {
    return rowEntry.currencies && rowEntry.currencies[mapping[key]];
  }

  function stockNotePreview(value) {
    var text = textValue(value).replace(/[\s\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g," ");
    if (text.length <= 32) return text;
    // 样例按字形截断，旧浏览器退回按 Unicode 码点；原备注不经过此函数。
    var glyphs = typeof Intl.Segmenter === "function" ? new Intl.Segmenter().segment(text) : text;
    var prefix = [];
    for (var part of glyphs) {
      if (prefix.length === 32) return prefix.slice(0,31).join("") + "…";
      prefix.push(part.segment ?? part);
    }
    return text;
  }

  function buildTable(sheet, XLSX, noteColumn, digest) {
    if (!sheet || !sheet["!ref"]) return { headerRow: 0, headers: [], rows: [], truncatedRows: false, truncatedColumns: false };
    var decoded = XLSX.utils.decode_range(sheet["!ref"]);
    var contentBounds = worksheetContentBounds(sheet, XLSX);
    var range = {
      s: { r: decoded.s.r, c: decoded.s.c },
      e: { r: Math.min(decoded.e.r, decoded.s.r + MAX_ROWS + 29), c: Math.min(decoded.e.c, decoded.s.c + MAX_COLUMNS - 1) }
    };
    var matrix = XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      range: range,
      // Preserve numeric cell types. Formatted Excel values such as 1,234 are
      // not locale-ambiguous when the underlying cell is already a number.
      // Text CSV values still pass through the locale-aware parser below.
      raw: true,
      defval: null,
      blankrows: true
    });
    if (!matrix.length) return { headerRow: 0, headers: [], rows: [], truncatedRows: false, truncatedColumns: false };
    var stock = stockSheet(matrix);
    if (stock?.noteChoices?.includes(noteColumn)) stock.notes = noteColumn;
    var headerRow = stock ? stock.row : findHeaderRow(matrix);
    var headerValues = matrix[headerRow] || [];
    var ignoredImageColumns = {};
    headerValues.forEach(function (value, index) {
      if (!stock && matchHeader(value) === "image") ignoredImageColumns[index] = true;
    });
    var lastColumn = 0;
    matrix.slice(headerRow).forEach(function (row) {
      row = row || [];
      for (var index = Math.min(row.length, MAX_COLUMNS) - 1; index >= 0; index -= 1) {
        if (!isBlank(row[index])) { lastColumn = Math.max(lastColumn, index); break; }
      }
    });
    var headers = [];
    // 只在选择当前表时随原有的有界扫描取样。工作簿概览、切换备注列不重复做这项工作。
    if (digest) digest.add(JSON.stringify([stock?.kind || "",range.s.r+headerRow,range.s.c,lastColumn]));
    for (var column = 0; column <= lastColumn; column += 1) {
      if (digest) digest.cell(0,column,false,worksheetCell(sheet,XLSX,range.s.r+headerRow,range.s.c+column));
      if (!ignoredImageColumns[column]) headers.push({ index: column, column: columnName(range.s.c + column), label: textValue(headerValues[column]) || ("Column " + columnName(range.s.c + column)) });
    }
    var reservedCells = [], stockSums = [0];
    var rows = matrix.slice(headerRow + 1, headerRow + 1 + MAX_ROWS).map(function (row, rowOffset) {
      var cells = (row || []).slice(0, lastColumn + 1);
      var sheetRowIndex = range.s.r + headerRow + rowOffset + 1;
      var hidden = !!sheet["!rows"]?.[sheetRowIndex]?.hidden;
      var formulaColumns = {}, currencies = {}, percentages = {}, dates = {}, displays = {}, formats = {}, links = {};
      for (var formulaColumn = 0; formulaColumn <= lastColumn; formulaColumn += 1) {
        var formulaCell = worksheetCell(sheet, XLSX, sheetRowIndex, range.s.c + formulaColumn);
        if (digest) digest.cell(rowOffset+1,formulaColumn,hidden,formulaCell);
        if (!ignoredImageColumns[formulaColumn] && !formulaCell?.f && typeof formulaCell?.l?.Target === "string") {
          links[formulaColumn] = formulaCell.l.Target.trim();
        }
        var currency = numericCurrency(formulaCell);
        if (currency) currencies[formulaColumn] = currency;
        if (formulaCell && formulaCell.t === "n") {
          if (formulaCell.z && formulaCell.z !== "General") {
            displays[formulaColumn] = formulaCell.w ?? "";
            formats[formulaColumn] = formulaCell.z;
          }
          if (/[%％٪‰]/.test(formulaCell.w || "")) percentages[formulaColumn] = true;
          if (formulaCell.z && formulaCell.z !== "General" && XLSX.SSF.is_date(formulaCell.z)) dates[formulaColumn] = true;
        }
        if (formulaCell && typeof formulaCell.f === "string" && formulaCell.f.trim()) formulaColumns[formulaColumn] = formulaCell.f;
      }
      Object.keys(ignoredImageColumns).forEach(function (index) { cells[Number(index)] = null; });
      var purchase = stock?.mapping.qty;
      var order = purchase == null ? null : stockCell(worksheetCell(sheet, XLSX, sheetRowIndex, range.s.c + purchase),
        cells[purchase],columnName(range.s.c + purchase) + (sheetRowIndex + 1),dates[purchase] || percentages[purchase],stock.kind);
      // 排除预留区，旧表没有类型码，须按十语完整名称识别。不能仅按空货号排除端头和可购收银台。
      var spec = "";
      if (order) {
        var previousTotal = stockSums[rowOffset];
        stockSums.push(previousTotal);
        var skuIndex = stock.mapping.sku;
        var codeCell = skuIndex == null ? null : worksheetCell(sheet,XLSX,sheetRowIndex,range.s.c+skuIndex);
        var code = displaySku(cells[skuIndex],displays[skuIndex],dates[skuIndex] || percentages[skuIndex],codeCell?.z);
        var title = textValue(cells[stock.mapping.product]);
        if (stock.kind === "fixtures" && (code === "RESERVED-CHECKOUT" || STOCK_LABELS.reserveTill.includes(title))) {
          if (order.kind || order.quantity > 0) reservedCells.push(order.address);
          return null;
        }
        // sheet_to_json 将表格错误留空。只对参与采购的行检查底层单元格，真正留空的可选项不受影响。
        if (order.kind || order.quantity > 0) {
          var problems = order.kind ? [order] : [];
          [stock.mapping.sku,stock.mapping.product,stock.notes,stock.fixtureSize].forEach(function (index) {
            if (index == null) return;
            var cell = worksheetCell(sheet,XLSX,sheetRowIndex,range.s.c+index);
            var kind = cell?.t === "e" ? "error" : cell?.f && cell.v == null ? "uncalculated" : "";
            if (!kind && index === skuIndex && code == null) kind = "skuFormat";
            if (!kind) return;
            problems.push({kind:kind,address:columnName(range.s.c+index)+(sheetRowIndex+1),
              field:headers[index]?.label,raw:(cell.w || (kind === "error" ? "#ERROR" : textValue(cell.v))).slice(0,64)});
          });
          if (problems.length) order = {...problems[0],quantity:null,problems:problems};
        }
        // 用户手加的汇总不能再算一份。只看名称与编号，备注中允许出现“合计”。
        var identity = [code,title].filter(function (v) { return v && !/^[-/–—#\s]+$/.test(v); });
        var formula = formulaColumns[purchase];
        var labelled = identity.length && identity.every(stockSummaryLabel);
        // 如“003 | 合计（件）”：既可能是自动编号，也可能是数字货号；即使数值吻合也要复核。
        var numbered = identity.length === 2 && identity.some(stockSummaryLabel) &&
          identity.some(function (v) { return /^(?:#|№|no\.?)?\s*\d+[.、)]?$/i.test(nativeDigits(v)); });
        if (identity.length === 1) {
          var serial = /^(?:#|№|no\.?)?\s*\d+[\s.、):：-]+(.+)$/i.exec(nativeDigits(identity[0]));
          numbered = serial && stockSummaryLabel(serial[1]);
        }
        // 非采购口径的合计不能视为商品，也不能因数字恰好一致而静默通过。
        var otherTotal = identity.length === 1 && /^(?:.*(?:合计|合計|总计|總計|小计|小計)\s*(?:金额|金額|箱|箱数|公斤|kg|元|usd|ctns?)|(?:grand |sub)?total (?:price|weight|volume|amount|cartons?|kg|usd|ctns?))$/.test(normalize(identity[0]));
        var aggregate = formula && isAggregateFormula(formula);
        var matches = aggregate && matchesStockSum(formula, columnName(range.s.c + purchase),
          range.s.r + headerRow + 2, stockSums, order.quantity);
        if (labelled && !otherTotal && !order.kind && (formula ? matches :
            order.quantity === previousTotal || order.quantity == null)) return null;
        if (!order.kind && (labelled || numbered || otherTotal || aggregate && (!identity.length || matches))) {
          order = {kind:"possibleTotal",address:order.address,quantity:null,raw:textValue(cells[purchase])};
        }
        if (!identity.length && order.quantity > 0) order = {kind:"missingId",address:order.address,quantity:null};
        // 仅识别备货表专用的毫米列，不混入通用订单的外箱尺寸或体积计算。
        if (stock.fixtureSize != null) {
          var size = nativeDigits(textValue(cells[stock.fixtureSize]));
          var dims = size.replace(/\s*mm$/i,"").split(/\s*[×xX*]\s*/);
          var axes = STOCK_LABELS.endAccessory.includes(title) ? 2 : 3;
          if (dims.length === axes && dims.every(function (n) { return /^\d{1,6}$/.test(n) && Number(n) > 0; })) {
            spec = dims.map(Number).join("×") + " mm";
          } else if (order.quantity > 0 && !(STOCK_LABELS.checkout.includes(title) && (!size || size === "—"))) {
            order = {kind:"dimension",address:columnName(range.s.c + stock.fixtureSize)+(sheetRowIndex+1),quantity:null};
          }
        }
        if (formula && !order.kind && order.quantity != null) order.saved = true;
        stockSums[rowOffset + 1] += order.quantity || 0;
      }
      return {
        order: order,
        spec: spec,
        hidden: !!stock && hidden,
        sourceRow: range.s.r + headerRow + rowOffset + 2,
        cells: cells,
        displays: displays,
        formats: formats,
        links: links,
        currencies: currencies,
        percentages: percentages,
        dates: dates,
        formulaColumns: formulaColumns
      };
    }).filter(function (entry) {
      return entry && (entry.order?.kind || entry.cells.some(function (cell) { return !isBlank(cell); }));
    });
    // 同名备注只提供可见采购行中的短样例；用户选择前不带入任何一列，也不执行公式。
    var noteColumns = (stock?.noteChoices || []).map(function (index) {
      var row = rows.find(function (r) { return !r.hidden && r.order?.quantity > 0 &&
        !r.formulaColumns[index] && !isBlank(r.cells[index]); });
      return {index:index,column:columnName(range.s.c + index),label:headers[index].label,preview:row ? stockNotePreview(row.cells[index]) : ""};
    });
    return {
      stock: stock,
      noteColumns: noteColumns,
      reservedCells: reservedCells,
      headerRow: range.s.r + headerRow + 1,
      firstColumn: range.s.c,
      headers: headers,
      rows: rows,
      // Excel often keeps a historically formatted UsedRange far beyond the
      // actual data. Enforce limits against populated cells, not inflated !ref.
      truncatedRows: contentBounds.maxRow > range.s.r + headerRow + MAX_ROWS,
      truncatedColumns: contentBounds.maxColumn >= range.s.c + MAX_COLUMNS
    };
  }

  function headerFor(table, mapping, field) {
    var index = mapping[field];
    if (index == null) return "";
    var found = table.headers.find(function (header) { return header.index === Number(index); });
    return found ? found.label : "";
  }

  function valueAt(row, mapping, field) {
    var index = mapping[field];
    return index == null ? null : row[Number(index)];
  }

  function hasAnyMappedValue(row, mapping) {
    return Object.keys(mapping).some(function (field) {
      if (field === "image") return false;
      return !isBlank(valueAt(row, mapping, field));
    });
  }

  function rowCells(rowEntry) {
    return Array.isArray(rowEntry) ? rowEntry : (rowEntry && rowEntry.cells) || [];
  }

  function formulaAt(rowEntry, mapping, field) {
    if (Array.isArray(rowEntry) || !rowEntry || !rowEntry.formulaColumns) return "";
    var index = mapping[field];
    return index == null ? "" : String(rowEntry.formulaColumns[Number(index)] || "");
  }

  function isAggregateFormula(formula) {
    // Excel may wrap a total in ROUND/IFERROR while the aggregate function is
    // still the provenance signal we need. We never evaluate the formula; its
    // cached value must independently reconcile with the preceding rows.
    return /(?:^|[^a-z0-9_])(?:_xlfn\.)?(?:sum|subtotal|aggregate)\s*\(/i.test(String(formula || "").replace(/^=/, "").trim());
  }

  function hasSummaryMarker(row) {
    return row.some(function (cell) { return isSummaryValue(cell); });
  }

  function hasMappedSummaryIdentity(row, mapping) {
    var sku = valueAt(row, mapping, "sku");
    var product = valueAt(row, mapping, "product");
    if (!isBlank(sku) && isSummaryValue(sku)) return true;
    return !isBlank(product) && isSummaryValue(product) && (isBlank(sku) || isSummaryValue(sku));
  }

  function isMarkedSummaryRow(row, mapping) {
    if (hasMappedSummaryIdentity(row, mapping)) return true;
    return hasSummaryMarker(row);
  }

  function nearlyEqual(left, right) {
    if (!Number.isFinite(left) || !Number.isFinite(right)) return false;
    var tolerance = Math.max(0.0001, Math.abs(right) * 0.00001);
    return Math.abs(left - right) <= tolerance;
  }

  function summaryNumericFields(mapping) {
    var fields = ["qty", "cartons", "amount"];
    if (mapping.totalWeight != null) fields.push("totalWeight");
    else if (mapping.unitWeight != null) fields.push("unitWeight");
    if (mapping.totalVolume != null) fields.push("totalVolume");
    else if (mapping.unitVolume != null) fields.push("unitVolume");
    return fields.filter(function (field, index) {
      return mapping[field] != null && fields.indexOf(field) === index;
    });
  }

  function hasBlankMappedIdentity(row, mapping) {
    if (mapping.product == null && mapping.sku == null) return false;
    return isBlank(valueAt(row, mapping, "product")) && isBlank(valueAt(row, mapping, "sku"));
  }

  function hasPageTotal(row, mapping) {
    var sku=textValue(valueAt(row,mapping,"sku")), title=textValue(valueAt(row,mapping,"product"));
    if (sku && title && !/^[-/–—#\s]+$/.test(sku)) return false;
    return !!(title || sku) && stockSummaryLabel(title || sku);
  }

  function numericSummaryFieldCount(row, mapping) {
    return summaryNumericFields(mapping).reduce(function (count, field) {
      var value = numeric(valueAt(row, mapping, field));
      return count + (value != null && value >= 0 ? 1 : 0);
    }, 0);
  }

  function rawColumnSum(table, mapping, field, endIndex, multiplyByQuantity, reconciledSummaryRows, startIndex) {
    var found = false;
    var sum = 0;
    startIndex = Number.isFinite(startIndex) ? startIndex : 0;
    table.rows.forEach(function (rowEntry, rowIndex) {
      if (rowIndex < startIndex || rowIndex >= endIndex) return;
      var row = rowCells(rowEntry);
      if (isMarkedSummaryRow(row, mapping)) return;
      if (reconciledSummaryRows && reconciledSummaryRows[rowIndex]) return;
      var value = numeric(valueAt(row, mapping, field));
      if (value == null || value < 0) return;
      if (multiplyByQuantity) {
        var quantity = numeric(valueAt(row, mapping, "qty"));
        if (quantity == null || quantity < 0) return;
        value *= quantity;
      }
      sum += value;
      found = true;
    });
    return found ? sum : null;
  }

  function detailRowCountBefore(table, mapping, endIndex, reconciledSummaryRows, startIndex) {
    var count = 0;
    startIndex = Number.isFinite(startIndex) ? startIndex : 0;
    table.rows.forEach(function (rowEntry, rowIndex) {
      if (rowIndex < startIndex || rowIndex >= endIndex) return;
      var row = rowCells(rowEntry);
      if (!hasAnyMappedValue(row, mapping) || isMarkedSummaryRow(row, mapping)) return;
      if (reconciledSummaryRows && reconciledSummaryRows[rowIndex]) return;
      if (numericSummaryFieldCount(row, mapping)) count += 1;
    });
    return count;
  }

  function sameSummaryValues(left, right, mapping) {
    var comparable = 0;
    var matches = 0;
    summaryNumericFields(mapping).forEach(function (field) {
      var leftValue = numeric(valueAt(left, mapping, field));
      var rightValue = numeric(valueAt(right, mapping, field));
      if (leftValue == null || rightValue == null) return;
      comparable += 1;
      if (nearlyEqual(leftValue, rightValue)) matches += 1;
    });
    return comparable >= 2 && matches === comparable;
  }

  function analyzeSummaryRows(table, mapping) {
    var reconciled = {};
    var ambiguous = {};
    var fields = summaryNumericFields(mapping);
    if (!fields.length || (mapping.product == null && mapping.sku == null)) return { reconciled: reconciled, ambiguous: ambiguous };

    var segmentStart = 0;
    var lastReconciledRow = null;
    for (var rowIndex = 0; rowIndex < table.rows.length; rowIndex += 1) {
      var row = rowCells(table.rows[rowIndex]);
      if (!hasAnyMappedValue(row, mapping)) continue;
      if (isMarkedSummaryRow(row, mapping)) {
        // A labelled subtotal is already safe to skip and starts a new section.
        segmentStart = rowIndex + 1;
        lastReconciledRow = row;
        continue;
      }
      var numericCount = numericSummaryFieldCount(row, mapping);
      if (!numericCount) continue;
      var labelled = hasPageTotal(row,mapping);
      if (!labelled && (!hasBlankMappedIdentity(row, mapping) || !isBlank(valueAt(row, mapping, "unitPrice")) || numericCount < 2)) continue;

      var candidateEntry = table.rows[rowIndex];
      var candidate = row;
      function reconcileAgainst(startIndex) {
        var result = {
          matches: 0,
          keyMatches: 0,
          positiveMatches: 0,
          aggregateFormulaMatches: 0,
          mismatches: 0,
          detailRows: detailRowCountBefore(table, mapping, rowIndex, reconciled, startIndex)
        };
        fields.forEach(function (field) {
          var statedTotal = numeric(valueAt(candidate, mapping, field));
          if (statedTotal == null || statedTotal < 0) return;
          var directSum = rawColumnSum(table, mapping, field, rowIndex, false, reconciled, startIndex);
          if (directSum == null) return;
          var matchesDirect = nearlyEqual(statedTotal, directSum);
          var matchesMultiplied = false;
          if (field === "unitWeight" || field === "unitVolume") {
            var multipliedSum = rawColumnSum(table, mapping, field, rowIndex, true, reconciled, startIndex);
            matchesMultiplied = multipliedSum != null && nearlyEqual(statedTotal, multipliedSum);
          }
          if (matchesDirect || matchesMultiplied) {
            result.matches += 1;
            if (field === "qty" || field === "cartons" || field === "amount") result.keyMatches += 1;
            if (statedTotal > 0) result.positiveMatches += 1;
            if (isAggregateFormula(formulaAt(candidateEntry, mapping, field))) result.aggregateFormulaMatches += 1;
          } else result.mismatches += 1;
        });
        result.formulaBackedSingleDetail = result.detailRows >= 1 && result.aggregateFormulaMatches >= 2;
        result.safe = !result.mismatches && result.keyMatches >= 1 && result.positiveMatches >= 1 &&
          (labelled ? result.detailRows > 0 && isBlank(valueAt(row,mapping,"unitPrice")) :
            result.matches >= 2 && (result.detailRows >= 2 || result.formulaBackedSingleDetail));
        result.summaryLike = result.aggregateFormulaMatches || (result.matches >= 2 && result.keyMatches >= 1 && result.positiveMatches >= 1);
        return result;
      }
      var segmentResult = reconcileAgainst(segmentStart);
      // A final unlabelled grand total follows the last inline subtotal, so
      // the current segment can be empty. Reconcile it against all detail rows
      // as well, excluding already reconciled subtotals, to avoid counting the
      // grand total as another product row.
      var globalResult = segmentStart > 0 ? reconcileAgainst(0) : segmentResult;
      var detailRows = segmentResult.detailRows;
      var duplicateReconciledSummary = detailRows === 0 && lastReconciledRow && sameSummaryValues(candidate, lastReconciledRow, mapping);
      // A single detail row and a blank-identity continuation can contain the
      // same three values, so value reconciliation alone is ambiguous. Only
      // formula provenance can safely classify that one-detail case as total.
      if (duplicateReconciledSummary || segmentResult.safe || globalResult.safe) {
        reconciled[rowIndex] = true;
        segmentStart = rowIndex + 1;
        lastReconciledRow = candidate;
      } else if (labelled || segmentResult.summaryLike || globalResult.summaryLike) {
        // This row is summary-like but cannot be excluded without guessing
        // (for example, an exact one-detail continuation without formulas or
        // a subtotal with one mismatched field). Keep it provisional and make
        // the ambiguity block report export instead of silently double-counting.
        ambiguous[rowIndex] = true;
      }
    }
    return { reconciled: reconciled, ambiguous: ambiguous };
  }

  function findReconciledSummaryRows(table, mapping) {
    return analyzeSummaryRows(table, mapping).reconciled;
  }

  function inferLineTotalField(table, mapping, unitField, totalField, reconciledSummaryRows) {
    if (mapping[unitField] == null || mapping[totalField] != null) return false;
    var kind = unitField === "unitWeight" ? "weight" : "volume";
    if (hasExplicitUnitMeaning(headerFor(table, mapping, unitField), kind)) return false;
    for (var rowIndex = table.rows.length - 1; rowIndex >= 0; rowIndex -= 1) {
      var row = rowCells(table.rows[rowIndex]);
      if (!isMarkedSummaryRow(row, mapping) && !(reconciledSummaryRows && reconciledSummaryRows[rowIndex])) continue;
      var statedTotal = numeric(valueAt(row, mapping, unitField));
      if (statedTotal == null) continue;
      var directSum = rawColumnSum(table, mapping, unitField, rowIndex, false, reconciledSummaryRows);
      var multipliedSum = rawColumnSum(table, mapping, unitField, rowIndex, true, reconciledSummaryRows);
      var directMatches = directSum != null && nearlyEqual(statedTotal, directSum);
      var multipliedMatches = multipliedSum != null && nearlyEqual(statedTotal, multipliedSum);
      if (directMatches && (!multipliedMatches || nearlyEqual(directSum, multipliedSum))) {
        mapping[totalField] = mapping[unitField];
        delete mapping[unitField];
        return true;
      }
    }
    return false;
  }

  // 同时出现计划量、成交量等多列时，按行比较而不只比较总数。空辅助列和重复副本不弹窗。
  function competingQuantities(table, mapping) {
    var columns = table.headers.filter(function (h) {
      return h.index !== mapping.cartons && matchHeader(h.label) === "qty";
    });
    if (columns.length < 2) return [];
    var data = table.rows.filter(function (row) { return !isMarkedSummaryRow(row.cells,mapping) && !hasPageTotal(row.cells,mapping); });
    columns = columns.filter(function (h) {
      return data.some(function (row) { return !isBlank(row.cells[h.index]); });
    });
    if (!columns.length) return [];
    if (!columns.some(function (h) { return h.index === mapping.qty; })) mapping.qty = columns[0].index;
    if (columns.length < 2) return [];
    var first = columns[0].index;
    var different = data.find(function (row) {
      return columns.some(function (h) {
        if (row.cells[h.index] !== row.cells[first]) return true;
        if (row.formats[h.index] === row.formats[first]) return false;
        // 10 与 10.00 是同一数量；新增单位、缩放和金额样式仍要选列。
        return [first,h.index].some(function (col) {
          var shown=row.displays[col], format=row.formats[col];
          return format && (countSuffix(shown) || row.dates[col] || row.percentages[col] ||
            countFormatIssue({w:shown,z:format},row.cells[col],"",false,"goods"));
        });
      });
    });
    if (!different && columns.every(function (h) {
      return quantityKind(h.label) === quantityKind(columns[0].label);
    })) return [];
    // 样例仅在本机显示。存在不明单位、公式汇总或格式冲突时，不给出看似准确的小计。
    return columns.map(function (h) {
      var col=h.index, sum=0, kind=quantityKind(h.label);
      var unit=kind==="piece" ? "goods" : kind, firstUnit=null;
      var sample=different || data.find(function (row) { return !isBlank(row.cells[col]); });
      var valid=data.every(function (row) {
        var raw=row.cells[col];
        if (isBlank(raw)) return true;
        var count=numericDetails(raw,true), suffix=countSuffix(raw);
        var separate=mapping.qtyUnit != null ? orderUnit(row.cells[mapping.qtyUnit]) : "";
        var rowUnit=separate || (suffix ? orderUnit(suffix) : kind==="piece" ? "goods" : kind);
        if (mapping.qtyUnit != null && !separate || suffix && (!rowUnit || orderUnit(suffix) !== rowUnit) ||
            firstUnit != null && firstUnit !== rowUnit ||
            (unit && rowUnit !== unit) || kind==="other" || count.ambiguous || !Number.isSafeInteger(count.value) ||
            count.value < 0 || row.percentages[col] || row.dates[col] || isAggregateFormula(row.formulaColumns[col] || "")) return false;
        if (row.formats[col] && countFormatIssue({w:row.displays[col],z:row.formats[col]},raw,"",false,rowUnit || "goods")) return false;
        unit=rowUnit;
        firstUnit=rowUnit;
        sum+=count.value;
        return Number.isSafeInteger(sum);
      });
      return {index:col,column:h.column,label:h.label,address:h.column+sample.sourceRow,
        sample:textValue(sample.displays[col] ?? sample.cells[col]).slice(0,48),total:valid ? sum : null,unit:valid ? unit : ""};
    });
  }

  function refineMapping(table, mapping) {
    var refined = Object.assign({}, mapping);
    // 部分语种的“计量单位”也用作尺寸单位。仅当列中确有采购单位时改用数量口径。
    if (refined.qtyUnit == null && refined.dimensionUnit != null &&
        /^(?:unidad de medida|unite de mesure|unidade de medida|unita di misura|olcu birimi|وحدة القياس)$/.test(normalize(headerFor(table,refined,"dimensionUnit"))) &&
        table.rows.some(function (row) { return orderUnit(row.cells[refined.dimensionUnit]); })) {
      refined.qtyUnit=refined.dimensionUnit;
      delete refined.dimensionUnit;
    }
    table.quantityChoices = competingQuantities(table,refined);
    if (table.quantityChoices.length) delete refined.qty;
    var reconciledSummaryRows = findReconciledSummaryRows(table, refined);
    inferLineTotalField(table, refined, "unitWeight", "totalWeight", reconciledSummaryRows);
    inferLineTotalField(table, refined, "unitVolume", "totalVolume", reconciledSummaryRows);
    return refined;
  }

  function deriveAutoOverrides(table, mapping) {
    var overrides = {};
    var axisLabels = AXES.map(function (axis) { return headerDimension(headerFor(table, mapping, axis)); });
    var dimensionUnit = axisLabels[0] && axisLabels.every(function (u) { return u === axisLabels[0]; }) ? axisLabels[0] : null;
    // CNY is the no-input default shown by the UI. An explicit currency in a
    // price/amount header is still detected automatically, without exposing a
    // customer-facing currency selector.
    var currency = detectCurrency(headerFor(table, mapping, "amount"), "header") || detectCurrency(headerFor(table, mapping, "unitPrice"), "header")
      || detectCurrency(headerFor(table, mapping, "cartonPrice"), "header") || "CNY";
    overrides.weightUnit = "kg";
    overrides.volumeUnit = "m3";
    overrides.dimensionUnit = dimensionUnit || "cm";
    overrides.currency = currency;
    var weightMeaningAmbiguous = mapping.unitWeight != null && !hasExplicitUnitMeaning(headerFor(table, mapping, "unitWeight"), "weight");
    var volumeMeaningAmbiguous = mapping.unitVolume != null && !hasExplicitUnitMeaning(headerFor(table, mapping, "unitVolume"), "volume");
    overrides.mappingConfirmed = !weightMeaningAmbiguous && !volumeMeaningAmbiguous;
    return overrides;
  }

  function decodeTextWorkbook(buffer) {
    if (typeof TextDecoder === "undefined") return null;
    var bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    var encoding = "utf-8";
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe) encoding = "utf-16le";
    else if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff) encoding = "utf-16be";
    else {
      try {
        return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^\ufeff/, "");
      } catch (error) {
        encoding = "gb18030";
      }
    }
    try {
      return new TextDecoder(encoding, { fatal: true }).decode(bytes).replace(/^\ufeff/, "");
    } catch (error) {
      return null;
    }
  }

  // 分母必须来自计价列，不能用商品件数代替公斤数或整批数量。
  function priceBasis(header) {
    var label = nativeDigits(String(header || "")).toLowerCase().trim().replace(/／/g, "/")
      .replace(/^(\d+\s*[件只个])(?=单价|价格)/, "每$1")
      .replace(/^(\d+\s+adet)\s+başına\s+fiyat/, "per $1");
    var marker = /(?:\/|(?:^|\s)(?:per|por|par|pro|je|за|لكل)\s+|每)\s*([^\]）),;]+)/gu;
    var parts = Array.from(label.matchAll(marker));
    if (parts.length > 1) return null;
    if (!parts.length) {
      if (!/\d/.test(label) && /(?:\bkg\b|公斤|千克)/u.test(label)) return "kg";
      if (/\d|\/|每|(?:\blbs?|\bkg[s]?|\bgrams?|\btons?|\bpairs?|\bpacks?|\blitres?)\b/u.test(label)) return null;
      return 1;
    }
    var basis = parts[0][1].trim().replace(/^(百|千)(?=[件只个])/, function (n) { return n === "百" ? "100" : "1000"; });
    if (/^(?:kgs?|kilograms?|公斤|千克|кг|كغ|كجم|كيلوغرام)(?:\s*(?:单价|价格))?\s*(?:[(（]|$)/u.test(basis)) return "kg";
    var pack = /^(\d+)?\s*(?:pcs?\.?|pieces?|units?|items?|unidad(?:es)?|unidades?|piezas?|pièces?|unités?|stück|штук|шт\.?|единицу|pezz[oi]|adet|件|个|只|قطع|قطعة)(?:\s*[(（]|$)/u.exec(basis.replace(/(件|只|个)(单价|价格|价)/g, "$1"));
    if (!pack) return null;
    var count = Number(pack[1] || 1);
    return count > 0 && Number.isSafeInteger(count) ? count : null;
  }

  // 单元格可能是“USD 3/kg”或“5 per 100 pcs”。只拆出明确分母，不能把 2/3 当成单价 2。
  var priceMarker = /[/／]|(?:^|\s)(?:per|por|par|pro|je|за|لكل)\s+|每/iu;
  function inlinePrice(value) {
    if (typeof value !== "string") return null;
    var label = nativeDigits(value);
    var marker = priceMarker.exec(label);
    if (!marker || !/\d/.test(label.slice(0, marker.index))) return null;
    var suffix = label.slice(marker.index);
    if (!/\p{L}/u.test(suffix.slice(marker[0].length))) return null;
    return { amount: label.slice(0, marker.index).trim(), basis: priceBasis("price " + suffix.trim()) };
  }

  function aggregate(table, mapping, overrides) {
    overrides = overrides || {};
    var measureHeaders = {};
    ["unitWeight", "totalWeight", "cartonWeight", "unitVolume", "totalVolume", "cartonVolume"].forEach(function (field) {
      measureHeaders[field] = headerFor(table, mapping, field);
    });
    var axisLabels = AXES.map(function (axis) { return headerDimension(headerFor(table, mapping, axis)); });
    var amountCurrency = detectCurrency(headerFor(table, mapping, "amount"), "header");
    var priceCurrency = detectCurrency(headerFor(table, mapping, "unitPrice"), "header");
    var cartonCurrency = detectCurrency(headerFor(table, mapping, "cartonPrice"), "header");
    var priceHeader = headerFor(table, mapping, "unitPrice");
    var headerBasis = priceBasis(priceHeader);
    var genericPrice = headerBasis === 1 && !priceMarker.test(priceHeader) && !/(?:件|只|个|pcs?|piece|公斤|千克)/i.test(priceHeader);
    var quantityUnit = quantityKind(headerFor(table, mapping, "qty"));
    var headerUnit = quantityUnit === "piece" ? "goods" : quantityUnit;
    var quantityGroups = {}, quantityIssues = [], unitChecks = new Map();
    function quantityAddress(column, sourceRow) {
      return columnName((table.firstColumn || 0) + column) + sourceRow;
    }
    function separateUnit(row, sourceRow) {
      var raw = textValue(valueAt(row,mapping,"qtyUnit"));
      var key = orderUnit(raw);
      if (key) return key;
      if (!raw && headerUnit && headerUnit !== "other") return headerUnit;
      // 陌生单位需要逐种确认，不能因为另一行写了 pcs 就把整列按件相加。
      var check = unitChecks.get(raw);
      if (!check && unitChecks.size < 20) {
        var id = mapping.qty + ":" + mapping.qtyUnit + ":" + sourceRow;
        var choice = overrides.orderUnits?.[id];
        check = {id:id, sample:raw.slice(0,48), address:quantityAddress(mapping.qtyUnit,sourceRow),
          unit:["goods","dozen","pack","cartons","fixtures"].includes(choice) ? choice : ""};
        unitChecks.set(raw,check);
      }
      return check?.unit || "";
    }
    // 只读取明确标注的参考网址列；不跟随工作簿链接，不读取图片地址。
    var linkColumn = table.headers.find(function (header) {
      return /^(?:url|link|product url|product link|reference url|链接|产品链接|商品链接|产品参考链接|enlace|enlace del producto|رابط المنتج|lien du produit|link do produto|ссылка|ссылка на товар|produktlink|link prodotto|urun baglantısı)$/.test(normalize(header.label));
    });
    var sizes = AXES.map(function (axis) { return headerFor(table, mapping, axis); });
    var sizeBasis = sizes.map(dimensionBasis).filter(Boolean);
    var mixedSizes = sizeBasis.some(function (kind) { return kind !== sizeBasis[0]; });
    var needsDimensionBasis = mixedSizes || (!sizeBasis.length && sizes.some(shortAxis));
    var chosenBasis = overrides.dimensionBasis;
    // 只有完全没有币种信息的旧表才沿用既有人民币默认值。
    var hasCurrencySource = mapping.currency != null || amountCurrency || priceCurrency || cartonCurrency ||
      table.rows.some(function (entry) {
        return ["unitPrice","cartonPrice","amount"].some(function (key) {
          var value = valueAt(rowCells(entry), mapping, key);
          var inline = key === "unitPrice" && inlinePrice(value);
          if (inline) value = inline.amount;
          return formatEvidence(entry, mapping, key) || typeof value === "string" && detectCurrency(value, "value");
        });
      });
    var overrideWeight = overrides.weightUnit && overrides.weightUnit !== "auto" ? overrides.weightUnit : null;
    var overrideVolume = overrides.volumeUnit && overrides.volumeUnit !== "auto" ? overrides.volumeUnit : null;
    var overrideDimension = overrides.dimensionUnit && overrides.dimensionUnit !== "auto" ? overrides.dimensionUnit : null;
    var mappingConfirmed = overrides.mappingConfirmed === true;
    var weightMeaningAmbiguous = mapping.unitWeight != null && !hasExplicitUnitMeaning(headerFor(table, mapping, "unitWeight"), "weight");
    var volumeMeaningAmbiguous = mapping.unitVolume != null && !hasExplicitUnitMeaning(headerFor(table, mapping, "unitVolume"), "volume");
    var unique = {};
    var totals = { quantity: 0, cartons: 0, volume: 0, weight: 0, amounts: {} };
    var volumeRows = 0, weightRows = 0, amountRows = 0, quantityRows = 0, cartonRows = 0;
    var invalidWeight = false;
    var present = { quantity: false, cartons: false, volume: false, weight: false, amount: false };
    var pending = {
      volumeUnit: false,
      weightUnit: false,
      currency: false,
      amountValue: false,
      dimensionUnit: false,
      numericFormat: false,
      summaryRows: false,
      weightMeaning: weightMeaningAmbiguous && !mappingConfirmed,
      volumeMeaning: volumeMeaningAmbiguous && !mappingConfirmed
    };
    var assumptions = {};
    var skippedSummaryRows = 0;
    var negativeValuesSkipped = 0;
    var subtotalMismatchCount = 0;
    var ambiguousNumericValues = 0;
    var unparsedAmountValues = 0;
    var issues = { quantity: [], currency: [], dimension: [], packing: [], measure: [], price: [], conflict: [], negative: [],
      dimensionValue: [], dimensionBasis: [], priceBasis: [], total: [], percent: [], format: [], numeric: [] };
    var numericExamples = [];
    var comparisons = [];
    var basisChecks = {};
    var items = [];
    var summaryAnalysis = table.stock ? {reconciled:{},ambiguous:{}} : analyzeSummaryRows(table, mapping);
    var reconciledSummaryRows = summaryAnalysis.reconciled;
    var ambiguousSummaryRows = summaryAnalysis.ambiguous;
    var ambiguousSummaryRowCount = Object.keys(ambiguousSummaryRows).length;
    pending.summaryRows = ambiguousSummaryRowCount > 0;

    table.rows.forEach(function (rowEntry, rowOffset) {
      var row = rowCells(rowEntry);
      var sourceRow = !Array.isArray(rowEntry) && rowEntry && Number.isFinite(rowEntry.sourceRow)
        ? rowEntry.sourceRow
        : table.headerRow + rowOffset + 1;
      if (!hasAnyMappedValue(row, mapping) && !rowEntry.order?.kind) return;
      var product = textValue(valueAt(row, mapping, "product"));
      // 货号是标识符；只对这列保留 Excel 的补零等格式，避免影响数值计算。
      var skuValue = valueAt(row, mapping, "sku");
      var sku = displaySku(skuValue,rowEntry.displays?.[mapping.sku],
        rowEntry.dates?.[mapping.sku] || rowEntry.percentages?.[mapping.sku]) ?? textValue(skuValue);
      if (table.stock && sku === "—") sku = "";
      if (rowEntry.spec && (product || sku)) {
        // 阿语名称后直接跟数字和乘号会让宽高在浏览器中反向排列。
        // 轴标记可随纯文本进入草稿和附件，不插入不可见方向符，也不改变规格去重键。
        var axes = /[\p{Script=Arabic}\p{Script=Hebrew}]/u.test(product || sku)
          ? (rowEntry.spec.split("×").length === 3 ? "W×D×H: " : "W×D: ") : "";
        product = (product || sku) + " · " + axes + rowEntry.spec;
      }
      var rawUnitPrice = valueAt(row, mapping, "unitPrice");
      var priceUnit = headerBasis;
      var inline = inlinePrice(rawUnitPrice);
      if (inline) {
        rawUnitPrice = inline.amount;
        priceUnit = genericPrice || headerBasis === inline.basis ? inline.basis : null;
      }
      var rawCartonPrice = valueAt(row, mapping, "cartonPrice");
      var rawPacking = valueAt(row, mapping, "piecesPerCarton");
      var rawAmount = valueAt(row, mapping, "amount");
      var numericFields = {
        quantity: numericDetails(valueAt(row, mapping, "qty"), true),
        cartons: packingDetails(valueAt(row, mapping, "cartons"), true),
        piecesPerCarton: packingDetails(rawPacking, false),
        piecesPerPack: packingDetails(valueAt(row, mapping, "piecesPerPack"), false),
        cartonPrice: moneyDetails(rawCartonPrice),
        cartonWeight: measureDetails(valueAt(row, mapping, "cartonWeight")),
        cartonVolume: measureDetails(valueAt(row, mapping, "cartonVolume")),
        unitWeight: measureDetails(valueAt(row, mapping, "unitWeight")),
        directWeight: measureDetails(valueAt(row, mapping, "totalWeight")),
        unitVolume: measureDetails(valueAt(row, mapping, "unitVolume")),
        directVolume: measureDetails(valueAt(row, mapping, "totalVolume")),
        unitPrice: moneyDetails(rawUnitPrice),
        directAmount: moneyDetails(rawAmount),
        length: measureDetails(valueAt(row, mapping, "length")),
        width: measureDetails(valueAt(row, mapping, "width")),
        height: measureDetails(valueAt(row, mapping, "height"))
      };
      var fieldKeys = { quantity:"qty", directAmount:"amount", directWeight:"totalWeight", directVolume:"totalVolume" };
      // 日期在工作簿里是序列数，百分比是小数；两者都不能当作箱数、单价或尺寸。
      var percentCells = [], formatCells = [];
      Object.keys(numericFields).forEach(function (key) {
        var column = mapping[fieldKeys[key] || key];
        if (column == null) return;
        var percent = (rowEntry.percentages && rowEntry.percentages[column]) || /[%％٪‰]/.test(row[column]);
        if (!percent && !(rowEntry.dates && rowEntry.dates[column])) return;
        var pricePercent = percent && ["unitPrice", "cartonPrice", "directAmount"].includes(key);
        (pricePercent ? percentCells : formatCells).push(columnName(column) + sourceRow);
        numericFields[key] = { value: null, percent: pricePercent, invalidFormat: true };
      });
      var rawQty = valueAt(row, mapping, "qty");
      if ((!table.stock && isMarkedSummaryRow(row, mapping)) || reconciledSummaryRows[rowOffset] ||
          (!product && !sku && isBlank(rawQty) && numericFields.cartons.value == null && !rowEntry.order?.kind)) {
        skippedSummaryRows += 1;
        return;
      }
      if (ambiguousSummaryRows[rowOffset] && hasPageTotal(row,mapping) && mapping.qty != null) {
        var totalCell=quantityAddress(mapping.qty,sourceRow);
        pending.quantityValue=true;
        issues.quantity.push(totalCell);
        if (quantityIssues.length<8) quantityIssues.push({kind:"possibleTotal",address:totalCell,
          field:product || sku,raw:textValue(rawQty).slice(0,48)});
        return;
      }
      var hasUnitCell = !table.stock && mapping.qtyUnit != null && !isBlank(rawQty);
      var separate = hasUnitCell ? separateUnit(row,sourceRow) : "";
      var suppliedUnit = countSuffix(rawQty);
      var unitConflict = hasUnitCell && (!separate || (headerUnit && headerUnit !== separate) ||
        (suppliedUnit && orderUnit(suppliedUnit) !== separate));
      if (!table.stock) ["quantity","cartons","piecesPerCarton","piecesPerPack"].forEach(function (key) {
        var column = mapping[fieldKeys[key] || key], format = rowEntry.formats?.[column];
        if (column == null || !format || numericFields[key].invalidFormat) return;
        var expected = key === "quantity" ? separate || headerUnit || "goods" : key === "cartons" ? "cartons" : "goods";
        var problem = countFormatIssue({w:rowEntry.displays[column],z:format},row[column],quantityAddress(column,sourceRow),false,expected);
        if (!problem) return;
        if (quantityIssues.length < 8) {
          problem.field = headerFor(table,mapping,fieldKeys[key] || key);
          if (problem.kind !== "stockScale") problem.raw += " · " + row[column];
          quantityIssues.push(problem);
        }
        numericFields[key] = {value:null,invalidFormat:true};
      });
      // 单位列保留采购口径；未知换算或与按件计算的字段混用时先复核，不自行折算。
      var count = numericFields.quantity.value;
      if (hasUnitCell && separate !== "goods" && (!isBlank(rawPacking) || numericFields.piecesPerPack.value != null ||
          numericFields.unitWeight.value != null || numericFields.unitVolume.value != null ||
          (numericFields.unitPrice.value != null && (inline || !genericPrice) && priceUnit !== "kg") ||
          (numericFields.length.value != null && (chosenBasis === "quantity" || sizeBasis.includes("quantity"))))) unitConflict = true;
      if (unitConflict && separate && quantityIssues.length < 8) {
        quantityIssues.push({address:quantityAddress(mapping.qtyUnit,sourceRow),kind:"stockUnit",
          raw:textValue(valueAt(row,mapping,"qtyUnit")).slice(0,40),field:headerFor(table,mapping,"qty")});
      }
      var displayPieces = !table.stock && !hasUnitCell && !quantityUnit &&
        orderUnit(countSuffix(rowEntry.displays?.[mapping.qty])) === "goods";
      var quantity = rowEntry.order ? rowEntry.order.quantity :
        hasUnitCell ? (!unitConflict && Number.isSafeInteger(count) ? count : null) :
        pieceCount(rawQty, displayPieces ? "piece" : quantityUnit, count, numericFields.piecesPerPack.value);
      var cartons = numericFields.cartons.value;
      var piecesPerCarton = numericFields.piecesPerCarton.value;
      var cartonPrice = numericFields.cartonPrice.value;
      var cartonWeight = numericFields.cartonWeight.value;
      var cartonVolume = numericFields.cartonVolume.value;
      var unitWeight = numericFields.unitWeight.value;
      var directWeight = numericFields.directWeight.value;
      var unitVolume = numericFields.unitVolume.value;
      var directVolume = numericFields.directVolume.value;
      var unitPrice = numericFields.unitPrice.value;
      var directAmount = numericFields.directAmount.value;
      var length = numericFields.length.value;
      var width = numericFields.width.value;
      var height = numericFields.height.value;

      var uncertain = {};
      Object.keys(numericFields).forEach(function (key) {
        if (numericFields[key].invalidFormat) uncertain[key] = true;
        if (!numericFields[key].ambiguous) return;
        ambiguousNumericValues += 1;
        uncertain[key] = true;
        var field = fieldKeys[key] || key;
        var cell = columnName(mapping[field]) + sourceRow;
        issues.numeric.push(cell);
        if (numericExamples.length < 4) numericExamples.push({ cell: cell, raw: textValue(valueAt(row, mapping, field)).slice(0, 48) });
      });
      if (formatCells.length) {
        pending.cellFormat = true;
        issues.format.push.apply(issues.format, formatCells);
      }
      if (percentCells.length) {
        pending.percent = true;
        issues.percent.push.apply(issues.percent, percentCells);
      }
      var currencyEvidence = [detectCurrency(valueAt(row, mapping, "currency"), "field"),
        formatEvidence(rowEntry, mapping, "amount"), formatEvidence(rowEntry, mapping, "unitPrice"), formatEvidence(rowEntry, mapping, "cartonPrice"),
        detectCurrency(rawAmount, "value"), detectCurrency(rawUnitPrice, "value"), detectCurrency(rawCartonPrice, "value"),
        !isBlank(rawAmount) && amountCurrency, !isBlank(rawUnitPrice) && priceCurrency,
        !isBlank(rawCartonPrice) && cartonCurrency].filter(Boolean);
      var explicitRowCurrency = currencyEvidence.some(function (unit) { return unit !== currencyEvidence[0]; })
        ? "UNKNOWN" : currencyEvidence[0] || (hasCurrencySource ? "UNKNOWN" : "CNY");
      if (Object.keys(numericFields).some(function (key) {
        if (!(numericFields[key].value < 0)) return false;
        var field = fieldKeys[key] || key;
        issues.negative.push(columnName(mapping[field]) + sourceRow);
        return true;
      })) {
        negativeValuesSkipped += 1;
        return;
      }
      ["unitPrice","cartonPrice","directAmount"].forEach(function (key) {
        if (!numericFields[key].multiple) return;
        pending.priceRange = true;
        issues.price.push(columnName(mapping[key === "directAmount" ? "amount" : key]) + sourceRow);
      });
      if (explicitRowCurrency) {
        if (!isBlank(rawAmount) && directAmount == null && !numericFields.directAmount.multiple && !numericFields.directAmount.percent) unparsedAmountValues += 1;
        if (!isBlank(rawUnitPrice) && unitPrice == null && !numericFields.unitPrice.multiple && !numericFields.unitPrice.percent) unparsedAmountValues += 1;
      }
      var invalidQuantity = !!rowEntry.order?.kind || (mapping.qty != null && quantity == null && !isBlank(valueAt(row, mapping, "qty")));
      if (invalidQuantity) {
        issues.quantity.push(rowEntry.order?.address || quantityAddress(mapping.qty,sourceRow));
        pending.quantityValue = true;
      }

      function flagPacking(field) {
        pending.packing = true;
        issues.packing.push(columnName(mapping[field]) + sourceRow);
      }
      var validCartonCount = Number.isSafeInteger(cartons) && cartons > 0;
      var unreadableCartons = !isBlank(valueAt(row, mapping, "cartons")) && !Number.isSafeInteger(cartons);
      if (unreadableCartons) cartons = null;
      if (unreadableCartons) flagPacking("cartons");
      if (!isBlank(valueAt(row, mapping, "piecesPerPack")) &&
          (!Number.isSafeInteger(numericFields.piecesPerPack.value) || numericFields.piecesPerPack.value <= 0)) flagPacking("piecesPerPack");
      if (quantity != null && quantity !== numericFields.quantity.value) assumptions.packQuantity = true;
      if (!isBlank(rawPacking)) {
        // 只有缺省箱数且可整除时才反算。显式零箱、散件或无效原值都不能替买家改写。
        if (isBlank(valueAt(row, mapping, "cartons")) && Number.isSafeInteger(quantity) && quantity > 0 &&
            Number.isSafeInteger(piecesPerCarton) && piecesPerCarton > 0 && quantity % piecesPerCarton === 0) {
          cartons = quantity / piecesPerCarton;
          validCartonCount = assumptions.cartonsFromPieces = true;
        }
        if (!Number.isSafeInteger(piecesPerCarton) || piecesPerCarton <= 0 || !validCartonCount ||
            !Number.isSafeInteger(piecesPerCarton * cartons) || (quantity != null && quantity !== piecesPerCarton * cartons)) {
          invalidQuantity = true;
          flagPacking("piecesPerCarton");
        } else if (quantity == null && !invalidQuantity) {
          quantity = piecesPerCarton * cartons;
          assumptions.piecesTimesCartons = true;
        }
      }
      if (!isBlank(rawCartonPrice) && ((cartonPrice == null && !numericFields.cartonPrice.multiple) || !validCartonCount)) flagPacking("cartonPrice");
      var weightField = directWeight != null ? "totalWeight" : cartonWeight != null ? "cartonWeight" : "unitWeight";
      var volumeField = directVolume != null ? "totalVolume" : cartonVolume != null ? "cartonVolume" : "unitVolume";
      ["cartonWeight","cartonVolume"].forEach(function (field) {
        if (!isBlank(valueAt(row, mapping, field)) && ((!numericFields[field].multiple && numericFields[field].value == null) || !validCartonCount)) flagPacking(field);
      });
      ["unitWeight","unitVolume","cartonWeight","cartonVolume","directWeight","directVolume"].forEach(function (key) {
        if (!numericFields[key].multiple) return;
        pending.measure = true;
        issues.measure.push(columnName(mapping[key.replace(/^direct/, "total")]) + sourceRow);
      });
      // 按“列 + 表头含义 + 单元格含义”确认，只对相互冲突的单元格生效。
      var factors = {}, measuredUnits = {};
      function resolveMeasure(field, kind) {
        var key = field.replace(/^total/, "direct");
        var value = numericFields[key].value;
        if (value == null) return;
        var column = mapping[field], raw = row[column];
        var formatted = rowEntry.displays?.[column];
        var label = typeof raw === "string" ? raw : formatted;
        var suffix = kind === "weight" ? "Weight" : "Volume";
        var per = label && dimensionBasis(label);
        var inline = per === "cartons" ? "carton" : per === "quantity" ? "unit" :
          label && /\b(?:total|gesamt|totale|toplam)\b|合计|总计|整单|总重|总体积/i.test(label) ? "total" : "";
        var declared = field.slice(0, -suffix.length);
        var unit = measuredUnits[field] = measureUnit(row, mapping, field, measureHeaders, kind,
          kind === "weight" ? overrideWeight : overrideVolume, inline && formatted);
        if (!inline || inline === declared || unit === "UNKNOWN") return;
        var count = {total:1, carton:validCartonCount ? cartons : null, unit:invalidQuantity ? null : quantity};
        var id = column + ":" + field + ":" + inline;
        var address = columnName(column) + sourceRow, choice = overrides.measures?.[id];
        var check = basisChecks[id] ||= { id:id, column:column, fields:[field, inline + suffix],
          cells:[], count:0, unit:unit, value:value, factors:[count[declared], count[inline]],
          totals:[declared, inline].map(function (basis) {
            return count[basis] > 0 ? value * count[basis] : null;
          }) };
        check.count++;
        if (check.cells.length < 4) check.cells.push(address);
        if ((choice === field || choice === inline + suffix) && count[choice === field ? declared : inline] > 0) {
          factors[field] = count[choice === field ? declared : inline];
          return;
        }
        pending.measure = pending[kind + "Conflict"] = uncertain[kind] = true;
        issues.measure.push(address);
        if (kind === "weight") invalidWeight = true;
      }
      ["totalWeight","cartonWeight","unitWeight"].forEach(function (field) { resolveMeasure(field,"weight"); });
      ["totalVolume","cartonVolume","unitVolume"].forEach(function (field) { resolveMeasure(field,"volume"); });
      var rowWeightUnit = measuredUnits[weightField];
      var rowVolumeUnit = measuredUnits[volumeField];
      var rowCurrency = explicitRowCurrency;
      var computedWeight = null;
      var computedVolume = null;
      var computedAmount = null;

      if (uncertain.weight) computedWeight = null;
      else if (factors[weightField]) computedWeight = (directWeight ?? cartonWeight ?? unitWeight) * factors[weightField] * weightMultiplier(rowWeightUnit);
      else if ((directWeight != null || cartonWeight != null || unitWeight != null) && rowWeightUnit === "UNKNOWN") {
        invalidWeight = true;
        pending.measure = true;
        issues.measure.push(columnName(mapping[weightField]) + sourceRow);
      } else if (directWeight != null) computedWeight = directWeight * weightMultiplier(rowWeightUnit || "kg");
      else if (cartonWeight != null) {
        if (validCartonCount) {
          computedWeight = cartonWeight * cartons * weightMultiplier(rowWeightUnit || "kg");
          assumptions.cartonWeightTimesCartons = true;
        } else invalidWeight = true;
      } else if (unitWeight != null && invalidQuantity) invalidWeight = true;
      else if (unitWeight != null && quantity != null) {
        computedWeight = unitWeight * quantity * weightMultiplier(rowWeightUnit || "kg");
        assumptions.unitWeightTimesQuantity = true;
      }
      if ((directWeight != null || cartonWeight != null || unitWeight != null) && !rowWeightUnit) pending.weightUnit = true;

      var invalidAxis = false;
      AXES.forEach(function (axis) {
        var field = numericFields[axis];
        if (field.value === 0 || field.multiple || field.ambiguous || (field.value == null && !isBlank(valueAt(row, mapping, axis)))) {
          invalidAxis = pending.dimensionValue = true;
          issues.dimensionValue.push(columnName(mapping[axis]) + sourceRow);
        }
      });
      if (uncertain.volume) computedVolume = null;
      else if (factors[volumeField]) computedVolume = (directVolume ?? cartonVolume ?? unitVolume) * factors[volumeField] * volumeMultiplier(rowVolumeUnit);
      else if ((directVolume != null || cartonVolume != null || unitVolume != null) && rowVolumeUnit === "UNKNOWN") {
        pending.measure = true;
        issues.measure.push(columnName(mapping[volumeField]) + sourceRow);
      } else if (directVolume != null) computedVolume = directVolume * volumeMultiplier(rowVolumeUnit || "m3");
      else if (cartonVolume != null) {
        if (validCartonCount) {
          computedVolume = cartonVolume * cartons * volumeMultiplier(rowVolumeUnit || "m3");
          assumptions.cartonVolumeTimesCartons = true;
        }
      } else if (unitVolume != null && quantity != null && !invalidQuantity) {
        computedVolume = unitVolume * quantity * volumeMultiplier(rowVolumeUnit || "m3");
        assumptions.unitVolumeTimesQuantity = true;
      }
      // 有合计列也要计算尺寸证据；仅在没有显式口径的旧表里回退到箱数优先。
      if (!invalidAxis && length != null && width != null && height != null && !unreadableCartons &&
          !(cartons === 0 && !isBlank(rawPacking))) {
        var units = axisUnits(row, mapping, axisLabels, overrideDimension || "cm");
        var basis = needsDimensionBasis ? chosenBasis : sizeBasis[0];
        var count = basis === "quantity" ? (invalidQuantity ? null : quantity) :
          basis === "cartons" || cartons != null ? cartons : invalidQuantity ? null : quantity;
        if (needsDimensionBasis && (!basis || !count)) {
          pending.dimensionBasis = true;
          AXES.forEach(function (axis) { issues.dimensionBasis.push(columnName(mapping[axis]) + sourceRow); });
          count = null;
        } else if (basis && count == null && directVolume == null && !(basis === "quantity" && pending.quantityValue && invalidQuantity)) {
          // 已给出整行体积时，缺少箱数不会推翻独立的件数和行合计。绝不用件数代替箱数。
          flagPacking(mapping[basis === "quantity" ? "qty" : "cartons"] != null
            ? (basis === "quantity" ? "qty" : "cartons") : "length");
        }
        if (!units.every(function (unit) { return unit && unit !== "UNKNOWN"; })) {
          pending.dimensionUnit = true;
          units.forEach(function (unit, i) {
            if (!unit || unit === "UNKNOWN") issues.dimension.push(columnName(mapping[AXES[i]]) + sourceRow);
          });
        } else if (count != null) {
          var expectedVolume = (length * dimensionMultiplier(units[0])) * (width * dimensionMultiplier(units[1])) *
            (height * dimensionMultiplier(units[2])) * count;
          if (computedVolume != null && !nearlyEqual(expectedVolume, computedVolume)) {
            var addresses = AXES.map(function (axis) { return columnName(mapping[axis]) + sourceRow; });
            var target = columnName(mapping[volumeField]) + sourceRow;
            issues.total.push(target, ...addresses);
            pending.total = pending.volumeConflict = true;
            if (comparisons.length < 4) comparisons.push({
              first: addresses.join(" × "), count: count, expected: expectedVolume, second: target,
              secondCount: volumeField === "cartonVolume" ? cartons : volumeField === "unitVolume" ? quantity : null,
              total: computedVolume, unit: "m³"
            });
            computedVolume = null;
          } else if (computedVolume == null && directVolume == null && cartonVolume == null && unitVolume == null) {
            computedVolume = expectedVolume;
            assumptions.dimensionsTimesCount = true;
          }
        }
      }
      if ((directVolume != null || cartonVolume != null || unitVolume != null) && !rowVolumeUnit) pending.volumeUnit = true;

      // 逐一换算并核对同一行的合计、箱规及明确的单件数据。不要默认合计列正确。
      function conflicts(suffix, selected, total, scale) {
        if (total == null) return false;
        var mismatch = false;
        ["carton", "unit"].forEach(function (prefix) {
          var other = prefix + suffix;
          if (other === selected) return;
          var entry = numericFields[other].value;
          var count = factors[other] || (prefix === "carton" ? validCartonCount && cartons : !invalidQuantity && quantity);
          if (entry == null || !count) return;
          var kind = suffix.toLowerCase();
          var unit = measuredUnits[other];
          var expected = unit && unit !== "UNKNOWN" ? entry * count * scale(unit) : null;
          if (!nearlyEqual(expected, total)) {
            mismatch = pending.total = pending[kind + "Conflict"] = true;
            var first = columnName(mapping[other]) + sourceRow;
            var second = columnName(mapping[selected]) + sourceRow;
            issues.total.push(second, first);
            var selectedUnit = kind === "weight" ? rowWeightUnit : rowVolumeUnit;
            if (comparisons.length < 4 && selectedUnit && Number.isFinite(expected) && Number.isFinite(total)) {
              comparisons.push({
                first: first, count: count, expected: expected, second: second,
                secondCount: selected === "carton" + suffix ? cartons : null,
                total: total, unit: kind === "weight" ? "kg" : "m³"
              });
            }
          }
        });
        return mismatch;
      }
      // 不用有歧义的分隔符推算吨位或柜数；独立的、可核实的合计仍可显示。
      var unclearCount = uncertain.quantity || uncertain.piecesPerCarton || uncertain.piecesPerPack || uncertain.cartons;
      if (uncertain.directWeight || uncertain.cartonWeight || uncertain.unitWeight || (unclearCount && directWeight == null && computedWeight != null)) {
        uncertain.weight = true;
        computedWeight = null;
      } else if (conflicts("Weight", weightField, computedWeight, weightMultiplier)) computedWeight = null;
      if (uncertain.volume || uncertain.directVolume || uncertain.cartonVolume || uncertain.unitVolume || uncertain.length || uncertain.width ||
          uncertain.height || (unclearCount && directVolume == null && computedVolume != null)) {
        uncertain.volume = true;
        computedVolume = null;
      } else if (conflicts("Volume", volumeField, computedVolume, volumeMultiplier)) computedVolume = null;

      var byPieces = null;
      if (unitPrice != null) {
        if (priceUnit === "kg" && computedWeight != null && rowWeightUnit && rowWeightUnit !== "UNKNOWN") {
          byPieces = unitPrice * computedWeight;
        } else if (typeof priceUnit === "number" && quantity != null && !invalidQuantity) {
          byPieces = unitPrice * quantity / priceUnit;
        } else if (priceUnit !== 1) {
          pending.priceBasis = true;
          issues.priceBasis.push(columnName(mapping.unitPrice) + sourceRow);
        }
      }
      var byCartons = cartonPrice != null && validCartonCount ? cartonPrice * cartons : null;
      var expectedAmount = byCartons != null ? byCartons : byPieces;
      if (byPieces != null && byCartons != null && Math.abs(byPieces - byCartons) > Math.max(0.005, Math.abs(byPieces) * Number.EPSILON * 4)) {
        flagPacking("cartonPrice");
        pending.priceConflict = true;
        issues.conflict.push(columnName(mapping.unitPrice) + sourceRow, columnName(mapping.cartonPrice) + sourceRow);
      }
      if (directAmount != null && expectedAmount != null) {
        var subtotalTolerance = Math.max(0.005, Math.abs(directAmount) * Number.EPSILON * 4);
        if (Math.abs(expectedAmount - directAmount) > subtotalTolerance) {
          subtotalMismatchCount += 1;
          pending.priceConflict = true;
          issues.conflict.push(columnName(mapping.amount) + sourceRow);
          if (byCartons != null) flagPacking("amount");
        }
      }
      if (percentCells.length) computedAmount = null;
      else if (directAmount != null) computedAmount = directAmount;
      else if (expectedAmount != null) {
        computedAmount = expectedAmount;
        if (byCartons != null) assumptions.cartonPriceTimesCartons = true;
        else if (priceUnit === "kg") assumptions.priceByWeight = true;
        else if (priceUnit > 1) assumptions.priceByPack = priceUnit;
        else assumptions.unitPriceTimesQuantity = true;
      }
      if (computedAmount != null && rowCurrency === "UNKNOWN") {
        pending.currency = true;
        issues.currency.push(columnName(mapping.currency != null ? mapping.currency : directAmount != null ? mapping.amount :
          byCartons != null ? mapping.cartonPrice : mapping.unitPrice) + sourceRow);
      }

      var pieceUnit = !table.stock && !!(quantityUnit || displayPieces || suppliedUnit || (isBlank(rawQty) && piecesPerCarton != null));
      var group = table.stock?.kind || separate || (pieceUnit ? "goods" : "other");
      if (quantity != null) {
        quantityGroups[group] = (quantityGroups[group] || 0) + quantity;
        if (group !== "other" && !Number.isSafeInteger(quantityGroups[group])) pending.quantityValue = true;
        totals.quantity += quantity; present.quantity = true; quantityRows++;
      }
      if (cartons != null) { totals.cartons += cartons; present.cartons = true; cartonRows++; }
      if (computedWeight != null) { totals.weight += computedWeight; present.weight = true; weightRows++; }
      // 明示的 0 与空白不同（合装行可记 0）；仅当整单净体积为正时才能估柜。
      if (Number.isFinite(computedVolume) && computedVolume >= 0) {
        totals.volume += computedVolume; present.volume = true; volumeRows++;
      }
      if (computedAmount != null && rowCurrency !== "UNKNOWN") {
        var currencyKey = rowCurrency || "UNKNOWN";
        totals.amounts[currencyKey] = (totals.amounts[currencyKey] || 0) + computedAmount;
        present.amount = true;
        amountRows++;
      }
      // 只提取商品网址列的链接元数据，不访问目标，也不执行工作表函数。
      var caption = linkColumn ? textValue(row[linkColumn.index]) : "";
      var target = linkColumn && rowEntry.links?.[linkColumn.index];
      var differentLink = target && target !== caption && /^(?:https?:\/\/|www\.|[^\s/]+\.[^\s/]+(?:\/|$))/i.test(caption);
      var uniqueKey = normalizeProductKey(sku || product);
      if (rowEntry.spec && uniqueKey) uniqueKey += ":" + rowEntry.spec;
      if (uniqueKey) unique[uniqueKey] = true;
      items.push({
        row: sourceRow,
        ...(rowEntry.spec ? {fixtureSize:rowEntry.spec} : {}),
        ...(rowEntry.hidden ? {hidden:true} : {}),
        ...(rowEntry.order?.saved ? {savedAtCell:rowEntry.order.address} : {}),
        ...(table.stock?.notes != null && !isBlank(row[table.stock.notes]) ?
          {memo:textValue(row[table.stock.notes]).replace(/\r\n?/g,"\n").slice(0,1501)} : {}),
        uncertain: uncertain,
        product: product,
        sku: sku,
        referenceUrl: target || caption,
        differentLink: differentLink ? caption : "",
        pieceUnit: group === "goods",
        ...(separate ? {orderUnit:separate} : {}),
        quantity: quantity,
        cartons: cartons,
        piecesPerCarton: piecesPerCarton,
        cartonPrice: cartonPrice,
        cartonWeight: cartonWeight,
        cartonVolume: cartonVolume,
        unitWeight: unitWeight,
        weight: computedWeight,
        weightUnit: rowWeightUnit || null,
        unitVolume: unitVolume,
        volume: computedVolume,
        volumeUnit: rowVolumeUnit || null,
        unitPrice: unitPrice,
        priceBasis: priceUnit,
        amount: computedAmount,
        currency: rowCurrency === "UNKNOWN" ? null : rowCurrency
      });
    });

    var amountGroups = Object.keys(totals.amounts).sort().map(function (currency) {
      return { currency: currency === "UNKNOWN" ? null : currency, value: totals.amounts[currency] };
    });
    var warnings = [];
    if (pending.weightUnit) warnings.push("weight_unit_pending");
    if (pending.volumeUnit) warnings.push("volume_unit_pending");
    if (pending.currency) warnings.push("source_currency_pending");
    if (pending.quantityValue) warnings.push("source_quantity_pending");
    if (pending.packing) warnings.push("source_packing_pending");
    if (pending.measure) warnings.push("source_measure_pending");
    if (pending.priceRange) warnings.push("source_price_pending");
    if (pending.percent) warnings.push("source_percent_pending");
    if (pending.cellFormat) warnings.push("source_format_pending");
    if (pending.priceConflict) warnings.push("source_conflict_pending");
    if (pending.priceBasis) warnings.push("source_basis_pending");
    if (pending.dimensionValue) warnings.push("source_dimension_value_pending");
    if (pending.dimensionBasis) warnings.push("source_dimension_basis_pending");
    if (pending.total) warnings.push("source_total_pending");
    if (assumptions.priceByWeight) warnings.push("price_by_weight");
    if (assumptions.priceByPack) warnings.push("price_by_pack");
    if (unparsedAmountValues) {
      pending.amountValue = true;
      warnings.push("amount_value_pending");
    }
    if (pending.dimensionUnit) warnings.push("source_dimension_pending");
    if (ambiguousNumericValues) {
      pending.numericFormat = true;
      warnings.push("numeric_format_pending");
    }
    if (ambiguousSummaryRowCount) warnings.push("summary_rows_pending");
    if (pending.weightMeaning) warnings.push("weight_meaning_pending");
    if (pending.volumeMeaning) warnings.push("volume_meaning_pending");
    if (table.truncatedRows) warnings.push("rows_truncated");
    if (table.truncatedColumns) warnings.push("columns_truncated");
    if (skippedSummaryRows) warnings.push("summary_rows_skipped");
    if (negativeValuesSkipped) warnings.push("negative_values_skipped");
    // 冲突时只显示核对提示，不再同时宣称已采用原表小计。
    if (assumptions.unitWeightTimesQuantity) warnings.push("unit_weight_multiplied");
    if (assumptions.unitVolumeTimesQuantity) warnings.push("unit_volume_multiplied");
    if (assumptions.unitPriceTimesQuantity) warnings.push("unit_price_multiplied");
    if (assumptions.packQuantity) warnings.push("pack_quantity_converted");
    if (assumptions.piecesTimesCartons) warnings.push("pieces_times_cartons");
    if (assumptions.cartonsFromPieces) warnings.push("cartons_from_pieces");
    if (assumptions.cartonPriceTimesCartons) warnings.push("carton_price_multiplied");
    if (assumptions.cartonWeightTimesCartons) warnings.push("carton_weight_multiplied");
    if (assumptions.cartonVolumeTimesCartons) warnings.push("carton_volume_multiplied");
    if (!items.length) warnings.push("no_product_rows");

    var grouped = present.quantity && !pending.quantityValue && !pending.packing &&
      Object.keys(quantityGroups).some(function (unit) { return unit !== "other"; });
    return {
      metrics: {
        productRows: items.length,
        uniqueProducts: Object.keys(unique).length || null,
        quantity: present.quantity && !pending.quantityValue && !pending.packing && Object.keys(quantityGroups).length === 1 ? totals.quantity : null,
        ...(grouped ? {quantities:quantityGroups} : {}),
        cartons: present.cartons ? totals.cartons : null,
        volume: present.volume && volumeRows === items.length ? totals.volume : null,
        knownVolume: present.volume ? totals.volume : null,
        volumeRows: volumeRows,
        weightRows: weightRows,
        amountRows: amountRows,
        quantityRows: quantityRows,
        cartonRows: cartonRows,
        weight: present.weight && !invalidWeight ? totals.weight : null,
        amounts: present.amount && !pending.priceBasis && !pending.packing && !pending.quantityValue &&
          !pending.priceRange && !pending.priceConflict && !pending.percent ? amountGroups : []
      },
      pending: pending,
      quantityIssues: quantityIssues,
      unitChecks: Array.from(unitChecks.values()),
      needsDimensionBasis: needsDimensionBasis,
      basisChecks: Object.values(basisChecks),
      comparisons: comparisons,
      numericExamples: numericExamples,
      issueCells: {
        numeric_format_pending: issues.numeric.slice(0, 8), source_percent_pending: issues.percent.slice(0, 8),
        source_format_pending: issues.format.slice(0, 8),
        source_basis_pending: issues.priceBasis.slice(0, 8), source_total_pending: issues.total.slice(0, 8),
        source_dimension_value_pending: issues.dimensionValue.slice(0, 8), source_dimension_basis_pending: issues.dimensionBasis.slice(0, 8),
        source_currency_pending: issues.currency.slice(0, 8), source_quantity_pending: issues.quantity.slice(0, 8),
        source_dimension_pending: issues.dimension.slice(0, 8), source_packing_pending: issues.packing.slice(0, 8),
        source_measure_pending: issues.measure.slice(0, 8), source_price_pending: issues.price.slice(0, 8),
        source_conflict_pending: issues.conflict.slice(0, 8), negative_values_skipped: issues.negative.slice(0, 8)
      },
      axisLabels: axisLabels,
      assumptions: assumptions,
      warnings: warnings,
      skippedSummaryRows: skippedSummaryRows,
      negativeValuesSkipped: negativeValuesSkipped,
      subtotalMismatchCount: subtotalMismatchCount,
      unparsedAmountValues: unparsedAmountValues,
      ambiguousNumericValues: ambiguousNumericValues,
      ambiguousSummaryRows: ambiguousSummaryRowCount,
      warningCounts: {
        summary_rows_skipped: skippedSummaryRows,
        summary_rows_pending: ambiguousSummaryRowCount,
        numeric_format_pending: ambiguousNumericValues,
        amount_value_pending: unparsedAmountValues,
        negative_values_skipped: negativeValuesSkipped,
        subtotal_mismatch: subtotalMismatchCount
      },
      items: items
    };
  }

  function publicPayload(session, mapping, overrides) {
    var stock = session.table.stock;
    var noteColumn = null;
    if (stock?.noteChoices?.length) {
      var choice = overrides.stockNoteColumn;
      if (overrides.confirmedSheet === session.sheetName && (choice === -1 || stock.noteChoices.includes(choice))) noteColumn = choice;
      // 只有实际换列才重新核对采购行及错误坐标。选“不带备注”或撤销选择须清空此前的备注。
      if (stock.notes !== (noteColumn === -1 ? null : noteColumn)) {
        session.table = buildTable(session.workbook.Sheets[session.sheetName],session.xlsx,noteColumn);
        stock = session.table.stock;
      }
    }
    if (stock) mapping = Object.assign({}, stock.mapping);
    var table = session.table;
    var stockHidden = stock ? table.rows.filter(function (row) {
      return row.hidden && (row.order?.quantity > 0 || row.order?.kind);
    }).map(function (row) { return row.order; }) : [];
    if (stockHidden.length && overrides.stockVisibility !== "all") {
      table = Object.assign({},table,{rows:table.rows.filter(function (row) { return !row.hidden; })});
    }
    // 每个保存值必须在当前工作表逐格核对。排除未确认行与采用保存值是两个不同的决定。
    var confirmed = new Set(overrides.confirmedSheet === session.sheetName && Array.isArray(overrides.savedCells)
      ? overrides.savedCells : []);
    var stockFormulas = [], stockIssues = [], stockExcluded = [];
    if (stock) {
      var accepted = table.rows.filter(function (row) {
        var order = row.order;
        if (!order) return true;
        if (order.saved) {
          stockFormulas.push(order);
          if (confirmed.has(order.address)) return true;
          stockExcluded.push({address:order.address,kind:"saved",raw:String(order.quantity)});
          return false;
        }
        if (!order.kind) return true;
        var issues = order.problems || [order];
        stockIssues.push(...issues);
        stockExcluded.push(...issues);
        return overrides.excludeStockIssues !== true;
      });
      table = Object.assign({},table,{rows:accepted});
    }
    var result = aggregate(table, mapping, overrides || {});
    if (table.quantityChoices?.length && mapping.qty == null) {
      result.pending.quantityColumn = result.pending.quantityValue = true;
      result.metrics.quantity = null;
      delete result.metrics.quantities;
      result.metrics.amounts = [];
      result.issueCells.source_quantity_pending = table.quantityChoices.map(function (c) { return c.address; });
      if (!result.warnings.includes("source_quantity_pending")) result.warnings.push("source_quantity_pending");
    }
    if (stock?.noteChoices?.length && noteColumn == null) result.pending.stockNotes = true;
    if (stockHidden.length && !["visible","all"].includes(overrides.stockVisibility)) result.pending.stockVisibility = true;
    if (stockExcluded.length && overrides.excludeStockIssues !== true) {
      result.pending.quantityValue = true;
      result.metrics.quantity = null;
      delete result.metrics.quantities;
    }
    if (session.reviewSheet && overrides.confirmedSheet !== session.sheetName) result.pending.sheet = true;
    return {
      version: VERSION,
      fileName: session.fileName,
      contentKey: session.contentKey,
      sheetContentKey: session.sheetContentKey,
      stockKind: stock && stock.kind,
      quantityChoices: table.quantityChoices || [],
      stockNoteColumns: table.noteColumns || [],
      stockNoteColumn: noteColumn,
      stockTotal: stock ? session.table.rows.reduce(function (sum,row) {
        return sum + (row.order?.saved && !confirmed.has(row.order.address) ? 0 : row.order?.quantity || 0);
      },0) : null,
      stockFormulas: stockFormulas,
      stockExcluded: stockExcluded,
      stockIssues: stockIssues,
      reservedCells: table.reservedCells,
      stockHidden: stockHidden,
      stockSheets: session.stockSheets,
      sheetName: session.sheetName,
      sheetNames: session.visibleSheets.slice(),
      headerRow: session.table.headerRow,
      headers: session.table.headers,
      mapping: mapping,
      overrides: overrides || {},
      result: result
    };
  }

  // 仅对具备本站标题和唯一采购量列的工作表给出建议。页签可改名，永不合并不同单位。
  function stockOverview(book,names,XLSX) {
    var result = [];
    names.forEach(function (name) {
      var sheet = book.Sheets[name];
      if (!sheet["!ref"] || !/^Jabbar Sourcing\s*\//i.test(textValue(worksheetCell(sheet,XLSX,0,0)?.v))) return;
      var head = XLSX.utils.sheet_to_json(sheet,{header:1,range:"A1:CV30",raw:true,blankrows:true,defval:null});
      var descriptor = stockSheet(head);
      if (descriptor?.mapping.qty == null) return;
      var rows = buildTable(sheet,XLSX).rows.filter(function (r) { return r.order?.kind || r.order?.quantity > 0; });
      result.push({name:name,kind:descriptor.kind,filled:rows.length,
        hidden:rows.filter(function (r) { return r.hidden; }).length,
        invalid:rows.filter(function (r) { return r.order.kind; }).length});
    });
    return result;
  }

  // 只用于本次本地导入提示可能重复的副本，不依赖文件名，也不据此自动删除任何行。
  function contentDigest() {
    var a = 2166136261, b = 5381, length = 0;
    function add(source) {
      var text = typeof source === "string";
      length += source.length;
      for (var i = 0; i < source.length; i++) {
        var value = text ? source.charCodeAt(i) : source[i];
        a = Math.imul(a ^ value,16777619);
        b = Math.imul(b,33) ^ value;
      }
    }
    function cell(row,column,hidden,c) {
      if (!c || (c.v == null && !c.f && !c.l?.Target)) return;
      // 坐标保留空格和顺序。逐格编码避免分隔符冲突；作者、时间戳和 ZIP 包装不参与。
      var format = c.z && c.z !== "General" ? c.z : null;
      add(JSON.stringify([row,column,hidden,c.t,c.v,format,format ? c.w : null,c.f,c.l?.Target]));
    }
    return {add:add,cell:cell,key:function () { return length ? [length,a >>> 0,b >>> 0].join(":") : null; }};
  }

  function workbookKey(buffer) {
    var digest = contentDigest();
    digest.add(ArrayBuffer.isView(buffer) ? new Uint8Array(buffer.buffer,buffer.byteOffset,buffer.byteLength) : new Uint8Array(buffer));
    return digest.key();
  }

  function createSession() {
    var session = { workbook: null, table: null, sheetName: "", fileName: "", mapping: {}, overrides: {} };
    function selectSheet(sheetName, XLSX) {
      if (!session.workbook) throw new Error("workbook_not_loaded");
      if (sheetName && !session.visibleSheets.includes(sheetName)) throw new Error("sheet_not_available");
      var selected = sheetName || session.visibleSheets.find(function (name) {
        var sheet = session.workbook.Sheets[name];
        return sheet && sheet["!ref"];
      }) || session.visibleSheets[0];
      session.sheetName = selected;
      session.xlsx = XLSX;
      var digest = contentDigest();
      session.table = buildTable(session.workbook.Sheets[selected], XLSX, null, digest);
      session.sheetContentKey = digest.key();
      session.mapping = session.table.stock ? session.table.stock.mapping : refineMapping(session.table, createMapping(session.table.headers));
      session.overrides = deriveAutoOverrides(session.table, session.mapping);
      return publicPayload(session, session.mapping, session.overrides);
    }
    return {
      parse: function (buffer, XLSX, fileName, sheetName) {
        session.fileName = fileName || "order.xlsx";
        session.contentKey = workbookKey(buffer);
        var textWorkbook = /\.(?:csv|tsv|txt)$/i.test(session.fileName) ? decodeTextWorkbook(buffer) : null;
        session.workbook = XLSX.read(textWorkbook == null ? buffer : textWorkbook, {
          type: textWorkbook == null ? "array" : "string",
          // 文本表保留原值，避免 Excel 解析器把 1,20 自动变成 120，或将货号转成日期。
          raw: textWorkbook != null,
          cellDates: false,
          cellNF: true,
          // Retain formula provenance so a one-item workbook can distinguish
          // two cached SUM cells from an otherwise identical continuation row.
          // Cached values remain the source of all displayed calculations.
          cellFormula: true,
          // 无缓存公式以带 f 的空单元格返回；不能同真正未填的采购格混为一谈。
          sheetStubs: true,
          cellHTML: false,
          // 解析器只在读取行样式时保留 !rows.hidden；不把隐藏的采购行静默混入可见数量。
          cellStyles: true,
          bookFiles: false,
          bookVBA: false,
          dense: true
        });
        var book = session.workbook;
        session.visibleSheets = book.SheetNames.filter(function (name, index) {
          return !book.Workbook?.Sheets?.[index]?.Hidden && book.Sheets[name];
        });
        if (!session.visibleSheets.length) throw new Error("workbook_has_no_sheets");
        // 模板把示例说明纵向列在第二页。它不是第二张采购单。
        var populated = session.visibleSheets.filter(function (name) { return book.Sheets[name]["!ref"]; });
        var guide = populated.length === 2 && book.Sheets[populated[1]];
        session.reviewSheet = populated.length > 1 && !(guide &&
          worksheetCell(guide, XLSX, 0, 0)?.v === populated[1] &&
          [0,1,2,3].every(function (i) {
            var key = worksheetCell(book.Sheets[populated[0]], XLSX, 0, i)?.v;
            return key && key === worksheetCell(guide, XLSX, i + 1, 0)?.v;
          }));
        session.stockSheets = stockOverview(book,populated,XLSX);
        var filled = session.stockSheets.filter(function (s) { return s.filled; });
        var suggest = filled.length === 1 && session.stockSheets.length > 1 ? filled[0].name : "";
        return selectSheet(sheetName || suggest, XLSX);
      },
      selectSheet: function (sheetName, XLSX) { return selectSheet(sheetName, XLSX); },
      remap: function (mapping, overrides) {
        session.mapping = mapping || {};
        session.overrides = overrides || {};
        return publicPayload(session, session.mapping, session.overrides);
      }
    };
  }

  var core = {
    VERSION: VERSION,
    MAX_ROWS: MAX_ROWS,
    MAX_COLUMNS: MAX_COLUMNS,
    XLSX_URL: XLSX_URL,
    normalizeProductKey: normalizeProductKey,
    createSession: createSession
  };
  scope.JabbarOrderWorkerCore = core;

  if (isWorker) {
    var workerSession = createSession();
    function ensureXlsx() {
      if (scope.XLSX) return;
      scope.postMessage({ type: "progress", stage: "vendor" });
      scope.importScripts(XLSX_URL);
      if (!scope.XLSX) throw new Error("xlsx_library_unavailable");
    }
    scope.addEventListener("message", function (event) {
      var message = event.data || {};
      var id = message.id;
      try {
        ensureXlsx();
        var payload;
        if (message.type === "parse") payload = workerSession.parse(message.buffer, scope.XLSX, message.fileName, message.sheetName);
        else if (message.type === "sheet") payload = workerSession.selectSheet(message.sheetName, scope.XLSX);
        else if (message.type === "remap") payload = workerSession.remap(message.mapping, message.overrides);
        else throw new Error("unknown_worker_message");
        scope.postMessage({ id: id, type: "result", payload: payload });
      } catch (error) {
        scope.postMessage({ id: id, type: "error", error: error && error.message ? error.message : String(error) });
      }
    });
  }
})(typeof self !== "undefined" ? self : window);
