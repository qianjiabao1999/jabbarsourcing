/* Jabbar Sourcing local order workbook analyzer. No workbook data is uploaded. */
(function () {
  "use strict";

  var VERSION = "order-20261231b";
  var MAX_FILE_BYTES = 50 * 1024 * 1024;
  // Main-thread parsing is an emergency compatibility path. Keep its memory
  // ceiling well below the Worker limit so older mobile browsers stay usable.
  var MAIN_THREAD_FALLBACK_MAX_BYTES = 8 * 1024 * 1024;
  var MAX_FILES = 10;
  var WORKER_TIMEOUT_MS = 60000;
  var CONTAINER_CAPACITY_CBM = 68;
  var CONTAINER_EPSILON_CBM = 1e-7;
  var MAX_CONTAINER_BARS = 100;
  var WORKER_URL = "/assets/calculator-order-worker.js?v=" + VERSION;
  var CORE_URL = "/assets/calculator-order-worker.js?v=" + VERSION;
  var XLSX_URL = "/assets/vendor/xlsx.full.min.js?v=0.20.3";
  var FIELD_KEYS = ["product", "sku", "qty", "qtyUnit", "cartons", "piecesPerCarton", "piecesPerPack", "unitWeight", "cartonWeight", "totalWeight", "unitVolume", "cartonVolume", "totalVolume", "unitPrice", "cartonPrice", "amount", "length", "width", "height", "currency", "weightUnit", "volumeUnit", "dimensionUnit"];
  var scriptPromises = {};

  var EN = {
    toolLabel: "Jabbar · Volume tool",
    eyebrow: "ORDER WORKBOOK",
    title: "Analyze an Excel order",
    intro: "Upload a customer order to calculate products, quantity, weight, volume, value and container usage.",
    privacy: "Processed only in this browser. The workbook is not uploaded to Jabbar Sourcing or any third party.",
    dropLead: "Drop an Excel file here or choose a file",
    dropHint: ".xlsx, .xls, .xlsm or .csv · up to 50 MB",
    selectedFile: "Selected file",
    parsing: "Reading the workbook locally…",
    loadingLib: "Loading the local Excel reader…",
    ready: "Analysis complete. Review the detected columns before exporting.",
    fileTooLarge: "The file is larger than 50 MB.",
    unsupported: "Please choose an Excel or CSV file.",
    parseError: "This workbook could not be read. Check that it is not password protected or damaged.",
    mappingTitle: "Check detected columns and defaults",
    mappingHelp: "Check the detected columns. Each dimension uses its stated unit; amounts are grouped by currency without conversion.",
    sheet: "Worksheet",
    headerRow: "Header row",
    confirmUnits: "Confirm units",
    weightUnit: "Weight unit",
    volumeUnit: "Volume unit",
    dimensionUnit: "Dimension unit",
    currency: "Currency",
    autoPending: "Auto / pending confirmation",
    apply: "Confirm mapping and recalculate",
    ignore: "Ignore this column",
    resultTitle: "Order analysis",
    productRows: "Product rows",
    uniqueProducts: "Unique products",
    quantity: "Total quantity",
    cartons: "Total cartons",
    volume: "Total volume",
    weight: "Total weight",
    amount: "Order value",
    missing: "Not provided",
    unitPending: "unit pending",
    currencyPending: "currency pending",
    warningsTitle: "Please confirm",
    tableScroll: "Scroll sideways for more columns",
    detailsTitle: "Product details",
    sourceRow: "Row",
    product: "Product",
    sku: "SKU",
    exportPng: "Export complete result image",
    noResult: "Analyze a workbook first.",
    exportPreparing: "Preparing the complete PNG report…",
    exportDone: "The complete PNG report has been downloaded.",
    exportError: "The PNG report could not be created in this browser.",
    confirmBeforeExport: "Confirm the detected column meanings before exporting.",
    incompleteBlocked: "This workbook exceeds the safe analysis limit. Split it into smaller files so every row is included before exporting.",
    negativeBlocked: "Negative quantities or values were found. Correct or remove those rows before exporting.",
    containerTitle: "Container estimate",
    lcl: "LCL / trial shipment", fortyHq: "40HQ",
    containerCount: "About {n} × 40HQ",
    provisional: "Provisional until the volume unit is confirmed",
    reportTitle: "ORDER ANALYSIS REPORT",
    generated: "Generated",
    page: "Page {current} / {total}",
    file: "File",
    warnings: {
      weight_unit_pending: "Weight was treated provisionally as kg. Confirm the unit above.",
      volume_unit_pending: "Volume was treated provisionally as m³. Confirm the unit above.",
      currency_pending: "The workbook does not identify a currency. Confirm it above.",
      amount_value_pending: "{n} price or amount value(s) include a currency but no readable number. Correct them before exporting.",
      dimension_unit_pending: "Dimensions were treated provisionally as cm. Confirm their unit.",
      weight_meaning_pending: "The generic weight column is treated as per-unit weight. Confirm the mapping or change it to line-total weight.",
      volume_meaning_pending: "The generic volume column is treated as per-unit volume. Confirm the mapping or change it to line-total volume.",
      rows_truncated: "More than 10,000 rows were found. Export is blocked until the workbook is split so every row can be included.",
      columns_truncated: "More than 100 columns were found. Export is blocked until the workbook is simplified so no data is omitted.",
      summary_rows_skipped: "Summary/total rows were excluded to avoid double counting.",
      negative_values_skipped: "{n} row(s) with negative quantities or values were excluded.",
      subtotal_mismatch: "{n} row(s) have a subtotal different from unit price × quantity; the supplied subtotal was used.",
      unit_weight_multiplied: "Unit weight was multiplied by quantity.",
      unit_volume_multiplied: "Unit volume was multiplied by quantity.",
      unit_price_multiplied: "Unit price was multiplied by quantity where no line subtotal existed.",
      no_product_rows: "No product rows were found with the current mapping."
    },
    fields: {
      product: "Product name", sku: "SKU / item code", qty: "Quantity", cartons: "Cartons",
      unitWeight: "Weight per unit", totalWeight: "Line total weight", unitVolume: "Volume per unit", totalVolume: "Line total volume",
      unitPrice: "Unit price", amount: "Line subtotal / amount", length: "Length", width: "Width", height: "Height",
      currency: "Currency column", weightUnit: "Weight-unit column", volumeUnit: "Volume-unit column", dimensionUnit: "Dimension-unit column"
    }
  };

  var LOCALES = {
    en: EN,
    zh: Object.assign({}, EN, {
      toolLabel: "Jabbar · 体积工具",
      eyebrow: "订单表格分析", title: "上传 Excel 自动统计订单", intro: "自动统计商品种类、数量、重量、体积、金额，并生成集装箱装载可视化。",
      privacy: "文件只在当前浏览器本地处理，不会上传到 Jabbar Sourcing 或任何第三方。", dropLead: "拖入 Excel 表格，或点击选择文件", dropHint: ".xlsx、.xls、.xlsm 或 .csv，最大 50 MB",
      selectedFile: "已选择文件", parsing: "正在本地读取表格…", loadingLib: "正在加载本地 Excel 解析组件…", ready: "分析完成。导出前请检查识别的列。",
      fileTooLarge: "文件超过 50 MB，暂时无法处理。", unsupported: "请选择 Excel 或 CSV 文件。", parseError: "无法读取此表格，请确认文件未加密、未损坏。",
      mappingTitle: "检查列识别与默认设置", mappingHelp: "请核对识别的列。长、宽、高按各列标注的单位计算；金额按币种分别汇总，不换汇。",
      sheet: "工作表", headerRow: "表头所在行", confirmUnits: "确认单位", weightUnit: "重量单位", volumeUnit: "体积单位", dimensionUnit: "尺寸单位", currency: "币种", autoPending: "自动识别 / 待确认", apply: "确认映射并重新计算", ignore: "忽略此列",
      resultTitle: "订单自动统计结果", productRows: "商品行数", uniqueProducts: "商品种类", quantity: "总数量", cartons: "总箱数", volume: "总体积", weight: "总重量", amount: "订单金额", missing: "表格未提供", unitPending: "单位待确认", currencyPending: "币种待确认",
      tableScroll: "左右滚动查看更多列",
      warningsTitle: "请确认以下信息", detailsTitle: "全部商品明细", sourceRow: "行号", product: "商品", sku: "货号", exportPng: "导出完整结果图片",
      noResult: "请先上传并分析一个订单表格。", exportPreparing: "正在生成包含全部明细的 PNG 图片…", exportDone: "完整结果图片已下载。", exportError: "当前浏览器无法生成结果图片。",
      confirmBeforeExport: "导出前请确认识别的列含义。", incompleteBlocked: "表格超过安全分析上限。请拆分为较小文件，确保每一行都能纳入后再导出。", negativeBlocked: "检测到负数数量或数值。请先修正或删除这些行，再导出。",
      containerTitle: "集装箱装载估算", lcl: "适合拼箱或小批量试单", fortyHq: "40英尺高柜", containerCount: "约需 {n} 个40英尺高柜", provisional: "体积单位确认前仅供暂估",
      reportTitle: "订单自动统计报告", generated: "生成时间", page: "第 {current} / {total} 页", file: "文件",
      warnings: Object.assign({}, EN.warnings, {
        weight_unit_pending: "重量暂按千克计算，请在上方确认单位。", volume_unit_pending: "体积暂按立方米计算，请在上方确认单位。", currency_pending: "表格没有标明币种，请在上方确认。", dimension_unit_pending: "尺寸暂按厘米计算，请确认尺寸单位。",
        weight_meaning_pending: "通用“重量”列暂按单件重量计算。请确认当前映射，或改为本行总重量。", volume_meaning_pending: "通用“体积”列暂按单件体积计算。请确认当前映射，或改为本行总体积。",
        rows_truncated: "检测到超过 10,000 个数据行。为避免漏项，拆分表格前禁止导出。", columns_truncated: "检测到超过 100 列。为避免漏项，精简表格前禁止导出。", summary_rows_skipped: "为避免重复统计，已排除合计/总计行。",
        negative_values_skipped: "已排除 {n} 行包含负数数量或金额的数据。", subtotal_mismatch: "有 {n} 行的小计与“单价 × 数量”不一致，本次以表格小计为准。",
        unit_weight_multiplied: "已按“单件重量 × 数量”计算总重量。", unit_volume_multiplied: "已按“单件体积 × 数量”计算总体积。", unit_price_multiplied: "没有小计时，已按“单价 × 数量”计算金额。", no_product_rows: "当前列映射下没有识别到商品数据行。"
      }),
      fields: { product: "商品名称", sku: "SKU / 货号", qty: "数量", cartons: "箱数", unitWeight: "单件重量", totalWeight: "本行总重量", unitVolume: "单件体积", totalVolume: "本行总体积", unitPrice: "单价", amount: "小计 / 金额", length: "长", width: "宽", height: "高", currency: "币种列", weightUnit: "重量单位列", volumeUnit: "体积单位列", dimensionUnit: "尺寸单位列" }
    }),
    es: {
      toolLabel: "Jabbar · Herramienta de volumen",
      eyebrow: "HOJA DE PEDIDO",
      title: "Analizar un pedido de Excel",
      intro: "Sube un pedido de cliente para calcular productos, cantidad, peso, volumen, valor y ocupación del contenedor.",
      privacy: "El archivo se procesa únicamente en este navegador. No se envía a Jabbar Sourcing ni a terceros.",
      dropLead: "Suelta aquí un archivo Excel o selecciónalo",
      dropHint: ".xlsx, .xls, .xlsm o .csv · máximo 50 MB",
      selectedFile: "Archivo seleccionado",
      parsing: "Leyendo el archivo localmente…",
      loadingLib: "Cargando el lector local de Excel…",
      ready: "Análisis terminado. Revisa las columnas detectadas antes de exportar.",
      fileTooLarge: "El archivo supera los 50 MB.",
      unsupported: "Selecciona un archivo Excel o CSV.",
      parseError: "No se pudo leer este archivo. Comprueba que no esté protegido con contraseña ni dañado.",
      mappingTitle: "Revisar columnas y valores predeterminados",
      mappingHelp: "Comprueba las columnas detectadas. Cada dimensión usa su unidad indicada y los importes se agrupan por moneda sin conversión.",
      sheet: "Hoja de cálculo",
      headerRow: "Fila de encabezados",
      confirmUnits: "Confirmar unidades",
      weightUnit: "Unidad de peso",
      volumeUnit: "Unidad de volumen",
      dimensionUnit: "Unidad de medida",
      currency: "Moneda",
      autoPending: "Automático / pendiente de confirmar",
      apply: "Confirmar la asignación y recalcular",
      ignore: "Ignorar esta columna",
      resultTitle: "Análisis del pedido",
      productRows: "Filas de producto",
      uniqueProducts: "Productos distintos",
      quantity: "Cantidad total",
      cartons: "Cajas totales",
      volume: "Volumen total",
      weight: "Peso total",
      amount: "Valor del pedido",
      missing: "No indicado",
      unitPending: "unidad pendiente",
      currencyPending: "moneda pendiente",
      warningsTitle: "Confirma estos datos",
      tableScroll: "Desplázate lateralmente para ver más columnas",
      detailsTitle: "Detalle de productos",
      sourceRow: "Fila",
      product: "Producto",
      sku: "SKU",
      exportPng: "Exportar imagen completa del resultado",
      noResult: "Primero analiza un archivo de pedido.",
      exportPreparing: "Preparando el informe PNG completo…",
      exportDone: "El informe PNG completo se ha descargado.",
      exportError: "No se pudo crear el informe PNG en este navegador.",
      confirmBeforeExport: "Confirma el significado de las columnas detectadas antes de exportar.",
      incompleteBlocked: "Este archivo supera el límite de análisis seguro. Divídelo en archivos más pequeños antes de exportar.",
      negativeBlocked: "Se detectaron cantidades o valores negativos. Corrige o elimina esas filas antes de exportar.",
      containerTitle: "Estimación del contenedor",
      lcl: "LCL / envío de prueba", fortyHq: "40HQ",
      containerCount: "Aprox. {n} × 40HQ",
      provisional: "Provisional hasta confirmar la unidad de volumen",
      reportTitle: "INFORME DE ANÁLISIS DEL PEDIDO",
      generated: "Generado",
      page: "Página {current} / {total}",
      file: "Archivo",
      warnings: {
        weight_unit_pending: "El peso se calculó provisionalmente en kg. Confirma la unidad arriba.",
        volume_unit_pending: "El volumen se calculó provisionalmente en m³. Confirma la unidad arriba.",
        currency_pending: "El archivo no indica la moneda. Confírmala arriba.",
        dimension_unit_pending: "Las dimensiones se interpretaron provisionalmente en cm. Confirma su unidad.",
        weight_meaning_pending: "La columna genérica de peso se interpreta como peso por unidad. Confirma la asignación o cámbiala a peso total de la línea.",
        volume_meaning_pending: "La columna genérica de volumen se interpreta como volumen por unidad. Confirma la asignación o cámbiala a volumen total de la línea.",
        rows_truncated: "Se encontraron más de 10.000 filas. La exportación queda bloqueada hasta dividir el archivo.",
        columns_truncated: "Se encontraron más de 100 columnas. La exportación queda bloqueada hasta simplificar el archivo.",
        summary_rows_skipped: "Se excluyeron las filas de resumen o total para evitar duplicar valores.",
        negative_values_skipped: "Se excluyeron {n} fila(s) con cantidades o valores negativos.",
        subtotal_mismatch: "En {n} fila(s), el subtotal difiere de precio unitario × cantidad; se utilizó el subtotal proporcionado.",
        unit_weight_multiplied: "El peso unitario se multiplicó por la cantidad.",
        unit_volume_multiplied: "El volumen unitario se multiplicó por la cantidad.",
        unit_price_multiplied: "Cuando no había subtotal de línea, el precio unitario se multiplicó por la cantidad.",
        no_product_rows: "No se encontraron filas de producto con la asignación actual."
      },
      fields: {
        product: "Nombre del producto", sku: "SKU / código del artículo", qty: "Cantidad", cartons: "Cajas",
        unitWeight: "Peso por unidad", totalWeight: "Peso total de la línea", unitVolume: "Volumen por unidad", totalVolume: "Volumen total de la línea",
        unitPrice: "Precio unitario", amount: "Subtotal / importe de la línea", length: "Largo", width: "Ancho", height: "Alto",
        currency: "Columna de moneda", weightUnit: "Columna de unidad de peso", volumeUnit: "Columna de unidad de volumen", dimensionUnit: "Columna de unidad de medida"
      }
    },
    ar: {
      toolLabel: "Jabbar · أداة الحجم",
      eyebrow: "جدول الطلب",
      title: "تحليل طلب Excel",
      intro: "ارفع طلب العميل لحساب المنتجات والكمية والوزن والحجم والقيمة ونسبة استخدام الحاوية.",
      privacy: "تتم معالجة الملف داخل هذا المتصفح فقط، ولا يُرفع إلى Jabbar Sourcing أو أي طرف ثالث.",
      dropLead: "أسقط ملف Excel هنا أو اختر ملفًا",
      dropHint: ".xlsx أو .xls أو .xlsm أو .csv · بحد أقصى 50 MB",
      selectedFile: "الملف المحدد",
      parsing: "جارٍ قراءة الملف محليًا…",
      loadingLib: "جارٍ تحميل قارئ Excel المحلي…",
      ready: "اكتمل التحليل. راجع الأعمدة والوحدات المكتشفة قبل إرسال النتيجة.",
      fileTooLarge: "حجم الملف أكبر من 50 MB.",
      unsupported: "يرجى اختيار ملف Excel أو CSV.",
      parseError: "تعذرت قراءة هذا الملف. تحقق من أنه غير محمي بكلمة مرور وغير تالف.",
      mappingTitle: "مراجعة الأعمدة والإعدادات الافتراضية",
      mappingHelp: "راجع الأعمدة المكتشفة. يُحسب كل بُعد بوحدته المحددة وتُجمع المبالغ حسب العملة من دون تحويل.",
      sheet: "ورقة العمل",
      headerRow: "صف العناوين",
      confirmUnits: "تأكيد الوحدات",
      weightUnit: "وحدة الوزن",
      volumeUnit: "وحدة الحجم",
      dimensionUnit: "وحدة القياس",
      currency: "العملة",
      autoPending: "تلقائي / بانتظار التأكيد",
      apply: "تأكيد التعيين وإعادة الحساب",
      ignore: "تجاهل هذا العمود",
      resultTitle: "تحليل الطلب",
      productRows: "صفوف المنتجات",
      uniqueProducts: "المنتجات المختلفة",
      quantity: "إجمالي الكمية",
      cartons: "إجمالي الكراتين",
      volume: "إجمالي الحجم",
      weight: "إجمالي الوزن",
      amount: "قيمة الطلب",
      missing: "غير متوفر",
      unitPending: "الوحدة بانتظار التأكيد",
      currencyPending: "العملة بانتظار التأكيد",
      warningsTitle: "يرجى التأكيد",
      tableScroll: "مرّر أفقيًا لعرض المزيد من الأعمدة",
      detailsTitle: "تفاصيل المنتجات",
      sourceRow: "الصف",
      product: "المنتج",
      sku: "SKU",
      exportPng: "تصدير صورة النتيجة الكاملة",
      noResult: "حلّل ملف طلب أولًا.",
      exportPreparing: "جارٍ إعداد تقرير PNG الكامل…",
      exportDone: "تم تنزيل تقرير PNG الكامل.",
      exportError: "تعذر إنشاء تقرير PNG في هذا المتصفح.",
      confirmBeforeExport: "أكّد معاني الأعمدة المكتشفة قبل التصدير.",
      incompleteBlocked: "يتجاوز هذا الملف حد التحليل الآمن. قسّمه إلى ملفات أصغر قبل التصدير.",
      negativeBlocked: "تم اكتشاف كميات أو قيم سالبة. صحّح هذه الصفوف أو احذفها قبل التصدير.",
      containerTitle: "تقدير الحاوية",
      lcl: "LCL / شحنة تجريبية", fortyHq: "40HQ",
      containerCount: "حوالي {n} × 40HQ",
      provisional: "تقدير مؤقت حتى تأكيد وحدة الحجم",
      reportTitle: "تقرير تحليل الطلب",
      generated: "تاريخ الإنشاء",
      page: "الصفحة {current} / {total}",
      file: "الملف",
      warnings: {
        weight_unit_pending: "اعتُبر الوزن مؤقتًا بوحدة kg. أكّد الوحدة أعلاه.",
        volume_unit_pending: "اعتُبر الحجم مؤقتًا بوحدة m³. أكّد الوحدة أعلاه.",
        currency_pending: "لا يحدد الملف العملة. أكّدها أعلاه.",
        dimension_unit_pending: "اعتُبرت الأبعاد مؤقتًا بوحدة cm. أكّد وحدتها.",
        weight_meaning_pending: "يُعامل عمود الوزن العام كوزن للوحدة. أكّد التعيين أو غيّره إلى إجمالي وزن السطر.",
        volume_meaning_pending: "يُعامل عمود الحجم العام كحجم للوحدة. أكّد التعيين أو غيّره إلى إجمالي حجم السطر.",
        rows_truncated: "تم العثور على أكثر من 10,000 صف. يُحظر التصدير حتى تقسيم الملف.",
        columns_truncated: "تم العثور على أكثر من 100 عمود. يُحظر التصدير حتى تبسيط الملف.",
        summary_rows_skipped: "تم استبعاد صفوف الملخص أو الإجمالي لتجنب احتساب القيم مرتين.",
        negative_values_skipped: "تم استبعاد {n} صف يحتوي على كميات أو قيم سالبة.",
        subtotal_mismatch: "يختلف المجموع الفرعي في {n} صف عن سعر الوحدة × الكمية؛ تم اعتماد المجموع الفرعي الوارد في الملف.",
        unit_weight_multiplied: "تم ضرب وزن الوحدة في الكمية.",
        unit_volume_multiplied: "تم ضرب حجم الوحدة في الكمية.",
        unit_price_multiplied: "عند عدم وجود مجموع فرعي للسطر، تم ضرب سعر الوحدة في الكمية.",
        no_product_rows: "لم يتم العثور على صفوف منتجات وفق تعيين الأعمدة الحالي."
      },
      fields: {
        product: "اسم المنتج", sku: "SKU / رمز الصنف", qty: "الكمية", cartons: "الكراتين",
        unitWeight: "وزن الوحدة", totalWeight: "إجمالي وزن السطر", unitVolume: "حجم الوحدة", totalVolume: "إجمالي حجم السطر",
        unitPrice: "سعر الوحدة", amount: "المجموع الفرعي / مبلغ السطر", length: "الطول", width: "العرض", height: "الارتفاع",
        currency: "عمود العملة", weightUnit: "عمود وحدة الوزن", volumeUnit: "عمود وحدة الحجم", dimensionUnit: "عمود وحدة القياس"
      }
    },
    fr: {
      toolLabel: "Jabbar · Outil de volume",
      eyebrow: "FEUILLE DE COMMANDE",
      title: "Analyser une commande Excel",
      intro: "Importez une commande client pour calculer les produits, la quantité, le poids, le volume, la valeur et le taux de chargement du conteneur.",
      privacy: "Le fichier est traité uniquement dans ce navigateur. Il n’est envoyé ni à Jabbar Sourcing ni à un tiers.",
      dropLead: "Déposez un fichier Excel ici ou choisissez un fichier",
      dropHint: ".xlsx, .xls, .xlsm ou .csv · 50 MB maximum",
      selectedFile: "Fichier sélectionné",
      parsing: "Lecture locale du fichier…",
      loadingLib: "Chargement du lecteur Excel local…",
      ready: "Analyse terminée. Vérifiez les colonnes détectées avant l’exportation.",
      fileTooLarge: "Le fichier dépasse 50 MB.",
      unsupported: "Choisissez un fichier Excel ou CSV.",
      parseError: "Ce fichier ne peut pas être lu. Vérifiez qu’il n’est ni protégé par mot de passe ni endommagé.",
      mappingTitle: "Vérifier les colonnes et les valeurs par défaut",
      mappingHelp: "Vérifiez les colonnes détectées. Chaque dimension utilise son unité indiquée. Les montants sont regroupés par devise, sans conversion.",
      sheet: "Feuille de calcul",
      headerRow: "Ligne d’en-tête",
      confirmUnits: "Confirmer les unités",
      weightUnit: "Unité de poids",
      volumeUnit: "Unité de volume",
      dimensionUnit: "Unité de mesure",
      currency: "Devise",
      autoPending: "Automatique / à confirmer",
      apply: "Confirmer la correspondance et recalculer",
      ignore: "Ignorer cette colonne",
      resultTitle: "Analyse de la commande",
      productRows: "Lignes produit",
      uniqueProducts: "Produits distincts",
      quantity: "Quantité totale",
      cartons: "Nombre total de cartons",
      volume: "Volume total",
      weight: "Poids total",
      amount: "Valeur de la commande",
      missing: "Non indiqué",
      unitPending: "unité à confirmer",
      currencyPending: "devise à confirmer",
      warningsTitle: "Éléments à confirmer",
      tableScroll: "Faites défiler horizontalement pour voir les autres colonnes",
      detailsTitle: "Détail des produits",
      sourceRow: "Ligne",
      product: "Produit",
      sku: "SKU",
      exportPng: "Exporter l’image complète du résultat",
      noResult: "Analysez d’abord un fichier de commande.",
      exportPreparing: "Préparation du rapport PNG complet…",
      exportDone: "Le rapport PNG complet a été téléchargé.",
      exportError: "Le rapport PNG ne peut pas être créé dans ce navigateur.",
      confirmBeforeExport: "Confirmez la signification des colonnes détectées avant l’exportation.",
      incompleteBlocked: "Ce fichier dépasse la limite d’analyse sûre. Divisez-le avant l’exportation.",
      negativeBlocked: "Des quantités ou valeurs négatives ont été détectées. Corrigez-les avant l’exportation.",
      containerTitle: "Estimation du conteneur",
      lcl: "LCL / envoi d’essai", fortyHq: "40HQ",
      containerCount: "Environ {n} × 40HQ",
      provisional: "Estimation provisoire jusqu’à confirmation de l’unité de volume",
      reportTitle: "RAPPORT D’ANALYSE DE COMMANDE",
      generated: "Généré le",
      page: "Page {current} / {total}",
      file: "Fichier",
      warnings: {
        weight_unit_pending: "Le poids a été provisoirement interprété en kg. Confirmez l’unité ci-dessus.",
        volume_unit_pending: "Le volume a été provisoirement interprété en m³. Confirmez l’unité ci-dessus.",
        currency_pending: "Le fichier n’indique pas la devise. Confirmez-la ci-dessus.",
        dimension_unit_pending: "Les dimensions ont été provisoirement interprétées en cm. Confirmez leur unité.",
        weight_meaning_pending: "La colonne de poids générique est interprétée comme un poids unitaire. Confirmez la correspondance ou choisissez le poids total de la ligne.",
        volume_meaning_pending: "La colonne de volume générique est interprétée comme un volume unitaire. Confirmez la correspondance ou choisissez le volume total de la ligne.",
        rows_truncated: "Plus de 10 000 lignes ont été trouvées. L’exportation est bloquée jusqu’à la division du fichier.",
        columns_truncated: "Plus de 100 colonnes ont été trouvées. L’exportation est bloquée jusqu’à la simplification du fichier.",
        summary_rows_skipped: "Les lignes de récapitulatif ou de total ont été exclues pour éviter un double comptage.",
        negative_values_skipped: "{n} ligne(s) contenant des quantités ou valeurs négatives ont été exclues.",
        subtotal_mismatch: "Pour {n} ligne(s), le sous-total diffère du prix unitaire × quantité ; le sous-total fourni a été utilisé.",
        unit_weight_multiplied: "Le poids unitaire a été multiplié par la quantité.",
        unit_volume_multiplied: "Le volume unitaire a été multiplié par la quantité.",
        unit_price_multiplied: "En l’absence de sous-total de ligne, le prix unitaire a été multiplié par la quantité.",
        no_product_rows: "Aucune ligne produit n’a été trouvée avec la correspondance actuelle."
      },
      fields: {
        product: "Nom du produit", sku: "SKU / code article", qty: "Quantité", cartons: "Cartons",
        unitWeight: "Poids par unité", totalWeight: "Poids total de la ligne", unitVolume: "Volume par unité", totalVolume: "Volume total de la ligne",
        unitPrice: "Prix unitaire", amount: "Sous-total / montant de la ligne", length: "Longueur", width: "Largeur", height: "Hauteur",
        currency: "Colonne de devise", weightUnit: "Colonne d’unité de poids", volumeUnit: "Colonne d’unité de volume", dimensionUnit: "Colonne d’unité de mesure"
      }
    },
    pt: {
      toolLabel: "Jabbar · Ferramenta de volume",
      eyebrow: "PLANILHA DO PEDIDO",
      title: "Analisar um pedido Excel",
      intro: "Envie um pedido de cliente para calcular produtos, quantidade, peso, volume, valor e ocupação do contêiner.",
      privacy: "O arquivo é processado somente neste navegador. Ele não é enviado à Jabbar Sourcing nem a terceiros.",
      dropLead: "Solte um arquivo Excel aqui ou escolha um arquivo",
      dropHint: ".xlsx, .xls, .xlsm ou .csv · até 50 MB",
      selectedFile: "Arquivo selecionado",
      parsing: "Lendo o arquivo localmente…",
      loadingLib: "Carregando o leitor local de Excel…",
      ready: "Análise concluída. Revise as colunas detectadas antes de exportar.",
      fileTooLarge: "O arquivo é maior que 50 MB.",
      unsupported: "Escolha um arquivo Excel ou CSV.",
      parseError: "Não foi possível ler este arquivo. Verifique se ele não está protegido por senha nem danificado.",
      mappingTitle: "Revisar colunas e valores padrão",
      mappingHelp: "Verifique as colunas identificadas. Cada dimensão usa a unidade indicada e os valores são agrupados por moeda, sem conversão.",
      sheet: "Planilha",
      headerRow: "Linha do cabeçalho",
      confirmUnits: "Confirmar unidades",
      weightUnit: "Unidade de peso",
      volumeUnit: "Unidade de volume",
      dimensionUnit: "Unidade de medida",
      currency: "Moeda",
      autoPending: "Automático / aguardando confirmação",
      apply: "Confirmar o mapeamento e recalcular",
      ignore: "Ignorar esta coluna",
      resultTitle: "Análise do pedido",
      productRows: "Linhas de produto",
      uniqueProducts: "Produtos distintos",
      quantity: "Quantidade total",
      cartons: "Total de caixas",
      volume: "Volume total",
      weight: "Peso total",
      amount: "Valor do pedido",
      missing: "Não informado",
      unitPending: "unidade a confirmar",
      currencyPending: "moeda a confirmar",
      warningsTitle: "Confirme estas informações",
      tableScroll: "Role na horizontal para ver mais colunas",
      detailsTitle: "Detalhes dos produtos",
      sourceRow: "Linha",
      product: "Produto",
      sku: "SKU",
      exportPng: "Exportar imagem completa do resultado",
      noResult: "Analise primeiro um arquivo de pedido.",
      exportPreparing: "Preparando o relatório PNG completo…",
      exportDone: "O relatório PNG completo foi baixado.",
      exportError: "Não foi possível criar o relatório PNG neste navegador.",
      confirmBeforeExport: "Confirme o significado das colunas detectadas antes de exportar.",
      incompleteBlocked: "Este arquivo excede o limite de análise segura. Divida-o antes de exportar.",
      negativeBlocked: "Foram detectadas quantidades ou valores negativos. Corrija-as antes de exportar.",
      containerTitle: "Estimativa de contêiner",
      lcl: "LCL / envio de teste", fortyHq: "40HQ",
      containerCount: "Aprox. {n} × 40HQ",
      provisional: "Estimativa provisória até confirmar a unidade de volume",
      reportTitle: "RELATÓRIO DE ANÁLISE DO PEDIDO",
      generated: "Gerado em",
      page: "Página {current} / {total}",
      file: "Arquivo",
      warnings: {
        weight_unit_pending: "O peso foi considerado provisoriamente em kg. Confirme a unidade acima.",
        volume_unit_pending: "O volume foi considerado provisoriamente em m³. Confirme a unidade acima.",
        currency_pending: "O arquivo não identifica a moeda. Confirme-a acima.",
        dimension_unit_pending: "As dimensões foram consideradas provisoriamente em cm. Confirme a unidade.",
        weight_meaning_pending: "A coluna genérica de peso é tratada como peso por unidade. Confirme o mapeamento ou altere para o peso total da linha.",
        volume_meaning_pending: "A coluna genérica de volume é tratada como volume por unidade. Confirme o mapeamento ou altere para o volume total da linha.",
        rows_truncated: "Foram encontradas mais de 10.000 linhas. A exportação fica bloqueada até dividir o arquivo.",
        columns_truncated: "Foram encontradas mais de 100 colunas. A exportação fica bloqueada até simplificar o arquivo.",
        summary_rows_skipped: "Linhas de resumo ou total foram excluídas para evitar contagem duplicada.",
        negative_values_skipped: "Foram excluídas {n} linha(s) com quantidades ou valores negativos.",
        subtotal_mismatch: "Em {n} linha(s), o subtotal difere de preço unitário × quantidade; foi usado o subtotal informado.",
        unit_weight_multiplied: "O peso unitário foi multiplicado pela quantidade.",
        unit_volume_multiplied: "O volume unitário foi multiplicado pela quantidade.",
        unit_price_multiplied: "Quando não havia subtotal da linha, o preço unitário foi multiplicado pela quantidade.",
        no_product_rows: "Nenhuma linha de produto foi encontrada com o mapeamento atual."
      },
      fields: {
        product: "Nome do produto", sku: "SKU / código do item", qty: "Quantidade", cartons: "Caixas",
        unitWeight: "Peso por unidade", totalWeight: "Peso total da linha", unitVolume: "Volume por unidade", totalVolume: "Volume total da linha",
        unitPrice: "Preço unitário", amount: "Subtotal / valor da linha", length: "Comprimento", width: "Largura", height: "Altura",
        currency: "Coluna de moeda", weightUnit: "Coluna da unidade de peso", volumeUnit: "Coluna da unidade de volume", dimensionUnit: "Coluna da unidade de medida"
      }
    },
    ru: {
      toolLabel: "Jabbar · Расчёт объёма",
      eyebrow: "ТАБЛИЦА ЗАКАЗА",
      title: "Анализ заказа Excel",
      intro: "Загрузите заказ клиента, чтобы рассчитать товары, количество, вес, объем, стоимость и загрузку контейнера.",
      privacy: "Файл обрабатывается только в этом браузере. Он не загружается в Jabbar Sourcing и не передается третьим лицам.",
      dropLead: "Перетащите сюда файл Excel или выберите файл",
      dropHint: ".xlsx, .xls, .xlsm или .csv · до 50 MB",
      selectedFile: "Выбранный файл",
      parsing: "Файл обрабатывается локально…",
      loadingLib: "Загружается локальный модуль чтения Excel…",
      ready: "Анализ завершен. Перед экспортом проверьте распознанные столбцы.",
      fileTooLarge: "Размер файла превышает 50 MB.",
      unsupported: "Выберите файл Excel или CSV.",
      parseError: "Не удалось прочитать файл. Убедитесь, что он не защищен паролем и не поврежден.",
      mappingTitle: "Проверить столбцы и настройки по умолчанию",
      mappingHelp: "Проверьте распознанные столбцы. Для каждого размера используется указанная единица; суммы группируются по валюте без пересчёта.",
      sheet: "Лист",
      headerRow: "Строка заголовков",
      confirmUnits: "Подтвердить единицы",
      weightUnit: "Единица веса",
      volumeUnit: "Единица объема",
      dimensionUnit: "Единица размера",
      currency: "Валюта",
      autoPending: "Авто / ожидает подтверждения",
      apply: "Подтвердить сопоставление и пересчитать",
      ignore: "Игнорировать этот столбец",
      resultTitle: "Анализ заказа",
      productRows: "Строки товаров",
      uniqueProducts: "Уникальные товары",
      quantity: "Общее количество",
      cartons: "Всего коробок",
      volume: "Общий объем",
      weight: "Общий вес",
      amount: "Стоимость заказа",
      missing: "Не указано",
      unitPending: "единица не подтверждена",
      currencyPending: "валюта не подтверждена",
      warningsTitle: "Требуется подтверждение",
      tableScroll: "Прокрутите по горизонтали, чтобы увидеть другие столбцы",
      detailsTitle: "Детали товаров",
      sourceRow: "Строка",
      product: "Товар",
      sku: "SKU",
      exportPng: "Экспортировать полное изображение результата",
      noResult: "Сначала проанализируйте файл заказа.",
      exportPreparing: "Подготавливается полный отчет PNG…",
      exportDone: "Полный отчет PNG загружен.",
      exportError: "В этом браузере не удалось создать отчет PNG.",
      confirmBeforeExport: "Перед экспортом подтвердите назначение распознанных столбцов.",
      incompleteBlocked: "Файл превышает безопасный предел анализа. Разделите его перед экспортом.",
      negativeBlocked: "Обнаружены отрицательные количества или значения. Исправьте их перед экспортом.",
      containerTitle: "Расчет контейнера",
      lcl: "LCL / пробная отправка", fortyHq: "40HQ",
      containerCount: "Примерно {n} × 40HQ",
      provisional: "Предварительно до подтверждения единицы объема",
      reportTitle: "ОТЧЕТ ПО АНАЛИЗУ ЗАКАЗА",
      generated: "Создано",
      page: "Страница {current} / {total}",
      file: "Файл",
      warnings: {
        weight_unit_pending: "Вес предварительно рассчитан в kg. Подтвердите единицу выше.",
        volume_unit_pending: "Объем предварительно рассчитан в m³. Подтвердите единицу выше.",
        currency_pending: "В файле не указана валюта. Подтвердите ее выше.",
        dimension_unit_pending: "Размеры предварительно приняты в cm. Подтвердите их единицу.",
        weight_meaning_pending: "Общий столбец веса считается весом единицы. Подтвердите сопоставление или измените его на общий вес строки.",
        volume_meaning_pending: "Общий столбец объема считается объемом единицы. Подтвердите сопоставление или измените его на общий объем строки.",
        rows_truncated: "Обнаружено более 10 000 строк. Экспорт заблокирован, пока файл не будет разделен.",
        columns_truncated: "Обнаружено более 100 столбцов. Экспорт заблокирован, пока файл не будет упрощен.",
        summary_rows_skipped: "Строки итогов исключены, чтобы избежать двойного подсчета.",
        negative_values_skipped: "Исключено строк с отрицательным количеством или значением: {n}.",
        subtotal_mismatch: "В строках ({n}) итог отличается от цены единицы × количество; использован указанный в файле итог.",
        unit_weight_multiplied: "Вес единицы умножен на количество.",
        unit_volume_multiplied: "Объем единицы умножен на количество.",
        unit_price_multiplied: "Если итог по строке отсутствовал, цена единицы умножена на количество.",
        no_product_rows: "При текущем сопоставлении строки товаров не найдены."
      },
      fields: {
        product: "Название товара", sku: "SKU / код товара", qty: "Количество", cartons: "Коробки",
        unitWeight: "Вес единицы", totalWeight: "Общий вес строки", unitVolume: "Объем единицы", totalVolume: "Общий объем строки",
        unitPrice: "Цена за единицу", amount: "Итог / сумма строки", length: "Длина", width: "Ширина", height: "Высота",
        currency: "Столбец валюты", weightUnit: "Столбец единицы веса", volumeUnit: "Столбец единицы объема", dimensionUnit: "Столбец единицы размера"
      }
    },
    de: {
      toolLabel: "Jabbar · Volumenrechner",
      eyebrow: "BESTELLTABELLE",
      title: "Excel-Bestellung analysieren",
      intro: "Laden Sie eine Kundenbestellung hoch, um Produkte, Menge, Gewicht, Volumen, Wert und Containerauslastung zu berechnen.",
      privacy: "Die Datei wird ausschließlich in diesem Browser verarbeitet. Sie wird weder an Jabbar Sourcing noch an Dritte hochgeladen.",
      dropLead: "Excel-Datei hier ablegen oder Datei auswählen",
      dropHint: ".xlsx, .xls, .xlsm oder .csv · maximal 50 MB",
      selectedFile: "Ausgewählte Datei",
      parsing: "Datei wird lokal gelesen…",
      loadingLib: "Lokaler Excel-Reader wird geladen…",
      ready: "Analyse abgeschlossen. Prüfen Sie vor dem Senden die erkannten Spalten und Einheiten.",
      fileTooLarge: "Die Datei ist größer als 50 MB.",
      unsupported: "Wählen Sie eine Excel- oder CSV-Datei aus.",
      parseError: "Diese Datei konnte nicht gelesen werden. Prüfen Sie, ob sie passwortgeschützt oder beschädigt ist.",
      mappingTitle: "Spalten und Standardwerte prüfen",
      mappingHelp: "Prüfen Sie die erkannten Spalten. Jedes Maß verwendet seine angegebene Einheit; Beträge werden ohne Umrechnung nach Währung gruppiert.",
      sheet: "Arbeitsblatt",
      headerRow: "Kopfzeile",
      confirmUnits: "Einheiten bestätigen",
      weightUnit: "Gewichtseinheit",
      volumeUnit: "Volumeneinheit",
      dimensionUnit: "Maßeinheit",
      currency: "Währung",
      autoPending: "Automatisch / Bestätigung ausstehend",
      apply: "Zuordnung bestätigen und neu berechnen",
      ignore: "Diese Spalte ignorieren",
      resultTitle: "Bestellanalyse",
      productRows: "Produktzeilen",
      uniqueProducts: "Unterschiedliche Produkte",
      quantity: "Gesamtmenge",
      cartons: "Kartons gesamt",
      volume: "Gesamtvolumen",
      weight: "Gesamtgewicht",
      amount: "Bestellwert",
      missing: "Nicht angegeben",
      unitPending: "Einheit ausstehend",
      currencyPending: "Währung ausstehend",
      warningsTitle: "Bitte bestätigen",
      tableScroll: "Seitlich scrollen für weitere Spalten",
      detailsTitle: "Produktdetails",
      sourceRow: "Zeile",
      product: "Produkt",
      sku: "SKU",
      exportPng: "Vollständiges Ergebnisbild exportieren",
      noResult: "Analysieren Sie zuerst eine Bestelldatei.",
      exportPreparing: "Vollständiger PNG-Bericht wird erstellt…",
      exportDone: "Der vollständige PNG-Bericht wurde heruntergeladen.",
      exportError: "Der PNG-Bericht konnte in diesem Browser nicht erstellt werden.",
      confirmBeforeExport: "Bestätigen Sie vor dem Exportieren die Bedeutung der erkannten Spalten.",
      incompleteBlocked: "Diese Datei überschreitet das sichere Analyselimit. Teilen Sie sie vor dem Exportieren auf.",
      negativeBlocked: "Es wurden negative Mengen oder Werte erkannt. Korrigieren Sie diese vor dem Exportieren.",
      containerTitle: "Containerschätzung",
      lcl: "LCL / Testsendung", fortyHq: "40HQ",
      containerCount: "Etwa {n} × 40HQ",
      provisional: "Vorläufig bis zur Bestätigung der Volumeneinheit",
      reportTitle: "BERICHT ZUR BESTELLANALYSE",
      generated: "Erstellt",
      page: "Seite {current} / {total}",
      file: "Datei",
      warnings: {
        weight_unit_pending: "Das Gewicht wurde vorläufig als kg behandelt. Bestätigen Sie die Einheit oben.",
        volume_unit_pending: "Das Volumen wurde vorläufig als m³ behandelt. Bestätigen Sie die Einheit oben.",
        currency_pending: "Die Datei nennt keine Währung. Bestätigen Sie sie oben.",
        dimension_unit_pending: "Die Maße wurden vorläufig als cm behandelt. Bestätigen Sie ihre Einheit.",
        weight_meaning_pending: "Die allgemeine Gewichtsspalte wird als Stückgewicht behandelt. Bestätigen Sie die Zuordnung oder ändern Sie sie in das Gesamtgewicht der Zeile.",
        volume_meaning_pending: "Die allgemeine Volumenspalte wird als Stückvolumen behandelt. Bestätigen Sie die Zuordnung oder ändern Sie sie in das Gesamtvolumen der Zeile.",
        rows_truncated: "Es wurden mehr als 10.000 Zeilen gefunden. Der Export ist gesperrt, bis die Datei aufgeteilt wurde.",
        columns_truncated: "Es wurden mehr als 100 Spalten gefunden. Der Export ist gesperrt, bis die Datei vereinfacht wurde.",
        summary_rows_skipped: "Summen- und Gesamtzeilen wurden ausgeschlossen, um Doppelzählungen zu vermeiden.",
        negative_values_skipped: "{n} Zeile(n) mit negativen Mengen oder Werten wurden ausgeschlossen.",
        subtotal_mismatch: "Bei {n} Zeile(n) weicht die Zwischensumme von Stückpreis × Menge ab; die angegebene Zwischensumme wurde verwendet.",
        unit_weight_multiplied: "Das Stückgewicht wurde mit der Menge multipliziert.",
        unit_volume_multiplied: "Das Stückvolumen wurde mit der Menge multipliziert.",
        unit_price_multiplied: "Wenn keine Zeilensumme vorhanden war, wurde der Stückpreis mit der Menge multipliziert.",
        no_product_rows: "Mit der aktuellen Zuordnung wurden keine Produktzeilen gefunden."
      },
      fields: {
        product: "Produktname", sku: "SKU / Artikelcode", qty: "Menge", cartons: "Kartons",
        unitWeight: "Gewicht pro Einheit", totalWeight: "Gesamtgewicht der Zeile", unitVolume: "Volumen pro Einheit", totalVolume: "Gesamtvolumen der Zeile",
        unitPrice: "Stückpreis", amount: "Zeilensumme / Betrag", length: "Länge", width: "Breite", height: "Höhe",
        currency: "Währungsspalte", weightUnit: "Spalte der Gewichtseinheit", volumeUnit: "Spalte der Volumeneinheit", dimensionUnit: "Spalte der Maßeinheit"
      }
    },
    it: {
      toolLabel: "Jabbar · Calcolo volume",
      eyebrow: "FOGLIO ORDINE",
      title: "Analizza un ordine Excel",
      intro: "Carica un ordine cliente per calcolare prodotti, quantità, peso, volume, valore e utilizzo del container.",
      privacy: "Il file viene elaborato esclusivamente in questo browser. Non viene caricato su Jabbar Sourcing né inviato a terzi.",
      dropLead: "Trascina qui un file Excel o scegli un file",
      dropHint: ".xlsx, .xls, .xlsm o .csv · massimo 50 MB",
      selectedFile: "File selezionato",
      parsing: "Lettura locale del file…",
      loadingLib: "Caricamento del lettore Excel locale…",
      ready: "Analisi completata. Controlla le colonne rilevate prima di esportare.",
      fileTooLarge: "Il file supera i 50 MB.",
      unsupported: "Scegli un file Excel o CSV.",
      parseError: "Impossibile leggere questo file. Verifica che non sia protetto da password o danneggiato.",
      mappingTitle: "Controlla colonne e valori predefiniti",
      mappingHelp: "Verifica le colonne rilevate. Ogni dimensione usa l’unità indicata; gli importi sono raggruppati per valuta senza conversione.",
      sheet: "Foglio di lavoro",
      headerRow: "Riga di intestazione",
      confirmUnits: "Conferma le unità",
      weightUnit: "Unità di peso",
      volumeUnit: "Unità di volume",
      dimensionUnit: "Unità di misura",
      currency: "Valuta",
      autoPending: "Automatico / in attesa di conferma",
      apply: "Conferma la mappatura e ricalcola",
      ignore: "Ignora questa colonna",
      resultTitle: "Analisi dell’ordine",
      productRows: "Righe prodotto",
      uniqueProducts: "Prodotti distinti",
      quantity: "Quantità totale",
      cartons: "Cartoni totali",
      volume: "Volume totale",
      weight: "Peso totale",
      amount: "Valore dell’ordine",
      missing: "Non indicato",
      unitPending: "unità da confermare",
      currencyPending: "valuta da confermare",
      warningsTitle: "Dati da confermare",
      tableScroll: "Scorri in orizzontale per vedere le altre colonne",
      detailsTitle: "Dettaglio dei prodotti",
      sourceRow: "Riga",
      product: "Prodotto",
      sku: "SKU",
      exportPng: "Esporta l’immagine completa del risultato",
      noResult: "Analizza prima un file d’ordine.",
      exportPreparing: "Preparazione del report PNG completo…",
      exportDone: "Il report PNG completo è stato scaricato.",
      exportError: "Impossibile creare il report PNG in questo browser.",
      confirmBeforeExport: "Conferma il significato delle colonne rilevate prima di esportare.",
      incompleteBlocked: "Questo file supera il limite di analisi sicuro. Dividilo prima di esportare.",
      negativeBlocked: "Sono state rilevate quantità o valori negativi. Correggile prima di esportare.",
      containerTitle: "Stima del container",
      lcl: "LCL / spedizione di prova", fortyHq: "40HQ",
      containerCount: "Circa {n} × 40HQ",
      provisional: "Stima provvisoria fino alla conferma dell’unità di volume",
      reportTitle: "REPORT DI ANALISI DELL’ORDINE",
      generated: "Generato",
      page: "Pagina {current} / {total}",
      file: "File",
      warnings: {
        weight_unit_pending: "Il peso è stato considerato provvisoriamente in kg. Conferma l’unità qui sopra.",
        volume_unit_pending: "Il volume è stato considerato provvisoriamente in m³. Conferma l’unità qui sopra.",
        currency_pending: "Il file non indica la valuta. Confermala qui sopra.",
        dimension_unit_pending: "Le dimensioni sono state considerate provvisoriamente in cm. Conferma la loro unità.",
        weight_meaning_pending: "La colonna generica del peso viene interpretata come peso per unità. Conferma la mappatura o impostala come peso totale della riga.",
        volume_meaning_pending: "La colonna generica del volume viene interpretata come volume per unità. Conferma la mappatura o impostala come volume totale della riga.",
        rows_truncated: "Sono state trovate più di 10.000 righe. L’esportazione è bloccata finché il file non viene diviso.",
        columns_truncated: "Sono state trovate più di 100 colonne. L’esportazione è bloccata finché il file non viene semplificato.",
        summary_rows_skipped: "Le righe di riepilogo o totale sono state escluse per evitare doppi conteggi.",
        negative_values_skipped: "Sono state escluse {n} riga/righe con quantità o valori negativi.",
        subtotal_mismatch: "In {n} riga/righe il subtotale differisce da prezzo unitario × quantità; è stato usato il subtotale fornito.",
        unit_weight_multiplied: "Il peso unitario è stato moltiplicato per la quantità.",
        unit_volume_multiplied: "Il volume unitario è stato moltiplicato per la quantità.",
        unit_price_multiplied: "Quando mancava il subtotale di riga, il prezzo unitario è stato moltiplicato per la quantità.",
        no_product_rows: "Con la mappatura attuale non sono state trovate righe prodotto."
      },
      fields: {
        product: "Nome del prodotto", sku: "SKU / codice articolo", qty: "Quantità", cartons: "Cartoni",
        unitWeight: "Peso per unità", totalWeight: "Peso totale della riga", unitVolume: "Volume per unità", totalVolume: "Volume totale della riga",
        unitPrice: "Prezzo unitario", amount: "Subtotale / importo della riga", length: "Lunghezza", width: "Larghezza", height: "Altezza",
        currency: "Colonna della valuta", weightUnit: "Colonna dell’unità di peso", volumeUnit: "Colonna dell’unità di volume", dimensionUnit: "Colonna dell’unità di misura"
      }
    },
    tr: {
      toolLabel: "Jabbar · Hacim aracı",
      eyebrow: "SİPARİŞ TABLOSU",
      title: "Excel siparişini analiz et",
      intro: "Ürünleri, miktarı, ağırlığı, hacmi, tutarı ve konteyner kullanımını hesaplamak için müşteri siparişini yükleyin.",
      privacy: "Dosya yalnızca bu tarayıcıda işlenir. Jabbar Sourcing’e veya herhangi bir üçüncü tarafa yüklenmez.",
      dropLead: "Excel dosyasını buraya bırakın veya bir dosya seçin",
      dropHint: ".xlsx, .xls, .xlsm veya .csv · en fazla 50 MB",
      selectedFile: "Seçilen dosya",
      parsing: "Dosya yerel olarak okunuyor…",
      loadingLib: "Yerel Excel okuyucu yükleniyor…",
      ready: "Analiz tamamlandı. Dışa aktarmadan önce algılanan sütunları kontrol edin.",
      fileTooLarge: "Dosya 50 MB’den büyük.",
      unsupported: "Bir Excel veya CSV dosyası seçin.",
      parseError: "Bu dosya okunamadı. Parola korumalı veya bozuk olmadığını kontrol edin.",
      mappingTitle: "Sütunları ve varsayılanları kontrol et",
      mappingHelp: "Algılanan sütunları kontrol edin. Her boyut belirtilen birimle hesaplanır; tutarlar dönüştürülmeden para birimine göre gruplanır.",
      sheet: "Çalışma sayfası",
      headerRow: "Başlık satırı",
      confirmUnits: "Birimleri onayla",
      weightUnit: "Ağırlık birimi",
      volumeUnit: "Hacim birimi",
      dimensionUnit: "Ölçü birimi",
      currency: "Para birimi",
      autoPending: "Otomatik / onay bekliyor",
      apply: "Eşlemeyi onayla ve yeniden hesapla",
      ignore: "Bu sütunu yok say",
      resultTitle: "Sipariş analizi",
      productRows: "Ürün satırları",
      uniqueProducts: "Farklı ürünler",
      quantity: "Toplam miktar",
      cartons: "Toplam koli",
      volume: "Toplam hacim",
      weight: "Toplam ağırlık",
      amount: "Sipariş tutarı",
      missing: "Belirtilmemiş",
      unitPending: "birim onayı bekliyor",
      currencyPending: "para birimi onayı bekliyor",
      warningsTitle: "Lütfen onaylayın",
      tableScroll: "Diğer sütunlar için yana kaydırın",
      detailsTitle: "Ürün ayrıntıları",
      sourceRow: "Satır",
      product: "Ürün",
      sku: "SKU",
      exportPng: "Tam sonuç görselini dışa aktar",
      noResult: "Önce bir sipariş dosyasını analiz edin.",
      exportPreparing: "Tam PNG raporu hazırlanıyor…",
      exportDone: "Tam PNG raporu indirildi.",
      exportError: "PNG raporu bu tarayıcıda oluşturulamadı.",
      confirmBeforeExport: "Dışa aktarmadan önce algılanan sütunların anlamlarını onaylayın.",
      incompleteBlocked: "Bu dosya güvenli analiz sınırını aşıyor. Dışa aktarmadan önce dosyayı bölün.",
      negativeBlocked: "Negatif miktarlar veya değerler algılandı. Dışa aktarmadan önce bunları düzeltin.",
      containerTitle: "Konteyner tahmini",
      lcl: "LCL / deneme sevkiyatı", fortyHq: "40HQ",
      containerCount: "Yaklaşık {n} × 40HQ",
      provisional: "Hacim birimi onaylanana kadar geçici tahmin",
      reportTitle: "SİPARİŞ ANALİZ RAPORU",
      generated: "Oluşturulma",
      page: "Sayfa {current} / {total}",
      file: "Dosya",
      warnings: {
        weight_unit_pending: "Ağırlık geçici olarak kg kabul edildi. Yukarıdan birimi onaylayın.",
        volume_unit_pending: "Hacim geçici olarak m³ kabul edildi. Yukarıdan birimi onaylayın.",
        currency_pending: "Dosyada para birimi belirtilmemiş. Yukarıdan onaylayın.",
        dimension_unit_pending: "Ölçüler geçici olarak cm kabul edildi. Birimlerini onaylayın.",
        weight_meaning_pending: "Genel ağırlık sütunu birim ağırlık olarak kabul edilir. Eşlemeyi onaylayın veya satır toplam ağırlığı olarak değiştirin.",
        volume_meaning_pending: "Genel hacim sütunu birim hacim olarak kabul edilir. Eşlemeyi onaylayın veya satır toplam hacmi olarak değiştirin.",
        rows_truncated: "10.000’den fazla satır bulundu. Dosya bölünene kadar dışa aktarma engellenir.",
        columns_truncated: "100’den fazla sütun bulundu. Dosya sadeleştirilene kadar dışa aktarma engellenir.",
        summary_rows_skipped: "Çift sayımı önlemek için özet veya toplam satırları hariç tutuldu.",
        negative_values_skipped: "Negatif miktar veya değer içeren {n} satır hariç tutuldu.",
        subtotal_mismatch: "{n} satırda ara toplam, birim fiyat × miktardan farklıdır; dosyada verilen ara toplam kullanıldı.",
        unit_weight_multiplied: "Birim ağırlık miktarla çarpıldı.",
        unit_volume_multiplied: "Birim hacim miktarla çarpıldı.",
        unit_price_multiplied: "Satır ara toplamı olmadığında birim fiyat miktarla çarpıldı.",
        no_product_rows: "Geçerli eşlemeyle hiçbir ürün satırı bulunamadı."
      },
      fields: {
        product: "Ürün adı", sku: "SKU / ürün kodu", qty: "Miktar", cartons: "Koliler",
        unitWeight: "Birim başına ağırlık", totalWeight: "Satır toplam ağırlığı", unitVolume: "Birim başına hacim", totalVolume: "Satır toplam hacmi",
        unitPrice: "Birim fiyat", amount: "Satır ara toplamı / tutarı", length: "Uzunluk", width: "Genişlik", height: "Yükseklik",
        currency: "Para birimi sütunu", weightUnit: "Ağırlık birimi sütunu", volumeUnit: "Hacim birimi sütunu", dimensionUnit: "Ölçü birimi sütunu"
      }
    }
  };

  var BATCH_COPY = {
    en: { dropLead: "Drop up to 10 Excel files here or choose files", dropHint: ".xlsx, .xls, .xlsm or .csv · up to 10 files · 50 MB each", selectedFiles: "Selected files", tooManyFiles: "Choose no more than 10 files at once.", parsingBatch: "Reading file {current} of {total} locally…", fileCollection: "File collection", fileReady: "Ready", combinedReady: "{total} files analyzed and combined. Select a file below to review its details.", combinedReport: "COMBINED ORDER ANALYSIS", combinedFile: "{total} files", exportPreparing: "Preparing one lossless 4K PNG overview…", exportDone: "The lossless 4K PNG overview has been downloaded." },
    zh: { dropLead: "拖入最多 10 个 Excel 表格，或点击选择文件", dropHint: ".xlsx、.xls、.xlsm 或 .csv · 最多 10 个文件 · 每个最大 50 MB", selectedFiles: "已选择文件", tooManyFiles: "一次最多只能选择 10 个文件。", parsingBatch: "正在本地读取第 {current} / {total} 个文件…", fileCollection: "多文件集合", fileReady: "已完成", combinedReady: "已完成并合并统计 {total} 个文件，可点击下方文件查看各自明细。", combinedReport: "订单合并统计总览", combinedFile: "共 {total} 个文件", exportPreparing: "正在生成单张 4K 无损 PNG 总览…", exportDone: "4K 无损 PNG 总览已下载。" },
    es: { dropLead: "Suelta hasta 10 archivos Excel o selecciónalos", dropHint: ".xlsx, .xls, .xlsm o .csv · hasta 10 archivos · 50 MB cada uno", selectedFiles: "Archivos seleccionados", tooManyFiles: "Selecciona como máximo 10 archivos.", parsingBatch: "Leyendo localmente el archivo {current} de {total}…", fileCollection: "Colección de archivos", fileReady: "Listo", combinedReady: "Se analizaron y combinaron {total} archivos. Selecciona uno para revisar sus detalles.", combinedReport: "RESUMEN COMBINADO DEL PEDIDO", combinedFile: "{total} archivos", exportPreparing: "Preparando una imagen PNG 4K sin pérdida…", exportDone: "Se descargó la imagen PNG 4K sin pérdida." },
    ar: { dropLead: "أسقط ما يصل إلى 10 ملفات Excel أو اختر الملفات", dropHint: ".xlsx أو .xls أو .xlsm أو .csv · حتى 10 ملفات · 50 MB لكل ملف", selectedFiles: "الملفات المحددة", tooManyFiles: "اختر 10 ملفات كحد أقصى.", parsingBatch: "جارٍ قراءة الملف {current} من {total} محليًا…", fileCollection: "مجموعة الملفات", fileReady: "جاهز", combinedReady: "تم تحليل ودمج {total} ملفات. اختر ملفًا لمراجعة تفاصيله.", combinedReport: "ملخص تحليل الطلبات المدمج", combinedFile: "{total} ملفات", exportPreparing: "جارٍ إعداد صورة PNG واحدة بدقة 4K دون فقد…", exportDone: "تم تنزيل صورة PNG بدقة 4K دون فقد." },
    fr: { dropLead: "Déposez jusqu’à 10 fichiers Excel ou sélectionnez-les", dropHint: ".xlsx, .xls, .xlsm ou .csv · 10 fichiers max. · 50 MB chacun", selectedFiles: "Fichiers sélectionnés", tooManyFiles: "Sélectionnez au maximum 10 fichiers.", parsingBatch: "Lecture locale du fichier {current} sur {total}…", fileCollection: "Collection de fichiers", fileReady: "Prêt", combinedReady: "{total} fichiers ont été analysés et regroupés. Sélectionnez un fichier pour voir ses détails.", combinedReport: "SYNTHÈSE COMBINÉE DES COMMANDES", combinedFile: "{total} fichiers", exportPreparing: "Préparation d’une image PNG 4K unique sans perte…", exportDone: "L’image PNG 4K sans perte a été téléchargée." },
    pt: { dropLead: "Solte até 10 arquivos Excel ou selecione-os", dropHint: ".xlsx, .xls, .xlsm ou .csv · até 10 arquivos · 50 MB cada", selectedFiles: "Arquivos selecionados", tooManyFiles: "Selecione no máximo 10 arquivos.", parsingBatch: "Lendo localmente o arquivo {current} de {total}…", fileCollection: "Coleção de arquivos", fileReady: "Pronto", combinedReady: "{total} arquivos foram analisados e combinados. Selecione um arquivo para ver os detalhes.", combinedReport: "RESUMO COMBINADO DOS PEDIDOS", combinedFile: "{total} arquivos", exportPreparing: "Preparando uma única imagem PNG 4K sem perdas…", exportDone: "A imagem PNG 4K sem perdas foi baixada." },
    ru: { dropLead: "Перетащите до 10 файлов Excel или выберите их", dropHint: ".xlsx, .xls, .xlsm или .csv · до 10 файлов · 50 MB каждый", selectedFiles: "Выбранные файлы", tooManyFiles: "Выберите не более 10 файлов.", parsingBatch: "Локальная обработка файла {current} из {total}…", fileCollection: "Набор файлов", fileReady: "Готово", combinedReady: "Проанализировано и объединено файлов: {total}. Выберите файл для просмотра деталей.", combinedReport: "СВОДНЫЙ АНАЛИЗ ЗАКАЗОВ", combinedFile: "Файлов: {total}", exportPreparing: "Подготовка одной PNG 4K без потерь…", exportDone: "PNG 4K без потерь загружен." },
    de: { dropLead: "Bis zu 10 Excel-Dateien ablegen oder auswählen", dropHint: ".xlsx, .xls, .xlsm oder .csv · bis zu 10 Dateien · je 50 MB", selectedFiles: "Ausgewählte Dateien", tooManyFiles: "Wählen Sie höchstens 10 Dateien aus.", parsingBatch: "Datei {current} von {total} wird lokal gelesen…", fileCollection: "Dateisammlung", fileReady: "Fertig", combinedReady: "{total} Dateien wurden analysiert und zusammengeführt. Wählen Sie eine Datei für Details.", combinedReport: "KOMBINIERTE BESTELLÜBERSICHT", combinedFile: "{total} Dateien", exportPreparing: "Eine verlustfreie 4K-PNG-Übersicht wird erstellt…", exportDone: "Die verlustfreie 4K-PNG-Übersicht wurde heruntergeladen." },
    it: { dropLead: "Trascina fino a 10 file Excel o selezionali", dropHint: ".xlsx, .xls, .xlsm o .csv · fino a 10 file · 50 MB ciascuno", selectedFiles: "File selezionati", tooManyFiles: "Seleziona al massimo 10 file.", parsingBatch: "Lettura locale del file {current} di {total}…", fileCollection: "Raccolta file", fileReady: "Pronto", combinedReady: "Sono stati analizzati e uniti {total} file. Seleziona un file per vederne i dettagli.", combinedReport: "RIEPILOGO ORDINI COMBINATO", combinedFile: "{total} file", exportPreparing: "Preparazione di un’unica immagine PNG 4K senza perdita…", exportDone: "L’immagine PNG 4K senza perdita è stata scaricata." },
    tr: { dropLead: "En fazla 10 Excel dosyasını bırakın veya seçin", dropHint: ".xlsx, .xls, .xlsm veya .csv · en fazla 10 dosya · her biri 50 MB", selectedFiles: "Seçilen dosyalar", tooManyFiles: "En fazla 10 dosya seçin.", parsingBatch: "{total} dosyadan {current}. dosya yerel olarak okunuyor…", fileCollection: "Dosya koleksiyonu", fileReady: "Hazır", combinedReady: "{total} dosya analiz edilip birleştirildi. Ayrıntıları görmek için bir dosya seçin.", combinedReport: "BİRLEŞİK SİPARİŞ ÖZETİ", combinedFile: "{total} dosya", exportPreparing: "Tek bir kayıpsız 4K PNG hazırlanıyor…", exportDone: "Kayıpsız 4K PNG indirildi." }
  };
  var CLEAR_FILES_COPY = {
    "en": ["Remove selected files", "Remove {file}"],
    "zh": ["删除已选文件", "删除 {file}"],
    "es": ["Quitar archivos seleccionados", "Quitar {file}"],
    "ar": ["إزالة الملفات المحددة", "إزالة {file}"],
    "fr": ["Supprimer les fichiers sélectionnés", "Supprimer {file}"],
    "pt": ["Remover arquivos selecionados", "Remover {file}"],
    "ru": ["Удалить выбранные файлы", "Удалить {file}"],
    "de": ["Ausgewählte Dateien entfernen", "{file} entfernen"],
    "it": ["Rimuovi i file selezionati", "Rimuovi {file}"],
    "tr": ["Seçili dosyaları kaldır", "{file} dosyasını kaldır"]
  };
  Object.keys(BATCH_COPY).forEach(function (code) {
    Object.assign(LOCALES[code], BATCH_COPY[code], {
      clearFiles: CLEAR_FILES_COPY[code][0],
      removeFile: CLEAR_FILES_COPY[code][1]
    });
  });

  var ANALYZER_COPY = {
    en: {
      exportPng: "Export 4K PNG overview", exportPreparing: "Preparing one lossless 4K PNG overview…", exportDone: "The lossless 4K PNG overview has been downloaded.",
      readerUnavailable: "The local Excel reader could not load. Check your connection and try again.", workerTimeout: "Analysis timed out. Split this workbook or try again; it was not moved to the slower browser fallback.",
      fallbackTooLarge: "The Excel Worker is unavailable, and this file is larger than the safe {mb} MB browser fallback limit. Split the file or try again after the reader loads.",
      partialReady: "{success} of {total} files were analyzed. {failed} failed; review the file list below.", batchNoneReady: "No files could be analyzed. Review each failed file below.", fileFailed: "Could not analyze: {reason}"
    },
    zh: {
      exportPng: "导出 4K PNG 总览图", exportPreparing: "正在生成单张 4K 无损 PNG 总览图…", exportDone: "4K 无损 PNG 总览图已下载。",
      readerUnavailable: "本地 Excel 解析组件加载失败，请检查网络后重试。", workerTimeout: "分析超时。请拆分表格或重试；本次没有转到较慢的浏览器主线程处理。",
      fallbackTooLarge: "Excel Worker 当前不可用，且文件超过浏览器安全回退上限 {mb} MB。请拆分文件，或等待解析组件恢复后重试。",
      partialReady: "已完成 {success} / {total} 个文件，另有 {failed} 个失败；请在下方文件列表中检查。", batchNoneReady: "没有文件分析成功，请在下方逐个检查失败原因。", fileFailed: "分析失败：{reason}"
    },
    es: {
      exportPng: "Exportar resumen PNG 4K", exportPreparing: "Preparando un resumen PNG 4K sin pérdida…", exportDone: "Se descargó el resumen PNG 4K sin pérdida.",
      readerUnavailable: "No se pudo cargar el lector local de Excel. Comprueba la conexión e inténtalo de nuevo.", workerTimeout: "El análisis agotó el tiempo. Divide el archivo o vuelve a intentarlo; no se trasladó al modo lento del navegador.",
      fallbackTooLarge: "El Worker de Excel no está disponible y el archivo supera el límite seguro de {mb} MB del navegador. Divide el archivo o vuelve a intentarlo cuando cargue el lector.",
      partialReady: "Se analizaron {success} de {total} archivos. Fallaron {failed}; revisa la lista inferior.", batchNoneReady: "No se pudo analizar ningún archivo. Revisa cada error en la lista inferior.", fileFailed: "No se pudo analizar: {reason}"
    },
    ar: {
      exportPng: "تصدير ملخص PNG بدقة 4K", exportPreparing: "جارٍ إعداد ملخص PNG واحد بدقة 4K دون فقد…", exportDone: "تم تنزيل ملخص PNG بدقة 4K دون فقد.",
      readerUnavailable: "تعذر تحميل قارئ Excel المحلي. تحقق من الاتصال ثم حاول مرة أخرى.", workerTimeout: "انتهت مهلة التحليل. قسّم الملف أو حاول مجددًا؛ لم يُنقل إلى المعالجة الأبطأ في المتصفح.",
      fallbackTooLarge: "عامل Excel غير متاح، والملف أكبر من حد المعالجة الآمنة في المتصفح وهو {mb} MB. قسّم الملف أو أعد المحاولة بعد تحميل القارئ.",
      partialReady: "تم تحليل {success} من أصل {total} ملفات. فشل {failed}؛ راجع قائمة الملفات أدناه.", batchNoneReady: "تعذر تحليل أي ملف. راجع سبب فشل كل ملف أدناه.", fileFailed: "تعذر التحليل: {reason}"
    },
    fr: {
      exportPng: "Exporter l’aperçu PNG 4K", exportPreparing: "Préparation d’un aperçu PNG 4K unique sans perte…", exportDone: "L’aperçu PNG 4K sans perte a été téléchargé.",
      readerUnavailable: "Le lecteur Excel local n’a pas pu être chargé. Vérifiez la connexion et réessayez.", workerTimeout: "L’analyse a expiré. Divisez le fichier ou réessayez ; il n’a pas été transféré vers le mode navigateur plus lent.",
      fallbackTooLarge: "Le Worker Excel est indisponible et ce fichier dépasse la limite sûre de {mb} MB du navigateur. Divisez-le ou réessayez lorsque le lecteur sera chargé.",
      partialReady: "{success} fichier(s) sur {total} ont été analysés. {failed} ont échoué ; consultez la liste ci-dessous.", batchNoneReady: "Aucun fichier n’a pu être analysé. Consultez chaque erreur ci-dessous.", fileFailed: "Analyse impossible : {reason}"
    },
    pt: {
      exportPng: "Exportar visão geral PNG 4K", exportPreparing: "Preparando uma visão geral PNG 4K sem perdas…", exportDone: "A visão geral PNG 4K sem perdas foi baixada.",
      readerUnavailable: "Não foi possível carregar o leitor local de Excel. Verifique a conexão e tente novamente.", workerTimeout: "A análise excedeu o tempo limite. Divida o arquivo ou tente novamente; ele não foi transferido para o modo lento do navegador.",
      fallbackTooLarge: "O Worker do Excel está indisponível e o arquivo excede o limite seguro de {mb} MB do navegador. Divida-o ou tente novamente quando o leitor carregar.",
      partialReady: "{success} de {total} arquivos foram analisados. {failed} falharam; confira a lista abaixo.", batchNoneReady: "Nenhum arquivo pôde ser analisado. Confira cada falha abaixo.", fileFailed: "Não foi possível analisar: {reason}"
    },
    ru: {
      exportPng: "Экспорт обзора PNG 4K", exportPreparing: "Подготавливается единый обзор PNG 4K без потерь…", exportDone: "Обзор PNG 4K без потерь загружен.",
      readerUnavailable: "Не удалось загрузить локальный модуль Excel. Проверьте подключение и повторите попытку.", workerTimeout: "Время анализа истекло. Разделите файл или повторите попытку; медленный режим браузера не использовался.",
      fallbackTooLarge: "Excel Worker недоступен, а файл превышает безопасный предел браузера {mb} МБ. Разделите файл или повторите попытку после загрузки модуля.",
      partialReady: "Обработано файлов: {success} из {total}. Ошибок: {failed}; проверьте список ниже.", batchNoneReady: "Не удалось обработать ни одного файла. Проверьте ошибки ниже.", fileFailed: "Ошибка анализа: {reason}"
    },
    de: {
      exportPng: "4K-PNG-Übersicht exportieren", exportPreparing: "Eine verlustfreie 4K-PNG-Übersicht wird erstellt…", exportDone: "Die verlustfreie 4K-PNG-Übersicht wurde heruntergeladen.",
      readerUnavailable: "Der lokale Excel-Reader konnte nicht geladen werden. Prüfen Sie die Verbindung und versuchen Sie es erneut.", workerTimeout: "Die Analyse hat das Zeitlimit überschritten. Teilen Sie die Datei oder versuchen Sie es erneut; der langsamere Browsermodus wurde nicht verwendet.",
      fallbackTooLarge: "Der Excel Worker ist nicht verfügbar und die Datei überschreitet das sichere Browserlimit von {mb} MB. Teilen Sie die Datei oder versuchen Sie es nach dem Laden des Readers erneut.",
      partialReady: "{success} von {total} Dateien wurden analysiert. {failed} sind fehlgeschlagen; prüfen Sie die Liste unten.", batchNoneReady: "Keine Datei konnte analysiert werden. Prüfen Sie die Fehler unten.", fileFailed: "Analyse fehlgeschlagen: {reason}"
    },
    it: {
      exportPng: "Esporta panoramica PNG 4K", exportPreparing: "Preparazione di una panoramica PNG 4K senza perdita…", exportDone: "La panoramica PNG 4K senza perdita è stata scaricata.",
      readerUnavailable: "Impossibile caricare il lettore Excel locale. Controlla la connessione e riprova.", workerTimeout: "L’analisi è scaduta. Dividi il file o riprova; non è stato trasferito alla modalità lenta del browser.",
      fallbackTooLarge: "Il Worker Excel non è disponibile e il file supera il limite sicuro del browser di {mb} MB. Dividi il file o riprova quando il lettore sarà caricato.",
      partialReady: "Analizzati {success} file su {total}. {failed} non riusciti; controlla l’elenco in basso.", batchNoneReady: "Non è stato possibile analizzare alcun file. Controlla ogni errore in basso.", fileFailed: "Analisi non riuscita: {reason}"
    },
    tr: {
      exportPng: "4K PNG genel görünümünü dışa aktar", exportPreparing: "Tek bir kayıpsız 4K PNG genel görünümü hazırlanıyor…", exportDone: "Kayıpsız 4K PNG genel görünümü indirildi.",
      readerUnavailable: "Yerel Excel okuyucusu yüklenemedi. Bağlantıyı kontrol edip tekrar deneyin.", workerTimeout: "Analiz zaman aşımına uğradı. Dosyayı bölün veya yeniden deneyin; daha yavaş tarayıcı moduna aktarılmadı.",
      fallbackTooLarge: "Excel Worker kullanılamıyor ve dosya güvenli {mb} MB tarayıcı sınırını aşıyor. Dosyayı bölün veya okuyucu yüklendiğinde yeniden deneyin.",
      partialReady: "{total} dosyadan {success} tanesi analiz edildi. {failed} dosya başarısız; aşağıdaki listeyi kontrol edin.", batchNoneReady: "Hiçbir dosya analiz edilemedi. Aşağıdaki hata nedenlerini kontrol edin.", fileFailed: "Analiz edilemedi: {reason}"
    }
  };
  Object.keys(ANALYZER_COPY).forEach(function (code) { Object.assign(LOCALES[code], ANALYZER_COPY[code]); });

  var ANALYZER_WARNING_COPY = {
    en: { numeric_format_pending: "Some text numbers have an ambiguous decimal or thousands separator. Confirm their values before exporting.", summary_rows_pending: "Some unlabeled subtotal rows could not be reconciled safely. Confirm the mapping or simplify the workbook before exporting.", amount_value_pending: "{n} price or amount value(s) include a currency but no readable number. Correct them before exporting." },
    zh: { numeric_format_pending: "部分文本数字的小数点或千位分隔符存在歧义，请确认数值后再导出。", summary_rows_pending: "部分未标注的小计行无法安全核对，请确认列映射或精简表格后再导出。", amount_value_pending: "{n} 个单价或金额单元格包含币种但没有可识别的数字，请修正后再导出。" },
    es: { numeric_format_pending: "Algunos números de texto tienen separadores decimales o de miles ambiguos. Confirma los valores antes de exportar.", summary_rows_pending: "No se pudieron conciliar con seguridad algunas filas de subtotal sin etiqueta. Confirma la asignación o simplifica el archivo antes de exportar.", amount_value_pending: "{n} valor(es) de precio o importe incluyen una moneda, pero no un número legible. Corrígelos antes de exportar." },
    ar: { numeric_format_pending: "تحتوي بعض الأرقام النصية على فاصل عشري أو فاصل آلاف ملتبس. تحقق من القيم قبل التصدير.", summary_rows_pending: "تعذر التحقق بأمان من بعض صفوف الإجمالي الفرعي غير المسماة. أكد تعيين الأعمدة أو بسّط الملف قبل التصدير.", amount_value_pending: "تتضمن {n} من قيم السعر أو المبلغ عملة دون رقم قابل للقراءة. صححها قبل التصدير." },
    fr: { numeric_format_pending: "Certains nombres textuels ont un séparateur décimal ou de milliers ambigu. Confirmez les valeurs avant l’exportation.", summary_rows_pending: "Certaines lignes de sous-total non libellées n’ont pas pu être rapprochées de façon sûre. Confirmez le mappage ou simplifiez le fichier avant l’exportation.", amount_value_pending: "{n} valeur(s) de prix ou de montant indiquent une devise sans nombre lisible. Corrigez-les avant l’exportation." },
    pt: { numeric_format_pending: "Alguns números em texto têm separador decimal ou de milhar ambíguo. Confirme os valores antes de exportar.", summary_rows_pending: "Algumas linhas de subtotal sem rótulo não puderam ser conciliadas com segurança. Confirme o mapeamento ou simplifique o arquivo antes de exportar.", amount_value_pending: "{n} valor(es) de preço ou total incluem uma moeda, mas não um número legível. Corrija-os antes de exportar." },
    ru: { numeric_format_pending: "В некоторых текстовых числах неоднозначен десятичный разделитель или разделитель тысяч. Проверьте значения перед экспортом.", summary_rows_pending: "Некоторые неподписанные строки промежуточных итогов нельзя безопасно сверить. Подтвердите сопоставление или упростите файл перед экспортом.", amount_value_pending: "В {n} значениях цены или суммы указана валюта, но нет распознаваемого числа. Исправьте их перед экспортом." },
    de: { numeric_format_pending: "Bei einigen Textzahlen ist das Dezimal- oder Tausendertrennzeichen mehrdeutig. Prüfen Sie die Werte vor dem Export.", summary_rows_pending: "Einige unbeschriftete Zwischensummenzeilen konnten nicht sicher abgeglichen werden. Bestätigen Sie die Zuordnung oder vereinfachen Sie die Datei vor dem Export.", amount_value_pending: "{n} Preis- oder Betragswert(e) enthalten eine Währung, aber keine lesbare Zahl. Korrigieren Sie sie vor dem Export." },
    it: { numeric_format_pending: "Alcuni numeri testuali hanno un separatore decimale o delle migliaia ambiguo. Conferma i valori prima di esportare.", summary_rows_pending: "Non è stato possibile riconciliare in modo sicuro alcune righe di subtotale senza etichetta. Conferma la mappatura o semplifica il file prima di esportare.", amount_value_pending: "{n} valore/i di prezzo o importo includono una valuta ma non un numero leggibile. Correggili prima di esportare." },
    tr: { numeric_format_pending: "Bazı metin sayılarında ondalık veya binlik ayırıcı belirsiz. Dışa aktarmadan önce değerleri doğrulayın.", summary_rows_pending: "Bazı etiketsiz ara toplam satırları güvenli biçimde uzlaştırılamadı. Dışa aktarmadan önce eşlemeyi onaylayın veya dosyayı sadeleştirin.", amount_value_pending: "{n} fiyat veya tutar değerinde para birimi var ancak okunabilir sayı yok. Dışa aktarmadan önce düzeltin." }
  };
  Object.keys(ANALYZER_WARNING_COPY).forEach(function (code) { Object.assign(LOCALES[code].warnings, ANALYZER_WARNING_COPY[code]); });

  var sourceWarnings = {
    zh: ["数量无法读取，合计不完整。请修正表格后重新导入：", "币种无法识别，不合并金额。请核对表格中的货币代码：", "尺寸单位不明确。请分别标明长、宽、高的单位，再重新导入："],
    en: ["Unreadable quantity; no order total is available. Correct the workbook and import again:", "Unrecognized currency; amounts are not combined. Check the currency code in the workbook:", "Dimension units are unclear. Label each length, width and height column and import again:"],
    es: ["No se puede leer la cantidad ni calcular el total. Corrige el archivo y vuelve a importarlo:", "Moneda no reconocida; no se combinan los importes. Revisa el código de moneda:", "Las unidades no están claras. Indica la unidad de largo, ancho y alto y vuelve a importar:"],
    ar: ["تعذرت قراءة الكمية ولا يتوفر إجمالي الطلب. صحح الملف ثم استورده مجددًا:", "العملة غير معروفة؛ لم تُجمع المبالغ. تحقق من رمز العملة في الملف:", "وحدات الأبعاد غير واضحة. حدد وحدة كل من الطول والعرض والارتفاع ثم أعد الاستيراد:"],
    fr: ["Quantité illisible : le total est indisponible. Corrigez le fichier et importez-le à nouveau :", "Devise inconnue : les montants ne sont pas additionnés. Vérifiez le code de la devise :", "Unités de dimensions ambiguës. Indiquez l’unité de chaque colonne (longueur, largeur, hauteur) et réimportez le fichier :"],
    pt: ["Não foi possível ler a quantidade nem calcular o total. Corrija o arquivo e importe novamente:", "Moeda não reconhecida; os valores não são somados. Confira o código da moeda:", "Unidades de dimensão indefinidas. Indique a unidade de comprimento, largura e altura e importe novamente:"],
    ru: ["Количество не распознано; общий итог не рассчитан. Исправьте файл и загрузите его снова:", "Валюта не распознана; суммы не складываются. Проверьте код валюты в файле:", "Единицы размеров неясны. Укажите единицы длины, ширины и высоты и загрузите файл снова:"],
    de: ["Menge unlesbar; die Gesamtmenge ist nicht verfügbar. Datei korrigieren und erneut importieren:", "Währung nicht erkannt; die Beträge werden nicht addiert. Währungscode prüfen:", "Maßeinheiten unklar. Einheit für Länge, Breite und Höhe angeben und erneut importieren:"],
    it: ["Quantità illeggibile: totale non disponibile. Correggi il file e importalo di nuovo:", "Valuta sconosciuta: gli importi non vengono sommati. Controlla il codice valuta:", "Unità di misura non chiare. Specifica le unità di lunghezza, larghezza e altezza e importa di nuovo:"],
    tr: ["Miktar okunamadı; toplam hesaplanmadı. Dosyayı düzeltip yeniden içe aktarın:", "Para birimi tanınmadı; tutarlar toplanmadı. Dosyadaki para birimi kodunu kontrol edin:", "Boyut birimleri belirsiz. Uzunluk, genişlik ve yükseklik birimlerini belirtip yeniden içe aktarın:"]
  };
  Object.keys(sourceWarnings).forEach(function (lang) {
    ["source_quantity_pending","source_currency_pending","source_dimension_pending"].forEach(function (code, i) {
      LOCALES[lang].warnings[code] = sourceWarnings[lang][i];
    });
  });

  var packingCopy = {
    zh: ["每箱件数", "每箱单价", "请核对箱数、每箱件数、总数量和计价方式：", "请核对重量和体积，每格填写一个数值并标明单位："],
    en: ["Pieces per carton", "Price per carton", "Check the carton count, pieces per carton, total quantity and pricing basis:", "Check weight and volume. Use one value per cell and specify the unit:"],
    es: ["Unidades por caja", "Precio por caja", "Revisa las cajas, las unidades por caja, el total y la base del precio:", "Revisa el peso y el volumen. Indica un solo valor por celda y su unidad:"],
    ar: ["عدد القطع في الكرتون", "سعر الكرتون", "تحقق من عدد الكراتين والقطع في كل كرتون والكمية الإجمالية وأساس التسعير:", "تحقق من الوزن والحجم. أدخل قيمة واحدة لكل خلية وحدد الوحدة:"],
    fr: ["Pièces par carton", "Prix par carton", "Vérifiez le nombre de cartons, les pièces par carton, le total et la base du prix :", "Vérifiez le poids et le volume. Indiquez une valeur par cellule et son unité :"],
    pt: ["Unidades por caixa", "Preço por caixa", "Confira as caixas, as unidades por caixa, a quantidade total e a base do preço:", "Confira o peso e o volume. Use um valor por célula e indique a unidade:"],
    ru: ["Штук в коробке", "Цена за коробку", "Проверьте число коробок, штук в коробке, общее количество и единицу цены:", "Проверьте вес и объём. Укажите одно значение в ячейке и единицу измерения:"],
    de: ["Stück pro Karton", "Preis pro Karton", "Bitte Kartonanzahl, Stück pro Karton, Gesamtmenge und Preisbasis prüfen:", "Gewicht und Volumen prüfen. Pro Zelle nur einen Wert mit Einheit angeben:"],
    it: ["Pezzi per cartone", "Prezzo per cartone", "Verifica cartoni, pezzi per cartone, quantità totale e base del prezzo:", "Controlla peso e volume. Indica un solo valore per cella e specifica l’unità:"],
    tr: ["Koli içi adet", "Koli fiyatı", "Koli sayısını, koli içi adedi, toplam miktarı ve fiyat birimini kontrol edin:", "Ağırlığı ve hacmi kontrol edin. Her hücreye tek bir değer girin ve birimi belirtin:"]
  };
  var cartonCopy = {
    zh: ["每箱重量","每箱体积","价格含区间或多个数值，请改为一个明确金额：","小计与单价计算不符。请核对折扣或在上方将不采用的价格列设为“忽略”："],
    en: ["Weight per carton","Volume per carton","Enter a single price instead of a range or several amounts:","Line total and price disagree. Check discounts or set the unused price column to Ignore:"],
    es: ["Peso por caja","Volumen por caja","Indica un solo precio, no un intervalo ni varios importes:","El importe no coincide. Revisa los descuentos o elige Ignorar en la columna que no corresponda:"],
    ar: ["وزن الكرتون","حجم الكرتون","أدخل سعرًا واحدًا بدل نطاق أو عدة مبالغ:","الإجمالي لا يطابق السعر. راجع الخصومات أو اختر تجاهل لعمود السعر غير المستخدم:"],
    fr: ["Poids par carton","Volume par carton","Indiquez un seul prix, pas une fourchette ni plusieurs montants :","Le montant ne correspond pas au prix. Vérifiez les remises ou ignorez la colonne de prix inutilisée :"],
    pt: ["Peso por caixa","Volume por caixa","Informe um preço, sem intervalos ou valores múltiplos:","O subtotal não confere. Revise os descontos ou ignore a coluna de preço que não deve ser usada:"],
    ru: ["Вес коробки","Объём коробки","Укажите одну цену вместо диапазона или нескольких сумм:","Сумма не совпадает с расчётом. Проверьте скидки или исключите ненужный столбец цены:"],
    de: ["Gewicht pro Karton","Volumen pro Karton","Statt einer Spanne oder mehrerer Beträge einen Preis eingeben:","Die Summe stimmt nicht mit dem Preis überein. Rabatte prüfen oder nicht benötigte Preisspalte ignorieren:"],
    it: ["Peso per cartone","Volume per cartone","Indica un solo prezzo, non un intervallo o più importi:","Il subtotale non corrisponde al prezzo. Controlla gli sconti o ignora la colonna di prezzo non usata:"],
    tr: ["Koli ağırlığı","Koli hacmi","Aralık veya birden fazla tutar yerine tek bir fiyat girin:","Ara toplam fiyatla uyuşmuyor. İndirimleri kontrol edin veya kullanılmayan fiyat sütununu yok sayın:"]
  };
  // 尺寸含义须由买家选定，不能把单件尺寸当成外箱尺寸。
  var basisCopy = {
    zh: ["这些尺寸属于什么？", "每个外箱", "每件商品", "请填一个确定的尺寸，不要填区间：", "合计与明细不符，请修正原表或忽略不用的列：", "请核对计价单位及对应的数量或重量：", "币种缺失或冲突，请在原表中补全后重新选择文件："],
    en: ["What do these dimensions describe?", "One carton", "One item", "Enter a single dimension, not a range:", "Totals disagree with details. Correct the sheet or ignore the unused column:", "Check the price basis and corresponding quantity or weight:", "Currency missing or inconsistent. Correct the sheet and select it again:"],
    es: ["¿A qué corresponden las medidas?", "Una caja", "Una unidad", "Indica una sola medida, no un intervalo:", "Los totales no coinciden. Corrige la hoja o ignora la columna que no se usa:", "Verifica la unidad de precio y la cantidad o el peso:", "Falta la moneda o no coincide. Corrige el archivo y vuelve a seleccionarlo:"],
    ar: ["ما الذي تصفه الأبعاد؟", "كرتون واحد", "قطعة واحدة", "أدخل قيمة واحدة لكل بُعد وليس نطاقًا:", "الإجماليات لا تطابق التفاصيل. صحح الجدول أو تجاهل العمود غير المستخدم:", "تحقق من وحدة السعر والكمية أو الوزن المقابل:", "العملة مفقودة أو غير متطابقة. صحح الملف واختره مجددًا:"],
    fr: ["À quoi correspondent les dimensions ?", "Un carton", "Un article", "Indiquez une mesure précise, pas une plage :", "Les totaux ne concordent pas. Corrigez le fichier ou ignorez la colonne inutile :", "Vérifiez l’unité de prix et la quantité ou le poids :", "Devise absente ou incohérente. Corrigez et sélectionnez à nouveau le fichier :"],
    pt: ["A que se referem as medidas?", "Uma caixa", "Uma unidade", "Informe uma medida exata, não um intervalo:", "Os totais não conferem. Corrija a planilha ou ignore a coluna não utilizada:", "Confira a unidade do preço e a quantidade ou o peso:", "Moeda ausente ou divergente. Corrija e selecione o arquivo novamente:"],
    ru: ["Что измерено?", "Одна коробка", "Одна единица товара", "Укажите один размер, а не диапазон:", "Итоги расходятся с данными. Исправьте файл или исключите лишний столбец:", "Проверьте единицу цены и соответствующее количество или вес:", "Валюта отсутствует или не совпадает. Исправьте файл и выберите его снова:"],
    de: ["Wofür gelten die Maße?", "Ein Karton", "Ein Artikel", "Bitte einen einzelnen Messwert statt eines Bereichs angeben:", "Summen stimmen nicht überein. Tabelle korrigieren oder ungenutzte Spalte ignorieren:", "Preiseinheit und passende Menge oder Gewicht prüfen:", "Währung fehlt oder ist widersprüchlich. Datei korrigieren und erneut auswählen:"],
    it: ["A cosa si riferiscono le misure?", "Un cartone", "Un articolo", "Indica una misura precisa, non un intervallo:", "I totali non coincidono. Correggi il file o ignora la colonna inutilizzata:", "Verifica l’unità di prezzo e la quantità o il peso:", "Valuta mancante o incoerente. Correggi e seleziona di nuovo il file:"],
    tr: ["Ölçüler neye ait?", "Bir koli", "Bir ürün", "Aralık yerine tek bir ölçü girin:", "Toplamlar uyuşmuyor. Tabloyu düzeltin veya gereksiz sütunu yoksayın:", "Fiyat birimini ve ilgili miktarı veya ağırlığı kontrol edin:", "Para birimi eksik veya tutarsız. Dosyayı düzeltip tekrar seçin:"]
  };
  var reviewCopy = {
    zh: ["尺寸必须大于 0，每格只填一个数值：","请填写实际单价或金额，不要填写折扣百分比：","按件计数时请填整数。","箱数和装箱量请分别用箱和件，不要填重量。","请先填写第一个工作表，再重新导入。第二个工作表仅供示例。","没有识别到商品，请检查工作表和列对应关系。"],
    en: ["Enter one dimension greater than zero in each cell:","Enter a price or amount, not a discount percentage:","Use whole numbers for pieces.","Use cartons and pieces, not weight, for packing counts.","Fill in the first sheet and import again. The second sheet is an example.","No items found. Check the sheet and column mapping."],
    es: ["Indica una medida mayor que cero por celda:","Indica el precio o importe, no un porcentaje de descuento:","Usa números enteros para las piezas.","Usa cajas y piezas, no el peso, para el embalaje.","Rellena la primera hoja y vuelve a importar. La segunda es un ejemplo.","No se encontraron productos. Revisa la hoja y las columnas."],
    ar: ["أدخل بُعدًا واحدًا أكبر من صفر في كل خلية:","أدخل السعر أو المبلغ الفعلي وليس نسبة الخصم:","أدخل عدد القطع كعدد صحيح.","أدخل عدد الكراتين والقطع لا الوزن.","املأ الورقة الأولى ثم استورد الملف مجددًا. الورقة الثانية مثال فقط.","لم يتم العثور على منتجات. تحقق من الورقة وتعيين الأعمدة."],
    fr: ["Saisissez une seule mesure supérieure à zéro par cellule :","Saisissez un prix ou un montant, pas une remise en pourcentage :","Indiquez un nombre entier de pièces.","Indiquez des cartons et des pièces, pas un poids.","Remplissez la première feuille puis réimportez le fichier. La seconde est un exemple.","Aucun article trouvé. Vérifiez la feuille et les colonnes."],
    pt: ["Insira uma medida maior que zero por célula:","Informe o preço ou valor, não um percentual de desconto:","Use números inteiros para peças.","Informe caixas e peças, não o peso.","Preencha a primeira planilha e importe novamente. A segunda é um exemplo.","Nenhum produto encontrado. Verifique a planilha e as colunas."],
    ru: ["В каждой ячейке укажите один размер больше нуля:","Укажите цену или сумму, а не процент скидки:","Количество штук должно быть целым.","Укажите число коробок и штук, а не вес.","Заполните первый лист и импортируйте файл снова. Второй лист — пример.","Товары не найдены. Проверьте лист и соответствие столбцов."],
    de: ["Pro Zelle ein Maß größer als null eingeben:","Preis oder Betrag statt eines Rabatts in Prozent angeben:","Stückzahlen müssen ganzzahlig sein.","Anzahl der Kartons und Stücke angeben, kein Gewicht.","Erstes Blatt ausfüllen und erneut importieren. Das zweite Blatt ist ein Beispiel.","Keine Produkte gefunden. Blatt und Spaltenzuordnung prüfen."],
    it: ["Inserisci una misura maggiore di zero per cella:","Indica il prezzo o l’importo, non la percentuale di sconto:","Usa numeri interi per i pezzi.","Indica il numero di cartoni e pezzi, non il peso.","Compila il primo foglio e importa di nuovo. Il secondo è un esempio.","Nessun articolo trovato. Verifica il foglio e le colonne."],
    tr: ["Her hücreye sıfırdan büyük tek bir ölçü girin:","İndirim yüzdesi yerine fiyat veya tutar girin:","Adet için tam sayı girin.","Ağırlık yerine koli ve parça sayısı girin.","İlk sayfayı doldurup tekrar içe aktarın. İkinci sayfa örnektir.","Ürün bulunamadı. Sayfayı ve sütun eşleşmelerini kontrol edin."]
  };
  Object.keys(packingCopy).forEach(function (lang) {
    var t = LOCALES[lang], labels = packingCopy[lang];
    var carton = cartonCopy[lang];
    var basis = basisCopy[lang];
    t.tools = {
      zh:["更换文件","选商品询价","商品卡片","完整表格","明细","查看链接"],
      en:["Change files","Quote selected items","Item cards","Full table","Details","View link"],
      es:["Cambiar archivos","Cotizar productos","Fichas","Tabla completa","Detalles","Ver enlace"],
      ar:["تغيير الملفات","تسعير منتجات مختارة","بطاقات المنتجات","الجدول الكامل","التفاصيل","عرض الرابط"],
      fr:["Changer de fichiers","Choisir les articles","Fiches","Tableau complet","Détails","Voir le lien"],
      pt:["Trocar arquivos","Cotar itens","Cartões","Tabela completa","Detalhes","Ver link"],
      ru:["Сменить файлы","Выбрать товары","Карточки","Вся таблица","Подробнее","Показать ссылку"],
      de:["Dateien wechseln","Artikel anfragen","Artikelkarten","Ganze Tabelle","Details","Link anzeigen"],
      it:["Cambia file","Richiedi per articoli","Schede","Tabella completa","Dettagli","Mostra link"],
      tr:["Dosya değiştir","Ürünleri seç","Ürün kartları","Tam tablo","Ayrıntılar","Bağlantıyı göster"]
    }[lang];
    t.checkSheet = {
      zh:"检测到多个工作表，请选择本次订单并确认。", en:"Several sheets found. Select and confirm the order sheet.",
      es:"Hay varias hojas. Selecciona y confirma la del pedido.", ar:"توجد عدة أوراق. اختر ورقة الطلب وأكّدها.",
      fr:"Plusieurs feuilles détectées. Choisissez et confirmez celle de la commande.",
      pt:"Há várias planilhas. Selecione e confirme a do pedido.", ru:"Найдено несколько листов. Выберите и подтвердите лист заказа.",
      de:"Mehrere Blätter gefunden. Bestätigen Sie das Blatt für diese Bestellung.",
      it:"Ci sono più fogli. Seleziona e conferma quello dell’ordine.", tr:"Birden çok sayfa var. Sipariş sayfasını seçip onaylayın."
    }[lang];
    t.checkBasis = {
      zh:"表头与单元格不一致，请确认以下单元格的计算方式。", en:"The heading and cells disagree. Confirm how to count these values.",
      es:"El encabezado y las celdas no coinciden. Confirma cómo calcular estos valores.",
      ar:"عنوان العمود يختلف عن الخلايا. أكّد طريقة حساب هذه القيم.",
      fr:"L’en-tête et les cellules diffèrent. Confirmez le mode de calcul de ces valeurs.",
      pt:"Cabeçalho e células divergem. Confirme como calcular esses valores.",
      ru:"Заголовок и ячейки расходятся. Уточните, как считать эти значения.",
      de:"Spaltenkopf und Zellen weichen ab. Bestätigen Sie die Berechnung dieser Werte.",
      it:"L’intestazione e le celle non coincidono. Conferma come calcolare questi valori.",
      tr:"Başlık ve hücreler uyuşmuyor. Bu değerlerin nasıl hesaplanacağını onaylayın."
    }[lang];
    t.basis = basis;
    t.fields.qtyUnit = {
      zh:"采购数量单位", en:"Quantity unit", es:"Unidad de cantidad", ar:"وحدة الكمية", fr:"Unité de quantité",
      pt:"Unidade de quantidade", ru:"Единица количества", de:"Mengeneinheit", it:"Unità di quantità", tr:"Miktar birimi"
    }[lang];
    t.pickQuantity = {
      zh:"多列数量不一致，请选择用于采购的一列", en:"Quantities differ. Choose the column to order from.",
      es:"Las cantidades no coinciden. Elige la columna del pedido.", ar:"الكميات مختلفة. اختر عمود الطلب.",
      fr:"Quantités différentes. Choisissez la colonne à commander.", pt:"As quantidades diferem. Escolha a coluna do pedido.",
      ru:"Количество различается. Выберите столбец для заказа.", de:"Abweichende Mengen. Bestellspalte auswählen.",
      it:"Le quantità differiscono. Scegli la colonna per l’ordine.", tr:"Miktarlar farklı. Sipariş sütununu seçin."
    }[lang];
    t.needsReview = {
      zh: "待确认", en: "To confirm", es: "Por confirmar", ar: "بانتظار التأكيد", fr: "À confirmer",
      pt: "A confirmar", ru: "Уточните", de: "Zu prüfen", it: "Da confermare", tr: "Onay bekliyor"
    }[lang];
    t.warnings.source_dimension_value_pending = reviewCopy[lang][0];
    t.warnings.source_percent_pending = reviewCopy[lang][1];
    t.warnings.source_format_pending = {
      zh: "请将这些单元格改为实际数值，不要使用日期、时间或百分比格式：",
      en: "Enter the actual numbers, not dates, times or percentages, in these cells:",
      es: "Introduce valores numéricos en lugar de fechas, horas o porcentajes en estas celdas:",
      ar: "أدخل الأرقام الفعلية بدلاً من التواريخ أو الأوقات أو النسب المئوية في هذه الخلايا:",
      fr: "Saisissez des nombres plutôt que des dates, des heures ou des pourcentages dans ces cellules :",
      pt: "Insira valores numéricos em vez de datas, horas ou porcentagens nestas células:",
      ru: "В этих ячейках укажите числа, а не даты, время или проценты:",
      de: "Geben Sie in diesen Zellen Zahlen statt Datums-, Zeit- oder Prozentangaben ein:",
      it: "Inserisci valori numerici anziché date, orari o percentuali in queste celle:",
      tr: "Bu hücrelere tarih, saat veya yüzde yerine gerçek sayıları girin:"
    }[lang];
    t.warnings.source_quantity_pending += " " + reviewCopy[lang][2];
    t.warnings.source_dimension_basis_pending = basis[0];
    t.warnings.source_total_pending = basis[4];
    t.warnings.source_basis_pending = basis[5];
    t.warnings.source_currency_pending = basis[6];
    t.warnings.price_by_weight = t.amount + " = " + t.weight + " (kg) × " + t.fields.unitPrice + " (/kg)";
    t.warnings.price_by_pack = t.amount + " = " + t.quantity + " × " + t.fields.unitPrice + " ÷ {n}";
    t.fields.cartonWeight = carton[0];
    t.fields.cartonVolume = carton[1];
    t.warnings.carton_weight_multiplied = t.weight + " = " + t.cartons + " × " + carton[0];
    t.warnings.carton_volume_multiplied = t.volume + " = " + t.cartons + " × " + carton[1];
    t.warnings.source_price_pending = carton[2];
    t.warnings.source_conflict_pending = carton[3];
    var units = {
      zh:["每包件数","已把打数或包数换算为总件数。"],
      en:["Pieces per pack","Dozens or packs have been converted to pieces."],
      es:["Piezas por paquete","Las docenas o los paquetes se han convertido en piezas."],
      ar:["عدد القطع في العبوة","حُوّلت الدزينات أو العبوات إلى عدد القطع."],
      fr:["Pièces par paquet","Les douzaines ou paquets ont été convertis en pièces."],
      pt:["Unidades por pacote","As dúzias ou os pacotes foram convertidos em unidades."],
      ru:["Штук в упаковке","Дюжины или упаковки пересчитаны в штуки."],
      de:["Stück pro Packung","Dutzend oder Packungen wurden in Stück umgerechnet."],
      it:["Pezzi per confezione","Dozzine o confezioni convertite in pezzi."],
      tr:["Paket içi adet","Düzine veya paketler adede çevrildi."]
    }[lang];
    t.fields.piecesPerPack = units[0];
    t.warnings.pack_quantity_converted = units[1];
    t.fields.piecesPerCarton = labels[0];
    t.fields.cartonPrice = labels[1];
    t.warnings.source_packing_pending = labels[2] + " " + reviewCopy[lang][3];
    t.warnings.source_measure_pending = labels[3];
    t.warnings.pieces_times_cartons = t.quantity + " = " + t.cartons + " × " + labels[0];
    t.warnings.cartons_from_pieces = t.cartons + " = " + t.quantity + " ÷ " + labels[0];
    t.warnings.carton_price_multiplied = t.amount + " = " + t.cartons + " × " + labels[1];
  });

  // 备货表与通用采购单不同，客户填写的采购列是唯一数量来源。
  var STOCK_COPY = {
    zh:["仅统计计划采购量。未填数量的行不预选。","尚未填写计划采购量。陈列和方案用量不是订单。","请选择带有计划采购量列的货架用量或商品汇总表。"],
    en:["Only planned order quantities count. Blank quantities are not preselected.","No planned order quantities yet. Display and plan counts are not orders.","Choose Fixture totals or Product totals with a single Planned order qty column."],
    es:["Solo se cuenta la cantidad prevista de compra. No se preseleccionan filas sin cantidad.","Aún no hay cantidades de compra. Las muestras y el plano no son pedidos.","Elige Totales de mobiliario o Total de productos con una sola columna de cantidad prevista."],
    ar:["تُحتسب كمية الشراء المخططة فقط. لا تُحدّد الصفوف الفارغة مسبقًا.","لم تُدخل كمية الشراء بعد. كميات العرض والمخطط ليست طلبًا.","اختر إجمالي التجهيزات أو ملخص المنتجات بعمود واحد لكمية الشراء المخططة."],
    fr:["Seules les quantités à commander comptent. Les lignes sans quantité ne sont pas présélectionnées.","Aucune quantité à commander. Les quantités exposées ou prévues au plan ne sont pas une commande.","Choisissez Totaux du mobilier ou Totaux des articles avec une seule colonne Quantité à commander."],
    pt:["Só conta a quantidade a encomendar. Linhas sem quantidade não são pré-selecionadas.","Sem quantidades a encomendar. A exposição e o projeto não são encomendas.","Escolha Totais de mobiliário ou Total de produtos com uma única coluna de quantidade a encomendar."],
    ru:["Учитывается только план закупки. Строки без количества не отмечаются заранее.","План закупки не заполнен. Выкладка и проект не являются заказом.","Выберите «Оборудование» или «Итоги по товарам» с одним столбцом «План закупки»."],
    de:["Nur die geplante Bestellmenge zählt. Zeilen ohne Menge werden nicht vorausgewählt.","Noch keine Bestellmenge. Ausstellungs- und Planmengen sind keine Bestellung.","Regalbedarf oder Artikelsummen mit genau einer Spalte „Geplante Bestellmenge“ wählen."],
    it:["Conta solo la quantità da ordinare. Le righe senza quantità non sono preselezionate.","Nessuna quantità da ordinare. I pezzi esposti e le quantità di progetto non sono un ordine.","Scegli Totali arredi o Totali articoli con una sola colonna Qtà da ordinare."],
    tr:["Yalnızca planlanan sipariş miktarı sayılır. Miktarı boş satırlar önceden seçilmez.","Sipariş miktarı henüz girilmedi. Teşhir ve plan miktarları sipariş değildir.","Tek bir Planlanan sipariş sütunu olan Raf ihtiyacı veya Ürün toplamları sayfasını seçin."]
  };
  // 与备货表一致的十语顺序，键名同时用于解析结果中的异常类型。
  var STOCK_REVIEW = {
    duplicate: ["合计包含疑似重复文件。请移除副本，或确认分别计入。","Totals include possible copies. Remove duplicates or confirm both count.","Los totales incluyen posibles copias. Elimínalas o confirma que se sumen.","الإجمالي يشمل ملفات قد تكون مكررة. احذف النسخ أو أكّد احتسابها.","Le total inclut des doublons possibles. Supprimez-les ou confirmez leur ajout.","O total inclui possíveis cópias. Remova-as ou confirme a soma.","В итогах возможны повторы. Удалите копии или подтвердите их учёт.","Summe enthält mögliche Kopien. Entfernen oder einzeln bestätigen.","Il totale include possibili copie. Rimuovile o conferma il conteggio.","Toplama olası kopyalar dahil. Kopyaları kaldırın veya onaylayın."],
    countCopies: ["这些文件都要计入","Count each file separately","Contar cada archivo por separado","احتساب كل ملف على حدة","Compter chaque fichier séparément","Contar cada arquivo separadamente","Учесть каждый файл отдельно","Jede Datei einzeln zählen","Conta ogni file separatamente","Her dosyayı ayrı ayrı say"],
    pickMemo: ["发现多列备注，请选择要带入的一列","Multiple notes columns. Choose one to import.","Hay varias columnas de notas. Elige una para importar.","توجد عدة أعمدة للملاحظات. اختر عمودًا للاستيراد.","Plusieurs colonnes de notes : choisissez-en une à importer.","Há várias colunas de notas. Escolha uma para importar.","Несколько столбцов примечаний. Выберите один для импорта.","Mehrere Notizspalten. Eine für den Import auswählen.","Più colonne di note. Scegline una da importare.","Birden fazla not sütunu var. Aktarılacak sütunu seçin."],
    noMemo: ["不导入备注","Skip notes","Omitir notas","تخطي الملاحظات","Ignorer les notes","Ignorar notas","Не импортировать примечания","Ohne Notizen","Non importare le note","Notları atla"],
    stockScale: ["显示数量与单元格原值不一致，请核对","Displayed quantity differs from the stored value. Check the cell.","La cantidad visible no coincide con la guardada. Revisa la celda.","الكمية المعروضة تختلف عن القيمة المحفوظة. راجع الخلية.","La quantité affichée diffère de la valeur enregistrée. Vérifiez la cellule.","A quantidade exibida difere do valor salvo. Confira a célula.","Количество на экране отличается от сохранённого. Проверьте ячейку.","Angezeigte Menge weicht vom Zellwert ab. Bitte prüfen.","La quantità visualizzata non coincide con il valore salvato. Verifica la cella.","Görünen miktar kayıtlı değerden farklı. Hücreyi kontrol edin."],
    skuFormat: ["货号格式无法确认，请在 Excel 中改为文本","Unclear SKU format. Enter the SKU as text in Excel.","Formato de SKU ambiguo. Escribe el código como texto en Excel.","تنسيق رمز المنتج غير واضح. أدخله كنص في Excel.","Format de référence ambigu. Saisissez le code en texte dans Excel.","Formato de SKU ambíguo. Insira o código como texto no Excel.","Формат артикула неясен. Введите артикул как текст в Excel.","Artikelnr. nicht eindeutig. In Excel als Text eingeben.","Formato del codice ambiguo. Inseriscilo come testo in Excel.","Ürün kodu biçimi belirsiz. Kodu Excel’de metin olarak girin."],
    stockUnit: ["显示单位与采购单位不符","Displayed unit differs from the order unit","La unidad mostrada no coincide con la del pedido","الوحدة المعروضة تختلف عن وحدة الطلب","Unité affichée différente de celle de la commande","Unidade exibida diferente da unidade do pedido","Единица в ячейке отличается от единицы заказа","Anzeigeeinheit weicht von der Bestelleinheit ab","Unità visualizzata diversa da quella dell’ordine","Görünen birim sipariş biriminden farklı"],
    currency: ["金额格式不是采购数量","Currency format, not a quantity","Formato de moneda, no cantidad","تنسيق عملة وليس كمية","Montant, pas une quantité","Valor monetário, não quantidade","Денежный формат, не количество","Geldbetrag, keine Stückzahl","Formato valuta, non quantità","Para biçimi, miktar değil"],
    saved: ["公式 · 文件保存值","Formula · saved value","Fórmula · valor guardado","صيغة · قيمة محفوظة","Formule · valeur enregistrée","Fórmula · valor guardado","Формула · сохранённое значение","Formel · gespeicherter Wert","Formula · valore salvato","Formül · kayıtlı değer"],
    verify: ["网站不重算公式。请在 Excel 中重算保存后重新导入，或核对后勾选要使用的保存值。","Formulas are not recalculated here. Recalculate and save in Excel, then reimport, or check each saved value before selecting it.","No recalculamos fórmulas. Recalcula y guarda en Excel e importa de nuevo, o verifica cada valor guardado antes de marcarlo.","لا نعيد حساب الصيغ. أعد الحساب والحفظ في Excel ثم استورد مجددًا، أو تحقق من كل قيمة محفوظة قبل تحديدها.","Les formules ne sont pas recalculées ici. Recalculez et enregistrez dans Excel avant de réimporter ou vérifiez chaque valeur avant de la cocher.","Não recalculamos fórmulas. Recalcule e guarde no Excel e importe de novo ou verifique cada valor antes de o marcar.","Сайт не пересчитывает формулы. Пересчитайте и сохраните файл в Excel и загрузите заново или проверьте сохранённые значения и отметьте нужные.","Hier werden Formeln nicht neu berechnet. In Excel neu berechnen, speichern und erneut importieren oder gespeicherte Werte prüfen und einzeln auswählen.","Le formule non vengono ricalcolate. Ricalcola e salva in Excel e reimporta, oppure verifica ogni valore salvato prima di selezionarlo.","Formüller burada yeniden hesaplanmaz. Excel’de hesaplayıp kaydedin ve yeniden aktarın veya kayıtlı değerleri doğruladıktan sonra işaretleyin."],
    skipUnverified: ["排除异常行和未勾选的公式行","Exclude invalid rows and unchecked formulas","Excluir errores y fórmulas sin marcar","استبعاد الصفوف الخاطئة والصيغ غير المحددة","Exclure les erreurs et formules non cochées","Excluir erros e fórmulas não marcadas","Исключить ошибки и неотмеченные формулы","Fehlerhafte Zeilen und nicht gewählte Formeln ausschließen","Escludi errori e formule non selezionate","Hatalı satırları ve işaretlenmemiş formülleri hariç tut"],
    possibleTotal: ["疑似合计，请核对明细","Possible total: check the line items","Posible total: revisa las filas","قد يكون مجموعًا، راجع البنود","Total possible : vérifiez les lignes","Possível total: confira as linhas","Возможный итог: проверьте строки","Mögliche Summe: Positionen prüfen","Possibile totale: verifica le righe","Olası toplam: satırları kontrol edin"],
    filled: ["已填采购行","Order rows filled","Filas con pedido","صفوف الطلب المدخلة","Lignes renseignées","Linhas preenchidas","Строк заказа","Ausgefüllte Bestellzeilen","Righe d’ordine compilate","Dolu sipariş satırı"],
    sheetSum: ["整表有效数量","Valid sheet total","Total válido de la hoja","إجمالي الكميات الصالحة بالورقة","Total valide de la feuille","Total válido da folha","Всего по листу","Gültige Blattmenge","Totale valido del foglio","Geçerli sayfa toplamı"],
    allowed: ["可导入","Eligible","Importable","قابل للاستيراد","Importable","Pode importar","Можно импортировать","Importierbar","Importabile","Aktarılabilir"],
    chosen: ["已选数量","Quantity selected","Cantidad elegida","الكمية المحددة","Quantité sélectionnée","Quantidade selecionada","Выбрано","Gewählte Menge","Quantità selezionata","Seçilen miktar"],
    selected: ["已选 {n} 款","Items selected: {n}","Artículos seleccionados: {n}","العناصر المحددة: {n}","Articles sélectionnés : {n}","Itens selecionados: {n}","Выбрано позиций: {n}","Ausgewählte Artikel: {n}","Articoli selezionati: {n}","Seçilen ürün sayısı: {n}"],
    otherItems: ["其他订单 {n} 款","Items from other orders: {n}","Artículos de otros pedidos: {n}","عناصر من طلبات أخرى: {n}","Articles d’autres commandes : {n}","Itens de outros pedidos: {n}","Позиций из других заказов: {n}","Artikel aus anderen Bestellungen: {n}","Articoli di altri ordini: {n}","Diğer siparişlerdeki ürünler: {n}"],
    excluded: ["已排除 {n} 行","Rows excluded: {n}","Filas excluidas: {n}","الصفوف المستبعدة: {n}","Lignes exclues : {n}","Linhas excluídas: {n}","Исключено строк: {n}","Ausgeschlossene Zeilen: {n}","Righe escluse: {n}","Hariç tutulan satır sayısı: {n}"],
    reasons: ["查看原因","View reasons","Ver motivos","عرض الأسباب","Voir les motifs","Ver motivos","Показать причины","Gründe anzeigen","Vedi motivi","Nedenleri gör"],
    summaryOnly: ["仅带估算汇总，不含商品明细","Estimate only, no line items","Solo estimación, sin productos","ملخص التقدير فقط، دون تفاصيل المنتجات","Estimation seule, sans les articles","Só a estimativa, sem os itens","Только расчёт, без товаров","Nur Schätzung, ohne Artikel","Solo stima, senza articoli","Yalnızca tahmin, ürünler hariç"],
    importSelected: ["导入勾选明细","Import selected items","Importar artículos seleccionados","استيراد العناصر المحددة","Importer les articles cochés","Importar itens selecionados","Перенести отмеченные позиции","Auswahl übernehmen","Importa articoli selezionati","Seçili ürünleri aktar"],
    onlySelected: ["只看已选","Selected only","Solo selección","المحدّد فقط","Sélection uniquement","Só selecionados","Только выбранные","Nur ausgewählte","Solo selezionati","Yalnızca seçilenler"],
    allRows: ["查看全部","Show all","Ver todo","عرض الكل","Tout afficher","Ver tudo","Показать все","Alle anzeigen","Mostra tutto","Tümünü göster"],
    missingId: ["缺少商品名称和编号，未导入","Missing name and code; excluded","Faltan nombre y código; no se importa","ينقص الاسم والرمز؛ لم يتم الاستيراد","Nom et code manquants, non importé","Sem nome nem código, não importado","Нет названия и кода, не импортировано","Name und Code fehlen, nicht importiert","Nome e codice mancanti, non importato","Ad ve kod eksik, aktarılmadı"],
    units: ["件","pcs","uds.","قطعة","pièces","un.","шт.","Stk.","pz","adet"],
    racks: ["节","fixtures","muebles","وحدة رفوف","meubles","móveis","секц.","Regale","scaffali","raf"],
    omitted: ["未计入","Not included","Excluido","مستبعد","Exclu","Excluído","Не учтено","Nicht enthalten","Escluso","Dahil değil"],
    notChosen: ["可选未勾选","Available, not selected","Disponible sin seleccionar","متاح وغير محدّد","Disponible, non coché","Disponível, não selecionado","Доступно, не выбрано","Verfügbar, nicht gewählt","Disponibile, non selezionato","Seçilmedi"],
    reconcile: ["采购量核对","Check quantities","Verificar cantidades","مراجعة الكميات","Vérifier les quantités","Conferir quantidades","Сверка количества","Mengen abgleichen","Verifica quantità","Miktar kontrolü"],
    memo: ["备注","Notes","Notas","ملاحظات","Remarques","Notas","Примечания","Hinweise","Note","Notlar"],
    attach: ["附上所选行备注至询价留言","Include selected notes in the inquiry message","Incluir las notas seleccionadas en la consulta","إرفاق ملاحظات الصفوف المختارة برسالة الاستفسار","Joindre les remarques sélectionnées à la demande","Incluir as notas selecionadas na mensagem","Добавить примечания выбранных строк в сообщение","Notizen ausgewählter Zeilen in die Anfrage übernehmen","Includi le note selezionate nel messaggio","Seçili satırların notlarını talep mesajına ekle"],
    tooLong: ["备注超出 1500 字符，请缩短或取消附上。","Notes exceed 1500 characters. Shorten them or deselect notes.","Las notas superan los 1500 caracteres. Acórtalas o desmárcalas.","تتجاوز الملاحظات 1500 حرف. اختصرها أو ألغِ إرفاقها.","Plus de 1500 caractères. Raccourcissez ou décochez les remarques.","As notas excedem 1500 caracteres. Reduza-as ou desmarque a opção.","Более 1500 знаков. Сократите примечания или снимите флажок.","Mehr als 1500 Zeichen. Notizen kürzen oder abwählen.","Note oltre 1500 caratteri. Abbreviale o deselezionale.","Notlar 1500 karakteri aşıyor. Kısaltın veya seçimi kaldırın."],
    reserved: ["已排除收银预留区，不采购","Reserved checkout excluded from the order","Caja reservada excluida del pedido","تم استبعاد مساحة المحاسبة المحجوزة من الطلب","Caisse réservée exclue de la commande","Caixa reservada excluída do pedido","Резерв кассы исключён из заказа","Reservierte Kassenfläche nicht mitbestellt","Spazio cassa riservato escluso dall’ordine","Ayrılan kasa yeri siparişe dahil edilmedi"],
    dimension: ["请核对货架尺寸（毫米）","Check fixture dimensions (mm)","Revisa las medidas del mueble (mm)","تحقق من أبعاد الرف (مم)","Vérifier les dimensions du meuble (mm)","Verifique as medidas do expositor (mm)","Проверьте размеры стеллажа (мм)","Regalmaße prüfen (mm)","Verifica le dimensioni della struttura (mm)","Raf ölçülerini kontrol edin (mm)"],
    hidden: ["隐藏行","Hidden rows","Filas ocultas","الصفوف المخفية","Lignes masquées","Linhas ocultas","Скрытые строки","Ausgeblendete Zeilen","Righe nascoste","Gizli satırlar"],
    visible: ["仅可见行","Visible rows only","Solo filas visibles","الصفوف الظاهرة فقط","Lignes visibles uniquement","Apenas linhas visíveis","Только видимые строки","Nur sichtbare Zeilen","Solo righe visibili","Yalnızca görünür satırlar"],
    all: ["含隐藏行","Include hidden rows","Incluir filas ocultas","تضمين الصفوف المخفية","Inclure les lignes masquées","Incluir linhas ocultas","Включить скрытые строки","Ausgeblendete Zeilen einbeziehen","Includi righe nascoste","Gizli satırları dahil et"],
    integer: ["采购量须为 1–999999 的整数；空白和 0 不采购。","Order whole units (1–999999). Blank or 0 means no order.","Usa cantidades enteras (1–999999). En blanco o 0 significa no comprar.","أدخل عددًا صحيحًا من 1 إلى 999999. الفراغ أو 0 يعني عدم الشراء.","Quantités entières de 1 à 999999. Vide ou 0 : pas de commande.","Use números inteiros de 1 a 999999. Em branco ou 0: não encomendar.","Количество от 1 до 999999, только целые числа. Пусто или 0 — не заказывать.","Nur ganze Mengen von 1 bis 999999. Leer oder 0: keine Bestellung.","Usa quantità intere da 1 a 999999. Vuoto o 0: nessun ordine.","1–999999 arası tam sayı girin. Boş veya 0 ise sipariş verilmez."],
    error: ["单元格错误","Cell error","Error de celda","خطأ في الخلية","Erreur de cellule","Erro na célula","Ошибка ячейки","Zellfehler","Errore cella","Hücre hatası"],
    uncalculated: ["公式未保存结果","No saved formula result","Fórmula sin resultado guardado","نتيجة الصيغة غير محفوظة","Résultat de formule non enregistré","Fórmula sem resultado guardado","Нет сохранённого результата формулы","Formelergebnis nicht gespeichert","Risultato della formula non salvato","Formül sonucu kaydedilmemiş"],
    retry: ["请在 Excel 重算保存或粘贴数值后重新导入。","Recalculate and save in Excel or paste values, then import again.","Recalcula y guarda en Excel o pega valores y vuelve a importar.","أعد الحساب والحفظ في Excel أو الصق القيم ثم أعد الاستيراد.","Recalculez puis enregistrez dans Excel, ou collez les valeurs et réimportez.","Recalcule e guarde no Excel ou cole os valores e importe novamente.","Пересчитайте и сохраните в Excel или вставьте значения и повторите импорт.","In Excel neu berechnen und speichern oder Werte einfügen, dann erneut importieren.","Ricalcola e salva in Excel o incolla i valori, poi importa di nuovo.","Excel’de yeniden hesaplayıp kaydedin veya değerleri yapıştırıp tekrar içe aktarın."],
    exclude: ["确认排除以上异常行","Exclude the listed invalid rows","Excluir las filas con errores indicadas","استبعاد الصفوف المدرجة ذات الأخطاء","Exclure les lignes en erreur ci-dessus","Excluir as linhas com erros indicadas","Исключить указанные строки с ошибками","Aufgeführte fehlerhafte Zeilen ausschließen","Escludi le righe con errori indicate","Listelenen hatalı satırları hariç tut"],
    skip: ["不采购","No order","Sin pedido","لا طلب","Non commandé","Sem encomenda","Не заказывать","Keine Bestellung","Nessun ordine","Sipariş yok"],
  };
  function stockWords(locale) {
    var i = ['zh','en','es','ar','fr','pt','ru','de','it','tr'].indexOf(locale);
    return Object.fromEntries(Object.entries(STOCK_REVIEW).map(function (entry) { return [entry[0],entry[1][i] || entry[1][1]]; }));
  }

  function stockTip(file, lang) {
    if (!file.stockKind) return "";
    var index = file.stockKind === "reference" || file.stockKind === "ambiguous" ? 2 :
      file.result.items.some(function (row) { return row.quantity > 0; }) ? 0 : 1;
    return (STOCK_COPY[lang] || STOCK_COPY.en)[index];
  }

  var IMPORT_COPY = {
    zh: ["只附估算汇总","预览并导入商品明细","核对商品、数量和链接。最多选 10 款，只导入勾选的明细，不附估算或原文件。","已选 {n} / {all} 款","导入询价单","请检查商品名（含 SKU 最多 300 字）和链接（最多 500 字）。","当前浏览器无法暂存明细，请允许此网站使用会话存储后重试。","件","箱","上一页","下一页","关闭预览"],
    en: ["Summary only","Preview and import items","Check items, quantities and links. Select up to 10. Only selected lines are imported, without the estimate or source file.","{n} of {all} selected","Import into inquiry","Check name (300 characters including SKU) and link (500 characters).","Allow session storage in this browser, then try again.","pcs","cartons","Previous","Next","Close preview"],
    es: ["Solo resumen","Ver e importar productos","Revisa productos, cantidades y enlaces. Elige hasta 10. Solo se importan las filas marcadas, sin estimación ni archivo original.","{n} de {all} seleccionados","Importar a la consulta","Revisa el nombre (300 caracteres con SKU) y el enlace (500).","Permite el almacenamiento de sesión en el navegador e inténtalo de nuevo.","piezas","cajas","Anterior","Siguiente","Cerrar vista previa"],
    ar: ["الملخص فقط","معاينة المنتجات واستيرادها","راجع المنتجات والكميات والروابط. اختر حتى ١٠ منتجات. يتم استيراد الصفوف المحددة فقط دون التقدير أو الملف الأصلي.","تم اختيار {n} من {all}","استيراد إلى الاستفسار","راجع الاسم (٣٠٠ حرف مع SKU) والرابط (٥٠٠ حرف).","اسمح للمتصفح بتخزين بيانات الجلسة ثم أعد المحاولة.","قطعة","كرتون","السابق","التالي","إغلاق المعاينة"],
    fr: ["Récapitulatif seul","Vérifier et importer les articles","Vérifiez les articles, quantités et liens. Sélectionnez jusqu’à 10 lignes. Seules ces lignes sont importées, sans estimation ni fichier source.","{n} sur {all} sélectionnés","Importer dans la demande","Vérifiez le nom (300 caractères, SKU inclus) et le lien (500).","Autorisez le stockage de session dans le navigateur et réessayez.","pièces","cartons","Précédent","Suivant","Fermer l’aperçu"],
    pt: ["Apenas o resumo","Ver e importar produtos","Confira produtos, quantidades e links. Escolha até 10. Só as linhas marcadas serão importadas, sem estimativa nem arquivo original.","{n} de {all} selecionados","Importar para a consulta","Confira o nome (300 caracteres com SKU) e o link (500).","Permita o armazenamento da sessão neste navegador e tente de novo.","unidades","caixas","Anterior","Próxima","Fechar prévia"],
    ru: ["Только сводка","Проверить и добавить товары","Проверьте товары, количество и ссылки. Выберите до 10 позиций. Перенесём только отмеченные строки, без расчёта и файла.","Выбрано {n} из {all}","Добавить в запрос","Проверьте название (до 300 знаков с SKU) и ссылку (до 500).","Разрешите браузеру хранить данные сеанса и повторите попытку.","шт.","коробок","Назад","Далее","Закрыть просмотр"],
    de: ["Nur Zusammenfassung","Artikel prüfen und übernehmen","Artikel, Mengen und Links prüfen. Bis zu 10 auswählen. Nur die gewählten Zeilen werden übernommen, ohne Berechnung oder Datei.","{n} von {all} ausgewählt","In Anfrage übernehmen","Name (300 Zeichen mit SKU) und Link (500 Zeichen) prüfen.","Sitzungsspeicher im Browser erlauben und erneut versuchen.","Stück","Kartons","Zurück","Weiter","Vorschau schließen"],
    it: ["Solo riepilogo","Verifica e importa articoli","Controlla articoli, quantità e link. Seleziona fino a 10 righe. Importiamo solo quelle selezionate, senza stima né file originale.","{n} di {all} selezionati","Importa nella richiesta","Verifica il nome (300 caratteri incluso SKU) e il link (500).","Consenti al browser di memorizzare i dati della sessione e riprova.","pezzi","cartoni","Precedente","Avanti","Chiudi anteprima"],
    tr: ["Yalnızca özet","Ürünleri incele ve aktar","Ürün, miktar ve bağlantıları kontrol edin. En fazla 10 ürün seçin. Yalnızca seçilen satırlar aktarılır, hesaplama ve dosya eklenmez.","{all} üründen {n} seçildi","Talebe aktar","Adı (SKU dâhil 300 karakter) ve bağlantıyı (500 karakter) kontrol edin.","Tarayıcıda oturum depolamasına izin verip tekrar deneyin.","adet","koli","Önceki","Sonraki","Önizlemeyi kapat"]
  };

  var ORDER_INQUIRY_LABELS = {
    zh: "携带此结果获取报价",
    en: "Get a quote with this result",
    es: "Solicitar cotización con este resultado",
    ar: "اطلب عرض سعر بهذه النتيجة",
    fr: "Demander un devis avec ce résultat",
    pt: "Pedir cotação com este resultado",
    ru: "Запросить расчёт с этим результатом",
    de: "Mit diesem Ergebnis Angebot anfragen",
    it: "Richiedi un preventivo con questo risultato",
    tr: "Bu sonuçla teklif isteyin"
  };

  function languageCode() {
    var code = (document.documentElement.lang || navigator.language || "en").toLowerCase().split("-")[0];
    return LOCALES[code] ? code : "en";
  }

  function trackEvent(eventName, params) {
    var payload = Object.assign({
      page_type: "calculator",
      locale: document.documentElement.lang || languageCode(),
      analyzer_version: VERSION
    }, params || {});
    if (typeof window.jabbarTrack === "function") {
      window.jabbarTrack(eventName, payload);
    } else if (typeof window.gtag === "function") {
      window.gtag("event", eventName, payload);
    }
  }

  function elapsedMilliseconds(startedAt) {
    return Math.max(0, Math.min(600000, Date.now() - startedAt));
  }

  function safeErrorCode(value, fallback) {
    var code = String(value || fallback || "unknown").split(":")[0].toLowerCase();
    code = code.replace(/[^a-z0-9_-]+/g, "_").slice(0, 48);
    return code || fallback || "unknown";
  }

  function errorText(error) {
    return String(error && error.message ? error.message : error || "unknown_error");
  }

  function workerInfrastructureFailed(error) {
    var message = errorText(error).toLowerCase();
    if (message.indexOf("worker_timeout") !== -1) return false;
    return /(?:xlsx_library_unavailable|script_load_failed|worker_failed|worker_unavailable|fallback_unavailable|importscripts|networkerror|network error)/.test(message);
  }

  function normalizeProductKeyFallback(value) {
    var text = String(value == null ? "" : value);
    if (text.normalize) text = text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return text.toLowerCase()
      .replace(/[\s\u00a0_\-–—:：/\\|()[\]{}（）.,，。;；'"“”‘’!?！？@#$%^&*+=~`<>《》]+/g, "")
      .trim();
  }

  function normalizeProductKey(value) {
    var core = window.JabbarOrderWorkerCore;
    if (core && typeof core.normalizeProductKey === "function") return core.normalizeProductKey(value);
    return normalizeProductKeyFallback(value);
  }

  function replaceVars(text, vars) {
    return String(text || "").replace(/\{([^}]+)\}/g, function (_, key) { return vars && vars[key] != null ? vars[key] : ""; });
  }

  function element(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  }

  function isolatedText(value) {
    var node = element("bdi", "", value);
    node.dir = "ltr";
    return node;
  }

  function option(value, text) {
    var node = document.createElement("option");
    node.value = value;
    node.textContent = text;
    return node;
  }

  function loadScript(src, id) {
    if (scriptPromises[src]) return scriptPromises[src];
    var promise = new Promise(function (resolve, reject) {
      if (id && document.getElementById(id)) { resolve(); return; }
      var script = document.createElement("script");
      if (id) script.id = id;
      script.src = src;
      script.onload = resolve;
      script.onerror = function () {
        if (script.parentNode) script.parentNode.removeChild(script);
        reject(new Error("script_load_failed:" + src));
      };
      document.head.appendChild(script);
    });
    scriptPromises[src] = promise;
    promise.catch(function () {
      if (scriptPromises[src] === promise) delete scriptPromises[src];
    });
    return promise;
  }

  function fileExtension(name) {
    var match = String(name || "").toLowerCase().match(/\.([^.]+)$/);
    return match ? match[1] : "";
  }

  function safeFileName(name) {
    return String(name || "order").replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|\u0000-\u001f]+/g, "-").trim().slice(0, 80) || "order";
  }

  function Analyzer(root, index) {
    this.root = root;
    this.index = index;
    this.lang = languageCode();
    this.copy = LOCALES[this.lang] || EN;
    this.locale = document.documentElement.lang || this.lang;
    this.rtl = document.documentElement.dir === "rtl" || this.lang === "ar";
    this.worker = null;
    this.workerFailed = false;
    this.workerRequests = {};
    this.workerSequence = 0;
    this.fallbackSession = null;
    this.preferFallback = false;
    this.currentFile = null;
    this.currentFiles = [];
    this.fileEntries = [];
    this.fileResults = [];
    this.activeFileIndex = 0;
    this.mappingFileIndex = -1;
    this.isBatchMode = false;
    this.busy = false;
    this.payload = null;
    this.exportCache = null;
    this.deliveryBlocked = "";
    this.build();
    this.bind();
  }

  var TEMPLATE_LABELS = {
    zh: ["外箱尺寸","单件尺寸","下载 Excel 模板","模板生成失败，请重试。"],
    en: ["Carton dimensions","Item dimensions","Download Excel template","Could not create the template. Try again."],
    es: ["Medidas de la caja","Medidas por pieza","Descargar plantilla Excel","No se pudo crear la plantilla. Vuelve a intentarlo."],
    ar: ["أبعاد الكرتون","أبعاد القطعة","تنزيل نموذج Excel","تعذّر إنشاء النموذج. أعد المحاولة."],
    fr: ["Dimensions du carton","Dimensions par pièce","Télécharger le modèle Excel","Impossible de créer le modèle. Réessayez."],
    pt: ["Dimensões da caixa","Dimensões da peça","Baixar modelo do Excel","Não foi possível criar o modelo. Tente novamente."],
    ru: ["Размеры коробки","Размеры изделия","Скачать шаблон Excel","Не удалось создать шаблон. Повторите попытку."],
    de: ["Kartonmaße","Artikelmaße","Excel-Vorlage herunterladen","Vorlage konnte nicht erstellt werden. Bitte erneut versuchen."],
    it: ["Dimensioni del cartone","Dimensioni del pezzo","Scarica modello Excel","Impossibile creare il modello. Riprova."],
    tr: ["Koli ölçüleri","Ürün ölçüleri","Excel şablonunu indir","Şablon oluşturulamadı. Tekrar deneyin."]
  };

  Analyzer.prototype.buildTemplate = function () {
    var t = TEMPLATE_LABELS[this.lang] || TEMPLATE_LABELS.en;
    var box = element("div", "order-analyzer__template");
    var type = element("select", "");
    type.setAttribute("aria-label", t[0] + " / " + t[1]);
    type.appendChild(option("carton", t[0]));
    type.appendChild(option("item", t[1]));
    var button = element("button", "", t[2]);
    button.type = "button";
    var error = element("span", "");
    error.setAttribute("role", "status");
    var analyzer = this;
    button.addEventListener("click", async function () {
      if (button.disabled) return;
      button.disabled = type.disabled = true;
      error.textContent = "";
      try {
        await Promise.all([
          loadScript(XLSX_URL, "jabbar-order-xlsx"),
          loadScript("/assets/calculator-purchase-template.js?v=" + VERSION, "jabbar-order-template")
        ]);
        var data = window.createPurchaseTemplate(window.XLSX, analyzer.lang, type.value === "carton", t[type.selectedIndex]);
        analyzer.downloadFiles([new File([data], "Jabbar-" + type.value + "-" + analyzer.lang + ".xlsx", {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        })]);
      } catch (_) {
        error.textContent = t[3];
      } finally {
        button.disabled = type.disabled = false;
      }
    });
    box.append(type, button, error);
    this.root.appendChild(box);
  };

  Analyzer.prototype.build = function () {
    var t = this.copy;
    this.root.classList.add("order-analyzer");
    this.root.setAttribute("dir", this.rtl ? "rtl" : "ltr");
    this.root.innerHTML = "";
    var header = element("header", "order-analyzer__header");
    header.appendChild(element("p", "order-analyzer__eyebrow", t.eyebrow));
    var title = element("h2", "", t.title);
    title.id = "order-analyzer-title-" + this.index;
    this.root.setAttribute("aria-labelledby", title.id);
    header.appendChild(title);
    header.appendChild(element("p", "order-analyzer__intro", t.intro));
    header.appendChild(element("p", "order-analyzer__privacy", t.privacy));
    this.root.appendChild(header);

    var upload = element("div", "order-analyzer__upload");
    var dropzone = element("label", "order-analyzer__dropzone");
    dropzone.setAttribute("data-order-dropzone", "");
    this.fileInput = element("input", "");
    this.fileInput.type = "file";
    this.fileInput.multiple = true;
    this.fileInput.accept = ".xlsx,.xls,.xlsm,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv";
    this.fileInput.setAttribute("data-order-file", "");
    dropzone.appendChild(this.fileInput);
    dropzone.appendChild(element("strong", "order-analyzer__upload-copy", t.dropLead));
    dropzone.appendChild(element("span", "order-analyzer__upload-hint", t.dropHint));
    this.fileMeta = element("span", "order-analyzer__file-meta", "");
    dropzone.appendChild(this.fileMeta);
    upload.appendChild(dropzone);
    this.clearButton = element("button", "order-analyzer__clear-files", t.clearFiles);
    this.clearButton.type = "button";
    this.clearButton.hidden = true;
    this.clearButton.setAttribute("data-order-clear", "");
    upload.appendChild(this.clearButton);
    this.upload = upload;
    this.root.appendChild(upload);
    this.buildTemplate();
    this.status = element("p", "order-analyzer__status", "");
    this.status.setAttribute("data-order-status", "");
    this.status.setAttribute("aria-live", "polite");
    this.root.appendChild(this.status);
    this.fileList = element("section", "order-analyzer__file-list");
    this.fileList.hidden = true;
    this.fileList.setAttribute("data-order-file-list", "");
    this.root.appendChild(this.fileList);

    this.mappingDetails = element("details", "order-analyzer__mapping");
    this.mappingDetails.hidden = true;
    this.mappingDetails.setAttribute("data-order-mapping", "");
    this.mappingDetails.appendChild(element("summary", "", t.mappingTitle));
    var mappingBody = element("div", "order-analyzer__mapping-body");
    mappingBody.appendChild(element("p", "order-analyzer__mapping-help", t.mappingHelp));
    var sheetRow = element("div", "order-analyzer__sheet-row");
    var sheetLabel = element("label", "", t.sheet);
    this.sheetSelect = element("select", "");
    this.sheetSelect.setAttribute("data-order-sheet", "");
    sheetLabel.appendChild(this.sheetSelect);
    this.sheetNotice = element("p", "order-analyzer__review-note", t.checkSheet);
    mappingBody.appendChild(this.sheetNotice);
    this.stockOverview = element("div","stock-sheets");
    this.stockOverview.hidden = true;
    mappingBody.appendChild(this.stockOverview);
    sheetRow.appendChild(sheetLabel);
    this.headerMeta = element("div", "order-analyzer__sheet-meta", "");
    sheetRow.appendChild(this.headerMeta);
    mappingBody.appendChild(sheetRow);
    this.mappingGrid = element("div", "order-analyzer__mapping-grid");
    mappingBody.appendChild(this.mappingGrid);
    var confirm = element("div", "order-analyzer__confirm");
    this.weightUnitSelect = this.confirmFixed(confirm, t.weightUnit, "data-order-weight-unit", "kg", "kg");
    this.volumeUnitSelect = this.confirmFixed(confirm, t.volumeUnit, "data-order-volume-unit", "m3", "m³ / CBM");
    this.dimensionUnitSelect = this.confirmFixed(confirm, t.dimensionUnit, "data-order-dimension-unit", "cm", "cm");
    this.currencySelect = this.confirmFixed(confirm, t.currency, "data-order-currency", "CNY", "CNY / RMB");
    mappingBody.appendChild(confirm);
    this.applyButton = element("button", "order-analyzer__apply", t.apply);
    this.applyButton.type = "button";
    this.applyButton.setAttribute("data-order-apply", "");
    mappingBody.appendChild(this.applyButton);
    this.mappingDetails.appendChild(mappingBody);
    this.root.appendChild(this.mappingDetails);

    this.results = element("section", "order-analyzer__results");
    this.results.hidden = true;
    this.results.setAttribute("data-order-results", "");
    var resultHead = element("header", "order-analyzer__result-head");
    this.resultHeading = element("h3", "", t.resultTitle);
    resultHead.appendChild(this.resultHeading);
    this.manage = element("div","order-analyzer__manage");
    this.overview = element("div","order-analyzer__overview");
    this.results.append(this.manage,this.overview);
    this.overview.appendChild(resultHead);
    this.metrics = element("div", "order-analyzer__metrics");
    this.overview.appendChild(this.metrics);
    this.warningList = element("ul", "order-analyzer__warnings");
    this.results.appendChild(this.warningList);
    this.containerVisual = element("div", "order-analyzer__container");
    this.results.appendChild(this.containerVisual);
    var actions = element("div", "order-analyzer__actions");
    this.exportButton = element("button", "order-analyzer__export", t.exportPng);
    this.exportButton.type = "button";
    this.exportButton.setAttribute("data-order-export", "");
    this.results.appendChild(this.exportButton);
    this.inquiryLink = element("a", "order-analyzer__inquiry calculator-inquiry-cta", ORDER_INQUIRY_LABELS[this.lang] || ORDER_INQUIRY_LABELS.en);
    this.inquiryLink.href = this.lang === "zh" ? "/inquiry/" : "/" + this.lang + "/inquiry/";
    this.inquiryLink.setAttribute("data-order-inquiry", "");
    var importLabels = IMPORT_COPY[this.lang] || IMPORT_COPY.en;
    this.summaryAction = element("div","order-analyzer__summary-action");
    this.summaryAction.append(element("small","",importLabels[0]),this.inquiryLink);
    actions.appendChild(this.summaryAction);
    this.importOpen = element("button","order-analyzer__import",importLabels[1]);
    this.importOpen.type = "button";
    this.importOpen.setAttribute("data-order-items","");
    this.importOpen.setAttribute("aria-expanded","false");
    this.importOpen.setAttribute("aria-controls","order-item-picker");
    actions.appendChild(this.importOpen);
    // 未确认时只留普通询价，不把临时数字写进买家的草稿。
    this.plainLink = document.querySelector("[data-quote-plain]").cloneNode(true);
    this.plainLink.removeAttribute("data-quote-plain");
    this.plainLink.setAttribute("data-order-plain", "");
    this.plainLink.className = "calculator-inquiry-cta";
    this.plainLink.hidden = true;
    actions.appendChild(this.plainLink);
    this.overview.appendChild(actions);
    this.picker = element("section","order-item-picker");
    this.picker.id = "order-item-picker";
    this.adjustPicker = keepPickerVisible(this.picker);
    this.picker.hidden = true;
    this.overview.after(this.picker);
    this.tableHeading = element("div","order-table-heading");
    this.tableTitle = element("h4","");
    this.tableTitle.id = "order-table-title";
    this.tableHint = element("p", "order-table-hint", t.tableScroll);
    this.tableHint.id = "order-table-hint";
    this.tableHint.hidden = true;
    this.tableWrap = element("div", "order-analyzer__table-wrap");
    this.tableWrap.setAttribute("role","region");
    this.tableWrap.setAttribute("aria-label",t.detailsTitle);
    // 触屏 WebKit 接上键盘时，聚焦可滚动区不一定能用方向键浏览宽表。
    this.tableWrap.addEventListener("keydown", function (event) {
      if (event.target !== this || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (this.scrollWidth <= this.clientWidth + 1) return;
      var step = Math.round(this.clientWidth * 0.7);
      this.scrollLeft += event.key === "ArrowLeft" ? -step : step;
      event.preventDefault();
    });
    var self = this;
    this.tableSwitch = element("button", "order-view-toggle", t.tools[3]);
    this.tableSwitch.type = "button";
    this.tableWrap.id = "order-lines-" + this.index;
    this.tableSwitch.setAttribute("aria-controls", this.tableWrap.id);
    this.tableSwitch.addEventListener("click", function () {
      var full = self.tableWrap.classList.toggle("is-full");
      self.tableSwitch.textContent = t.tools[full ? 2 : 3];
      self.tableWrap.scrollTop = self.tableWrap.scrollLeft = 0;
      self.syncTableScroll();
    });
    this.tableWrap.addEventListener("click", function (event) {
      var toggle = event.target.closest(".order-card-toggle");
      if (!toggle) return;
      var row = toggle.closest("tr");
      var open = row.classList.toggle("is-expanded");
      toggle.setAttribute("aria-expanded", String(open));
      var ref = row.querySelector(".order-card-url");
      if (ref) ref.remove();
      else if (open) {
        var url = self.visibleItems[row.sectionRowIndex]?.referenceUrl;
        if (url) {
          var value = isolatedText(url);
          value.className = "order-card-url";
          toggle.after(value);
        }
      }
    });
    this.tableHeading.append(this.tableTitle,this.tableSwitch,this.tableHint);
    this.results.append(this.tableHeading,this.tableWrap);
    if (window.ResizeObserver) {
      // 提示条显隐会改变整页高度，等本轮尺寸通知结束后再写入，避免 WebKit 观察器回环。
      var tableFrame;
      this.tableObserver = new ResizeObserver(function () {
        cancelAnimationFrame(tableFrame);
        tableFrame = requestAnimationFrame(function () { self.syncTableScroll(); });
      });
      this.tableObserver.observe(this.tableWrap);
    }
    this.root.appendChild(this.results);
    this.manage.hidden = true;
  };

  Analyzer.prototype.confirmFixed = function (parent, labelText, attribute, value, displayValue) {
    var field = element("div", "order-analyzer__fixed-setting");
    field.appendChild(element("span", "", labelText));
    var output = element("strong", "", displayValue);
    field.appendChild(output);
    var input = element("input", "");
    input.type = "hidden";
    input.value = value;
    input.setAttribute(attribute, "");
    input.__displayOutput = output;
    field.appendChild(input);
    parent.appendChild(field);
    return input;
  };

  Analyzer.prototype.setFixedSetting = function (input, value, labels, fixedDisplayValue) {
    input.value = value;
    if (input.__displayOutput) input.__displayOutput.textContent = fixedDisplayValue || labels[value] || value;
  };

  Analyzer.prototype.bind = function () {
    var self = this;
    this.fileInput.addEventListener("change", function () {
      if (self.busy) { self.fileInput.value = ""; return; }
      if (self.fileInput.files.length) self.parseFiles(Array.from(self.fileInput.files), "picker");
    });
    var dropzone = this.root.querySelector("[data-order-dropzone]");
    ["dragenter", "dragover"].forEach(function (name) {
      dropzone.addEventListener(name, function (event) {
        event.preventDefault();
        if (!self.busy) dropzone.classList.add("is-dragging");
      });
    });
    ["dragleave", "drop"].forEach(function (name) {
      dropzone.addEventListener(name, function (event) { event.preventDefault(); dropzone.classList.remove("is-dragging"); });
    });
    dropzone.addEventListener("drop", function (event) {
      if (self.busy) return;
      if (event.dataTransfer.files.length) self.parseFiles(Array.from(event.dataTransfer.files), "drop");
    });
    this.clearButton.addEventListener("click", function () { self.clearSelection(); });
    this.sheetSelect.addEventListener("change", function () { self.selectSheet(self.sheetSelect.value); });
    this.applyButton.addEventListener("click", function () { self.applyMapping(); });
    this.mappingGrid.addEventListener("change", function (event) {
      if (!event.target.matches("select[data-order-column], select[data-order-basis], select[data-measure-check], select[data-order-unit], [data-stock-choice], [data-order-quantity-choice]")) return;
      if (event.target.matches("[data-order-quantity-choice]")) {
        self.mappingGrid.querySelectorAll("select[data-order-column]").forEach(function (select) {
          if (select.dataset.columnIndex === event.target.value) select.value = "qty";
          else if (select.value === "qty") select.value = "";
        });
      }
      if (event.target.matches("[data-stock-choice=visibility],[data-stock-choice=memo]")) {
        var exclude = self.mappingGrid.querySelector("[data-stock-choice=exclude]");
        // 改变隐藏行范围后，原来的确认不包括新发现的异常行。
        if (exclude) exclude.checked = false;
        self.mappingGrid.querySelectorAll("[data-stock-choice=saved]").forEach(function (input) { input.checked = false; });
      }
      if (event.target.matches("[data-order-column]") && event.target.value) self.mappingGrid.querySelectorAll("select[data-order-column]").forEach(function (select) {
        if (select !== event.target && select.value === event.target.value) select.value = "";
      });
      if (event.target.matches("[data-order-column]")) {
        var current = self.currentMapping();
        self.mappingGrid.querySelectorAll("[data-order-quantity-choice]").forEach(function (choice) {
          choice.checked = Number(choice.value) === current.qty;
        });
      }
      // 选择“忽略”也是修改；重新计算前，旧结果不能再带入或导出。
      if (!self.payload || self.deliveryBlocked) return;
      self.deliveryBlocked = self.copy.confirmBeforeExport || self.copy.mappingHelp;
      self.updateDeliveryActions();
      self.setStatus(self.deliveryBlocked, false);
    });
    this.exportButton.addEventListener("click", function () { self.exportReport(); });
    this.importOpen.addEventListener("click", function () {
      if (self.picker.hidden) self.previewItems();
      else self.closePicker();
    });
    var attach = document.querySelector("[data-quote-attach]");
    if (attach && !document.querySelector("[data-order-choice]")) {
      var openItems = element("button","calculator-secondary-button",this.importOpen.textContent);
      openItems.type = "button";
      openItems.hidden = true;
      openItems.setAttribute("data-order-choice","");
      attach.after(openItems);
      openItems.addEventListener("click",function () {
        document.querySelector("[data-quote-cancel]").click();
        self.previewItems();
      });
    }
    this.inquiryLink.addEventListener("click", function (event) {
      if (self.busy || !self.payload || self.deliveryBlocked) { event.preventDefault(); return; }
      if (!window.jabbarQuoteHandoff?.(event)) return;
      if (!self.storeInquiryResult(event)) event.preventDefault();
    });
  };

  Analyzer.prototype.setStatus = function (text, error) {
    if (text === this.copy.ready && this.deliveryBlocked) text = this.deliveryBlocked;
    var failures = this.fileEntries.filter(function (entry) { return !!entry.errorMessage; }).length;
    if (text && !error && this.deliveryBlocked === this.copy.incompleteBlocked && text !== this.copy.parsing && text !== this.copy.loadingLib) {
      // 解析完成不代表全部行列已经读入。混合导入还要保留失败的文件数。
      text = this.deliveryBlocked;
      if (failures) text += " " + replaceVars(this.copy.partialReady, {
        success: this.fileResults.length, total: this.fileEntries.length, failed: failures
      });
      error = true;
    }
    this.status.classList.toggle("has-failures", failures > 0);
    this.status.textContent = text || "";
    this.status.classList.toggle("is-error", Boolean(error));
    this.status.dataset.state = error ? "error" : (text ? "success" : "");
  };

  Analyzer.prototype.setBusy = function (busy) {
    this.busy = Boolean(busy);
    if (busy) this.closePicker();
    this.importOpen.disabled = this.busy;
    this.root.setAttribute("aria-busy", busy ? "true" : "false");
    this.fileInput.disabled = Boolean(busy);
    this.clearButton.disabled = Boolean(busy);
    this.fileList.querySelectorAll("[data-order-file-remove]").forEach(function (button) {
      button.disabled = Boolean(busy);
    });
    this.applyButton.disabled = Boolean(busy);
    this.sheetSelect.disabled = Boolean(busy);
    this.mappingGrid.querySelectorAll("select").forEach(function (select) { select.disabled = Boolean(busy) || select.hasAttribute("data-stock-column"); });
    this.mappingGrid.querySelectorAll("input[data-stock-choice]").forEach(function (box) { box.disabled = Boolean(busy); });
    this.stockOverview.querySelectorAll("button").forEach(function (button) { button.disabled = Boolean(busy); });
    if (busy) {
      this.exportButton.disabled = true;
    } else if (this.payload) {
      this.exportButton.disabled = Boolean(this.deliveryBlocked);
    }
  };

  Analyzer.prototype.ensureWorker = function () {
    var self = this;
    if (this.worker || this.workerFailed || typeof Worker === "undefined") return this.worker;
    try {
      this.worker = new Worker(WORKER_URL);
      this.worker.addEventListener("message", function (event) {
        var message = event.data || {};
        if (message.type === "progress") {
          if (message.stage === "vendor") {
            qa.vendorRequested = true;
            self.setStatus(self.copy.loadingLib, false);
          }
          return;
        }
        var pending = self.workerRequests[message.id];
        if (!pending) return;
        delete self.workerRequests[message.id];
        window.clearTimeout(pending.timer);
        if (message.type === "error") pending.reject(new Error(message.error || "worker_error"));
        else pending.resolve(message.payload);
      });
      this.worker.addEventListener("error", function () {
        self.workerFailed = true;
        Object.keys(self.workerRequests).forEach(function (id) {
          window.clearTimeout(self.workerRequests[id].timer);
          self.workerRequests[id].reject(new Error("worker_failed"));
          delete self.workerRequests[id];
        });
        if (self.worker) self.worker.terminate();
        self.worker = null;
      });
      qa.workerUsed = true;
    } catch (_) {
      this.workerFailed = true;
      this.worker = null;
    }
    return this.worker;
  };

  Analyzer.prototype.workerRequest = function (type, data, transfer) {
    var worker = this.ensureWorker();
    if (!worker) return Promise.reject(new Error("worker_unavailable"));
    var id = ++this.workerSequence;
    var self = this;
    return new Promise(function (resolve, reject) {
      var timer = window.setTimeout(function () {
        if (!self.workerRequests[id]) return;
        delete self.workerRequests[id];
        self.workerFailed = true;
        if (self.worker) self.worker.terminate();
        self.worker = null;
        reject(new Error("worker_timeout"));
      }, WORKER_TIMEOUT_MS);
      self.workerRequests[id] = { resolve: resolve, reject: reject, timer: timer };
      var message = Object.assign({ id: id, type: type }, data || {});
      worker.postMessage(message, transfer || []);
    });
  };

  Analyzer.prototype.ensureFallback = function () {
    var self = this;
    qa.vendorRequested = true;
    this.setStatus(this.copy.loadingLib, false);
    return loadScript(CORE_URL, "jabbar-order-worker-core").then(function () {
      return loadScript(XLSX_URL, "jabbar-order-xlsx");
    }).then(function () {
      if (!window.JabbarOrderWorkerCore || !window.XLSX) throw new Error("fallback_unavailable");
      if (!self.fallbackSession) self.fallbackSession = window.JabbarOrderWorkerCore.createSession();
      qa.fallbackUsed = true;
      return self.fallbackSession;
    });
  };

  Analyzer.prototype.messageForError = function (error) {
    var message = errorText(error).toLowerCase();
    if (message.indexOf("worker_timeout") !== -1) return this.copy.workerTimeout;
    if (message.indexOf("fallback_file_too_large") !== -1) {
      return replaceVars(this.copy.fallbackTooLarge, { mb: Math.floor(MAIN_THREAD_FALLBACK_MAX_BYTES / 1024 / 1024) });
    }
    if (workerInfrastructureFailed(error) || message.indexOf("reader_unavailable") !== -1) return this.copy.readerUnavailable;
    if (message.indexOf("unsupported_file") !== -1) return this.copy.unsupported;
    if (message.indexOf("file_too_large") !== -1) return this.copy.fileTooLarge;
    return this.copy.parseError;
  };

  Analyzer.prototype.resetAnalysis = function () {
    this.layoutResults(false);
    this.itemSelection = null;
    this.closePicker();
    // Infrastructure fallback is scoped to one selection. A later upload must
    // retry the Worker in case a transient load/network failure has recovered.
    this.preferFallback = false;
    this.fileInput.value = "";
    this.fileMeta.textContent = "";
    this.setStatus("", false);
    this.clearButton.hidden = true;
    this.currentFile = null;
    this.currentFiles = [];
    this.fileEntries = [];
    this.fileResults = [];
    this.activeFileIndex = 0;
    this.mappingFileIndex = -1;
    this.isBatchMode = false;
    this.payload = null;
    this.exportCache = null;
    this.deliveryBlocked = "";
    this.mappingDetails.hidden = true;
    this.mappingDetails.open = false;
    this.results.hidden = true;
    this.exportButton.disabled = true;
    this.fileList.hidden = true;
    this.fileList.innerHTML = "";
    this.mappingGrid.innerHTML = "";
    this.headerMeta.textContent = "";
    this.sheetSelect.innerHTML = "";
    this.metrics.innerHTML = "";
    this.warningList.innerHTML = "";
    this.containerVisual.innerHTML = "";
    this.visibleItems = [];
    this.tableWrap.classList.remove("is-full");
    this.tableSwitch.textContent = this.copy.tools[3];
    this.tableWrap.innerHTML = "";
    qa.lastResult = null;
    qa.combinedResult = null;
    qa.fileResults = [];
    qa.fileFailures = [];
    qa.exportPageCount = 0;
    qa.lastError = "";
  };

  Analyzer.prototype.clearSelection = function () {
    if (this.busy) return;
    var fileCount = this.currentFiles.length;
    this.resetAnalysis();
    trackEvent("order_files_cleared", { file_count: fileCount });
    this.fileInput.focus();
  };

  Analyzer.prototype.updateFileMeta = function () {
    var files = this.currentFiles;
    if (!files.length) {
      this.fileMeta.textContent = "";
      this.clearButton.hidden = true;
      return;
    }
    this.fileMeta.textContent = (files.length === 1 ? this.copy.selectedFile : this.copy.selectedFiles) + ": "
      + (files.length === 1 ? files[0].name + " · " + (files[0].size / 1024 / 1024).toFixed(2) + " MB" : files.length);
    this.clearButton.hidden = false;
  };

  Analyzer.prototype.removeFile = function (entryIndex) {
    if (this.busy || entryIndex < 0 || entryIndex >= this.fileEntries.length) return;
    var fileCount = this.fileEntries.length;
    var activeEntry = this.entryForResultIndex(this.activeFileIndex);
    var removedEntry = this.fileEntries[entryIndex];
    this.fileEntries.splice(entryIndex, 1);
    this.currentFiles = this.fileEntries.map(function (entry) { return entry.file; });
    // A FileList cannot be edited in place. Clear its stale picker value while
    // retaining the remaining File objects in currentFiles/fileEntries.
    this.fileInput.value = "";
    trackEvent("order_file_removed", {
      file_count: fileCount,
      remaining_files: this.fileEntries.length,
      file_state: removedEntry.errorMessage ? "error" : (removedEntry.payload ? "ready" : "pending")
    });
    if (!this.fileEntries.length) {
      this.resetAnalysis();
      this.fileInput.focus();
      return;
    }

    this.fileResults = [];
    this.fileEntries.forEach(function (entry) {
      if (!entry.payload) {
        entry.resultIndex = -1;
        return;
      }
      entry.resultIndex = this.fileResults.length;
      this.fileResults.push(entry.payload);
    }, this);
    qa.fileResults = this.fileResults.slice();
    qa.fileFailures = this.fileEntries.reduce(function (failures, entry, index) {
      if (entry.errorCode) failures.push({ index: index, code: entry.errorCode });
      return failures;
    }, []);
    qa.lastError = qa.fileFailures.length ? this.fileEntries.find(function (entry) { return entry.errorCode; }).errorCode : "";
    this.isBatchMode = this.fileEntries.length > 1;
    this.mappingFileIndex = -1;
    this.mappingDetails.hidden = true;
    this.mappingDetails.open = false;
    this.exportCache = null;
    this.updateFileMeta();

    if (!this.fileResults.length) {
      this.layoutResults(false);
      this.payload = null;
      this.deliveryBlocked = this.fileEntries.length === 1 && this.fileEntries[0].errorMessage
        ? this.fileEntries[0].errorMessage : this.copy.batchNoneReady;
      this.results.hidden = true;
      this.exportButton.disabled = true;
      qa.lastResult = null;
      qa.combinedResult = null;
      this.setStatus(this.deliveryBlocked, true);
      this.renderFileList();
    } else {
      this.activeFileIndex = activeEntry && activeEntry !== removedEntry && activeEntry.payload
        ? activeEntry.resultIndex : Math.min(this.activeFileIndex, this.fileResults.length - 1);
      var combined = this.combinePayloads(this.fileResults);
      qa.combinedResult = combined;
      this.acceptPayload(combined);
      var failedCount = qa.fileFailures.length;
      this.setStatus(failedCount
        ? replaceVars(this.copy.partialReady, { success: this.fileResults.length, total: this.fileEntries.length, failed: failedCount })
        : this.isBatchMode
          ? (this.payloadNeedsConfirmation(combined) ? this.copy.confirmBeforeExport : replaceVars(this.copy.combinedReady, { total: this.fileEntries.length }))
          : combined.stockKind && this.deliveryBlocked || this.copy.ready, false);
    }

    var nextIndex = Math.min(entryIndex, this.fileEntries.length - 1);
    var nextRemove = this.fileList.querySelector('[data-order-file-remove][data-file-index="' + nextIndex + '"]');
    if (nextRemove) nextRemove.focus();
  };

  Analyzer.prototype.parseOneFile = async function (file, sheetName) {
    this.currentFile = file;
    qa.lastFile = { name: file.name, size: file.size };
    var canUseMainThread = file.size <= MAIN_THREAD_FALLBACK_MAX_BYTES;
    if (this.preferFallback || typeof Worker === "undefined") {
      if (!canUseMainThread) throw new Error("fallback_file_too_large");
      try {
        var fallbackOnlyBuffer = await file.arrayBuffer();
        var fallbackOnlySession = await this.ensureFallback();
        return fallbackOnlySession.parse(fallbackOnlyBuffer, window.XLSX, file.name, sheetName);
      } catch (fallbackOnlyError) {
        if (workerInfrastructureFailed(fallbackOnlyError)) throw new Error("reader_unavailable:" + errorText(fallbackOnlyError));
        throw fallbackOnlyError;
      }
    }
    if (typeof Worker !== "undefined") {
      var buffer = await file.arrayBuffer();
      // Workbooks are intentionally parsed one at a time. The ArrayBuffer is
      // transferred to the Worker and is not retained on the main thread.
      // Keep a second buffer only below the conservative main-thread limit, so
      // an importScripts/vendor failure can be recovered exactly once.
      var fallbackBuffer = canUseMainThread ? buffer.slice(0) : null;
      if (!this.worker && this.workerFailed) this.workerFailed = false;
      try {
        if (!this.ensureWorker()) throw new Error("worker_unavailable");
        return await this.workerRequest("parse", { buffer: buffer, fileName: file.name, sheetName: sheetName }, [buffer]);
      } catch (workerError) {
        // Timeouts and workbook parse errors are deliberately not retried on
        // the main thread: doing so can freeze the exact browser that timed out.
        if (!workerInfrastructureFailed(workerError)) throw workerError;
        this.preferFallback = true;
        this.workerFailed = true;
        if (this.worker) this.worker.terminate();
        this.worker = null;
        if (!fallbackBuffer) throw new Error("fallback_file_too_large");
        try {
          var recoveredSession = await this.ensureFallback();
          return recoveredSession.parse(fallbackBuffer, window.XLSX, file.name, sheetName);
        } catch (fallbackError) {
          if (workerInfrastructureFailed(fallbackError)) throw new Error("reader_unavailable:" + errorText(fallbackError));
          throw fallbackError;
        }
      }
    }
    throw new Error("worker_unavailable");
  };

  Analyzer.prototype.combinePayloads = function (payloads) {
    if (payloads.length === 1) return payloads[0];
    var amountTotals = {};
    var uniqueProducts = {};
    var warningSet = {};
    var warningCounts = {};
    var pending = {};
    var assumptions = {};
    var metrics = { productRows: 0, uniqueProducts: null, quantity: null, cartons: null, volume: null, weight: null, amounts: [] };
    metrics.knownVolume = null;
    metrics.volumeRows = 0;
    var completeVolume = true;
    var quantities = {};
    var skippedSummaryRows = 0;
    var negativeValuesSkipped = 0;
    var subtotalMismatchCount = 0;
    payloads.forEach(function (payload) {
      var result = payload.result || {};
      var sourceMetrics = result.metrics || {};
      metrics.productRows += Number(sourceMetrics.productRows) || 0;
      ["quantity","carton","weight","amount"].forEach(function (field) {
        var key = field + "Rows";
        var included = field === "amount" ? (sourceMetrics.amounts || []).length :
          field === "quantity" && sourceMetrics.quantities || sourceMetrics[field === "carton" ? "cartons" : field] != null;
        metrics[key] = (metrics[key] || 0) + (included ? sourceMetrics[key] || 0 : 0);
      });
      metrics.volumeRows += sourceMetrics.volumeRows;
      if (sourceMetrics.knownVolume != null) metrics.knownVolume = (metrics.knownVolume || 0) + sourceMetrics.knownVolume;
      if (sourceMetrics.quantities) {
        Object.keys(sourceMetrics.quantities).forEach(function (unit) {
          quantities[unit] = (quantities[unit] || 0) + sourceMetrics.quantities[unit];
        });
      } else if (Number.isFinite(sourceMetrics.quantity)) {
        var kind = ["fixtures","goods"].includes(payload.stockKind) ? payload.stockKind : "other";
        quantities[kind] = (quantities[kind] || 0) + sourceMetrics.quantity;
      }
      ["cartons", "volume", "weight"].forEach(function (key) {
        if (sourceMetrics[key] == null || !Number.isFinite(Number(sourceMetrics[key]))) {
          if (key === "volume") completeVolume = false;
          return;
        }
        metrics[key] = (metrics[key] == null ? 0 : metrics[key]) + Number(sourceMetrics[key]);
      });
      (sourceMetrics.amounts || []).forEach(function (group) {
        var key = group.currency || "UNKNOWN";
        amountTotals[key] = (amountTotals[key] || 0) + Number(group.value || 0);
      });
      (result.items || []).forEach(function (item) {
        var key = normalizeProductKey(item.sku || item.product || "");
        if (item.fixtureSize && key) key += ":" + item.fixtureSize;
        if (key) uniqueProducts[key] = true;
      });
      (result.warnings || []).forEach(function (code) { warningSet[code] = true; });
      Object.keys(result.warningCounts || {}).forEach(function (code) { warningCounts[code] = (warningCounts[code] || 0) + Number(result.warningCounts[code] || 0); });
      Object.keys(result.pending || {}).forEach(function (key) { pending[key] = Boolean(pending[key] || result.pending[key]); });
      Object.keys(result.assumptions || {}).forEach(function (key) { assumptions[key] = Boolean(assumptions[key] || result.assumptions[key]); });
      skippedSummaryRows += Number(result.skippedSummaryRows) || 0;
      negativeValuesSkipped += Number(result.negativeValuesSkipped) || 0;
      subtotalMismatchCount += Number(result.subtotalMismatchCount) || 0;
    });
    if (!completeVolume) metrics.volume = null;
    var units = Object.keys(quantities);
    if (units.length === 1) metrics.quantity = quantities[units[0]];
    if (units.some(function (key) { return key !== "other"; })) metrics.quantities = quantities;
    metrics.uniqueProducts = Object.keys(uniqueProducts).length || null;
    metrics.amounts = Object.keys(amountTotals).sort().map(function (currency) {
      return { currency: currency === "UNKNOWN" ? null : currency, value: amountTotals[currency] };
    });
    return {
      version: VERSION,
      isBatch: true,
      fileName: replaceVars(this.copy.combinedFile, { total: payloads.length }),
      sheetName: "—",
      sheetNames: [],
      headerRow: "—",
      headers: [],
      mapping: {},
      overrides: {
        weightUnit: "kg", volumeUnit: "m3", dimensionUnit: "cm", currency: metrics.amounts.length === 1 ? (metrics.amounts[0].currency || "CNY") : "CNY",
        mappingConfirmed: payloads.every(function (payload) { return payload.overrides && payload.overrides.mappingConfirmed === true; })
      },
      files: payloads,
      result: {
        metrics: metrics,
        pending: pending,
        assumptions: assumptions,
        warnings: Object.keys(warningSet),
        warningCounts: warningCounts,
        skippedSummaryRows: skippedSummaryRows,
        negativeValuesSkipped: negativeValuesSkipped,
        subtotalMismatchCount: subtotalMismatchCount,
        items: []
      }
    };
  };

  // 同一文件可用不同工作表分开采购；只对文件内容和工作表均相同的组要求确认。
  // 以解析结果本身记住选择。换表、重导或改列后会得到新对象，不能沿用旧授权。
  Analyzer.prototype.reviewCopies = function (payload, mappingPending) {
    this.overview.querySelectorAll("[data-copy-review]").forEach(node => node.remove());
    if (!payload.files) return false;
    var self = this, groups = new Map(), words = stockWords(this.lang);
    var approved = this.approvedCopies || (this.approvedCopies = new WeakSet());
    payload.files.forEach(function (file) {
      // 另存为会改动压缩方式和文档属性；优先比较所选工作表的实际内容。
      var contents = file.sheetContentKey || file.contentKey;
      if (!contents) return;
      var key = JSON.stringify([contents,file.sheetName]);
      if (!groups.has(key)) groups.set(key,[]);
      groups.get(key).push(file);
    });
    var pending = false, count = 0;
    groups.forEach(function (files) {
      if (files.length < 2) return;
      var groupIndex = count++;
      var group = element("fieldset","order-analyzer__review-note stock-check");
      var label = element("label","stock-choice"), accept = element("input","");
      group.dataset.copyReview = "";
      group.append(element("legend","",words.duplicate));
      files.forEach(function (file) {
        group.append(element("bdi","",file.fileName + " · " + file.sheetName));
      });
      accept.type = "checkbox";
      accept.disabled = mappingPending;
      accept.checked = files.every(file => approved.has(file));
      pending = pending || !accept.checked;
      accept.addEventListener("change",function () {
        if (self.busy || self.payload !== payload) return;
        files.forEach(file => accept.checked ? approved.add(file) : approved.delete(file));
        self.acceptPayload(payload);
        self.setStatus(self.deliveryBlocked || self.copy.ready,false);
        self.overview.querySelectorAll("[data-copy-review] input")[groupIndex]?.focus({preventScroll:true});
      });
      label.append(accept,words.countCopies);
      group.append(label);
      self.metrics.before(group);
    });
    if (pending) payload.result.pending.duplicates = true;
    return pending;
  };

  Analyzer.prototype.renderFileList = function () {
    var self = this;
    if (!this.fileEntries.length) { this.fileList.hidden = true; this.fileList.innerHTML = ""; return; }
    this.fileList.hidden = false;
    this.fileList.innerHTML = "";
    this.fileList.appendChild(element("h3", "", this.fileEntries.length === 1 ? this.copy.file : this.copy.fileCollection));
    var grid = element("div", "order-analyzer__file-grid");
    this.fileEntries.forEach(function (entry, index) {
      var isActive = entry.resultIndex === self.activeFileIndex && Boolean(entry.payload);
      var item = element("div", "order-analyzer__file-entry" + (isActive ? " is-active" : "") + (entry.errorMessage ? " is-error" : ""));
      item.setAttribute("data-order-file-entry", "");
      var button = element("button", "order-analyzer__file-item" + (isActive ? " is-active" : "") + (entry.errorMessage ? " is-error" : ""));
      button.type = "button";
      button.setAttribute("data-order-file-item", "");
      button.setAttribute("aria-pressed", isActive ? "true" : "false");
      button.disabled = !entry.payload;
      button.appendChild(element("strong", "", entry.file.name));
      if (entry.errorMessage) button.appendChild(element("span", "", replaceVars(self.copy.fileFailed, { reason: entry.errorMessage })));
      else if (!entry.payload) button.appendChild(element("span", "", self.copy.parsing));
      else {
        var metrics = entry.payload.result.metrics;
        button.appendChild(element("span", "", (self.payloadNeedsConfirmation(entry.payload) || !metrics.productRows ? self.copy.needsReview : self.copy.fileReady) + " · " + entry.payload.sheetName + (self.isBatchMode ? " · " + self.copy.productRows + " " + self.formatNumber(metrics.productRows, 0) + " · " + self.copy.quantity + " " + self.quantityText(metrics) : "")));
      }
      button.addEventListener("click", function () {
        if (!entry.payload || self.busy) return;
        if (!self.isBatchMode && !self.manage.hidden) {
          self.tableHeading.style.scrollMarginTop = ((document.querySelector(".site-nav")?.offsetHeight || 0) + 12) + "px";
          self.tableHeading.tabIndex = -1;
          self.tableHeading.focus({preventScroll:true});
          self.tableHeading.scrollIntoView({block:"start"});
          return;
        }
        self.activeFileIndex = entry.resultIndex;
        self.renderFileList();
        self.renderTable(entry.payload.result.items, entry.payload.fileName);
        if (self.isBatchMode && self.payloadNeedsConfirmation(entry.payload)) self.showBatchMapping(entry.resultIndex);
      });
      item.appendChild(button);
      var removeLabel = replaceVars(self.copy.removeFile, { file: entry.file.name });
      // 单个文件只有一个删除入口；多文件才同时提供逐项移除和清空全部。
      var single = !self.manage.hidden && !self.isBatchMode;
      var removeButton = single ? self.clearButton : element("button", "");
      removeButton.replaceChildren();
      removeButton.className = "order-analyzer__file-remove";
      removeButton.type = "button";
      removeButton.disabled = self.busy;
      removeButton.setAttribute("data-order-file-remove", "");
      removeButton.setAttribute("data-file-index", String(index));
      removeButton.setAttribute("aria-label", removeLabel);
      removeButton.setAttribute("title", removeLabel);
      var removeIcon = element("img", "order-analyzer__file-remove-icon");
      removeIcon.src = "/assets/vendor/lucide-trash-2.svg";
      removeIcon.alt = "";
      removeIcon.width = 20;
      removeIcon.height = 20;
      removeIcon.setAttribute("aria-hidden", "true");
      removeButton.appendChild(removeIcon);
      removeButton.appendChild(element("span", "sr-only", removeLabel));
      if (!single) removeButton.addEventListener("click", function () { self.removeFile(index); });
      item.appendChild(removeButton);
      grid.appendChild(item);
    });
    this.fileList.appendChild(grid);
  };

  Analyzer.prototype.entryForResultIndex = function (resultIndex) {
    return this.fileEntries.find(function (entry) { return entry.resultIndex === resultIndex; }) || null;
  };

  Analyzer.prototype.parseFile = function (file) {
    return this.parseFiles(file ? [file] : [], "api");
  };

  Analyzer.prototype.parseFiles = async function (files, selectionMethod) {
    if (this.busy) return null;
    var startedAt = Date.now();
    files = Array.from(files || []);
    trackEvent("order_file_selected", {
      method: selectionMethod || "api",
      file_count: files.length
    });
    this.resetAnalysis();
    if (!files.length) {
      trackEvent("order_parse_error", { error_code: "no_files", file_count: 0, duration_ms: elapsedMilliseconds(startedAt) });
      this.setStatus(this.copy.unsupported, true);
      return null;
    }
    this.currentFiles = files.slice();
    this.updateFileMeta();
    if (files.length > MAX_FILES) {
      qa.lastError = "too_many_files:" + MAX_FILES;
      this.deliveryBlocked = this.copy.tooManyFiles;
      trackEvent("order_parse_error", { error_code: "too_many_files", file_count: files.length, duration_ms: elapsedMilliseconds(startedAt) });
      this.setStatus(this.copy.tooManyFiles, true);
      return null;
    }
    this.fileEntries = files.map(function (file) { return { file: file, payload: null, resultIndex: -1, errorCode: "", errorMessage: "" }; });
    qa.fileFailures = [];
    for (var validationIndex = 0; validationIndex < files.length; validationIndex += 1) {
      var validationFile = files[validationIndex];
      var extension = fileExtension(validationFile.name);
      var validationError = "";
      if (["xlsx", "xls", "xlsm", "csv"].indexOf(extension) === -1) {
        validationError = "unsupported_file";
      } else if (validationFile.size > MAX_FILE_BYTES) {
        validationError = "file_too_large";
      } else if (!validationFile.size) {
        validationError = "parse_failed";
      }
      if (validationError) {
        var validationMessage = this.messageForError(new Error(validationError));
        this.fileEntries[validationIndex].errorCode = validationError;
        this.fileEntries[validationIndex].errorMessage = validationMessage;
        qa.fileFailures.push({ index: validationIndex, code: validationError });
        qa.lastError = validationError + ":" + validationFile.name;
        trackEvent("order_parse_error", { error_code: validationError, file_count: files.length, duration_ms: elapsedMilliseconds(startedAt) });
      }
    }
    this.renderFileList();
    this.setBusy(true);
    qa.fileResults = [];
    qa.queueActive = 0;
    qa.queueMaxConcurrent = 0;
    try {
      for (var index = 0; index < files.length; index += 1) {
        if (this.fileEntries[index].errorCode) continue;
        this.setStatus(replaceVars(this.copy.parsingBatch, { current: index + 1, total: files.length }), false);
        qa.queueActive = 1;
        qa.queueMaxConcurrent = Math.max(qa.queueMaxConcurrent, qa.queueActive);
        try {
          var payload = await this.parseOneFile(files[index]);
          this.fileEntries[index].payload = payload;
          this.fileEntries[index].resultIndex = this.fileResults.length;
          this.fileResults.push(payload);
          qa.fileResults = this.fileResults.slice();
        } catch (fileError) {
          var fileErrorText = errorText(fileError);
          var fileErrorCode = safeErrorCode(fileErrorText, "parse_failed");
          var localizedError = this.messageForError(fileError);
          this.fileEntries[index].errorCode = fileErrorCode;
          this.fileEntries[index].errorMessage = localizedError;
          qa.fileFailures.push({ index: index, code: fileErrorCode });
          qa.lastError = fileErrorText;
          trackEvent("order_parse_error", {
            error_code: fileErrorCode,
            file_count: files.length,
            successful_files: this.fileResults.length,
            duration_ms: elapsedMilliseconds(startedAt)
          });
        }
        qa.queueActive = 0;
        this.renderFileList();
        // Yield between files so progress remains responsive on mobile.
        await new Promise(function (resolve) { window.setTimeout(resolve, 0); });
      }
      if (!this.fileResults.length) {
        this.deliveryBlocked = files.length === 1 && this.fileEntries[0].errorMessage
          ? this.fileEntries[0].errorMessage : this.copy.batchNoneReady;
        this.results.hidden = true;
        this.mappingDetails.hidden = true;
        this.setStatus(this.deliveryBlocked, true);
        return null;
      }
      this.isBatchMode = files.length > 1;
      this.activeFileIndex = 0;
      var combined = this.combinePayloads(this.fileResults);
      qa.combinedResult = combined;
      this.acceptPayload(combined);
      this.renderFileList();
      var failedCount = qa.fileFailures.length;
      this.setStatus(failedCount
        ? replaceVars(this.copy.partialReady, { success: this.fileResults.length, total: files.length, failed: failedCount })
        : this.isBatchMode
          ? (this.payloadNeedsConfirmation(combined) ? this.copy.confirmBeforeExport : replaceVars(this.copy.combinedReady, { total: files.length }))
          : combined.stockKind && this.deliveryBlocked || this.copy.ready, false);
      if (!failedCount || this.deliveryBlocked === this.copy.incompleteBlocked) this.revealResult();
      trackEvent("order_parse_success", {
        file_count: files.length,
        successful_files: this.fileResults.length,
        failed_files: failedCount,
        batch: this.isBatchMode ? "yes" : "no",
        duration_ms: elapsedMilliseconds(startedAt),
        worker_mode: qa.fallbackUsed ? "fallback" : "worker"
      });
      return combined;
    } catch (error) {
      qa.queueActive = 0;
      var errorMessage = error && error.message ? error.message : String(error);
      qa.lastError = errorMessage;
      this.deliveryBlocked = this.messageForError(error);
      trackEvent("order_parse_error", {
        error_code: safeErrorCode(errorMessage, "parse_failed"),
        file_count: files.length,
        duration_ms: elapsedMilliseconds(startedAt)
      });
      this.setStatus(this.deliveryBlocked, true);
      return null;
    } finally {
      this.setBusy(false);
    }
  };

  Analyzer.prototype.selectSheet = async function (sheetName) {
    if (!this.payload || this.busy) return;
    var index = this.isBatchMode ? this.mappingFileIndex : 0;
    var entry = this.entryForResultIndex(index);
    if (!entry || !entry.payload.sheetNames.includes(sheetName)) return;
    this.setBusy(true);
    this.setStatus(this.copy.parsing, false);
    try {
      var payload;
      if (this.currentFile !== entry.file) payload = await this.parseOneFile(entry.file, sheetName);
      else if (this.worker && !this.workerFailed) payload = await this.workerRequest("sheet", { sheetName: sheetName });
      else payload = this.fallbackSession.selectSheet(sheetName, window.XLSX);
      if (this.isBatchMode) this.replaceBatchEntry(index, payload);
      else this.acceptPayload(payload);
      this.setStatus(payload.stockKind && this.deliveryBlocked || this.copy.ready, false);
    } catch (error) {
      qa.lastError = errorText(error);
      this.currentFile = null;
      this.sheetSelect.value = entry.payload.sheetName;
      this.setStatus(this.messageForError(error), true);
    } finally { this.setBusy(false); }
  };

  Analyzer.prototype.replaceBatchEntry = function (index, payload) {
    this.entryForResultIndex(index).payload = payload;
    this.fileResults[index] = payload;
    qa.fileResults = this.fileResults.slice();
    qa.combinedResult = this.combinePayloads(this.fileResults);
    this.acceptPayload(qa.combinedResult);
  };

  Analyzer.prototype.currentMapping = function () {
    var mapping = {};
    this.mappingGrid.querySelectorAll("select[data-order-column]").forEach(function (select) {
      if (select.value) mapping[select.value] = Number(select.dataset.columnIndex);
    });
    return mapping;
  };

  Analyzer.prototype.currentOverrides = function () {
    var memo = this.mappingGrid.querySelector("[data-stock-choice=memo]:checked");
    return {
      ...(memo ? {stockNoteColumn:Number(memo.value)} : {}),
      weightUnit: this.weightUnitSelect.value,
      volumeUnit: this.volumeUnitSelect.value,
      dimensionUnit: this.dimensionUnitSelect.value,
      confirmedSheet: this.sheetSelect.value,
      savedCells: Array.from(this.mappingGrid.querySelectorAll("[data-stock-choice=saved]:checked"), input => input.value),
      excludeStockIssues: !!this.mappingGrid.querySelector("[data-stock-choice=exclude]:checked"),
      stockVisibility: this.mappingGrid.querySelector("[data-stock-choice=visibility]:checked")?.value || "",
      orderUnits: Object.fromEntries(Array.from(this.mappingGrid.querySelectorAll("[data-order-unit]"), function (el) {
        return [el.dataset.orderUnit, el.value];
      })),
      measures: Object.fromEntries(Array.from(this.mappingGrid.querySelectorAll("[data-measure-check]"), function (el) {
        return [el.dataset.measureCheck, el.value];
      })),
      dimensionBasis: this.mappingGrid.querySelector("[data-order-basis]")?.value || "",
      currency: this.currencySelect.value,
      mappingConfirmed: true
    };
  };

  Analyzer.prototype.applyMapping = async function () {
    if (!this.payload) return;
    this.setBusy(true);
    this.setStatus(this.copy.parsing, false);
    try {
      var mapping = this.currentMapping();
      var overrides = this.currentOverrides();
      var payload;
      if (this.isBatchMode) {
        var targetIndex = this.mappingFileIndex;
        var targetEntry = this.entryForResultIndex(targetIndex);
        if (targetIndex < 0 || !targetEntry) throw new Error("batch_mapping_target_missing");
        // Re-open only the selected workbook in the single reusable worker
        // session, then apply its confirmed column meanings. Files are still
        // processed strictly one at a time and no workbook buffer is retained.
        await this.parseOneFile(targetEntry.file, targetEntry.payload.sheetName);
        if (this.worker && !this.workerFailed) payload = await this.workerRequest("remap", { mapping: mapping, overrides: overrides });
        else payload = this.fallbackSession.remap(mapping, overrides);
        this.replaceBatchEntry(targetIndex, payload);
        this.setStatus(this.payloadNeedsConfirmation(this.payload) ? this.copy.confirmBeforeExport : replaceVars(this.copy.combinedReady, { total: this.fileResults.length }), false);
        this.revealResult();
        return;
      }
      var singleEntry = this.fileEntries.length === 1 ? this.fileEntries[0] : null;
      if (singleEntry && this.currentFile !== singleEntry.file) await this.parseOneFile(singleEntry.file, singleEntry.payload.sheetName);
      if (this.worker && !this.workerFailed) payload = await this.workerRequest("remap", { mapping: mapping, overrides: overrides });
      else payload = this.fallbackSession.remap(mapping, overrides);
      this.acceptPayload(payload);
      this.setStatus(payload.stockKind && this.deliveryBlocked || this.copy.ready, false);
      this.revealResult();
    } catch (error) {
      qa.lastError = errorText(error);
      this.setStatus(this.messageForError(error), true);
    } finally { this.setBusy(false); }
  };

  Analyzer.prototype.acceptPayload = function (payload, preserveMappingControls) {
    document.querySelector("[data-excel-reselect]")?.remove();
    this.payload = payload;
    this.exportCache = null;
    qa.lastResult = payload;
    if (!this.isBatchMode) {
      this.fileResults = [payload];
      if (this.fileEntries[0]) this.fileEntries[0].payload = payload;
      qa.fileResults = this.fileResults.slice();
      qa.combinedResult = payload;
    }
    this.mappingDetails.hidden = this.isBatchMode;
    this.results.hidden = false;
    if (!this.isBatchMode && !preserveMappingControls) {
      this.renderSheetControl(payload);
      this.renderMapping(payload);
    }
    if (!this.isBatchMode) this.headerMeta.textContent = this.sheetMeta(payload);
    var pending = payload.result.pending || {};
    var warningCodes = payload.result.warnings || [];
    var incomplete = warningCodes.indexOf("rows_truncated") !== -1 || warningCodes.indexOf("columns_truncated") !== -1;
    var negativeValues = warningCodes.indexOf("negative_values_skipped") !== -1;
    if (payload.files) delete pending.duplicates;
    var needsConfirmation = payload.overrides.mappingConfirmed !== true
      || Object.keys(pending).some(function (key) { return Boolean(pending[key]); });
    var duplicateReview = this.reviewCopies(payload,needsConfirmation);
    this.deliveryBlocked = negativeValues
      ? (this.copy.negativeBlocked || this.copy.confirmBeforeExport || this.copy.mappingHelp)
      : incomplete
      ? (this.copy.incompleteBlocked || this.copy.mappingHelp)
      : (needsConfirmation || !payload.result.metrics.productRows ? (this.copy.confirmBeforeExport || this.copy.mappingHelp) : "");
    if (!this.deliveryBlocked && duplicateReview) this.deliveryBlocked = stockWords(this.lang).duplicate;
    var template = false;
    if (!payload.result.metrics.productRows && warningCodes.every(function (code) { return code === "no_product_rows"; })) {
      template = payload.sheetNames.length === 2 && payload.sheetNames[0] === payload.sheetName &&
        Object.values(TEMPLATE_LABELS).some(function (names) { return names.slice(0, 2).includes(payload.sheetName); });
      this.deliveryBlocked = reviewCopy[this.lang][template ? 4 : 5];
    }
    this.mappingDetails.open = !this.isBatchMode && Boolean(this.deliveryBlocked) && (payload.result.metrics.productRows > 0 || !template);
    this.updateDeliveryActions();
    this.layoutResults(!this.deliveryBlocked);
    this.renderResult(payload);
    this.renderFileList();
    if (this.isBatchMode && needsConfirmation) this.showBatchMapping(this.mappingFileIndex);
  };

  // 使用同一套文件按钮。只有可以报价了，才把文件管理缩到结果旁。
  Analyzer.prototype.layoutResults = function (ready) {
    this.root.classList.toggle("has-order", ready);
    this.root.classList.toggle("has-batch", ready && this.isBatchMode);
    this.manage.hidden = !ready;
    if ((!ready || this.isBatchMode) && this.clearButton.hasAttribute("data-order-file-remove")) {
      this.clearButton.className = "order-analyzer__clear-files";
      this.clearButton.textContent = this.copy.clearFiles;
      ["data-order-file-remove","data-file-index","aria-label","title"].forEach(function (key) {
        this.clearButton.removeAttribute(key);
      },this);
      this.upload.appendChild(this.clearButton);
    }
    this.upload.querySelector(".order-analyzer__upload-copy").textContent = ready ? this.copy.tools[0] : this.copy.dropLead;
    if (ready && !this.manage.contains(this.upload)) {
      this.manage.append(this.fileList, this.upload);
    } else if (!ready && this.manage.contains(this.upload)) {
      this.root.querySelector(".order-analyzer__header").after(this.upload);
      this.status.after(this.fileList);
    }
  };

  Analyzer.prototype.revealResult = function () {
    var target = this.mappingDetails.open ? this.mappingDetails : this.results;
    // 行列被截断时先让买家看到拆表要求，不能直接跳到下方的列设置。
    if (this.deliveryBlocked === this.copy.incompleteBlocked) target = this.status;
    if (!target.offsetHeight || this.results.hidden || !this.payload) return;
    var top = (document.querySelector(".site-nav")?.getBoundingClientRect().bottom || 0) + 10;
    var box = target.getBoundingClientRect();
    if (box.top < top || box.bottom > innerHeight) {
      target.style.scrollMarginTop = top + "px";
      target.scrollIntoView({block:"start",behavior:"instant"});
    }
  };

  Analyzer.prototype.updateDeliveryActions = function () {
    this.itemSelection = null;
    this.closePicker();
    var stock = this.payload?.stockKind || this.payload?.files?.some(function (file) { return file.stockKind; });
    this.summaryAction.firstChild.textContent = stock ? stockWords(this.lang).summaryOnly : (IMPORT_COPY[this.lang] || IMPORT_COPY.en)[0];
    this.importOpen.hidden = this.summaryAction.hidden = Boolean(this.deliveryBlocked);
    this.exportButton.disabled = Boolean(this.deliveryBlocked || this.busy);
    this.inquiryLink.hidden = Boolean(this.deliveryBlocked);
    this.plainLink.hidden = !this.deliveryBlocked;
    if (this.deliveryBlocked) {
      this.inquiryLink.removeAttribute("href");
      this.inquiryLink.setAttribute("aria-disabled", "true");
    } else {
      this.inquiryLink.href = this.lang === "zh" ? "/inquiry/" : "/" + this.lang + "/inquiry/";
      this.inquiryLink.removeAttribute("aria-disabled");
    }
  };

  Analyzer.prototype.payloadNeedsConfirmation = function (payload) {
    if (!payload || !payload.result) return false;
    var pending = payload.result.pending || {};
    return !payload.overrides || payload.overrides.mappingConfirmed !== true
      || Object.keys(pending).some(function (key) { return Boolean(pending[key]); });
  };

  Analyzer.prototype.showBatchMapping = function (preferredIndex) {
    if (!this.isBatchMode) return false;
    var index = Number.isInteger(preferredIndex) && this.payloadNeedsConfirmation(this.fileResults[preferredIndex])
      ? preferredIndex
      : this.fileResults.findIndex(this.payloadNeedsConfirmation.bind(this));
    if (index < 0) {
      this.mappingFileIndex = -1;
      this.mappingDetails.hidden = true;
      this.mappingDetails.open = false;
      return false;
    }
    var payload = this.fileResults[index];
    this.mappingFileIndex = index;
    this.activeFileIndex = index;
    this.mappingDetails.hidden = false;
    this.mappingDetails.open = true;
    this.renderSheetControl(payload);
    this.headerMeta.textContent = this.sheetMeta(payload) + " · " + payload.fileName;
    this.renderMapping(payload);
    this.renderTable(payload.result.items, payload.fileName);
    this.renderFileList();
    return true;
  };

  Analyzer.prototype.sheetMeta = function (payload) {
    var m = payload.result.metrics;
    return this.copy.headerRow + ": " + payload.headerRow + " · " + this.copy.productRows + ": " +
      this.formatNumber(m.productRows, 0) + " · " + this.copy.quantity + ": " + this.quantityText(m);
  };

  Analyzer.prototype.renderSheetControl = function (payload) {
    var tip = stockTip(payload, this.lang);
    var self = this, words = stockWords(this.lang);
    if (payload.reservedCells?.length) tip += " " + words.reserved + ": " + payload.reservedCells.join(", ");
    this.sheetNotice.textContent = [payload.result.pending.sheet && this.copy.checkSheet,tip].filter(Boolean).join(" ");
    this.sheetNotice.hidden = !this.sheetNotice.textContent;
    this.stockOverview.hidden = !payload.stockSheets?.length;
    this.stockOverview.replaceChildren();
    (payload.stockSheets || []).forEach(function (sheet) {
      var button = element("button",""), selected = sheet.name === payload.sheetName;
      button.type = "button";
      button.disabled = self.busy;
      button.setAttribute("aria-pressed",String(selected));
      button.append(element("bdi","",sheet.name), element("span","",[
        words.filled + ": " + self.formatNumber(sheet.filled,0),
        sheet.hidden && words.hidden + ": " + self.formatNumber(sheet.hidden,0),
        sheet.invalid && self.copy.needsReview + ": " + self.formatNumber(sheet.invalid,0)
      ].filter(Boolean).join(" · ")));
      button.onclick = function () {
        if (selected || self.busy) return;
        self.sheetSelect.value = sheet.name;
        self.sheetSelect.dispatchEvent(new Event("change",{bubbles:true}));
      };
      self.stockOverview.append(button);
    });
    this.sheetSelect.innerHTML = "";
    this.sheetSelect.disabled = this.busy;
    payload.sheetNames.forEach(function (name) { var node = option(name, name); node.selected = name === payload.sheetName; this.sheetSelect.appendChild(node); }, this);
  };

  Analyzer.prototype.renderMapping = function (payload) {
    var self = this;
    var reverse = {};
    Object.keys(payload.mapping || {}).forEach(function (field) { reverse[payload.mapping[field]] = field; });
    this.mappingGrid.innerHTML = "";
    var checks = payload.result.basisChecks || [];
    if (payload.quantityChoices?.length) {
      var choices = element("fieldset","order-analyzer__review-note stock-check");
      choices.append(element("legend","",this.copy.pickQuantity));
      payload.quantityChoices.forEach(function (column) {
        var label=element("label","stock-choice"), input=element("input","");
        input.type="radio";
        input.name="order-quantity-column";
        input.dataset.orderQuantityChoice="";
        input.value=column.index;
        input.checked=payload.mapping.qty===column.index;
        var description=element("span","");
        var total=column.total==null ? self.copy.needsReview : self.formatNumber(column.total,0) +
          (column.unit ? " " + window.JabbarOrderSubtotals.unitName(self.locale,column.unit) : "");
        description.append(isolatedText(column.column)," · ",isolatedText(column.label),element("br",""),
          isolatedText(column.address + ": " + (column.sample || "—"))," · ",self.copy.quantity,": ",isolatedText(total));
        label.append(input,description);
        choices.append(label);
      });
      this.mappingGrid.append(choices);
    }
    if (payload.result.quantityIssues?.length) {
      var messages = stockWords(this.lang);
      var review = element("section","order-analyzer__review-note stock-check");
      review.append(element("strong","",payload.sheetName + " · " + this.copy.needsReview));
      var list = element("ul","stock-problems");
      payload.result.quantityIssues.forEach(function (problem) {
        var item = element("li","");
        item.append(isolatedText(problem.address)," · ",isolatedText(problem.field)," · ",
          messages[problem.kind]," · ",isolatedText(problem.raw));
        list.append(item);
      });
      review.append(list);
      this.mappingGrid.append(review);
    }
    (payload.result.unitChecks || []).forEach(function (check) {
      var label = element("label","order-analyzer__mapping-item");
      label.append(self.copy.fields.qtyUnit + " · ",isolatedText(check.address)," · ",isolatedText(check.sample || "—"));
      var select = element("select","");
      select.dataset.orderUnit = check.id;
      select.append(option("",self.copy.needsReview));
      ["goods","dozen","pack","cartons","fixtures"].forEach(function (unit) {
        select.append(option(unit,window.JabbarOrderSubtotals.unitName(self.locale,unit)));
      });
      select.value = check.unit;
      label.append(select);
      self.mappingGrid.append(label);
    });
    if (payload.stockNoteColumns?.length) {
      var memoWords = stockWords(this.lang);
      var notes = element("fieldset","order-analyzer__review-note stock-check");
      notes.append(element("legend","",memoWords.pickMemo));
      payload.stockNoteColumns.concat({index:-1,label:memoWords.noMemo}).forEach(function (column) {
        var label = element("label","stock-choice"), input = element("input","");
        input.type = "radio";
        input.name = "stock-note-column";
        input.dataset.stockChoice = "memo";
        input.value = String(column.index);
        input.checked = payload.stockNoteColumn === column.index;
        label.append(input,element("bdi","",[column.column,column.label,column.preview].filter(Boolean).join(" · ")));
        notes.append(label);
      });
      this.mappingGrid.append(notes);
    }
    if (payload.stockHidden?.length) {
      var visibility = stockWords(this.lang);
      var group = element("fieldset","order-analyzer__review-note stock-check");
      group.append(element("legend","",payload.sheetName + " · " + visibility.hidden + " (" + payload.stockHidden.length + ")"));
      var hiddenRows = element("ul","stock-problems");
      payload.stockHidden.forEach(function (row) {
        var item = element("li","");
        item.append(isolatedText(row.address)," · ",isolatedText(row.raw || (row.kind ? visibility[row.kind] : self.formatNumber(row.quantity,0))));
        hiddenRows.append(item);
      });
      group.append(hiddenRows);
      ["visible","all"].forEach(function (choice) {
        var label = element("label","stock-choice"), input = element("input","");
        input.type = "radio";
        input.name = "stock-visibility";
        input.dataset.stockChoice = "visibility";
        input.value = choice;
        input.checked = payload.overrides.stockVisibility === choice;
        label.append(input,visibility[choice]);
        group.append(label);
      });
      this.mappingGrid.append(group);
    }
    if (payload.stockIssues?.length || payload.stockFormulas?.length) {
      var words = stockWords(this.lang);
      var warning = element("section","order-analyzer__review-note stock-check");
      var unit = payload.stockKind === "goods" ? words.units : words.racks;
      var formulas = payload.stockFormulas || [];
      warning.append(element("strong","",payload.sheetName + " · " + this.copy.needsReview + " (" + (payload.stockIssues.length + formulas.length) + ")"));
      var problems = element("ul","stock-problems");
      payload.stockIssues.forEach(function (problem) {
        var line = element("li","");
        line.append(isolatedText(problem.address), " · ", problem.kind === "integer" ? self.copy.quantity : words[problem.kind]);
        if (problem.field) line.append(" · ",isolatedText(problem.field));
        if (problem.raw) line.append(" · ",isolatedText(problem.raw));
        if (problem.kind === "currency" || problem.kind === "stockUnit") line.append(" · ",self.copy.quantity + " (" + unit + ")");
        problems.append(line);
      });
      if (problems.childElementCount) warning.append(problems);
      if (formulas.length) {
        warning.append(element("p","",words.verify));
        formulas.forEach(function (row) {
          var choice = element("label","stock-choice"), check = element("input","");
          check.type = "checkbox";
          check.dataset.stockChoice = "saved";
          check.value = row.address;
          check.checked = !!payload.overrides.savedCells?.includes(row.address);
          var caption = element("span","");
          caption.append(isolatedText(row.address)," · ",words.saved," · ",isolatedText(self.formatNumber(row.quantity,0)+" "+unit));
          choice.append(check,caption);
          warning.append(choice);
        });
      }
      if (payload.stockIssues.some(function (p) { return p.kind === "integer"; })) warning.append(element("p","",words.integer));
      if (payload.stockIssues.some(function (p) { return p.kind === "error" || p.kind === "uncalculated"; })) warning.append(element("p","",words.retry));
      var acknowledge = element("label","stock-choice"), skip = element("input","");
      skip.type = "checkbox";
      skip.dataset.stockChoice = "exclude";
      skip.checked = payload.overrides.excludeStockIssues === true;
      acknowledge.append(skip, formulas.length ? words.skipUnverified : words.exclude);
      warning.append(acknowledge);
      this.mappingGrid.append(warning);
    }
    if (checks.length) this.mappingGrid.appendChild(element("p", "order-analyzer__review-note", this.copy.checkBasis));
    checks.forEach(function (check) {
      var name = check.cells.join(", ") + (check.count > check.cells.length ? " … (" + check.count + ")" : "");
      var column = payload.headers.find(function (h) { return h.index === check.column; });
      var label = element("label", "order-analyzer__mapping-item", name + (column ? " · " + column.label : ""));
      var exampleBox = element("small","order-basis-preview");
      var select = element("select", "");
      select.dataset.measureCheck = check.id;
      select.appendChild(option("", self.copy.needsReview));
      check.fields.forEach(function (field, index) {
        var total = check.totals[index];
        var unit = check.unit.replace(/3$/, "³");
        var numeric = function (number) { return self.formatNumber(number, 6) + " " + unit; };
        // 左侧永远给原单元格的数值。只在按箱或按件时列出乘数与计算后的行合计。
        var formula = numeric(check.value);
        if (!field.startsWith("total")) {
          formula += total == null ? " × ?" : " × " + self.formatNumber(check.factors[index], 3) + " = " + numeric(total);
        }
        var line = element("span","",self.copy.fields[field] + ": ");
        if (check.count > 1) line.prepend(isolatedText(check.cells[0])," · ");
        line.appendChild(isolatedText(formula));
        exampleBox.appendChild(line);
        select.appendChild(option(field, self.copy.fields[field] + " · " + "\u2066" + formula + "\u2069"));
      });
      select.value = payload.overrides.measures?.[check.id] || "";
      label.appendChild(exampleBox);
      label.appendChild(select);
      self.mappingGrid.appendChild(label);
    });
    if (payload.result.needsDimensionBasis) {
      var labels = this.copy.basis;
      var basisLabel = element("label", "order-analyzer__mapping-item", labels[0]);
      var basis = element("select", "");
      basis.setAttribute("data-order-basis", "");
      basis.appendChild(option("", this.copy.autoPending));
      basis.appendChild(option("cartons", labels[1] + " × " + this.copy.cartons));
      basis.appendChild(option("quantity", labels[2] + " × " + this.copy.quantity));
      basis.value = payload.overrides.dimensionBasis || "";
      basisLabel.appendChild(basis);
      this.mappingGrid.appendChild(basisLabel);
    }
    payload.headers.forEach(function (header) {
      var label = element("label", "order-analyzer__mapping-item", header.column + " · " + header.label);
      var select = element("select", "");
      select.setAttribute("data-order-column", "");
      select.dataset.columnIndex = header.index;
      select.appendChild(option("", self.copy.ignore));
      FIELD_KEYS.forEach(function (field) { select.appendChild(option(field, self.copy.fields[field] || EN.fields[field] || field)); });
      select.value = reverse[header.index] || "";
      if (payload.stockKind) {
        select.setAttribute("data-stock-column", "");
        select.disabled = true;
        if (select.value === "sku") select.selectedOptions[0].textContent = header.label;
      }
      label.appendChild(select);
      self.mappingGrid.appendChild(label);
    });
    this.setFixedSetting(this.weightUnitSelect, payload.overrides.weightUnit || "kg", { kg: "kg", g: "g", lb: "lb", t: "t" }, "kg");
    this.setFixedSetting(this.volumeUnitSelect, payload.overrides.volumeUnit || "m3", { m3: "m³ / CBM", cm3: "cm³", l: "L", ft3: "ft³" }, "m³ / CBM");
    var axisLabels = payload.result.axisLabels || [];
    var dimensionLabel = axisLabels.some(Boolean) ? axisLabels.map(function (unit) { return unit && unit !== "UNKNOWN" ? unit : "—"; }).join(" × ") : null;
    this.setFixedSetting(this.dimensionUnitSelect, payload.overrides.dimensionUnit || "cm", {}, dimensionLabel);
    var detectedCurrency = payload.overrides.currency || "CNY";
    var currencies = payload.result.metrics.amounts.map(function (group) { return group.currency; }).filter(Boolean);
    this.setFixedSetting(this.currencySelect, detectedCurrency, { CNY: "CNY / RMB" }, payload.result.pending.currency ? this.copy.currencyPending
      : currencies.length && (currencies.length !== 1 || currencies[0] !== "CNY") ? currencies.join(" / ") : null);
  };

  Analyzer.prototype.formatNumber = function (value, digits) {
    if (value == null || !Number.isFinite(Number(value))) return this.copy.missing;
    if (digits >= 3 && window.JabbarOrderVolume?.metric) return window.JabbarOrderVolume.metric(Number(value), this.locale, digits);
    return Number(value).toLocaleString(this.locale, { maximumFractionDigits: digits == null ? 2 : digits, minimumFractionDigits: 0 });
  };

  Analyzer.prototype.amountText = function (groups) {
    var self = this;
    if (!groups || !groups.length) return this.copy.missing;
    return groups.map(function (group) { return (group.currency ? group.currency + " " : "") + self.formatNumber(group.value, 2) + (group.currency ? "" : " · " + self.copy.currencyPending); }).join(" / ");
  };

  Analyzer.prototype.metric = function (label, value, isolateLtr) {
    var card = element("div", "order-analyzer__metric");
    // 小屏只缩短完整总量的标题；“已知小计 1/2”等范围限定必须原样保留。
    var short = {
      zh:["行数","商品种类","总数量","总箱数","总体积","总重量","总金额"],
      en:["Rows","Products","Quantity","Cartons","Volume","Weight","Value"],
      es:["Filas","Productos","Cantidad","Cajas","Volumen","Peso","Importe"],
      ar:["الصفوف","المنتجات","الكمية","الكراتين","الحجم","الوزن","القيمة"],
      fr:["Lignes","Produits","Quantité","Cartons","Volume","Poids","Montant"],
      pt:["Linhas","Produtos","Quantidade","Caixas","Volume","Peso","Valor"],
      ru:["Строки","Товары","Кол-во","Коробки","Объём","Вес","Сумма"],
      de:["Zeilen","Artikel","Menge","Kartons","Volumen","Gewicht","Wert"],
      it:["Righe","Prodotti","Quantità","Cartoni","Volume","Peso","Importo"],
      tr:["Satır","Ürün","Miktar","Koli","Hacim","Ağırlık","Tutar"]
    }[this.lang];
    var index = ["productRows","uniqueProducts","quantity","cartons","volume","weight","amount"]
      .findIndex(function (key) { return this.copy[key] === label; }, this);
    var caption = element("span", "", label);
    if (short && index >= 0 && short[index] !== label) {
      caption.replaceChildren(element("span","order-label-long",label),element("abbr","order-label-short",short[index]));
      caption.lastChild.title = label;
    }
    card.appendChild(caption);
    var output = element("strong", "");
    if (isolateLtr) output.appendChild(isolatedText(value));
    else output.textContent = value;
    card.appendChild(output);
    this.metrics.appendChild(card);
  };

  Analyzer.prototype.containerEstimate = function (volume, pending) {
    var t = this.copy;
    if (!Number.isFinite(volume) || volume <= 0) return { label: window.JabbarOrderVolume.assess(this.locale, 0, 0, null).unavailable,
      capacity: null, percent: null, volume: null, count: 0, loads: [], loadIndexes: [], pending: false };
    var numericVolume = Number(volume);
    var value = Number.isFinite(numericVolume) ? Math.max(0, numericVolume) : 0;
    var count = Math.max(1, Math.ceil((value - CONTAINER_EPSILON_CBM) / CONTAINER_CAPACITY_CBM));
    var renderedCount = Math.min(count, MAX_CONTAINER_BARS);
    var loads = [];
    var loadIndexes = [];
    for (var index = 0; index < renderedCount; index += 1) {
      var containerIndex = count > MAX_CONTAINER_BARS && index === renderedCount - 1 ? count - 1 : index;
      var remaining = value - containerIndex * CONTAINER_CAPACITY_CBM;
      var load = remaining >= CONTAINER_CAPACITY_CBM
        ? 100
        : remaining <= 0 ? 0 : remaining / CONTAINER_CAPACITY_CBM * 100;
      loads.push(Math.max(0, Math.min(100, load)));
      loadIndexes.push(containerIndex);
    }
    var result;
    if (value <= 8) result = { label: t.lcl, capacity: CONTAINER_CAPACITY_CBM };
    else if (count === 1) result = { label: t.fortyHq, capacity: CONTAINER_CAPACITY_CBM };
    else result = { label: replaceVars(t.containerCount, { n: count }), capacity: count * CONTAINER_CAPACITY_CBM };
    result.count = count;
    result.loads = loads;
    result.loadIndexes = loadIndexes;
    result.loadsTruncated = count > MAX_CONTAINER_BARS;
    result.percent = loads[loads.length - 1] || 0;
    result.pending = Boolean(pending);
    result.volume = value;
    return result;
  };

  Analyzer.prototype.visibleContainerLoads = function (estimate, limit) {
    var loads = estimate && Array.isArray(estimate.loads) ? estimate.loads : [];
    var indexes = estimate && Array.isArray(estimate.loadIndexes) && estimate.loadIndexes.length === loads.length
      ? estimate.loadIndexes : loads.map(function (_, index) { return index; });
    var maximum = Math.max(1, Math.floor(Number(limit) || loads.length));
    var selected = loads.map(function (load, index) { return { percent: load, index: indexes[index] }; });
    if (selected.length > maximum) selected = selected.slice(0, maximum - 1).concat(selected.slice(-1));
    return selected;
  };

  Analyzer.prototype.volumeState = function (metrics) {
    return window.JabbarOrderVolume.assess(this.locale, metrics.productRows, metrics.volumeRows, metrics.knownVolume);
  };

  Analyzer.prototype.volumeDisplay = function (metrics) {
    return metrics.knownVolume == null ? this.copy.missing : this.formatNumber(metrics.knownVolume, 3) + " m³";
  };

  Analyzer.prototype.quotePreview = function () {
    var m = this.payload.result.metrics;
    var policy = this.volumeState(m);
    return [
      m.cartons == null ? this.copy.productRows + ": " + this.formatNumber(m.productRows, 0)
        : this.totalLabel(m, 5, this.copy.cartons) + ": " + this.formatNumber(m.cartons, 2),
      m.knownVolume != null && (policy.complete ? "" : policy.known + ": ") + this.volumeDisplay(m),
      m.amounts.length > 0 && this.totalLabel(m, 8, this.copy.amount) + ": " + this.amountText(m.amounts)
    ];
  };

  Analyzer.prototype.renderContainer = function (estimate, policy) {
    var loads = this.visibleContainerLoads(estimate, MAX_CONTAINER_BARS);
    var header = element("div", "order-analyzer__container-head");
    header.appendChild(element("strong", "order-analyzer__container-title", this.copy.containerTitle));
    header.appendChild(element("span", "num-mono order-analyzer__container-volume", estimate.volume == null ? "—" : (policy ? policy.bufferLabel + ": " : "") + this.formatNumber(estimate.volume, 3) + " m³"));

    var grid = element("div", "order-analyzer__container-grid");
    var builder = window.JabbarContainerVisual;
    loads.forEach(function (entry, position) {
      var safePct = Math.max(0, Math.min(100, entry.percent || 0));
      var loadedVolume = Math.min(CONTAINER_CAPACITY_CBM, Math.max(0, Number(estimate.volume || 0) - entry.index * CONTAINER_CAPACITY_CBM));
      var capacityText = this.copy.fortyHq + " " + (entry.index + 1) + "/" + estimate.count + " · " + window.JabbarOrderVolume.loadVolume(loadedVolume, this.locale) + " / " + CONTAINER_CAPACITY_CBM + " m³";
      if (builder && typeof builder.createCard === "function") {
        grid.appendChild(builder.createCard({
          percentage: safePct,
          index: entry.index,
          capacityText: capacityText,
          title: this.copy.containerTitle,
          primary: position === 0
        }));
        return;
      }
      var fallback = element("p", "order-analyzer__container-fallback", "#" + (entry.index + 1) + " · " + window.JabbarOrderVolume.percentText(safePct) + " · " + capacityText);
      fallback.dir = "ltr";
      fallback.setAttribute("data-container-load", String(safePct));
      fallback.setAttribute("data-container-index", String(entry.index));
      fallback.setAttribute("role", "progressbar");
      fallback.setAttribute("aria-valuemin", "0");
      fallback.setAttribute("aria-valuemax", "100");
      fallback.setAttribute("aria-valuenow", String(safePct));
      fallback.setAttribute("aria-valuetext", window.JabbarOrderVolume.percentText(safePct) + " · " + capacityText);
      grid.appendChild(fallback);
    }, this);

    var footer = element("div", "order-analyzer__container-summary");
    footer.appendChild(element("strong", "", estimate.label));
    if (policy) footer.appendChild(element("small", "calculator-volume-scope", policy.coverage));
    var scope = document.querySelector("[data-volume-scope]")?.textContent;
    if (scope) footer.appendChild(element("small", "calculator-volume-scope", scope));
    if (estimate.pending) footer.appendChild(element("span", "order-analyzer__container-pending", this.copy.provisional));
    this.containerVisual.replaceChildren(header, grid, footer);
  };

  Analyzer.prototype.totalLabel = function (metrics, index, title) {
    var helper = window.JabbarOrderSubtotals;
    return helper ? helper.label(this.locale, index, metrics.productRows, helper.partial(metrics), title) : title;
  };

  Analyzer.prototype.renderResult = function (payload) {
    var result = payload.result;
    var metrics = result.metrics;
    this.metrics.innerHTML = "";
    var empty = !metrics.productRows;
    this.resultHeading.textContent = this.copy.resultTitle;
    this.exportButton.hidden = empty;
    this.metrics.hidden = this.containerVisual.hidden = this.tableHeading.hidden = this.tableWrap.hidden = empty;
    if (empty && result.warnings.every(function (code) { return code === "no_product_rows"; })) {
      this.resultHeading.textContent = this.deliveryBlocked;
      this.warningList.hidden = true;
      this.warningList.replaceChildren();
      this.containerVisual.replaceChildren();
      this.tableWrap.replaceChildren();
      return;
    }
    this.metric(this.copy.productRows, this.formatNumber(metrics.productRows, 0));
    this.metric(this.copy.uniqueProducts, this.formatNumber(metrics.uniqueProducts, 0));
    var uncertain = {};
    if (result.pending.numericFormat || result.pending.cellFormat) (payload.files || [payload]).forEach(function (file) {
      file.result.items.forEach(function (item) { Object.assign(uncertain,item.uncertain); });
    });
    var checkQuantity = result.pending.quantityValue || result.pending.packing || uncertain.quantity ||
      uncertain.piecesPerCarton || uncertain.piecesPerPack;
    this.metric(this.totalLabel(metrics, 4, this.copy.quantity), checkQuantity ? this.copy.needsReview : this.quantityText(metrics));
    this.metric(this.totalLabel(metrics, 5, this.copy.cartons), uncertain.cartons ? this.copy.needsReview : this.formatNumber(metrics.cartons, 2));
    var policy = this.volumeState(metrics);
    var pending = result.pending;
    var unclearVolume = metrics.knownVolume == null && (uncertain.volume || pending.volumeConflict || pending.dimensionValue || pending.dimensionBasis || pending.dimensionUnit);
    var unclearAmount = pending.numericFormat || pending.percent || uncertain.unitPrice || uncertain.cartonPrice || uncertain.directAmount || (!metrics.amounts.length &&
      (pending.priceBasis || pending.priceConflict || pending.priceRange || pending.currency || pending.quantityValue || pending.packing));
    this.metric(policy.complete || unclearVolume ? this.copy.volume : policy.known,
      unclearVolume ? this.copy.needsReview : this.volumeDisplay(metrics) + (pending.volumeUnit ? " · " + this.copy.unitPending : ""));
    this.metric(this.totalLabel(metrics, 7, this.copy.weight), metrics.weight == null
      ? (uncertain.weight || pending.weightConflict || metrics.weightRows || pending.measure ? this.copy.needsReview : this.copy.missing)
      : this.formatNumber(metrics.weight, 2) + " kg" + (pending.weightUnit ? " · " + this.copy.unitPending : ""));
    this.metric(this.totalLabel(metrics, 8, this.copy.amount), unclearAmount ? this.copy.needsReview : this.amountText(metrics.amounts), Boolean(metrics.amounts.length));
    this.warningList.innerHTML = "";
    var warningCodes = result.warnings || [];
    if (!warningCodes.length) this.warningList.hidden = true;
    else {
      this.warningList.hidden = false;
      warningCodes.forEach(function (code) {
        var message = (this.copy.warnings && this.copy.warnings[code]) || EN.warnings[code] || code;
        var count = result.warningCounts && result.warningCounts[code];
        if (code === "price_by_pack") {
          var packs = new Set();
          (payload.files || [payload]).forEach(function (f) {
            f.result.items.forEach(function (item) {
              if (item.unitPrice != null && item.priceBasis > 1) packs.add(item.priceBasis);
            });
          });
          count = Array.from(packs).join(" / ");
        }
        var cells = (payload.files || [payload]).map(function (file) {
          var refs = file.result.issueCells && file.result.issueCells[code];
          return refs && refs.length ? (payload.isBatch ? file.fileName + ": " : "") + refs.join(", ") : "";
        }).filter(Boolean);
        var note = element("li", "", replaceVars(message, { n: count == null ? "" : count }) + (cells.length ? " " + cells.join("; ") : ""));
        if (code === "source_total_pending" || code === "source_currency_pending" || code === "numeric_format_pending") {
          (payload.files || [payload]).forEach(function (file) {
            var add = function (value) {
              var line = element("div", "order-analyzer__comparison");
              if (payload.isBatch) line.append(element("bdi", "", file.fileName), ": ");
              var comparison = element("bdi", "", value);
              comparison.dir = "ltr";
              line.appendChild(comparison);
              note.appendChild(line);
            };
            var number = function (value) { return this.formatNumber(value, 6); }.bind(this);
            if (code === "numeric_format_pending") {
              (file.result.numericExamples || []).forEach(function (example) {
                var parts = example.raw.match(/^\s*(\d{1,3})[.,](\d{3})\s*$/);
                var options = parts ? " → " + Number(parts[1]) + "." + parts[2] + " / " + Number(parts[1] + parts[2]) : "";
                add(example.cell + ": " + example.raw + options);
              });
            } else if (code === "source_total_pending") {
              (file.result.comparisons || []).forEach(function (c) {
                add(c.first + " × " + number(c.count) + " = " + number(c.expected) + " " + c.unit +
                  " ≠ " + c.second + (c.secondCount ? " × " + number(c.secondCount) : "") + " = " + number(c.total) + " " + c.unit);
              });
            } else {
              file.result.items.filter(function (row) { return row.amount != null && !row.currency; }).slice(0, 4).forEach(function (row) {
                add("#" + row.row + ": " + number(row.amount) + " · " + this.copy.currencyPending);
              }, this);
            }
          }, this);
        }
        this.warningList.appendChild(note);
      }, this);
    }
    var estimate = this.containerEstimate(policy.buffer, result.pending.volumeUnit);
    this.renderContainer(estimate, policy);
    var detailPayload = this.fileResults[this.activeFileIndex] || payload;
    this.renderTable(detailPayload.result.items, detailPayload.fileName);
  };

  // 汇总与明细复用同一行描述，报价只提供商品、数量和可验证的单位，不复制工作簿或链接。
  function purchaseLine(entry, lang) {
    var t = IMPORT_COPY[lang] || IMPORT_COPY.en;
    var row = entry.row;
    var product = [row.product, row.sku && row.sku !== row.product ? (entry.stock ? "" : "SKU: ") + row.sku : ""].filter(Boolean).join(" · ");
    var referenceUrl = row.referenceUrl || "";
    if (/^www\./i.test(referenceUrl)) referenceUrl = "https://" + referenceUrl;
    else referenceUrl = referenceUrl.replace(/^https?(?=:\/\/)/i, function (s) { return s.toLowerCase(); });
    // 网站备货表的单位由工作表定义，不能依赖买家是否给数字设置了 Excel 显示格式。
    var key = entry.stock || row.orderUnit;
    var unit = key ? window.JabbarOrderSubtotals.unitName(lang,key) : row.pieceUnit ? t[7] : "";
    var quantity = row.quantity != null ? String(row.quantity) + (unit ? " " + unit : "") :
      row.cartons != null ? String(row.cartons) + " " + t[8] : "";
    return { product:product, referenceUrl:referenceUrl, quantity:quantity };
  }

  Analyzer.prototype.singleQuoteLine = function (metrics) {
    if (metrics.quantityRows !== 1 || !(metrics.quantity > 0) || this.payload.files?.length > 1) return;
    var file = this.payload;
    if (!file.stockKind && metrics.productRows !== 1) return;
    var row = file.result.items.find(function (item) { return item.quantity > 0; });
    if (!row || row.quantity !== metrics.quantity) return;
    var unit = file.stockKind || row.orderUnit || (row.pieceUnit ? "goods" : "");
    if (!unit || metrics.quantities?.[unit] !== row.quantity) return;
    var line = purchaseLine({row:row,stock:file.stockKind},this.lang);
    if (!line.product || line.product.length > 300 || /[\r\n]/.test(line.product)) return;
    return {product:line.product, quantity:line.quantity, unit:unit};
  };

  Analyzer.prototype.inquiryProductText = function () {
    var names = [];
    var seen = {};
    (this.fileResults.length ? this.fileResults : [this.payload]).forEach(function (payload) {
      ((payload && payload.result && payload.result.items) || []).forEach(function (item) {
        if (payload.stockKind && !(item.quantity > 0)) return;
        var name = String(item.product || item.sku || "").trim();
        var key = normalizeProductKey(name);
        if (!name || seen[key]) return;
        seen[key] = true;
        names.push(name);
      });
    });
    var value = names.slice(0, 3).join(" / ");
    if (names.length > 3) value += " +" + (names.length - 3);
    return value.slice(0, 120);
  };

  Analyzer.prototype.inquiryFileText = function () {
    var files = (this.fileResults.length ? this.fileResults : [this.payload]).map(function (item) { return item && item.fileName; }).filter(Boolean);
    var text = files.slice(0, 5).join(", ");
    return (files.length > 5 ? text + " +" + (files.length - 5) : text) || this.payload.fileName || "";
  };

  Analyzer.prototype.quantityText = function (metrics) {
    return window.JabbarOrderSubtotals?.quantities?.(this.locale,metrics.quantities) || this.formatNumber(metrics.quantity,2);
  };
  Analyzer.prototype.inquiryReport = function () {
    var metrics = this.payload.result.metrics;
    var quoteLine = this.singleQuoteLine(metrics);
    return { kind: "order", file: this.inquiryFileText(), count: this.volumeState(metrics).count, coveredRows: metrics.volumeRows,
      ...(quoteLine ? {quoteLine:quoteLine} : {}),
      coverage: window.JabbarOrderSubtotals.partial(metrics),
      ...(metrics.quantities ? {quantities:metrics.quantities} : {}),
      values: [metrics.productRows, metrics.uniqueProducts, metrics.quantity, metrics.cartons, metrics.knownVolume, metrics.weight],
      amounts: metrics.amounts.map(function (a) { return { currency: a.currency || "", value: a.value }; }) };
  };

  Analyzer.prototype.inquirySummary = function (report) {
    if (!this.payload || !this.payload.result) return "";
    var scope = document.querySelector("[data-volume-scope]")?.textContent;
    return window.JabbarOrderVolume.format(this.locale, report || this.inquiryReport(), scope ? " · " + scope : "");
  };

  // 每个复选框绑定当前文件、工作表和原行。切表、换页或重建清单后旧节点自动失效。
  function keepPickerVisible(picker) {
    var anchor, frame, timer, resize, view = window.visualViewport;
    function stop() {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
      resize?.disconnect();
    }
    function forget() { stop(); anchor = null; }
    function remember(event) {
      if (!picker.contains(event.target)) return forget();
      stop();
      anchor = event.target.closest("input, button, a[href], summary");
    }
    document.addEventListener("focusin",remember);
    picker.addEventListener("change",function (event) {
      // 只看已选时，旧的复选框可能已被移除，不能覆盖新行的焦点。
      if (picker.contains(event.target)) remember(event);
    });
    window.addEventListener("keydown",function (event) {
      if (["PageUp","PageDown","Home","End","ArrowUp","ArrowDown"].includes(event.key)) forget();
    });
    ["pointerdown","touchmove","wheel"].forEach(function (type) {
      window.addEventListener(type,forget,{passive:true});
    });
    function moved() {
      stop();
      var target = anchor;
      if (!target || !picker.contains(target) || picker.hidden) return;
      function adjust() {
        if (anchor !== target || !target.isConnected || target.disabled || (view && view.scale !== 1)) return;
        var rect = target.getBoundingClientRect();
        if (!rect.height) return;
        var top = Math.max(document.querySelector("header.site-nav")?.getBoundingClientRect().bottom || 0,view?.offsetTop || 0) + 10;
        var bottom = (view ? view.offsetTop + view.height : innerHeight) - 10;
        var panes = window.viewport?.segments;
        var bands = panes?.length === 2 && panes[1].top > 0
          ? [[top,Math.min(bottom,panes[0].bottom-10)],[Math.max(top,panes[1].top+10),bottom]] : [[top,bottom]];
        var row = target.closest(".order-item-line")?.getBoundingClientRect();
        var best;
        bands.forEach(function (band) {
          var room = band[1]-band[0];
          if (rect.height > room) return;
          var box = row && row.height <= room ? row : rect;
          var dy = Math.min(box.top-band[0],Math.max(0,box.bottom-band[1]));
          if (scrollY+dy < -1 || scrollY+dy+innerHeight > document.documentElement.scrollHeight+1) return;
          if (best === undefined || Math.abs(dy)<Math.abs(best)) best = dy;
        });
        if (Math.abs(best)>=1) window.scrollBy({top:best,behavior:"instant"});
      }
      frame = requestAnimationFrame(function () { frame = requestAnimationFrame(adjust); });
      if (window.ResizeObserver) {
        resize = new ResizeObserver(adjust);
        resize.observe(picker);
        resize.observe(document.body);
      }
      timer = setTimeout(function () { adjust(); stop(); },450);
    }
    window.addEventListener("resize",moved);
    view?.addEventListener("resize",moved);
    return moved;
  }

  Analyzer.prototype.closePicker = function () {
    this.picker.hidden = true;
    this.picker.replaceChildren();
    this.importOpen.setAttribute("aria-expanded","false");
    this.importOpen.textContent = this.copy.tools[1];
  };

  function malformedReference(value) {
    // 查询参数可以含嵌套 URL 或编码空格；只在路径中把 %20 当作粘贴边界。
    var path = value.split(/[?#]/,1)[0];
    var boundary = /[\s,，;；、。](?:https?:\/\/|www\.|(?:[a-z\d-]+\.)+[a-z]{2,63}(?=[:/?#])|(?:[a-z\d-]+\.)+(?:com|cn|net|org|co|shop|store|io)(?=$|\s))/i;
    return /^https?:\/\/(?:https?:\/\/|[/\\])/i.test(path) || /^https?:\/\/.*[a-z\d._~-]https?:\/\//i.test(path) ||
      boundary.test(value) || boundary.test(path.replace(/%20/gi," "));
  }

  // 只传经逐行确认的商品。选择部分商品时，不带整张表的估算或文件内容。
  Analyzer.prototype.previewItems = function () {
    if (this.busy || this.deliveryBlocked || !this.payload) return;
    var self = this, source = this.payload, t = IMPORT_COPY[this.lang] || IMPORT_COPY.en;
    var files = source.files || [source], entries = [];
    var words = stockWords(this.lang);
    var previous = this.itemSelection;
    var state = this.itemSelection = previous || {chosen:new Set(), page:0};
    var chosen = state.chosen;
    files.forEach(function (file) {
      file.result.items.forEach(function (row) { entries.push({file:file.fileName,row:row,stock:file.stockKind,source:file}); });
    });
    function productLine(entry) { return purchaseLine(entry,self.lang); }
    // 只拆分解析器生成的尺寸后缀。导入、备注和草稿仍使用完整的 productLine。
    function previewName(name,entry,line) {
      var row = entry.row, size = row.fixtureSize, title = row.product || "";
      var split = title.lastIndexOf(" · ");
      if (!size || split < 0 || !title.endsWith(size)) {
        name.append(element("bdi","",line.product || "—"));
        return;
      }
      var product = element("strong","stock-name",title.slice(0,split));
      product.dir = "auto";
      var measure = element("span","stock-measure",title.slice(split+3,-size.length));
      measure.dir = "ltr";
      var dimensions = isolatedText(size);
      dimensions.className = "stock-dimensions";
      // 超长尺寸只在轴之间换行，末轴与 mm 始终在一起。
      if (size.length > 16) {
        dimensions.replaceChildren();
        size.split("×").forEach(function (axis,i) {
          dimensions.append(element("span","",(i ? "×" : "") + axis));
        });
      }
      measure.append(dimensions);
      name.append(product,measure);
      if (row.sku && row.sku !== row.product) name.append(element("bdi","stock-sku",row.sku));
    }
    var linkHelp = {
      zh: "每格只填一个完整商品链接，最多 500 个字符。",
      en: "Use one complete product link per cell, up to 500 characters.",
      es: "Introduce un solo enlace de producto completo por celda, de hasta 500 caracteres.",
      ar: "ضع رابط منتج كاملًا واحدًا فقط في كل خلية، بحد أقصى ٥٠٠ حرف.",
      fr: "Indiquez un seul lien produit complet par cellule (500 caractères maximum).",
      pt: "Insira um único link completo de produto por célula, com até 500 caracteres.",
      ru: "Укажите в ячейке одну полную ссылку на товар, не более 500 символов.",
      de: "Pro Zelle nur einen vollständigen Produktlink mit höchstens 500 Zeichen eingeben.",
      it: "Inserisci un solo link completo al prodotto per cella, fino a 500 caratteri.",
      tr: "Her hücreye en fazla 500 karakterlik tek bir tam ürün bağlantısı girin."
    }[this.lang];
    function validName(line) {
      return line.product && line.product.length <= 300 && !/[\r\n\t]/.test(line.product);
    }
    function eligible(line) {
      if (!validName(line)) return false;
      if (!line.referenceUrl) return true;
      // 与询价页 referenceError 保持一致；不能让一格多链接或过长原文作废整批选择。
      if (line.referenceUrl.length > 500 || !/^https?:\/\//i.test(line.referenceUrl) || /[\s\\]/.test(line.referenceUrl)) return false;
      if (malformedReference(line.referenceUrl)) return false;
      try {
        var link = new URL(line.referenceUrl);
        return link.hostname && !link.username && !link.password && link.href.length <= 500;
      } catch (_) { return false; }
    }
    function button(label, handler) {
      var control = element("button","",label);
      control.type = "button";
      control.addEventListener("click",handler);
      return control;
    }
    function valid() {
      return !self.busy && !self.deliveryBlocked && source === self.payload && !self.picker.hidden &&
        chosen.size > 0 && chosen.size <= 10 && (!attach.checked || selectedNotes().join("\n").length <= 1500);
    }
    var page = state.page, pageSize = 10;
    if (!previous) {
      var defaults = [];
      entries.forEach(function (entry,i) {
        if (entry.stock ? !(entry.row.quantity > 0) : entries.length > 10) return;
        if (!entry.row.differentLink && eligible(productLine(entry))) defaults.push(i);
      });
      if (defaults.length <= 10) defaults.forEach(function (i) { chosen.add(i); });
    }
    var picker = this.picker;
    var noteChoice = element("label","stock-choice"), attach = element("input","");
    var noteLabel = element("span",""), noteCount = entries.filter(function (e) { return e.row.memo; }).length;
    attach.type = "checkbox";
    attach.dataset.stockNotes = "";
    attach.checked = !!state.attach;
    attach.onchange = function () { state.attach = attach.checked; sync(); };
    noteChoice.append(attach,noteLabel);
    noteChoice.hidden = !noteCount;
    function selectedNotes() {
      return Array.from(chosen).filter(function (i) { return entries[i].row.memo; }).sort(function (a,b) { return a-b; })
        .map(function (i) { return productLine(entries[i]).product + ": " + entries[i].row.memo; });
    }
    var heading = element("h4","",t[1]);
    heading.tabIndex = -1;
    var list = element("div","order-item-lines");
    var counter = element("strong","order-item-count");
    counter.setAttribute("role","status");
    var message = element("small","order-item-error");
    message.setAttribute("role","alert");
    var apply = element("a","order-item-apply calculator-inquiry-cta",t[4]);
    apply.setAttribute("data-order-import","");
    var cancel = button(t[11],function () { self.closePicker(); self.importOpen.focus(); });
    var nav = element("div","order-item-pages");
    var overview = element("div","stock-totals");
    var groups = new Map();
    var exclusions = element("div","stock-excluded"), excludedCount = 0;
    files.forEach(function (file) {
      if (!file.stockKind) return;
      var block = element("section","stock-tally");
      var top = element("strong","",words.reconcile + " · " + (files.length > 1 ? file.fileName + " · " : "") + file.sheetName);
      var counts = element("div","stock-counts");
      // 同一行可能有多个错误格；跨文件同名格则是不同的行。
      var reasons = element("section","stock-reasons"), omitted = new Set();
      function explain(reason, addresses) {
        if (!addresses?.length) return;
        addresses.forEach(function (address) { omitted.add(address.replace(/^[A-Z]+/,"")); });
        var note = element("div","");
        note.append(isolatedText(addresses.join(", ")), " · ", reason);
        reasons.append(note);
      }
      explain(words.reserved,file.reservedCells);
      var byKind = new Map();
      (file.stockExcluded || []).forEach(function (issue) {
        if (!byKind.has(issue.kind)) byKind.set(issue.kind,[]);
        byKind.get(issue.kind).push(issue.address);
      });
      byKind.forEach(function (addresses,kind) {
        explain(words.omitted + " · " + (words[kind] || self.copy.needsReview),addresses);
      });
      var unit = file.stockKind === "goods" ? words.units : words.racks;
      var label = function (v) { return self.formatNumber(v,0) + " " + unit; };
      if (file.stockHidden?.length && file.overrides.stockVisibility !== "all") {
        var hidden = file.stockHidden.reduce(function (s,r) { return s + (r.quantity || 0); },0);
        explain(words.hidden + " · " + words.omitted + ": " + label(hidden),file.stockHidden.map(function (row) { return row.address; }));
      }
      var allowed = 0;
      entries.forEach(function (entry,index) {
        if (entry.source !== file || !(entry.row.quantity > 0)) return;
        var line = productLine(entry);
        if (eligible(line)) { allowed += entry.row.quantity; return; }
        omitted.add(String(entry.row.row));
        var why = !line.product ? words.missingId : validName(line) ? linkHelp : t[5];
        var jump = button("#" + entry.row.row + " · " + label(entry.row.quantity) + " · " + why,function () {
          state.only = false;
          page = Math.floor(index/pageSize);
          render();
          var row = list.children[index%pageSize];
          row.tabIndex = -1;
          row.focus({preventScroll:true});
          row.scrollIntoView({block:"center",behavior:"instant"});
        });
        reasons.append(jump);
      });
      if (omitted.size) {
        excludedCount += omitted.size;
        if (files.length > 1) reasons.prepend(element("bdi","",file.fileName + " · " + file.sheetName));
        exclusions.append(reasons);
      }
      var rest = element("small","");
      [words.sheetSum,words.allowed,words.chosen].forEach(function (text,i) {
        var cell = element("div","");
        cell.append(element("small","",text),element("bdi","",label([file.stockTotal,allowed,0][i])));
        counts.append(cell);
      });
      block.append(top,counts,rest);
      overview.append(block);
      groups.set(file,function (n) {
        counts.lastChild.lastChild.textContent = label(n);
        rest.textContent = n < allowed ? words.notChosen + ": " + label(allowed - n) : "";
      });
    });
    overview.hidden = !groups.size;
    var filter = button(words.onlySelected,function () {
      state.only = !state.only;
      page = 0;
      render();
    });
    filter.className = "stock-selected-only";
    filter.hidden = !groups.size;
    var back = button(t[9],function () { page--; render(); });
    var forward = button(t[10],function () { page++; render(); });
    var number = element("bdi","");
    nav.append(back,number,forward);
    nav.hidden = entries.length <= pageSize;
    var actions = element("div","order-item-actions");
    var primary = element("div","order-item-primary");
    var bottom = apply.cloneNode(true);
    bottom.removeAttribute("data-order-import");
    bottom.setAttribute("data-order-import-end","");
    var selection = counter;
    if (groups.size) {
      counter.id = "stock-selection-count";
      [apply,bottom].forEach(function (link) { link.setAttribute("aria-describedby",counter.id); });
      if (excludedCount) {
        selection = element("details","stock-selection");
        var summary = element("summary","");
        summary.append(counter," ",element("span","",words.reasons));
        selection.append(summary,exclusions);
      }
    }
    primary.append(selection,apply,message);
    actions.append(cancel);
    function sync() {
      var quantities = new Map();
      groups.forEach(function (update,file) {
        var n = 0;
        chosen.forEach(function (index) { if (entries[index].source === file) n += entries[index].row.quantity; });
        update(n);
        var unit = file.stockKind === "goods" ? words.units : words.racks;
        quantities.set(unit,(quantities.get(unit) || 0) + n);
      });
      filter.textContent = state.only ? words.allRows : words.onlySelected;
      filter.setAttribute("aria-pressed",String(!!state.only));
      filter.disabled = !chosen.size && !state.only;
      var notes = selectedNotes(), length = notes.join("\n").length;
      noteLabel.textContent = words.attach + " (" + notes.length + "/" + noteCount + ") · " + (length > 1500 ? ">1500" : length + "/1500");
      attach.disabled = !notes.length;
      if (!notes.length) state.attach = attach.checked = false;
      message.textContent = attach.checked && length > 1500 ? words.tooLong : "";
      var count = self.formatNumber(chosen.size,0);
      if (groups.size) {
        var parts = [replaceVars(words.selected,{n:count})];
        quantities.forEach(function (n,unit) { parts.push(self.formatNumber(n,0) + " " + unit); });
        var other = Array.from(chosen).filter(function (index) { return !entries[index].stock; }).length;
        if (other) parts.push(replaceVars(words.otherItems,{n:self.formatNumber(other,0)}));
        counter.textContent = parts.join(" · ") + (excludedCount ? (self.lang === "zh" ? "，" : " · ") +
          replaceVars(words.excluded,{n:self.formatNumber(excludedCount,0)}) : "");
      } else counter.textContent = replaceVars(t[3],{n:count,all:self.formatNumber(entries.length,0)});
      list.querySelectorAll("input").forEach(function (box) {
        box.disabled = box.dataset.invalid === "true" || !box.checked && chosen.size >= 10;
      });
      [apply,bottom].forEach(function (link) {
        if (valid()) link.href = self.inquiryLink.href;
        else link.removeAttribute("href");
        link.setAttribute("aria-disabled",String(!valid()));
        link.textContent = (groups.size ? words.importSelected : t[4]) + " (" + count + ")";
      });
    }
    function render(focusRow) {
      state.page = page;
      list.replaceChildren();
      back.disabled = page === 0;
      var indexes = state.only ? Array.from(chosen).sort(function (a,b) { return a-b; }) : entries.map(function (_,i) { return i; });
      nav.hidden = indexes.length <= pageSize;
      forward.disabled = (page+1)*pageSize >= indexes.length;
      number.textContent = self.formatNumber(page+1,0) + " / " + self.formatNumber(Math.ceil(indexes.length/pageSize),0);
      var start = page * pageSize;
      // 短清单只保留上方主操作；长页仍可从末尾直接带入。
      if (indexes.slice(start,start+pageSize).length > 3) actions.prepend(bottom);
      else bottom.remove();
      indexes.slice(start,start+pageSize).forEach(function (index) {
        var entry = entries[index], line = productLine(entry);
        var label = element("label","order-item-line");
        var box = element("input","");
        box.type = "checkbox";
        box.checked = chosen.has(index);
        var notOrdered = entry.stock && !(entry.row.quantity > 0);
        var selectable = !notOrdered && eligible(line);
        box.dataset.invalid = String(!selectable);
        box.addEventListener("change",function () {
          if (box.checked && selectable && chosen.size < 10) chosen.add(index);
          else { box.checked = false; chosen.delete(index); }
          if (state.only) {
            // 取消后就近续选；最后一项回到全部列表中同一份文件的原行。
            var next = indexes.indexOf(index) - start;
            if (!chosen.size) {
              state.only = false;
              page = Math.floor(index / pageSize);
              next = index % pageSize;
            }
            render(next);
            return;
          }
          sync();
        });
        var name = element("span","");
        name.appendChild(element("small","",(files.length > 1 ? entry.file + " · " : "") + "#" + self.formatNumber(entry.row.row,0)));
        previewName(name,entry,line);
        if (entry.row.hidden) name.appendChild(element("small","order-item-error",words.hidden));
        if (entry.row.savedAtCell) name.append(element("small","order-item-error",entry.row.savedAtCell+" · "+words.saved));
        if (entry.row.memo) name.appendChild(element("small","stock-note",words.memo + ": " + entry.row.memo));
        if (entry.row.differentLink) {
          var warning = element("small","order-item-error",self.copy.needsReview + ": ");
          warning.append(isolatedText(entry.row.differentLink), " →");
          name.appendChild(warning);
        }
        if (line.referenceUrl) name.appendChild(isolatedText(line.referenceUrl));
        if (!selectable) name.appendChild(element("small",notOrdered ? "" : "order-item-error",notOrdered ? words.skip : entry.stock && !line.product ? words.missingId : validName(line) && linkHelp || t[5]));
        label.append(box,name,element("bdi","",line.quantity || "—"));
        list.appendChild(label);
      });
      sync();
      if (focusRow != null && list.children.length) {
        var nextBox = list.children[Math.min(focusRow,list.children.length-1)].querySelector("input");
        nextBox.focus({preventScroll:true});
        self.adjustPicker();
        return;
      }
      // 翻页后同屏留出关闭预览和导入两个操作；短横屏或长提示放不下时优先显示标题与选品区。
      var top = (document.querySelector(".site-nav")?.getBoundingClientRect().bottom || 0) + 12;
      var toggle = self.importOpen.getBoundingClientRect();
      var title = heading.getBoundingClientRect();
      var gap = title.top - toggle.top;
      if (toggle.height && gap > 0 && toggle.left < title.right && toggle.right > title.left &&
          apply.getBoundingClientRect().bottom - toggle.top <= window.innerHeight - top - 12) {
        top += gap;
      }
      heading.style.scrollMarginTop = top + "px";
      heading.focus({preventScroll:true});
      heading.scrollIntoView({block:"start",behavior:"instant"});
    }
    function importChosen(event) {
      if (!valid() || !window.jabbarQuoteHandoff?.(event)) { event.preventDefault(); return; }
      var lines = Array.from(chosen).sort(function (a,b) { return a-b; }).map(function (i) {
        var line = productLine(entries[i]);
        if (attach.checked && entries[i].row.memo) line.memo = entries[i].row.memo;
        return line;
      });
      var handoff = { savedAt:Date.now(), kind:"excel-items-v1", items:lines };
      try {
        var raw = JSON.stringify(handoff);
        window.sessionStorage.setItem("jabbarCalcResult",raw);
        if (window.sessionStorage.getItem("jabbarCalcResult") !== raw) throw new Error();
      } catch (_) {
        event.preventDefault();
        message.textContent = t[6];
        message.scrollIntoView({block:"center"});
        return;
      }
      trackEvent("calculator_inquiry", { method:"excel_items", file_count:files.length });
    }
    apply.addEventListener("click",importChosen);
    bottom.addEventListener("click",importChosen);
    var stockHints = Array.from(new Set(files.map(function (file) { return stockTip(file, self.lang); }))).filter(Boolean);
    picker.replaceChildren(heading,element("p","",[t[2]].concat(stockHints).join(" ")),overview,noteChoice,primary,filter,list,nav,actions);
    picker.hidden = false;
    this.importOpen.setAttribute("aria-expanded","true");
    this.importOpen.textContent = t[11];
    render();
  };

  Analyzer.prototype.storeInquiryResult = function (event) {
    if (this.deliveryBlocked || this.busy) return false;
    var metrics = this.payload && this.payload.result && this.payload.result.metrics;
    if (!metrics) return false;
    var policy = this.volumeState(metrics);
    var report = this.inquiryReport();
    var handoff = {
      savedAt: Date.now(), message: this.inquirySummary(report), report: report,
      product: this.inquiryProductText(),
      quantity: metrics.quantity == null && !metrics.quantities ? "" : this.quantityText(metrics),
      totalCbm: metrics.volume, bufferedCbm: policy.buffer,
      container: this.containerEstimate(policy.buffer, this.payload.result.pending.volumeUnit).label
    };
    if (!window.jabbarCalculatorTransfer?.save(event, "jabbarCalcResult", handoff)) return false;
    trackEvent("calculator_inquiry", { method: "excel", file_count: this.fileResults.length || 1 });
    return true;
  };

  Analyzer.prototype.syncTableScroll = function () {
    var wrap = this.tableWrap;
    var more = wrap.clientWidth > 0 && wrap.scrollWidth > wrap.clientWidth + 1;
    this.tableHint.hidden = !more;
    if (more) wrap.setAttribute("aria-describedby",this.tableHint.id);
    else wrap.removeAttribute("aria-describedby");
    if (more || wrap.scrollHeight > wrap.clientHeight + 1) wrap.tabIndex = 0;
    else wrap.removeAttribute("tabindex");
  };

  Analyzer.prototype.renderTable = function (items, fileName) {
    var t = this.copy;
    this.visibleItems = items;
    this.tableWrap.innerHTML = "";
    var table = element("table", "order-analyzer__table");
    // 标题不随宽表横移，文件名按自身文字方向隔离，阿语中也不打乱列名和数量。
    this.tableTitle.textContent = t.detailsTitle + " · " + this.formatNumber(items.length,0);
    if (fileName) this.tableTitle.appendChild(element("bdi","",fileName));
    table.setAttribute("aria-labelledby",this.tableTitle.id);
    var thead = element("thead", "");
    var head = element("tr", "");
    var hasPacking = items.some(function (item) { return item.piecesPerCarton != null; });
    var hasCartonPrice = items.some(function (item) { return item.cartonPrice != null; });
    var columns = [t.sourceRow, t.product, t.sku, t.quantity, t.cartons, t.volume, t.weight, t.fields.unitPrice, t.amount];
    if (hasCartonPrice) columns.splice(8, 0, t.fields.cartonPrice);
    if (hasPacking) columns.splice(5, 0, t.fields.piecesPerCarton);
    columns.forEach(function (label) { head.appendChild(element("th", "", label)); });
    thead.appendChild(head);
    table.appendChild(thead);
    var tbody = element("tbody", "");
    items.forEach(function (item) {
      var row = element("tr", "");
      var values = [
        item.row,
        item.product || "—",
        item.sku || "—",
        item.quantity == null ? "—" : this.formatNumber(item.quantity, 2) +
          (item.orderUnit ? " " + window.JabbarOrderSubtotals.unitName(this.locale,item.orderUnit) : ""),
        item.cartons == null ? "—" : this.formatNumber(item.cartons, 2),
        item.volume == null ? "—" : this.formatNumber(item.volume, 4) + " m³" + (!item.volumeUnit ? " ?" : ""),
        item.weight == null ? "—" : this.formatNumber(item.weight, 3) + " kg" + (!item.weightUnit ? " ?" : ""),
        item.unitPrice == null ? "—" : (item.currency ? item.currency + " " : "") + this.formatNumber(item.unitPrice, 6) +
          (item.priceBasis === "kg" ? " / kg" : item.priceBasis > 1 ? " / " + item.priceBasis : "") + (!item.currency ? " ?" : ""),
        item.amount == null ? "—" : (item.currency ? item.currency + " " : "") + this.formatNumber(item.amount, 2) + (!item.currency ? " ?" : "")
      ];
      var uncertain = item.uncertain || {};
      if (uncertain.quantity || uncertain.piecesPerCarton || uncertain.piecesPerPack) values[3] = this.copy.needsReview;
      if (uncertain.cartons) values[4] = this.copy.needsReview;
      if (uncertain.volume) values[5] = this.copy.needsReview;
      if (uncertain.weight) values[6] = this.copy.needsReview;
      if (uncertain.unitPrice) values[7] = this.copy.needsReview;
      if (Object.keys(uncertain).length) values[8] = this.copy.needsReview;
      if (hasCartonPrice) values.splice(8, 0, uncertain.cartonPrice ? this.copy.needsReview : item.cartonPrice == null ? "—" :
        (item.currency ? item.currency + " " : "") + this.formatNumber(item.cartonPrice, 6) + (!item.currency ? " ?" : ""));
      if (hasPacking) values.splice(5, 0, uncertain.piecesPerCarton ? this.copy.needsReview :
        item.piecesPerCarton == null ? "—" : this.formatNumber(item.piecesPerCarton, 0));
      values.forEach(function (value, index) {
        var cell = element("td", "");
        if (index >= (hasPacking ? 8 : 7) && value !== "—") cell.appendChild(isolatedText(value));
        else cell.textContent = value;
        if (index === 1) {
          var toggle = element("button", "order-card-toggle");
          toggle.type = "button";
          toggle.setAttribute("aria-expanded", "false");
          toggle.setAttribute("aria-label", t.tools[4] + ": " + (item.product || item.sku || item.row));
          cell.appendChild(toggle);
        } else cell.dataset.label = columns[index];
        row.appendChild(cell);
      });
      tbody.appendChild(row);
    }, this);
    table.appendChild(tbody);
    this.tableWrap.appendChild(table);
    this.tableWrap.scrollLeft = this.tableWrap.scrollTop = 0;
    this.syncTableScroll();
  };

  Analyzer.prototype.roundRect = function (ctx, x, y, width, height, radius, fill, stroke) {
    var r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y); ctx.arcTo(x + width, y, x + width, y + height, r); ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r); ctx.arcTo(x, y, x + width, y, r); ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
  };

  Analyzer.prototype.drawContainerLoadBars = function (ctx, x, y, width, height, estimate) {
    if (!estimate.count) return;
    var maximum = Math.max(1, Math.floor(height / 24));
    var entries = this.visibleContainerLoads(estimate, maximum);
    ctx.save();
    var gap = entries.length > 1 ? 5 : 0;
    var barHeight = (height - gap * (entries.length - 1)) / entries.length;
    entries.forEach(function (entry, rowIndex) {
      var rowY = y + rowIndex * (barHeight + gap);
      var labelWidth = Math.min(52, width * 0.16);
      var boxX = x + labelWidth;
      var boxWidth = width - labelWidth;
      var safePct = Math.max(0, Math.min(100, entry.percent || 0));
      ctx.textAlign = "left";
      ctx.fillStyle = "#475569";
      ctx.font = '800 ' + Math.max(11, Math.min(16, barHeight * 0.42)) + 'px ui-monospace,"SF Mono",Consolas,monospace';
      ctx.fillText("#" + (entry.index + 1), x, rowY + barHeight * 0.68);
      this.roundRect(ctx, boxX, rowY, boxWidth, barHeight, Math.min(7, barHeight / 4), "#ffffff", "#475569");
      ctx.fillStyle = "#5dcaa5";
      ctx.fillRect(boxX + 5, rowY + 5, Math.max(0, boxWidth - 10) * safePct / 100, Math.max(0, barHeight - 10));
      ctx.textAlign = "center";
      ctx.fillStyle = "#04342c";
      ctx.font = '900 ' + Math.max(11, Math.min(20, barHeight * 0.48)) + 'px ui-monospace,"SF Mono",Consolas,monospace';
      ctx.direction = "ltr";
      ctx.fillText(window.JabbarOrderVolume.percentText(safePct), boxX + boxWidth / 2, rowY + barHeight * 0.69);
    }, this);
    ctx.restore();
  };

  Analyzer.prototype.canvasBlob = function (canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) { if (blob) resolve(blob); else reject(new Error("canvas_blob_failed")); }, "image/png");
    });
  };

  Analyzer.prototype.fitCanvasText = function (ctx, value, maxWidth) {
    var text = String(value == null || value === "" ? "—" : value);
    if (ctx.measureText(text).width <= maxWidth) return text;
    while (text.length > 1 && ctx.measureText(text + "…").width > maxWidth) text = text.slice(0, -1);
    return text + "…";
  };

  Analyzer.prototype.drawUhdMetric = function (ctx, x, y, width, label, value) {
    this.roundRect(ctx, x, y, width, 140, 26, "#ffffff", "#d5e5f0");
    var textX = this.rtl ? x + width - 34 : x + 34;
    ctx.textAlign = this.rtl ? "right" : "left";
    ctx.fillStyle = "#64748b";
    ctx.font = '800 27px -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",sans-serif';
    ctx.fillText(this.fitCanvasText(ctx, label, width - 68), textX, y + 44);
    ctx.fillStyle = "#0f172a";
    ctx.font = '900 46px ui-monospace,"SF Mono","Cascadia Mono",Consolas,monospace';
    ctx.fillText(this.fitCanvasText(ctx, value, width - 68), textX, y + 105);
  };

  Analyzer.prototype.drawUhdFileCard = function (ctx, payload, index, x, y, width) {
    var metrics = payload.result.metrics;
    this.roundRect(ctx, x, y, width, 170, 25, index % 2 ? "#f7fbfe" : "#ffffff", "#d5e5f0");
    var textX = this.rtl ? x + width - 34 : x + 34;
    ctx.textAlign = this.rtl ? "right" : "left";
    ctx.fillStyle = "#0f766e";
    ctx.font = '900 31px -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",sans-serif';
    ctx.fillText(String(index + 1).padStart(2, "0") + "  " + this.fitCanvasText(ctx, payload.fileName, width - 150), textX, y + 48);
    ctx.fillStyle = "#475569";
    ctx.font = '750 25px -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",sans-serif';
    var firstLine = this.copy.productRows + " " + this.formatNumber(metrics.productRows, 0) + "  ·  " + this.copy.uniqueProducts + " " + this.formatNumber(metrics.uniqueProducts, 0) + "  ·  " + this.totalLabel(metrics, 4, this.copy.quantity) + " " + this.quantityText(metrics);
    ctx.fillText(this.fitCanvasText(ctx, firstLine, width - 68), textX, y + 96);
    ctx.fillStyle = "#0f172a";
    ctx.font = '800 26px ui-monospace,"SF Mono","Cascadia Mono",Consolas,monospace';
    var secondLine = this.totalLabel(metrics, 7, this.copy.weight) + " " + (metrics.weight == null ? this.copy.missing : this.formatNumber(metrics.weight, 2) + " kg") + "  ·  " + (this.volumeState(metrics).complete ? this.copy.volume : this.volumeState(metrics).known) + " " + this.volumeDisplay(metrics) + "  ·  " + this.totalLabel(metrics, 8, this.copy.amount) + " " + this.amountText(metrics.amounts);
    ctx.fillText(secondLine, textX, y + 140, width - 68);
  };

  Analyzer.prototype.drawUhdReport = function () {
    var width = 3840;
    var height = 2160;
    var margin = 180;
    var canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext("2d", { alpha: true });
    var gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, "#eff8ff");
    gradient.addColorStop(0.52, "#f8fbfd");
    gradient.addColorStop(1, "#ecfdf8");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
    this.roundRect(ctx, 70, 70, width - 140, height - 140, 42, "rgba(255,255,255,.86)", "#cfe1ed");
    ctx.direction = this.rtl ? "rtl" : "ltr";
    ctx.textBaseline = "alphabetic";
    var startX = this.rtl ? width - margin : margin;
    ctx.textAlign = this.rtl ? "right" : "left";
    ctx.fillStyle = "#0f766e";
    ctx.font = '900 34px ui-monospace,"SF Mono","Cascadia Mono",Consolas,monospace';
    ctx.fillText(this.copy.toolLabel, startX, 155);
    ctx.fillStyle = "#0f172a";
    ctx.font = '950 70px -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",sans-serif';
    ctx.fillText(this.isBatchMode ? this.copy.combinedReport : this.copy.reportTitle, startX, 245);
    ctx.fillStyle = "#64748b";
    ctx.font = '700 29px -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",sans-serif';
    var sourceText = (this.isBatchMode ? replaceVars(this.copy.combinedFile, { total: this.fileResults.length }) : this.copy.file + ": " + this.payload.fileName) + "  ·  " + this.copy.generated + ": " + new Date().toLocaleString(this.locale);
    ctx.fillText(this.fitCanvasText(ctx, sourceText, width - margin * 2), startX, 295);

    var metrics = this.payload.result.metrics;
    var policy = this.volumeState(metrics);
    var metricValues = [
      [this.copy.productRows, this.formatNumber(metrics.productRows, 0)],
      [this.copy.uniqueProducts, this.formatNumber(metrics.uniqueProducts, 0)],
      [this.totalLabel(metrics, 4, this.copy.quantity), this.quantityText(metrics)],
      [this.totalLabel(metrics, 5, this.copy.cartons), this.formatNumber(metrics.cartons, 2)],
      [policy.complete ? this.copy.volume : policy.known, this.volumeDisplay(metrics)],
      [this.totalLabel(metrics, 7, this.copy.weight), metrics.weight == null ? this.copy.missing : this.formatNumber(metrics.weight, 2) + " kg"],
      [this.totalLabel(metrics, 8, this.copy.amount), this.amountText(metrics.amounts)]
    ];
    var metricGap = 26;
    var metricWidth = (width - margin * 2 - metricGap * 3) / 4;
    metricValues.forEach(function (entry, index) {
      this.drawUhdMetric(ctx, margin + (index % 4) * (metricWidth + metricGap), 340 + Math.floor(index / 4) * 164, metricWidth, entry[0], entry[1]);
    }, this);

    var estimate = this.containerEstimate(policy.buffer, this.payload.result.pending.volumeUnit);
    var containerY = 680;
    this.roundRect(ctx, margin, containerY, width - margin * 2, 220, 28, "#f8fbff", "#d5e5f0");
    this.drawContainerLoadBars(ctx, margin + 310, containerY + 70, width - margin * 2 - 620, 88, estimate);
    ctx.fillStyle = "#0f172a";
    ctx.font = '900 34px -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",sans-serif';
    ctx.textAlign = "center";
    ctx.fillText(estimate.label + (policy.complete ? " · " + policy.bufferLabel + ": " + this.formatNumber(policy.buffer, 3) + " m³" : ""), width / 2, containerY + 46);
    ctx.fillText(policy.coverage, width / 2, containerY + 198);

    ctx.textAlign = this.rtl ? "right" : "left";
    ctx.fillStyle = "#0f172a";
    ctx.font = '950 38px -apple-system,BlinkMacSystemFont,"Segoe UI","Noto Sans",sans-serif';
    ctx.fillText(this.copy.fileCollection + " · " + this.fileResults.length, startX, 970);
    var fileGap = 28;
    var fileWidth = (width - margin * 2 - fileGap) / 2;
    this.fileResults.slice(0, MAX_FILES).forEach(function (payload, index) {
      this.drawUhdFileCard(ctx, payload, index, margin + (index % 2) * (fileWidth + fileGap), 1010 + Math.floor(index / 2) * 186, fileWidth);
    }, this);

    ctx.fillStyle = "#475569";
    ctx.font = '800 27px ui-monospace,"SF Mono","Cascadia Mono",Consolas,monospace';
    ctx.textAlign = this.rtl ? "right" : "left";
    ctx.fillText("Jabbar Sourcing · jabbarsourcing.com", this.rtl ? width - margin : margin, height - 105);
    ctx.textAlign = this.rtl ? "left" : "right";
    ctx.fillText("3840 × 2160 · LOSSLESS PNG", this.rtl ? margin : width - margin, height - 105);
    return canvas;
  };

  Analyzer.prototype.prepareExport = async function () {
    if (this.exportCache) return this.exportCache;
    if (document.fonts && document.fonts.ready) { try { await document.fonts.ready; } catch (_) {} }
    var canvas = this.drawUhdReport();
    var blob = await this.canvasBlob(canvas);
    var base = this.isBatchMode ? "Jabbar-Sourcing-combined-order-report" : safeFileName(this.payload.fileName) + "-Jabbar-Sourcing-order-report";
    var files = [new File([blob], base + ".png", { type: "image/png", lastModified: Date.now() })];
    qa.exportDimensions = { width: canvas.width, height: canvas.height };
    canvas.width = 1;
    canvas.height = 1;
    this.exportCache = files;
    qa.exportPageCount = 1;
    qa.lastExportFiles = files.map(function (file) { return { name: file.name, size: file.size, type: file.type }; });
    return files;
  };

  Analyzer.prototype.downloadFiles = function (files) {
    files.forEach(function (file, index) {
      var url = URL.createObjectURL(file);
      window.setTimeout(function () {
        var anchor = document.createElement("a");
        anchor.href = url; anchor.download = file.name; anchor.hidden = true;
        document.body.appendChild(anchor); anchor.click(); anchor.remove();
        window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
      }, index * 180);
    });
  };

  Analyzer.prototype.exportReport = async function () {
    if (!this.payload) { this.setStatus(this.copy.noResult, true); return []; }
    if (this.deliveryBlocked) { this.setStatus(this.deliveryBlocked, true); return []; }
    var startedAt = Date.now();
    this.exportButton.disabled = true;
    this.setStatus(this.copy.exportPreparing, false);
    try {
      var files = await this.prepareExport();
      this.downloadFiles(files);
      this.setStatus(this.copy.exportDone, false);
      trackEvent("order_export_png", {
        page_count: files.length,
        batch: this.isBatchMode ? "yes" : "no",
        duration_ms: elapsedMilliseconds(startedAt)
      });
      return files;
    } catch (error) {
      qa.lastError = error && error.message ? error.message : String(error);
      trackEvent("order_export_error", {
        error_code: safeErrorCode(qa.lastError, "export_failed"),
        duration_ms: elapsedMilliseconds(startedAt)
      });
      this.setStatus(this.copy.exportError, true);
      return [];
    } finally {
      this.exportButton.disabled = Boolean(this.deliveryBlocked);
    }
  };

  var qa = window.__JABBAR_ORDER_ANALYZER_QA__ = window.__JABBAR_ORDER_ANALYZER_QA__ || {};
  window.JABBAR_ORDER_ANALYZER_QA = qa;
  qa.version = VERSION;
  qa.noUpload = true;
  qa.maxFileBytes = MAX_FILE_BYTES;
  qa.mainThreadFallbackMaxBytes = MAIN_THREAD_FALLBACK_MAX_BYTES;
  qa.maxFiles = MAX_FILES;
  qa.workerUsed = false;
  qa.fallbackUsed = false;
  qa.vendorRequested = false;
  qa.fileFailures = qa.fileFailures || [];
  qa.instances = qa.instances || [];

  function init() {
    document.querySelectorAll("[data-order-analyzer]").forEach(function (root, index) {
      if (root.__jabbarOrderAnalyzer) return;
      var instance = new Analyzer(root, index);
      root.__jabbarOrderAnalyzer = instance;
      qa.instances.push(instance);
    });
    qa.ready = true;
  }

  window.JabbarOrderAnalyzer = { init: init, version: VERSION };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init, { once: true });
  else init();
})();
