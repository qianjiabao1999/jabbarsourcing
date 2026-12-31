(function () {
  "use strict";

  var FIELD_NAMES = [
    "product",
    "referenceUrl",
    "category",
    "quantity",
    "budget",
    "market",
    "contact",
    "company",
    "note"
  ];

  var CALCULATOR_RESULT_KEY = "jabbarCalcResult";
  var CALCULATOR_RESULT_MAX_AGE = 2 * 60 * 60 * 1000;
  var DRAFT_KEY = "jabbarInquiryDraftV1";
  var RETRY_KEY = "jabbarInquiryRetryV1";
  var WAIT_STORAGE_ITEM = "jabbarInquiryWaitV1"; // 保留原名称，刷新后仍能恢复已有的等待记录。
  // An explicit rejection and a lost receipt need different next steps.
  var DELIVERY_COPY = {
    zh:["这次询价没有发出，已保留填写内容。","暂时无法确认是否已收到询价。","重试这条询价","发送期间的修改已保留，请核对后再提交。","请勿改用其他渠道重复发送；可用原编号重试。","原编号的重试时间已过。请先向我们确认是否收到，再决定是否重发。"],
    en:["This inquiry was not sent. Your details are still here.","We couldn't confirm receipt.","Retry this inquiry","Your changes made during sending are still here. Review them before submitting.","Don't send a duplicate through another channel; retry with the same reference.","The retry window has ended. Check with us before sending again."],
    es:["No se envió esta consulta. Tus datos siguen aquí.","No pudimos confirmar la recepción.","Reintentar esta consulta","Se conservaron los cambios hechos durante el envío. Revísalos antes de enviar.","No la dupliques por otro canal; vuelve a intentarlo con la misma referencia.","El plazo de reintento ha terminado. Confirma con nosotros la recepción antes de reenviar."],
    ar:["لم يُرسل هذا الاستفسار. ما زالت بياناتك في النموذج.","تعذّر تأكيد الاستلام.","إعادة محاولة هذا الاستفسار","حُفظت تعديلاتك أثناء الإرسال. راجعها قبل الإرسال مجددًا.","لا تكرّر الإرسال عبر قناة أخرى؛ أعد المحاولة بالرقم المرجعي نفسه.","انتهت مهلة إعادة المحاولة. تواصل معنا أولًا لتأكيد الاستلام قبل الإرسال مجددًا."],
    fr:["Cette demande n’a pas été envoyée. Vos informations sont conservées.","Nous n’avons pas pu confirmer la réception.","Réessayer cet envoi","Vos modifications pendant l’envoi sont conservées. Vérifiez-les avant d’envoyer.","N’envoyez pas de doublon par un autre canal ; réessayez avec la même référence.","Le délai de réessai est écoulé. Vérifiez d’abord avec nous si la demande a été reçue."],
    pt:["Esta consulta não foi enviada. Seus dados continuam aqui.","Não foi possível confirmar o recebimento.","Tentar esta consulta novamente","As alterações feitas durante o envio foram mantidas. Revise-as antes de enviar.","Não duplique o envio por outro canal; tente novamente com a mesma referência.","O prazo para tentar novamente terminou. Confirme conosco o recebimento antes de reenviar."],
    ru:["Запрос не отправлен. Введённые данные сохранены.","Не удалось подтвердить получение.","Повторить этот запрос","Изменения, внесённые во время отправки, сохранены. Проверьте их перед отправкой.","Не дублируйте запрос по другим каналам: его можно повторить с тем же номером.","Время для повтора истекло. Уточните у нас, получен ли запрос, прежде чем отправлять его снова."],
    de:["Diese Anfrage wurde nicht gesendet. Ihre Eingaben sind erhalten.","Der Empfang konnte nicht bestätigt werden.","Diese Anfrage erneut senden","Ihre Änderungen während des Sendens sind erhalten. Prüfen Sie sie vor dem Absenden.","Senden Sie die Anfrage nicht über einen anderen Kanal; versuchen Sie es mit derselben Referenz erneut.","Die Frist für einen erneuten Versuch ist abgelaufen. Klären Sie vor dem erneuten Senden mit uns, ob die Anfrage eingegangen ist."],
    it:["Questa richiesta non è stata inviata. I tuoi dati sono ancora qui.","Non è stato possibile confermare la ricezione.","Riprova questa richiesta","Le modifiche fatte durante l’invio sono state conservate. Verificale prima di inviare.","Non duplicare l’invio su un altro canale; riprova con lo stesso riferimento.","Il tempo per riprovare è scaduto. Prima di inviare di nuovo, chiedici conferma della ricezione."],
    tr:["Bu talep gönderilmedi. Girdiğiniz bilgiler korundu.","Talebin alındığı doğrulanamadı.","Bu talebi yeniden dene","Gönderim sırasında yaptığınız değişiklikler korundu. Göndermeden önce kontrol edin.","Başka bir kanaldan tekrar göndermeyin; aynı referansla yeniden deneyin.","Yeniden deneme süresi doldu. Tekrar göndermeden önce talebin ulaşıp ulaşmadığını bize sorun."]
  };
  var WAIT_COPY = {
    zh:"请等待 {n} 秒", en:"Wait {n} s", es:"Espera {n} s", ar:"انتظر {n} ث",
    fr:"Patientez {n} s", pt:"Aguarde {n} s", ru:"Подождите {n} с", de:"Bitte {n} s warten",
    it:"Attendi {n} s", tr:"{n} sn bekleyin"
  };
  // 只保存清空代次，不在历史记录中复制任何客户字段。
  var CLEAR_EPOCH = "jabbarInquiryClearEpochV1";
  var DRAFT_MAX_AGE = 30 * 60 * 1000;
  var ATTRIBUTION_KEY = "jabbarAttributionV1";
  var ATTRIBUTION_FIELDS = [
    "landing_path",
    "referrer_host",
    "utm_source",
    "utm_medium",
    "utm_campaign",
    "utm_term",
    "utm_content"
  ];
  var VERIFICATION_READY = {
    zh: "安全验证已通过", en: "Security check passed", es: "Verificación de seguridad completada",
    ar: "تم اجتياز التحقق الأمني", fr: "Vérification de sécurité réussie", pt: "Verificação de segurança concluída",
    ru: "Проверка безопасности пройдена", de: "Sicherheitsprüfung bestanden",
    it: "Verifica di sicurezza superata", tr: "Güvenlik kontrolü tamamlandı"
  };
  var OPTIONAL_LABELS = {
    zh: "可选", en: "optional", es: "opcional", ar: "اختياري", fr: "facultatif",
    pt: "opcional", ru: "необязательно", de: "optional", it: "facoltativo", tr: "isteğe bağlı"
  };
  var RECEIPT_COPY = {
    zh: ["复制编号", "编号已复制", "请手动复制上方编号。"],
    en: ["Copy reference", "Reference copied", "Please copy the reference above manually."],
    es: ["Copiar referencia", "Referencia copiada", "Copia manualmente la referencia de arriba."],
    ar: ["نسخ الرقم المرجعي", "تم نسخ الرقم", "يرجى نسخ الرقم المرجعي أعلاه يدويًا."],
    fr: ["Copier la référence", "Référence copiée", "Copiez manuellement la référence ci-dessus."],
    pt: ["Copiar referência", "Referência copiada", "Copie manualmente a referência acima."],
    ru: ["Скопировать номер", "Номер скопирован", "Скопируйте указанный выше номер вручную."],
    de: ["Nummer kopieren", "Nummer kopiert", "Bitte kopieren Sie die Nummer oben manuell."],
    it: ["Copia il riferimento", "Riferimento copiato", "Copia manualmente il riferimento qui sopra."],
    tr: ["Referansı kopyala", "Referans kopyalandı", "Yukarıdaki referansı elle kopyalayın."]
  };
  var MESSAGES = {
    zh: {
      privacyError: "直接提交前，请先同意《隐私政策》。",
      verifyError: "请完成安全验证。",
      sending: "正在安全提交…",
      sendingLabel: "提交中…",
      turnstileLoading: "正在加载安全验证…",
      turnstileChecking: "正在进行安全验证…",
      turnstileSlow: "安全验证耗时较长。请重试，或改用 WhatsApp。",
      turnstileUnavailable: "暂时无法完成安全验证。请重试，或改用 WhatsApp。",
      turnstileRetryLabel: "重试安全验证",
      verifyRetry: "安全验证已失效。请完成新的验证后再次提交。",
      verifiedResubmit: "安全验证已更新。请点击「提交询盘」发送询盘。",
      whatsappFallback: "改用 WhatsApp",
      referenceLabel: "询盘编号",
      success: "我们已收到您的询盘，将在 24 小时内回复。",
      accepted: "我们已收到您的询盘，正在确认发送结果；请勿重复提交，我们会在 24 小时内回复。",
      pending: "该询盘正在处理中，请几秒后重试。",
      conflict: "内容已更改，请重新提交。",
      rateLimit: "提交过于频繁，请稍后重试。",
      retryAfterUnit: "秒",
    },
    en: {
      privacyError: "Please agree to the Privacy Policy before submitting directly.",
      verifyError: "Please complete the security check.",
      sending: "Submitting securely…",
      sendingLabel: "Submitting…",
      turnstileLoading: "Loading the security check…",
      turnstileChecking: "Running the security check…",
      turnstileSlow: "The security check is taking longer than expected. Retry or continue on WhatsApp.",
      turnstileUnavailable: "The security check could not be completed. Retry or continue on WhatsApp.",
      turnstileRetryLabel: "Retry security check",
      verifyRetry: "The security check expired. Complete the new check, then submit again.",
      verifiedResubmit: "Verification is complete. Select Submit to send your inquiry.",
      whatsappFallback: "Continue on WhatsApp",
      referenceLabel: "Inquiry reference",
      success: "We have received your inquiry and will reply within 24 hours.",
      accepted: "We have received your inquiry and are confirming delivery. Please do not submit again; we will reply within 24 hours.",
      pending: "This inquiry is already being processed. Try again in a few seconds.",
      conflict: "The content changed. Please submit again.",
      rateLimit: "Too many attempts. Please try again later.",
      retryAfterUnit: "sec",
    },
    es: {
      privacyError: "Antes de enviarla directamente, acepta la Política de privacidad.",
      verifyError: "Completa la verificación de seguridad.",
      sending: "Enviando de forma segura…",
      sendingLabel: "Enviando…",
      turnstileLoading: "Cargando la verificación de seguridad…",
      turnstileChecking: "Verificación de seguridad en curso…",
      turnstileSlow: "La verificación está tardando más de lo previsto. Inténtalo de nuevo o continúa por WhatsApp.",
      turnstileUnavailable: "No se pudo completar la verificación. Inténtalo de nuevo o continúa por WhatsApp.",
      turnstileRetryLabel: "Reintentar la verificación",
      verifyRetry: "La verificación de seguridad caducó. Completa la nueva verificación y vuelve a enviar.",
      verifiedResubmit: "La verificación se ha completado. Pulsa Enviar para enviar tu consulta.",
      whatsappFallback: "Continuar por WhatsApp",
      referenceLabel: "Referencia de solicitud",
      success: "Hemos recibido tu solicitud y responderemos en un plazo de 24 horas.",
      accepted: "Hemos recibido tu solicitud y estamos confirmando el envío. No la envíes de nuevo; responderemos en un plazo de 24 horas.",
      pending: "Esta solicitud ya se está procesando. Inténtalo de nuevo en unos segundos.",
      conflict: "El contenido ha cambiado. Vuelve a enviar la solicitud.",
      rateLimit: "Demasiados intentos. Inténtalo de nuevo más tarde.",
      retryAfterUnit: "s",
    },
    ar: {
      privacyError: "يرجى الموافقة على سياسة الخصوصية قبل إرسال الطلب مباشرةً.",
      verifyError: "يرجى إكمال التحقق الأمني.",
      sending: "جارٍ الإرسال بأمان…",
      sendingLabel: "جارٍ الإرسال…",
      turnstileLoading: "جارٍ تحميل التحقق الأمني…",
      turnstileChecking: "التحقق الأمني قيد التنفيذ…",
      turnstileSlow: "استغرق التحقق الأمني وقتًا أطول من المتوقع. أعد المحاولة أو تابع عبر WhatsApp.",
      turnstileUnavailable: "تعذّر إكمال التحقق الأمني. أعد المحاولة أو تابع عبر WhatsApp.",
      turnstileRetryLabel: "إعادة محاولة التحقق الأمني",
      verifyRetry: "انتهت صلاحية التحقق الأمني. أكمل التحقق الجديد ثم أرسل الطلب مجددًا.",
      verifiedResubmit: "اكتمل التحقق الأمني. اضغط على زر الإرسال لإرسال استفسارك.",
      whatsappFallback: "المتابعة عبر WhatsApp",
      referenceLabel: "مرجع الطلب",
      success: "لقد استلمنا طلبك وسنرد عليك خلال 24 ساعة.",
      accepted: "لقد استلمنا طلبك ونتحقق من وصوله. يرجى عدم إرساله مجددًا؛ سنرد عليك خلال 24 ساعة.",
      pending: "هذا الطلب قيد المعالجة بالفعل. حاول مجددًا بعد بضع ثوانٍ.",
      conflict: "تغيّر المحتوى. يرجى إرسال الطلب مجددًا.",
      rateLimit: "محاولات كثيرة جدًا. حاول مجددًا لاحقًا.",
      retryAfterUnit: "ث",
    },
    fr: {
      privacyError: "Veuillez accepter la Politique de confidentialité avant l’envoi direct.",
      verifyError: "Veuillez effectuer la vérification de sécurité.",
      sending: "Envoi sécurisé en cours…",
      sendingLabel: "Envoi…",
      turnstileLoading: "Chargement de la vérification de sécurité…",
      turnstileChecking: "Vérification de sécurité en cours…",
      turnstileSlow: "La vérification prend plus de temps que prévu. Réessayez ou continuez sur WhatsApp.",
      turnstileUnavailable: "La vérification n’a pas pu aboutir. Réessayez ou continuez sur WhatsApp.",
      turnstileRetryLabel: "Relancer la vérification",
      verifyRetry: "La vérification de sécurité a expiré. Effectuez la nouvelle vérification, puis renvoyez la demande.",
      verifiedResubmit: "La vérification est terminée. Cliquez sur le bouton d’envoi pour envoyer votre demande.",
      whatsappFallback: "Continuer sur WhatsApp",
      referenceLabel: "Référence de la demande",
      success: "Nous avons bien reçu votre demande et vous répondrons sous 24 heures.",
      accepted: "Nous avons bien reçu votre demande et vérifions sa transmission. Ne la renvoyez pas ; nous vous répondrons sous 24 heures.",
      pending: "Cette demande est déjà en cours de traitement. Réessayez dans quelques secondes.",
      conflict: "Le contenu a changé. Veuillez renvoyer la demande.",
      rateLimit: "Trop de tentatives. Veuillez réessayer plus tard.",
      retryAfterUnit: "s",
    },
    pt: {
      privacyError: "Aceite a Política de Privacidade antes do envio direto.",
      verifyError: "Complete a verificação de segurança.",
      sending: "Enviando com segurança…",
      sendingLabel: "Enviando…",
      turnstileLoading: "Carregando a verificação de segurança…",
      turnstileChecking: "Verificação de segurança em andamento…",
      turnstileSlow: "A verificação está demorando mais do que o esperado. Tente novamente ou continue no WhatsApp.",
      turnstileUnavailable: "Não foi possível concluir a verificação. Tente novamente ou continue no WhatsApp.",
      turnstileRetryLabel: "Tentar a verificação de novo",
      verifyRetry: "A verificação de segurança expirou. Conclua a nova verificação e envie novamente.",
      verifiedResubmit: "A verificação foi concluída. Selecione o botão de envio para enviar a sua consulta.",
      whatsappFallback: "Continuar no WhatsApp",
      referenceLabel: "Referência da solicitação",
      success: "Recebemos sua solicitação e responderemos em até 24 horas.",
      accepted: "Recebemos sua solicitação e estamos confirmando o envio. Não envie novamente; responderemos em até 24 horas.",
      pending: "Esta solicitação já está sendo processada. Tente novamente em alguns segundos.",
      conflict: "O conteúdo mudou. Envie a solicitação novamente.",
      rateLimit: "Muitas tentativas. Tente novamente mais tarde.",
      retryAfterUnit: "s",
    },
    ru: {
      privacyError: "Перед прямой отправкой согласитесь с Политикой конфиденциальности.",
      verifyError: "Пройдите проверку безопасности.",
      sending: "Безопасная отправка…",
      sendingLabel: "Отправка…",
      turnstileLoading: "Загрузка проверки безопасности…",
      turnstileChecking: "Выполняется проверка безопасности…",
      turnstileSlow: "Проверка длится дольше обычного. Повторите попытку или продолжите в WhatsApp.",
      turnstileUnavailable: "Не удалось завершить проверку. Повторите попытку или продолжите в WhatsApp.",
      turnstileRetryLabel: "Повторить проверку",
      verifyRetry: "Срок проверки безопасности истёк. Пройдите новую проверку и отправьте запрос ещё раз.",
      verifiedResubmit: "Проверка завершена. Нажмите кнопку отправки, чтобы отправить запрос.",
      whatsappFallback: "Продолжить в WhatsApp",
      referenceLabel: "Номер запроса",
      success: "Мы получили ваш запрос и ответим в течение 24 часов.",
      accepted: "Мы получили ваш запрос и проверяем его доставку. Не отправляйте его повторно; мы ответим в течение 24 часов.",
      pending: "Этот запрос уже обрабатывается. Повторите попытку через несколько секунд.",
      conflict: "Содержимое изменилось. Отправьте запрос еще раз.",
      rateLimit: "Слишком много попыток. Повторите попытку позже.",
      retryAfterUnit: "с",
    },
    de: {
      privacyError: "Bitte stimmen Sie vor dem direkten Senden der Datenschutzerklärung zu.",
      verifyError: "Bitte schließen Sie die Sicherheitsprüfung ab.",
      sending: "Wird sicher gesendet…",
      sendingLabel: "Wird gesendet…",
      turnstileLoading: "Sicherheitsprüfung wird geladen…",
      turnstileChecking: "Sicherheitsprüfung läuft…",
      turnstileSlow: "Die Sicherheitsprüfung dauert länger als erwartet. Versuchen Sie es erneut oder fahren Sie über WhatsApp fort.",
      turnstileUnavailable: "Die Sicherheitsprüfung konnte nicht abgeschlossen werden. Versuchen Sie es erneut oder fahren Sie über WhatsApp fort.",
      turnstileRetryLabel: "Sicherheitsprüfung wiederholen",
      verifyRetry: "Die Sicherheitsprüfung ist abgelaufen. Schließen Sie die neue Prüfung ab und senden Sie erneut.",
      verifiedResubmit: "Die Sicherheitsprüfung ist abgeschlossen. Klicken Sie auf die Schaltfläche zum Senden, um Ihre Anfrage abzuschicken.",
      whatsappFallback: "Über WhatsApp fortfahren",
      referenceLabel: "Anfragereferenz",
      success: "Wir haben Ihre Anfrage erhalten und antworten innerhalb von 24 Stunden.",
      accepted: "Wir haben Ihre Anfrage erhalten und bestätigen gerade die Zustellung. Bitte senden Sie sie nicht erneut; wir antworten innerhalb von 24 Stunden.",
      pending: "Diese Anfrage wird bereits bearbeitet. Versuchen Sie es in einigen Sekunden erneut.",
      conflict: "Der Inhalt hat sich geändert. Bitte senden Sie die Anfrage erneut.",
      rateLimit: "Zu viele Versuche. Bitte versuchen Sie es später erneut.",
      retryAfterUnit: "Sek.",
    },
    it: {
      privacyError: "Prima dell’invio diretto, accetta l’Informativa sulla privacy.",
      verifyError: "Completa la verifica di sicurezza.",
      sending: "Invio sicuro in corso…",
      sendingLabel: "Invio…",
      turnstileLoading: "Caricamento della verifica di sicurezza…",
      turnstileChecking: "Verifica di sicurezza in corso…",
      turnstileSlow: "La verifica sta impiegando più tempo del previsto. Riprova o continua su WhatsApp.",
      turnstileUnavailable: "Non è stato possibile completare la verifica. Riprova o continua su WhatsApp.",
      turnstileRetryLabel: "Ripeti la verifica",
      verifyRetry: "La verifica di sicurezza è scaduta. Completa la nuova verifica e invia di nuovo.",
      verifiedResubmit: "Verifica completata. Premi il pulsante di invio per inviare la richiesta.",
      whatsappFallback: "Continua su WhatsApp",
      referenceLabel: "Riferimento richiesta",
      success: "Abbiamo ricevuto la tua richiesta e risponderemo entro 24 ore.",
      accepted: "Abbiamo ricevuto la tua richiesta e ne stiamo confermando l’invio. Non inviarla di nuovo; risponderemo entro 24 ore.",
      pending: "Questa richiesta è già in elaborazione. Riprova tra qualche secondo.",
      conflict: "Il contenuto è cambiato. Invia di nuovo la richiesta.",
      rateLimit: "Troppi tentativi. Riprova più tardi.",
      retryAfterUnit: "s",
    },
    tr: {
      privacyError: "Doğrudan göndermeden önce Gizlilik Politikası’nı kabul edin.",
      verifyError: "Lütfen güvenlik kontrolünü tamamlayın.",
      sending: "Güvenli şekilde gönderiliyor…",
      sendingLabel: "Gönderiliyor…",
      turnstileLoading: "Güvenlik kontrolü yükleniyor…",
      turnstileChecking: "Güvenlik kontrolü yapılıyor…",
      turnstileSlow: "Güvenlik kontrolü beklenenden uzun sürüyor. Tekrar deneyin veya WhatsApp ile devam edin.",
      turnstileUnavailable: "Güvenlik kontrolü tamamlanamadı. Tekrar deneyin veya WhatsApp ile devam edin.",
      turnstileRetryLabel: "Güvenlik kontrolünü tekrarla",
      verifyRetry: "Güvenlik kontrolünün süresi doldu. Yeni kontrolü tamamlayıp tekrar gönderin.",
      verifiedResubmit: "Güvenlik doğrulaması tamamlandı. Talebinizi iletmek için gönder düğmesine basın.",
      whatsappFallback: "WhatsApp ile devam et",
      referenceLabel: "Talep referansı",
      success: "Talebinizi aldık ve 24 saat içinde yanıt vereceğiz.",
      accepted: "Talebinizi aldık ve iletimi doğruluyoruz. Lütfen tekrar göndermeyin; 24 saat içinde yanıt vereceğiz.",
      pending: "Bu talep zaten işleniyor. Birkaç saniye sonra tekrar deneyin.",
      conflict: "İçerik değişti. Lütfen tekrar gönderin.",
      rateLimit: "Çok fazla deneme yapıldı. Lütfen daha sonra tekrar deneyin.",
      retryAfterUnit: "sn",
    }
  };

  function newSubmissionId() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    if (!window.crypto || typeof window.crypto.getRandomValues !== "function") {
      throw new Error("secure_random_unavailable");
    }
    var bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    var hex = Array.prototype.map.call(bytes, function (value) {
      return value.toString(16).padStart(2, "0");
    }).join("");
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
  }

  function parseResponse(response) {
    return response.json().catch(function () { return {}; });
  }

  function formatRetryAfter(value, unit, locale) {
    var seconds = typeof value === "string" ? value.trim() : "";
    if (!/^\d+$/.test(seconds)) return "";
    return " (\u2068" + localCount(Number(seconds), locale) + "\u2069 " + unit + ")";
  }

  function waitSeconds(value) {
    // 当前询价服务使用十进制秒。也接受标准 HTTP 日期；异常值不能造成无限期禁用。
    var raw = String(value || "").trim();
    var seconds = /^\d{1,10}$/.test(raw) ? Number(raw) :
      /^[A-Z][a-z]{2}, \d{2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} GMT$/.test(raw) ?
        Math.ceil((Date.parse(raw) - Date.now()) / 1000) : 0;
    return Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, DRAFT_MAX_AGE / 1000) : 0;
  }

  function normalizeAttributionValue(value, maximum) {
    if (typeof value !== "string") return "";
    return value
      .replace(/[\u0000-\u001f\u007f]+/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, maximum);
  }

  function safeLandingPath(value) {
    var path = normalizeAttributionValue(value, 160);
    path = path.replace(/\/index\.html$/, "/");
    if (/^\/(?:(?:en|es|ar|fr|pt|ru|de|it|tr)\/)?(?:inquiry\/|calculator\/)?$/.test(path)) return path;
    if (["/privacy-policy.html", "/website-privacy-policy.html", "/support.html", "/404.html"].indexOf(path) !== -1) return path;
    return "/other";
  }

  function sanitizeAttribution(record) {
    record = record && typeof record === "object" ? record : {};
    return {
      landing_path: safeLandingPath(record.landing_path || window.location.pathname),
      referrer_host: normalizeAttributionValue(record.referrer_host || "", 253).toLowerCase(),
      utm_source: normalizeAttributionValue(record.utm_source || "", 100),
      utm_medium: normalizeAttributionValue(record.utm_medium || "", 100),
      utm_campaign: normalizeAttributionValue(record.utm_campaign || "", 100),
      utm_term: normalizeAttributionValue(record.utm_term || "", 100),
      utm_content: normalizeAttributionValue(record.utm_content || "", 100)
    };
  }

  function externalReferrerHost() {
    if (!document.referrer) return "";
    try {
      var referrerHost = new URL(document.referrer).hostname.toLowerCase();
      var currentHost = window.location.hostname.toLowerCase();
      if (!referrerHost || referrerHost === currentHost) return "";
      if (/(^|\.)jabbarsourcing\.com$/.test(referrerHost) && /(^|\.)jabbarsourcing\.com$/.test(currentHost)) return "";
      return normalizeAttributionValue(referrerHost, 253);
    } catch (error) {
      return "";
    }
  }

  function captureAttribution() {
    try {
      var stored = window.sessionStorage.getItem(ATTRIBUTION_KEY);
      if (stored) {
        var existing = sanitizeAttribution(JSON.parse(stored));
        window.sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(existing));
        return existing;
      }
    } catch (error) {}

    var attribution = {
      landing_path: safeLandingPath(window.location.pathname),
      referrer_host: externalReferrerHost(),
      utm_source: "",
      utm_medium: "",
      utm_campaign: "",
      utm_term: "",
      utm_content: ""
    };
    try {
      var query = new URLSearchParams(window.location.search);
      ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"].forEach(function (key) {
        attribution[key] = normalizeAttributionValue(query.get(key) || "", 100);
      });
      window.sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(attribution));
    } catch (error) {}
    return attribution;
  }

  var TURNSTILE_API_URL = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=";
  var turnstileReadyPromise = null;
  var turnstileLoadAttempt = 0;
  var cancelTurnstileLoad = null;

  function loadTurnstileApi() {
    if (window.turnstile && typeof window.turnstile.render === "function") {
      return Promise.resolve(window.turnstile);
    }
    if (turnstileReadyPromise) return turnstileReadyPromise;

    turnstileReadyPromise = new Promise(function (resolve, reject) {
      var attempt = turnstileLoadAttempt++;
      var callbackName = "jabbarTurnstileApiReady" + (attempt ? attempt : "");
      var script = document.createElement("script");
      var settled = false;
      var timeoutId = window.setTimeout(function () {
        fail("turnstile_load_timeout");
      }, 30000);

      function cleanup() {
        settled = true;
        window.clearTimeout(timeoutId);
        delete window[callbackName];
        cancelTurnstileLoad = null;
      }

      function fail(code) {
        if (settled) return;
        cleanup();
        script.remove();
        turnstileReadyPromise = null;
        reject(new Error(code));
      }

      function finish() {
        if (settled) return;
        if (!window.turnstile || typeof window.turnstile.render !== "function") {
          fail("turnstile_api_unavailable");
          return;
        }
        cleanup();
        resolve(window.turnstile);
      }

      window[callbackName] = finish;
      cancelTurnstileLoad = function () { fail("turnstile_load_restarted"); };
      script.src = TURNSTILE_API_URL + callbackName;
      script.async = true;
      script.setAttribute("data-jabbar-turnstile-api", "true");
      script.addEventListener("load", finish, { once: true });
      script.addEventListener("error", function () { fail("turnstile_load_failed"); }, { once: true });
      document.head.appendChild(script);
    });

    return turnstileReadyPromise;
  }

  if (typeof window.jabbarCaptureAttribution !== "function") {
    window.jabbarCaptureAttribution = captureAttribution;
  }

  // 跨栏移动原节点会触发失焦。只恢复原操作，不能抢走刚切到别处的焦点。
  function moveInquiryBlock(block, move) {
    var active = document.activeElement;
    var inside = block.contains(active);
    move();
    if (!inside || !active.isConnected || active.disabled) return;
    if (document.activeElement === document.body) active.focus({ preventScroll:true });
    requestAnimationFrame(function () {
      if (document.activeElement !== active) return;
      var bounds = active.getBoundingClientRect();
      var top = document.querySelector("header.site-nav")?.getBoundingClientRect().bottom || 0;
      if (bounds.top < top || bounds.bottom > innerHeight) active.scrollIntoView({block:"center",behavior:"instant"});
    });
  }

  function keepInquiryFocusVisible(form) {
    var nav = document.querySelector("header.site-nav");
    var narrow = window.matchMedia && window.matchMedia("(max-width: 767px)");
    if (!nav || !narrow) return;

    var focusRevision = 0, scrolledField;
    var viewport = window.visualViewport;
    var frame, settled, layout;
    function reviewList(field) {
      return field?.matches(".inquiry-review-edit, .inquiry-review-url > summary") && field.closest(".inquiry-review ol");
    }
    // 换屏不一定触发 focusin。只对仍持有焦点的输入框或清单控件纠偏。
    function adjust(field) {
      if (field === scrolledField || document.activeElement !== field || !field.isConnected || (viewport && viewport.scale !== 1)) return;
      var bounds = field.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return;
      // 换栏后按钮可能仍在屏幕内，却被清单或侧栏裁掉。先做最小内滚动，再由下方逻辑避开导航和折缝。
      var list = reviewList(field);
      if (list) {
        var rail = field.closest(".inquiry-copy");
        if ([list,rail].some(function (box) {
          if (!box || box.clientHeight >= box.scrollHeight) return false;
          var clip = box.getBoundingClientRect();
          return bounds.top < clip.top || bounds.bottom > clip.bottom;
        })) {
          field.scrollIntoView({block:"nearest",behavior:"instant"});
          bounds = field.getBoundingClientRect();
        }
      }
      var compact = matchMedia("(any-pointer:coarse)").matches && field.matches("input,textarea,select")
        && (viewport?.height || innerHeight) < nav.offsetHeight + bounds.height + 16;
      nav.toggleAttribute("data-input-room",compact);
      var top = Math.max(compact ? 0 : nav.getBoundingClientRect().bottom, viewport ? viewport.offsetTop : 0) + 8;
      var bottom = (viewport ? viewport.offsetTop + viewport.height : window.innerHeight) - 8;
      var panes = window.viewport && window.viewport.segments;
      var bands = panes && panes.length === 2 && panes[1].top > 0
        ? [[top, Math.min(bottom, panes[0].bottom - 8)], [Math.max(top, panes[1].top + 8), bottom]]
        : [[top, bottom]];
      var shift;
      bands.forEach(function (band) {
        if (band[1] - band[0] < bounds.height) return;
        var dy = Math.min(bounds.top - band[0], Math.max(0, bounds.bottom - band[1]));
        if (scrollY + dy < -1 || scrollY + dy + innerHeight > document.documentElement.scrollHeight + 1) return;
        if (shift === undefined || Math.abs(dy) < Math.abs(shift)) shift = dy;
      });
      if (Math.abs(shift) >= 1) window.scrollBy({ top:shift, behavior:"instant" });
    }
    function cancel() {
      window.cancelAnimationFrame(frame);
      window.clearTimeout(settled);
      if (layout) layout.disconnect();
    }
    function onResize() {
      cancel();
      var field = document.activeElement;
      if (field === scrolledField) return;
      var list = reviewList(field);
      if (!list && (!form.contains(field) || !field.matches("input,textarea,select,.inquiry-item-undo,.inquiry-item-remove,.inquiry-product-add,.inquiry-product-row > summary,[data-scope-action]"))) return;
      frame = window.requestAnimationFrame(function () {
        frame = window.requestAnimationFrame(function () { adjust(field); });
      });
      // 验证反馈可能在换屏后才改变表单高度。只在本次换屏的短暂重排期跟踪，主动滚动立即退出。
      if (window.ResizeObserver) {
        layout = new ResizeObserver(function () { adjust(field); });
        layout.observe(form);
        layout.observe(nav);
        if (list) layout.observe(list);
        settled = window.setTimeout(cancel, 4000);
      } else settled = window.setTimeout(function () { adjust(field); }, 260);
    }
    window.addEventListener("resize", onResize);
    if (viewport) viewport.addEventListener("resize", onResize);
    form.addEventListener("focusout", function (event) {
      nav.removeAttribute("data-input-room");
      // 跨栏移动同一控件会短暂失焦；校正前仍须检查原控件确实持有焦点。
      if (!reviewList(event.target)) cancel();
    });
    // 手动滚动后，地址栏/键盘高度再变化也不能把人拉回；点回原字段或重新聚焦再跟随。
    function releaseField() {
      cancel();
      var field = document.activeElement;
      if (!form.contains(field) || !field.matches("input,textarea,select")) return;
      ++focusRevision;
      scrolledField = field;
      nav.removeAttribute("data-input-room");
    }
    window.addEventListener("pointerdown", function (event) {
      cancel();
      if (event.target === scrolledField) scrolledField = null;
    }, { passive:true });
    ["touchmove", "wheel"].forEach(function (type) {
      window.addEventListener(type, releaseField, { passive:true });
    });
    window.addEventListener("keydown", function (event) {
      if (event.key === "PageUp" || event.key === "PageDown") releaseField();
    });
    form.addEventListener("focusin", function (event) {
      scrolledField = null;
      var field = event.target;
      var revision = ++focusRevision;
      if (!narrow.matches) return;

      // 等浏览器默认聚焦滚动完成，再补偿吸顶导航实际遮住的部分。
      window.requestAnimationFrame(function () {
        window.requestAnimationFrame(function () {
          if (revision !== focusRevision || !narrow.matches || document.activeElement !== field) return;
          var bounds = field.getBoundingClientRect();
          var header = nav.getBoundingClientRect();
          if (bounds.width <= 0 || bounds.height <= 0 || header.height <= 0
              || bounds.top >= header.bottom || bounds.bottom <= header.top
              || bounds.right <= header.left || bounds.left >= header.right) return;
          window.scrollBy({ top: bounds.top - header.bottom - 8, behavior: "instant" });
        });
      });
    });
  }

  function localCount(number, locale) {
    // 浏览器的 ar 默认编号系统不一；阿语界面的分子、分母均使用阿拉伯数字字形。
    return number.toLocaleString(locale === "ar" ? "ar-u-nu-arab" : locale, { useGrouping: false });
  }

  function arrangeNarrowInquiry(form, details, locale, referenceLayout) {
    var media = window.matchMedia && window.matchMedia("(max-width: 767px)");
    var group = details && details.querySelector(".inquiry-additional-fields");
    var summaryLabel = details && details.querySelector("summary > span");
    var reference = form.elements.referenceUrl;
    if (!media || !group || !summaryLabel || !reference) return;
    var desktopLabel = summaryLabel.textContent;
    var countLabel = details.querySelector("summary > small");
    var emptyCount = countLabel.textContent;
    var firstDetail = group.firstElementChild;
    var referenceLabel = reference.closest("label");
    var linkDetails = document.createElement("details");
    linkDetails.className = "inquiry-reference-details field-wide";
    var linkSummary = document.createElement("summary");
    var linkLabel = document.createTextNode("");
    linkSummary.appendChild(linkLabel);
    var summaryError = document.createElement("small");
    summaryError.className = "inquiry-reference-summary-error";
    linkSummary.appendChild(summaryError);
    linkDetails.appendChild(linkSummary);
    var info = form.closest(".inquiry-panel")?.querySelector(".inquiry-copy") || form;
    var attachment = info.querySelector(".inquiry-attachment-note") || form.querySelector(".inquiry-attachment-note");
    var compactItems = [info.querySelector(".inquiry-guide-tip") || form.querySelector(".inquiry-guide-tip")].filter(Boolean);
    var isCompact = false;
    function moveReference(parent, before) {
      // Chromium 在移动已聚焦的输入框时同步触发 change/blur，不是买家确认网址。
      referenceLayout.moving = true;
      var fix = referenceLabel.nextElementSibling;
      try {
        parent.insertBefore(referenceLabel, before || null);
        if (fix?.classList.contains("inquiry-link-fix")) referenceLabel.after(fix);
      }
      finally { referenceLayout.moving = false; }
    }
    function refreshLabels() {
      // 折叠标题只反映是否已填；不把网址、公司名或备注原文放到公开可见的摘要里。
      var optionalFields = group.querySelectorAll("input[name],select[name],textarea[name]");
      var count = Array.prototype.filter.call(optionalFields, function (field) {
        return String(field.value || "").trim() !== "";
      }).length;
      // 只在收起时改标题，避免小屏输入第一个字符时标题换行，把当前输入框往下推。
      var countText = !details.open && count && summaryLabel.dataset.filledCount
        ? summaryLabel.dataset.filledCount.replace("{n}", localCount(count, locale)).replace(/\/[6٦]/, "/" + localCount(optionalFields.length, locale)) : emptyCount;
      var invalid = !details.open && group.querySelector('[aria-invalid="true"]');
      if (invalid) {
        var caption = invalid.closest("label").querySelector("span");
        var counter = caption && caption.querySelector(".inquiry-text-counter");
        if (caption && caption.firstChild) countText = "⚠ " + caption.firstChild.textContent.trim() + (counter ? ": " + counter.textContent : "");
      }
      var linkText = (reference.value.trim() && summaryLabel.dataset.linkEditLabel) || summaryLabel.dataset.linkLabel;
      if (countLabel.textContent !== countText) countLabel.textContent = countText;
      // 已带入的链接用编辑文案；手动输入时先保留原高度，避免首字触发换行。
      if (linkLabel.nodeValue !== linkText && !(linkDetails.open && document.activeElement === reference && linkLabel.nodeValue)) {
        linkLabel.nodeValue = linkText;
      }
    }
    function update() {
      if (media.matches === isCompact) return;
      isCompact = media.matches;
      var active = document.activeElement;
      var movingFocus = compactItems.some(function (item) { return item.contains(active); });
      if (isCompact && movingFocus) details.open = true;
      var editingReference = active === reference || (attachment && attachment.contains(active));
      var selection = active === reference ? [reference.selectionStart, reference.selectionEnd, reference.selectionDirection] : null;
      if (isCompact) {
        referenceLabel.parentNode.insertBefore(linkDetails, referenceLabel);
        moveReference(linkDetails);
        if (attachment) linkDetails.appendChild(attachment);
        summaryError.textContent = reference.hasAttribute("aria-invalid") ? reference.validationMessage : "";
        if (editingReference || (reference.value && !reference.validity.valid)) linkDetails.open = true;
      } else {
        moveReference(linkDetails.parentNode, linkDetails);
        if (attachment) info.appendChild(attachment);
        linkDetails.remove();
        if (active === linkSummary) { active = reference; editingReference = true; }
      }
      compactItems.forEach(function (item) {
        if (isCompact) group.insertBefore(item, firstDetail);
        else info.appendChild(item);
      });
      summaryLabel.textContent = isCompact ? (summaryLabel.getAttribute("data-narrow-label") || desktopLabel) : desktopLabel;
      refreshLabels();
      // 跨断点移动的是原字段，不拷贝值，不换控件；保留正在编辑的焦点。
      if ((movingFocus || editingReference) && document.activeElement !== active) active.focus({ preventScroll: true });
      if (selection && document.activeElement === reference) reference.setSelectionRange(selection[0], selection[1], selection[2]);
    }
    update();
    refreshLabels();
    details.addEventListener("toggle", refreshLabels);
    linkDetails.addEventListener("toggle", refreshLabels);
    if (media.addEventListener) media.addEventListener("change", update);
    else media.addListener(update);
    return refreshLabels;
  }

  var CONTACT_HINT = {
    zh: "请检查邮箱格式，或填写完整的 WhatsApp 号码或微信号。",
    en: "Check your email address or enter a complete WhatsApp number or WeChat ID.",
    es: "Revisa el correo o indica tu número de WhatsApp completo o tu ID de WeChat.",
    ar: "تحقق من البريد الإلكتروني أو أدخل رقم WhatsApp كاملًا أو معرّف WeChat.",
    fr: "Vérifiez l’adresse e-mail ou indiquez le numéro WhatsApp complet ou l’identifiant WeChat.",
    pt: "Confira o e-mail ou informe o número completo do WhatsApp ou o ID do WeChat.",
    ru: "Проверьте адрес почты или укажите полный номер WhatsApp либо ID WeChat.",
    de: "E-Mail-Adresse prüfen oder vollständige WhatsApp-Nummer bzw. WeChat-ID eingeben.",
    it: "Verifica l’email o indica il numero WhatsApp completo o l’ID WeChat.",
    tr: "E-posta adresini kontrol edin veya tam WhatsApp numarasını ya da WeChat kimliğini girin."
  };

  // 保留旧版传输格式及重试指纹。邮箱本身的斜线（如 sales/eu@…）不改写。
  function contactForDelivery(value) {
    return value.replace(/(@[^\s@/／,，;；、|｜]+)[/／](?=\s*\S)/gu,"$1,");
  }
  // 逐段检查，不能让另一条完整的电话或邮箱掩盖待修正的片段。
  function contactProblem(value) {
    var text = value.trim()
      .replace(/(?:^|[\s,，;；、／/])(?:whats\s*app|we\s*chat|telegram|e[- ]?mail|phone|tel(?:ephone)?|mobile|微信(?:号)?|邮箱|邮件|电话|手机|联系方式|correo(?: electrónico)?|teléfono|téléphone|téléphone portable|courriel|telefone|telefon|телефон|почта|بريد إلكتروني|واتساب|هاتف|e-posta|telefono)(?=$|[\s:：+（(])\s*[:：]?/giu, " ")
      .trim();
    var channels = text.split(/[,，;；、|｜]+|\s+[/／]|[/／]\s+|[/／](?=[+＋])/u).map(v=>v.trim()).filter(Boolean);
    if (!channels.length) return value.trim();
    for (var channel of channels) {
      if (!/[\p{L}\p{N}]/u.test(channel) || /^(?:n[./]?a|none|null|无|暂无)$/i.test(channel)) return channel;
      if (!channel.includes("@")) {
        if (/^[\p{Nd}\p{P}\p{S}\s]+$/u.test(channel)) {
          if (Array.from(channel.replace(/\P{Nd}/gu,"")).length < 5) return channel;
        } else if (!/[\p{L}\p{N}].*[\p{L}\p{N}]/u.test(channel)) return channel;
        continue;
      }
      for (var part of channel.split(/[\s<>()（）]+/)) {
        if (!part.includes("@") || /^@[\p{L}\p{N}_-]+$/u.test(part)) continue;
        var parts = part.split("@");
        if (parts.length !== 2 || !parts[0] || !parts[1] || !/^[^.@]+(?:\.[^.@]+)*$/.test(parts[0]) ||
            !parts[1].includes(".") || !parts[1].split(".").every(function (label) {
              return /^[\p{L}\p{N}](?:[\p{L}\p{M}\p{N}-]*[\p{L}\p{N}])?$/u.test(label);
            })) return part;
      }
    }
    return "";
  }

  function malformedReference(value) {
    // 查询参数可以含嵌套 URL 或编码空格；只在路径中把 %20 当作粘贴边界。
    var path = value.split(/[?#]/,1)[0];
    var boundary = /[\s,，;；、。](?:https?:\/\/|www\.|(?:[a-z\d-]+\.)+[a-z]{2,63}(?=[:/?#])|(?:[a-z\d-]+\.)+(?:com|cn|net|org|co|shop|store|io)(?=$|\s))/i;
    return /^https?:\/\/(?:https?:\/\/|[/\\])/i.test(path) || /^https?:\/\/.*[a-z\d._~-]https?:\/\//i.test(path) ||
      boundary.test(value) || boundary.test(path.replace(/%20/gi," "));
  }

  var LINK_FIX = {
    zh:["采用修正后的链接","拆为不同商品"], en:["Use corrected link","Split into separate items"],
    es:["Usar el enlace corregido","Separar en artículos"], ar:["استخدام الرابط المصحح","تقسيم الروابط إلى أصناف"],
    fr:["Utiliser le lien corrigé","Séparer les articles"], pt:["Usar link corrigido","Separar em itens"],
    ru:["Использовать исправленную ссылку","Разделить на товары"], de:["Korrigierten Link übernehmen","In Artikel aufteilen"],
    it:["Usa il link corretto","Dividi in articoli"], tr:["Düzeltilen bağlantıyı kullan","Ayrı ürünlere böl"]
  };

  // 询价主项沿用原字段；新增的行只在用户按需展开时创建。
  var ITEM_LABELS = {
    zh:["添加商品","商品","产品链接","数量及单位","删除","请填写商品名称或链接。","一次最多 10 个商品。","可粘贴多条产品链接，每行一条。","用 WhatsApp 补发照片"],
    en:["Add item","Item","Product link","Quantity & unit","Remove","Enter a product name or link.","Up to 10 items per inquiry.","Paste multiple product links, one per line.","Send photos via WhatsApp"],
    es:["Añadir otro","Producto","Enlace","Cantidad y unidad","Eliminar","Indica un producto o un enlace.","Máximo 10 productos por consulta.","Pega varios enlaces, uno por línea.","Enviar fotos por WhatsApp"],
    ar:["أضف منتجًا","المنتج","رابط المنتج","الكمية والوحدة","حذف","أدخل اسم المنتج أو رابطه.","حتى ١٠ منتجات في الطلب.","الصق عدة روابط، رابطًا واحدًا في كل سطر.","إرسال صور عبر واتساب"],
    fr:["Ajouter","Article","Lien du produit","Quantité et unité","Retirer","Indiquez le produit ou son lien.","10 articles maximum par demande.","Collez plusieurs liens, un par ligne.","Envoyer des photos sur WhatsApp"],
    pt:["Adicionar","Produto","Link do produto","Quantidade e unidade","Remover","Informe o nome ou o link do produto.","Até 10 produtos por consulta.","Cole vários links, um por linha.","Enviar fotos pelo WhatsApp"],
    ru:["Добавить","Товар","Ссылка","Количество и единица","Удалить","Укажите товар или ссылку.","Не более 10 товаров в запросе.","Вставьте ссылки, по одной в каждой строке.","Отправить фото в WhatsApp"],
    de:["Hinzufügen","Artikel","Produktlink","Menge und Einheit","Entfernen","Produkt oder Link angeben.","Maximal 10 Artikel pro Anfrage.","Mehrere Links einfügen, einen pro Zeile.","Fotos per WhatsApp senden"],
    it:["Aggiungi","Articolo","Link prodotto","Quantità e unità","Rimuovi","Indica il prodotto o il link.","Massimo 10 articoli per richiesta.","Incolla più link, uno per riga.","Invia foto su WhatsApp"],
    tr:["Ürün ekle","Ürün","Ürün bağlantısı","Miktar ve birim","Kaldır","Ürün adı veya bağlantısı girin.","Her talepte en fazla 10 ürün.","Her satıra bir ürün bağlantısı yapıştırın.","WhatsApp üzerinden fotoğraf gönder"]
  };

  var QUANTITY_LABELS = {
    zh: ["整单预计总量","各款数量单独填写，留空表示待分配。","改为商品 1 的数量","共 {n} 款，超过上限。未导入，请减少 {x} 款。","还可添加 {n} 款","保留现有清单"],
    en: ["Estimated total","Enter each item’s quantity separately. Leave blank to allocate later.","Use for item 1 instead","{n} items exceed the limit. Nothing imported. Remove {x}.","{n} more can be added","Keep current list"],
    es: ["Total estimado","Indica la cantidad de cada producto o déjala en blanco para asignarla después.","Asignar al producto 1","{n} productos superan el límite. No se importó nada. Quita {x}.","Puedes añadir {n} más","Mantener la lista actual"],
    ar: ["الكمية الإجمالية المتوقعة","اكتب كمية كل منتج على حدة أو اتركها فارغة لتحديدها لاحقًا.","نقل الكمية إلى المنتج الأول","تجاوزت الحد بـ {n} منتجات. لم يتم الاستيراد. احذف {x}.","يمكن إضافة {n} أخرى","الاحتفاظ بالقائمة الحالية"],
    fr: ["Quantité totale estimée","Précisez la quantité de chaque article ou laissez le champ vide pour la répartir plus tard.","Affecter à l’article 1","{n} articles dépassent la limite. Aucun import. Retirez-en {x}.","Encore {n} possibles","Garder la liste actuelle"],
    pt: ["Quantidade total estimada","Informe a quantidade de cada produto ou deixe em branco para definir depois.","Atribuir ao produto 1","{n} produtos excedem o limite. Nada importado. Remova {x}.","Pode adicionar mais {n}","Manter lista atual"],
    ru: ["Общее количество","Укажите количество по каждому товару или оставьте поле пустым для уточнения.","Перенести в товар 1","Лимит превышен: {n}. Ничего не добавлено. Уберите ещё {x}.","Можно добавить ещё: {n}","Оставить текущий список"],
    de: ["Geschätzte Gesamtmenge","Menge je Artikel angeben oder für die spätere Aufteilung frei lassen.","Stattdessen Artikel 1 zuordnen","{n} Artikel sind zu viel. Nichts importiert. Bitte {x} entfernen.","Noch {n} möglich","Aktuelle Liste behalten"],
    it: ["Totale stimato","Indica la quantità per ciascun articolo o lascia in bianco per assegnarla in seguito.","Assegna all’articolo 1","{n} articoli superano il limite. Nessuna importazione. Rimuovine {x}.","Puoi aggiungerne altri {n}","Mantieni elenco attuale"],
    tr: ["Tahmini toplam miktar","Her ürünün miktarını ayrı girin veya sonra belirlemek için boş bırakın.","1. ürüne aktar","{n} ürün sınırı aşıyor. Aktarılmadı. {x} ürün çıkarın.","{n} ürün daha eklenebilir","Mevcut listeyi koru"]
  };

  var AMOUNT_REVIEW = {
    zh:["同款商品的采购数量不一致","单位或商品范围不同，不能直接替换数量。","改用新数量并附汇总","仅附汇总作参考","仅供参考，采购数量以询价明细为准。"],
    en:["The quantities for this item differ","The units or item scope differ. The quantity cannot be replaced directly.","Use new quantity and attach summary","Attach for reference only","For reference only. Use the quantities in the inquiry items."],
    es:["Las cantidades de este artículo no coinciden","Las unidades o los artículos no coinciden. No se puede sustituir la cantidad directamente.","Usar la nueva cantidad y adjuntar el resumen","Adjuntar solo como referencia","Solo como referencia. Usar las cantidades de los artículos de la consulta."],
    ar:["كمية هذا المنتج مختلفة","الوحدات أو المنتجات غير متطابقة. لا يمكن استبدال الكمية مباشرةً.","استخدام الكمية الجديدة وإرفاق الملخص","إرفاق الملخص للمرجع فقط","للمرجع فقط. تُعتمد الكميات الواردة في بنود طلب السعر."],
    fr:["Les quantités de cet article diffèrent","Les unités ou les articles diffèrent. La quantité ne peut pas être remplacée directement.","Utiliser la nouvelle quantité et joindre le récapitulatif","Joindre à titre indicatif","À titre indicatif uniquement. Utiliser les quantités des articles de la demande."],
    pt:["As quantidades deste produto são diferentes","As unidades ou os produtos diferem. Não é possível substituir a quantidade diretamente.","Usar a nova quantidade e anexar o resumo","Anexar apenas como referência","Apenas para referência. Usar as quantidades dos itens da solicitação."],
    ru:["Количество этого товара различается","Единицы или состав товаров различаются. Заменить количество напрямую нельзя.","Применить новое количество и приложить сводку","Приложить только для справки","Только для справки. Количество указано в позициях заявки."],
    de:["Die Mengen für diesen Artikel weichen ab","Einheiten oder Artikelumfang unterscheiden sich. Die Menge kann nicht direkt ersetzt werden.","Neue Menge übernehmen und Übersicht anhängen","Nur zur Information anhängen","Nur zur Information. Es gelten die Mengen der einzelnen Anfragepositionen."],
    it:["Le quantità di questo articolo non coincidono","Le unità o gli articoli sono diversi. La quantità non può essere sostituita direttamente.","Usa la nuova quantità e allega il riepilogo","Allega solo come riferimento","Solo per riferimento. Valgono le quantità degli articoli della richiesta."],
    tr:["Bu ürünün miktarları farklı","Birimler veya ürün kapsamı farklı. Miktar doğrudan değiştirilemez.","Yeni miktarı kullan ve özeti ekle","Yalnızca bilgi için ekle","Yalnızca bilgi amaçlıdır. Talepteki ürün miktarları esas alınır."]
  };

  var TOTAL_REVIEW = {
    zh:["整单预估量与明细合计不一致","明细合计","相差","保留整单预估量","按明细合计更新"],
    en:["The planned total differs from the items","Item total","Difference","Keep planned total","Use item total"],
    es:["La cantidad prevista no coincide con los artículos","Total de artículos","Diferencia","Mantener el total previsto","Usar el total de artículos"],
    ar:["الكمية المخططة لا تطابق مجموع الأصناف","مجموع الأصناف","الفرق","إبقاء الكمية المخططة","استخدام مجموع الأصناف"],
    fr:["Le total prévu diffère de celui des articles","Total des articles","Écart","Conserver le total prévu","Utiliser le total des articles"],
    pt:["O total previsto difere da soma dos itens","Total dos itens","Diferença","Manter o total previsto","Usar o total dos itens"],
    ru:["Плановое количество не совпадает с суммой позиций","Сумма позиций","Разница","Оставить плановое количество","Взять сумму позиций"],
    de:["Geplante Menge und Artikelsumme unterscheiden sich","Artikelsumme","Differenz","Geplante Menge behalten","Artikelsumme übernehmen"],
    it:["La quantità prevista non coincide con il totale degli articoli","Totale articoli","Differenza","Mantieni la quantità prevista","Usa il totale degli articoli"],
    tr:["Planlanan toplam ile ürün toplamı farklı","Ürün toplamı","Fark","Planlanan toplamı koru","Ürün toplamını kullan"]
  };

  // 明细可能来自另一语种。只对明确的整数和采购单位作比较，不猜测千分位或换算箱、打、节。
  function purchaseAmount(value) {
    if (typeof value !== "string" || value.length > 120) return null;
    var normalized = value.trim().normalize("NFKC").replace(/[٠-٩۰-۹]/g, c => c.charCodeAt(0) & 15);
    var match = /^(\d+)\s*([^\d]*)$/u.exec(normalized);
    if (!match || !Number.isSafeInteger(+match[1])) return null;
    var suffix = match[2].trim();
    var unit = "";
    if (suffix) {
      var known = {
        goods:/^(?:件|个|pcs?\.?|pieces?|piezas?|قطعة|pièces?|unidades?|шт\.?|stück|pezzi|adet)$/iu,
        fixtures:/^(?:节(?:货架)?|fixtures?|racks?)$/iu,
        cartons:/^(?:箱|cartons?|ctns?\.?|boxes|box|cajas?|كرتون|caixas?|коробок|kartons?|cartoni|koli)$/iu,
        dozen:/^(?:打|dozens?|dz)$/iu,
        pack:/^(?:包|packs?)$/iu
      };
      unit = Object.keys(known).find(key => known[key].test(suffix) ||
        Object.keys(AMOUNT_REVIEW).some(lang => window.JabbarOrderSubtotals?.unitName?.(lang,key) === suffix));
      if (!unit) return null;
    }
    return { count:+match[1], unit:unit, suffix:suffix };
  }

  var ITEM_CONTROLS = {
    zh: ["收起已填商品","展开全部","编辑","收起","核对商品清单","待分配"],
    en: ["Collapse completed items","Expand all","Edit","Collapse","Review items","To allocate"],
    es: ["Contraer completados","Expandir todo","Editar","Contraer","Revisar productos","Por asignar"],
    ar: ["طي المنتجات المكتملة","فتح الكل","تعديل","طي","مراجعة المنتجات","غير محدد"],
    fr: ["Replier les articles saisis","Tout déplier","Modifier","Replier","Vérifier les articles","À répartir"],
    pt: ["Recolher preenchidos","Expandir tudo","Editar","Recolher","Conferir produtos","A definir"],
    ru: ["Свернуть заполненные","Развернуть всё","Изменить","Свернуть","Проверить список","Уточнить"],
    de: ["Ausgefüllte einklappen","Alle ausklappen","Bearbeiten","Schließen","Artikel prüfen","Noch offen"],
    it: ["Comprimi compilati","Espandi tutto","Modifica","Comprimi","Verifica articoli","Da assegnare"],
    tr: ["Dolu satırları daralt","Tümünü aç","Düzenle","Daralt","Ürünleri kontrol et","Belirlenecek"]
  };

  var REVIEW_NAV = {
    zh:["方案货架 {n} 节 · 商品 {m} 款","前往提交区","回到清单"],
    en:["Planned fixtures: {n} · Products: {m}","Go to submission","Back to list"],
    es:["Muebles previstos: {n} · Productos: {m}","Ir al envío","Volver a la lista"],
    ar:["تجهيزات المخطط: {n} · المنتجات: {m}","الانتقال إلى قسم الإرسال","العودة إلى القائمة"],
    fr:["Mobilier prévu : {n} · Articles : {m}","Aller à la section d’envoi","Retour à la liste"],
    pt:["Expositores previstos: {n} · Produtos: {m}","Ir para o envio","Voltar à lista"],
    ru:["Секции по плану: {n} · Товары: {m}","К отправке","К списку"],
    de:["Geplante Regale: {n} · Artikel: {m}","Zum Versand der Anfrage","Zurück zur Liste"],
    it:["Espositori previsti: {n} · Articoli: {m}","Vai all’invio","Torna alla lista"],
    tr:["Plandaki üniteler: {n} · Ürünler: {m}","Gönderim bölümüne git","Listeye dön"]
  };
  var UNDO_ITEM = {
    zh:"撤销删除", en:"Undo removal", es:"Deshacer eliminación", ar:"التراجع عن الحذف",
    fr:"Annuler la suppression", pt:"Desfazer remoção", ru:"Отменить удаление",
    de:"Entfernen rückgängig machen", it:"Annulla rimozione", tr:"Silmeyi geri al"
  };
  var ITEM_UNDO_MS = 30000;
  function validSheetNote(value) {
    return typeof value === "string" && value.length <= 1500 && /^[^\r\n\0]+: [^\0\r]+$/.test(value) ? value : "";
  }
  // 商品名本身可含冒号。只记下表格生成的分界，不解析买家自由输入的留言。
  function sheetTitleLength(note, product, saved) {
    if (!note) return 0;
    if (Number.isInteger(saved) && saved > 0 && saved <= 300 && note.startsWith(": ",saved)) return saved;
    if (product && note.startsWith(product + ": ")) return product.length;
    var at = note.indexOf(": ");
    return at > 0 && at <= 300 && at === note.lastIndexOf(": ") ? at : 0;
  }

  // 空的编辑占位行不是商品。数量单独填写也必须保留，留给买家补全。
  function hasProductData(row) {
    return [row?.product,row?.referenceUrl,row?.quantity].some(value => typeof value === "string" && value.trim());
  }

  // 清空最后一个字段和点删除遵循同一备注归属规则。买家取消确认时保留刚才的字段。
  function watchSheetRow(field, cleared) {
    var previous = field.value;
    function remember() { previous = field.value; }
    field.addEventListener("focus",remember);
    field.addEventListener("beforeinput",remember);
    field.addEventListener("input",function () {
      if (cleared() === false) field.value = previous;
      remember();
    });
  }

  // 只在电脑和有足够空间的左右双页中共用侧栏，横向折缝继续用上下布局。
  var sideReviewQuery = "(min-width: 1024px), (horizontal-viewport-segments: 2) and (min-width: 640px) and (min-height: 620px)";
  function productList(form, locale, urlError, completeUrl, tooLong, changed, getPlan, transferNotes) {
    var fixes = new WeakMap();
    var linkCopy = LINK_FIX[locale] || LINK_FIX.en;
    var nav = REVIEW_NAV[locale] || REVIEW_NAV.en;
    var controls = ITEM_CONTROLS[locale] || ITEM_CONTROLS.en;
    var t = ITEM_LABELS[locale] || ITEM_LABELS.en;
    var q = QUANTITY_LABELS[locale] || QUANTITY_LABELS.en;
    var url = form.elements.referenceUrl;
    var qty = form.elements.quantity;
    var firstQty = qty.closest("label");
    var qtyLabel = firstQty.querySelector("span").firstChild;
    var initialTitle = qtyLabel.nodeValue;
    var qtyHint = firstQty.querySelector("#inquiry-quantity-hint");
    var originalHint = qtyHint && qtyHint.textContent;
    var originalPlaceholder = qty.placeholder;
    var marker = document.createComment("quantity");
    firstQty.before(marker);
    var sequence = 0, rows = [];
    var blockedInput = null;
    var pasteAlert = el("div","inquiry-paste-alert");
    pasteAlert.id = "inquiry-paste-alert";
    pasteAlert.setAttribute("role","alert");
    var keepButton = el("button","inquiry-keep-list",q[5]);
    function clearPaste() {
      if (blockedInput) blockedInput.setAttribute("aria-describedby",(blockedInput.getAttribute("aria-describedby") || "").replace(" " + pasteAlert.id,""));
      blockedInput = null;
      pasteAlert.remove();
    }
    keepButton.addEventListener("click",function () {
      var input = blockedInput;
      clearPaste();
      if (input) input.focus();
      changed();
    });
    function rejectPaste(input, message) {
      clearPaste();
      blockedInput = input;
      input.setAttribute("aria-describedby",(input.getAttribute("aria-describedby") || "") + " " + pasteAlert.id);
      input.closest("label").after(pasteAlert);
      pasteAlert.replaceChildren(el("span","",message),keepButton);
      pasteAlert.scrollIntoView({block:"nearest"});
    }
    form.addEventListener("input",function (e) {
      if (e.target === blockedInput) clearPaste();
    },true);
    function el(tag, cls, label) {
      var node = document.createElement(tag);
      if (cls) node.className = cls;
      if (label) node.textContent = label;
      if (tag === "button") node.type = "button";
      return node;
    }
    var tools = el("div","field-wide inquiry-product-tools");
    var entry = url.closest(".inquiry-reference-details") || url.closest("label");
    entry.before(tools);
    var add = el("button","inquiry-product-add",t[0]);
    var list = el("div","field-wide inquiry-products");
    list.id = "inquiry-products";
    list.hidden = true;
    add.setAttribute("aria-controls", list.id);
    var note = el("small","field-wide inquiry-list-note");
    note.setAttribute("role", "status");
    tools.append(entry, add);
    tools.after(note, list);
    var counts = el("div","inquiry-item-counts");
    var overall = el("label","field");
    var total = el("input");
    total.type = "text";
    total.id = "inquiry-overall-quantity";
    total.autocomplete = "off";
    total.dir = "auto";
    var totalHint = el("small","inquiry-field-hint",q[1]);
    totalHint.id = "inquiry-total-hint";
    total.setAttribute("aria-describedby", totalHint.id);
    overall.append(el("span","",q[0]), total, totalHint);
    var allocate = el("button","inquiry-total-allocate",q[2]);
    var totalCopy = TOTAL_REVIEW[locale] || TOTAL_REVIEW.en;
    var totalChoice = el("fieldset","inquiry-estimate-choice field-wide");
    totalChoice.dataset.review = "total";
    totalChoice.id = "inquiry-total-choice";
    var totalComparison = el("p");
    var keepTotal = el("button","inquiry-total-keep",totalCopy[3]);
    var useTotal = el("button","inquiry-total-use",totalCopy[4]);
    totalChoice.append(el("legend","",totalCopy[0]),totalComparison,keepTotal,useTotal);
    var confirmedTotal = "";
    var currentTotal = null;
    function compareTotal() {
      var planned = purchaseAmount(total.value);
      if (!planned?.unit || !planned.count || !firstProduct.value.trim()) return;
      var lines = values();
      if (lines.some(row => !row.product.trim() && !row.referenceUrl.trim())) return;
      var amounts = [qty.value].concat(lines.map(row=>row.quantity)).map(purchaseAmount);
      if (!amounts.every(n=>n?.count && n.unit===planned.unit)) return;
      var sum = amounts.reduce((value,n)=>value+n.count,0);
      if (!Number.isSafeInteger(sum) || sum === planned.count) return;
      var signature = JSON.stringify([planned.unit,planned.count,...amounts.map(n=>n.count)]);
      return { signature, sum:sum+" "+planned.suffix, delta:Math.abs(planned.count-sum)+" "+planned.suffix };
    }
    function reviewTotal() {
      var fresh = compareTotal();
      if (!fresh || fresh.signature !== confirmedTotal) confirmedTotal = "";
      currentTotal = fresh;
      if (!fresh || confirmedTotal) {
        totalChoice.remove();
        return;
      }
      totalComparison.replaceChildren(q[0]+": ",el("bdi","",total.value.trim())," · "+totalCopy[1]+": ",
        el("bdi","",fresh.sum)," · "+totalCopy[2]+": ",el("bdi","",fresh.delta));
      if (!totalChoice.isConnected) list.after(totalChoice);
      return totalChoice;
    }
    [keepTotal,useTotal].forEach(button => button.addEventListener("click",function () {
      var fresh = compareTotal();
      if (!fresh || fresh.signature !== currentTotal?.signature) { reviewTotal(); return; }
      if (button === keepTotal) confirmedTotal = fresh.signature;
      else total.value = fresh.sum;
      updateTotal();
      refreshReview();
      changed();
      total.focus();
    }));
    var firstIsItem = false;
    counts.append(overall, allocate);
    counts.hidden = true;
    list.before(counts);
    var collapse = el("button","inquiry-items-collapse",controls[0]);
    collapse.hidden = true;
    collapse.setAttribute("aria-controls",list.id);
    var review = el("details","field-wide inquiry-review");
    review.hidden = true;
    var reviewBody = el("ol","");
    var reviewTitle = el("summary","",controls[4]);
    var attached = el("button","inquiry-review-estimate");
    attached.hidden = true;
    review.append(reviewTitle,reviewBody,attached);
    var panel = form.closest(".inquiry-panel");
    var dock = el("div","inquiry-review-dock field-wide");
    var rail = el("div","inquiry-review-rail");
    var submitArea = form.querySelector(".inquiry-direct-panel");
    var toSend = el("button","inquiry-review-jump",nav[1]);
    var toList = el("button","inquiry-review-jump",nav[2]);
    dock.append(rail);
    rail.append(review,toSend);
    submitArea.before(toList);
    toSend.onclick = function () {
      submitArea.tabIndex = -1;
      submitArea.focus({preventScroll:true});
      // 同时保留“回到清单”和提交说明，不把返回按钮藏在吸顶栏下。
      toList.scrollIntoView({block:"start",behavior:"instant"});
    };
    toList.onclick = function () {
      review.open = true;
      reviewTitle.focus({preventScroll:true});
      // 先量出标题、估算附件和跳转按钮实际占用的高度，长译文也不能压在横向折缝上。
      var panes = window.viewport?.segments;
      if (panes?.length === 2 && panes[1].top > 0) {
        var start = parseFloat(getComputedStyle(reviewTitle).scrollMarginTop) || 92;
        var fixed = toSend.getBoundingClientRect().bottom - reviewTitle.getBoundingClientRect().top - reviewBody.offsetHeight;
        reviewBody.style.setProperty("--review-fixed", Math.ceil(fixed) + "px");
        if (panes[0].bottom - start - fixed < 76) {
          // 上屏太矮时优先在下屏完整展示清单和操作。
          window.scrollBy({top:reviewTitle.getBoundingClientRect().top - panes[1].top - 8,behavior:"instant"});
          return;
        }
      }
      reviewTitle.scrollIntoView({block:"start",behavior:"instant"});
    };
    list.before(collapse);
    var wide = window.matchMedia(sideReviewQuery);
    var intro = form.closest(".inquiry-panel")?.querySelector(".inquiry-copy-intro");
    var firstProduct = form.elements.product;
    var fromSheet = false;
    // 只移动同一份复核清单。空表手动输入时不在当前输入框上方插入内容。
    function placeReview() {
      showJumps();
      moveInquiryBlock(dock, function () {
        if (wide.matches && intro) (panel.querySelector(".inquiry-copy > #inquiry-plan-card") || intro).after(dock);
        else if (fromSheet || !attached.hidden) form.elements.contact.closest("label").after(dock);
        else toList.before(dock);
      });
    }
    placeReview();
    wide.addEventListener("change",function () {
      placeReview();
      if (wide.matches && !review.hidden && list.contains(document.activeElement)) review.open = true;
      followItem();
    });
    attached.addEventListener("click",function () {
      var section = form.querySelector(".inquiry-estimate");
      if (!section) return;
      section.open = true;
      section.querySelector("summary").focus({preventScroll:true});
      section.scrollIntoView({block:"center"});
    });
    function reviewEstimate(label, report) {
      attached.hidden = !label;
      attached.textContent = label || "";
      var n = report?.kind === "order" ? report.values?.[3] : report?.qty;
      if (Number.isSafeInteger(n) && n > 0) {
        var unit = {zh:"箱",en:"ctns",es:"cajas",ar:"كرتون",fr:"cartons",pt:"caixas",ru:"кор.",de:"Kartons",it:"colli",tr:"koli"};
        attached.appendChild(el("bdi","",localCount(n,locale) + " " + unit[locale]));
      }
      placeReview();
      if (label) review.open = true;
      refreshReview();
    }
    form.addEventListener("input",function (event) {
      if (event.target === firstProduct || event.target === url || event.target === qty ||
          event.target === total || event.target.dataset.itemField) refreshReview();
    });
    function showJumps() {
      var longList = !review.hidden && (fromSheet || wide.matches || !attached.hidden) && rows.length >= 2;
      toSend.hidden = toList.hidden = !longList;
    }
    // 更新商品会重建清单；等新行排版结束后只滚动复核区域，不移动输入框或页面。
    var followFrame;
    function followItem() {
      if (!wide.matches || !review.open || followFrame) return;
      followFrame = requestAnimationFrame(function () {
        followFrame = 0;
        var line = reviewBody.querySelector(".is-editing");
        if (!line || !wide.matches || !review.open || !reviewBody.clientHeight) return;
        var copy = dock.closest(".inquiry-copy");
        [reviewBody,rail,copy].forEach(function (box) {
          if (!box || box.clientHeight >= box.scrollHeight) return;
          var r = line.getBoundingClientRect(), b = box.getBoundingClientRect();
          if (r.top < b.top || r.height > box.clientHeight) box.scrollTop += Math.floor(r.top - b.top);
          else if (r.bottom > b.bottom) box.scrollTop += Math.ceil(r.bottom - b.bottom);
        });
      });
    }
    if (window.ResizeObserver) new ResizeObserver(followItem).observe(reviewBody);
    function refreshReview() {
      var all = [{product:firstProduct,referenceUrl:url,quantity:qty}].concat(rows).filter(function (row,index) {
        return !index || row.product.value.trim() || row.referenceUrl.value.trim() || row.quantity.value.trim();
      });
      review.hidden = !rows.length && !fromSheet && attached.hidden;
      dock.hidden = review.hidden;
      var plan = getPlan();
      showJumps();
      panel.classList.toggle("has-item-review",!review.hidden);
      if (review.hidden) review.open = false;
      reviewTitle.textContent = plan?.count && all.length > 1
        ? nav[0].replace("{n}",localCount(plan.count,locale)).replace("{m}",localCount(all.length-1,locale))
        : controls[4] + " · " + localCount(all.length,locale);
      var opened = new Set(Array.from(reviewBody.querySelectorAll(".inquiry-review-url[open] > bdi"),function (x) { return x.textContent; }));
      reviewBody.replaceChildren();
      if (review.hidden) return;
      all.forEach(function (row) {
        var summary = el("li","");
        if (row.box && row.box.contains(document.activeElement)) summary.classList.add("is-editing");
        // 清单会跳过空行，编号仍须对应表单中的首款和各追加行。
        summary.value = row.box ? rows.indexOf(row) + 2 : 1;
        var name = row.product.value.trim() || t[1] + " " + localCount(summary.value,locale);
        var edit = el("button","inquiry-review-edit",controls[2]);
        edit.setAttribute("aria-label",controls[2] + " · " + name);
        edit.addEventListener("click",function () {
          if (row.box) row.box.open = true;
          row.product.focus({preventScroll:true});
          row.product.scrollIntoView({block:"center"});
        });
        summary.append(el("bdi","",name),el("strong","",row.quantity.value.trim().replace(/\s+(\S{1,10})$/,"\u00a0$1") || controls[5]),edit);
        var value = completeUrl(row.referenceUrl.value.trim());
        if (value && !urlError(value)) {
          var link = el("details","inquiry-review-url");
          var address = el("bdi","",value);
          address.dir = "ltr";
          var short = el("summary","");
          short.appendChild(el("bdi","",new URL(value).host));
          link.append(short,address);
          link.open = opened.has(value);
          summary.appendChild(link);
        }
        reviewBody.appendChild(summary);
      });
      if (total.value.trim()) reviewBody.appendChild(el("li","inquiry-review-total",q[0] + ": " + total.value.trim()));
      followItem();
    }
    list.addEventListener("focusin",function (event) {
      var active = rows.find(function (row) { return row.box.contains(event.target); });
      var index = rows.filter(function (row) {
        return row.product.value.trim() || row.referenceUrl.value.trim() || row.quantity.value.trim();
      }).indexOf(active);
      Array.from(reviewBody.children).forEach(function (line,i) {
        line.classList.toggle("is-editing", index >= 0 && i === index + 1);
      });
      followItem();
    });
    list.addEventListener("focusout", function (event) {
      if (!list.contains(event.relatedTarget)) reviewBody.querySelector(".is-editing")?.classList.remove("is-editing");
    });
    function canFold(row) {
      return (row.product.value.trim() || row.referenceUrl.value.trim()) &&
        !row.box.querySelector("input:invalid") && blockedInput !== row.referenceUrl;
    }
    function brief(row) {
      // WebKit 在按下和抬起之间会先触发输入框失焦。不要替换正在被点击的文字节点。
      var line = [row.product.value.trim() || row.referenceUrl.value.trim(),row.quantity.value.trim()].filter(Boolean).join(" · ");
      var action = row.box.open ? controls[3] : controls[2];
      var group = rows.some(function (r) { return !r.box.open; }) ? controls[1] : controls[0];
      if (row.brief.textContent !== line) row.brief.textContent = line;
      // 单行输入框在手机上只能显示商品名前半段。整行柜号独立换行，不改变提交字段。
      var pick = getPlan()?.picks?.find(p => p.product === row.product.value);
      if (!pick) row.location.remove();
      else if (!row.location.isConnected) row.summary.after(row.location);
      if (pick && row.location.textContent !== pick.product) {
        var pos = pick.product.indexOf(" · #");
        if (pos < 0) row.location.textContent = pick.product;
        else {
          var numbers = el("bdi","",pick.product.slice(pos+3));
          numbers.dir = "ltr";
          row.location.replaceChildren(pick.product.slice(0,pos+3),numbers);
        }
      }
      if (row.action.textContent !== action) row.action.textContent = action;
      if (collapse.textContent !== group) collapse.textContent = group;
    }
    collapse.addEventListener("click",function () {
      var open = rows.some(function (row) { return !row.box.open; });
      rows.forEach(function (row) { row.box.open = open || !canFold(row) || row.box.contains(document.activeElement); });
    });
    function updateTotal() {
      reviewTotal();
      allocate.hidden = !total.value.trim() || !!qty.value.trim();
      var tooMuch = total.value.length > 120;
      total.setCustomValidity(tooMuch ? tooLong : "");
      totalHint.textContent = tooMuch ? tooLong : q[1];
      if (tooMuch) total.setAttribute("aria-invalid","true");
      else total.removeAttribute("aria-invalid");
    }
    total.addEventListener("input",function () { updateTotal(); changed(); });
    firstProduct.addEventListener("input",reviewTotal);
    qty.addEventListener("input", function () { firstIsItem = !counts.hidden; updateTotal(); });
    allocate.addEventListener("click",function () {
      if (qty.value.trim() || !total.value.trim()) return;
      qty.value = total.value;
      total.value = "";
      qty.dispatchEvent(new Event("input",{bubbles:true}));
      qty.focus();
    });

    function rowValues(row) {
      return { product:row.product.value, referenceUrl:row.referenceUrl.value, quantity:row.quantity.value,
        ...(row.sheetNote ? {sheetNote:row.sheetNote,sheetTitleLength:row.sheetTitleLength} : {}),
        ...(row.originPick ? { originPick:row.originPick } : {}) };
    }
    function values() {
      return rows.map(rowValues).filter(hasProductData);
    }
    function payload() {
      return values().map(function (v) {
        return { product:v.product.trim(), referenceUrl:completeUrl(v.referenceUrl.trim()), quantity:v.quantity.trim() };
      }).filter(function (v) { return v.product || v.referenceUrl || v.quantity; });
    }
    function labelFor(index) { return t[1] + " " + localCount(index + 2, locale); }
    // 只在本页内存短暂保留上一条非空行。原节点已离开表单，不参与校验、草稿和发单。
    var undo = el("button","field-wide inquiry-keep-list inquiry-item-undo");
    undo.setAttribute("aria-controls",list.id);
    var removed, undoTimer, tick;
    var countdown = el("span", "undo-countdown");
    countdown.setAttribute("aria-hidden","true");
    function clearUndo() {
      window.clearTimeout(undoTimer);
      window.clearInterval(tick);
      removed = null;
      undo.remove();
    }
    function updateCountdown() {
      if (!removed) return;
      var seconds = Math.max(0,Math.ceil((removed.expires-Date.now())/1000));
      countdown.textContent = localCount(seconds,locale) + (locale === "zh" ? " 秒" : locale === "ar" ? " ث" : " s");
    }
    function expireUndo() {
      if (!removed) return;
      var focus = document.activeElement === undo;
      var target = rows[removed.index] || rows[removed.index-1];
      clearUndo();
      if (focus) (target?.summary || add).focus();
    }
    function placeUndo() {
      if (!removed) return;
      // 满额时不挤掉新填内容，若腾出空位仍可在期限内恢复。
      if (add.disabled) { undo.remove(); return; }
      undo.textContent = " " + (UNDO_ITEM[locale] || UNDO_ITEM.en) + " · " + labelFor(removed.index);
      undo.prepend(countdown);
      updateCountdown();
      if (rows.length) (rows[removed.index]?.box || add).before(undo);
      else tools.after(undo);
    }
    undo.addEventListener("click",function () {
      if (!removed || rows.length >= 9) return;
      if (Date.now() >= removed.expires) { expireUndo(); return; }
      var row = removed.row, index = removed.index;
      // 撤销期间未修改的留言按原位置还原；若有新手写内容则保留并追加。
      if (row.sheetNote && form.elements.note.value === removed.after) form.elements.note.value = removed.before;
      else if (!transferNotes([row],true)) return;
      clearUndo();
      list.insertBefore(row.box, rows[index]?.box || null);
      rows.splice(index,0,row);
      row.box.open = true;
      validate(row,true);
      sync();
      changed();
      row.product.focus();
    });
    form.addEventListener("reset",clearUndo);
    window.addEventListener("pagehide",clearUndo);
    function sync(restored) {
      list.hidden = !rows.length;
      add.disabled = rows.length >= 9;
      collapse.hidden = rows.length < 2;
      note.textContent = add.disabled ? t[6] : "";
      // 添加入口随商品队列下移，连续添加时不用反复滚回首行。
      if (rows.length) list.appendChild(add);
      else if (add.parentNode !== tools) tools.appendChild(add);
      placeUndo();
      // 单款页面提示客户填写总量。新增商品不代表客户已把总量分配给第一款。
      // 门店方案的节数始终属于第一项，不能和后来添加的商品共用整单单位。
      if (rows.length && !restored && counts.hidden && !firstIsItem && !getPlan() && qty.value.trim()) {
        total.value = qty.value;
        qty.value = "";
      }
      if (!rows.length && !getPlan() && !qty.value.trim() && total.value.trim()) {
        qty.value = total.value;
        firstIsItem = false;
        total.value = "";
      }
      var split = Boolean(rows.length || total.value.trim());
      counts.hidden = !split;
      qty.placeholder = split ? controls[5] : originalPlaceholder;
      if (qtyHint) qtyHint.textContent = split ? "" : originalHint;
      if (split && firstQty.parentNode !== counts) {
        counts.insertBefore(firstQty,allocate);
        qtyLabel.nodeValue = t[1] + " " + localCount(1, locale) + " · " + t[3];
      } else if (!split && firstQty.parentNode === counts) {
        marker.after(firstQty);
        qtyLabel.nodeValue = initialTitle;
      }
      if (split) firstIsItem = true;
      refreshReview();
      updateTotal();
      rows.forEach(function (row,i) {
        row.legend.textContent = labelFor(i);
        row.capacity.textContent = add.disabled ? t[6] : q[4].replace("{n}",localCount(9 - rows.length,locale));
        brief(row);
        row.remove.setAttribute("aria-label", t[4] + " · " + labelFor(i));
      });
    }
    function validate(row, announce) {
      var hasItem = row.product.value.trim() || row.referenceUrl.value.trim();
      var hasQty = row.quantity.value.trim();
      var error = row.product.value.length > 300 ? tooLong :
        !hasItem && hasQty ? t[5] : "";
      function mark(field, message) {
        field.setCustomValidity(message);
        if (!message) field.removeAttribute("aria-invalid");
        else if (announce) field.setAttribute("aria-invalid", "true");
      }
      var problem = urlError(completeUrl(row.referenceUrl.value.trim()));
      suggestLink(row.referenceUrl);
      var limit = row.quantity.value.length > 120 ? tooLong : "";
      mark(row.product, error);
      mark(row.referenceUrl, problem);
      mark(row.quantity, limit);
      if (error || problem || limit) row.box.open = true;
      brief(row);
      var feedback = error || problem || limit;
      if ((announce || row.feedback.textContent) && row.feedback.textContent !== feedback) row.feedback.textContent = feedback;
    }
    function addRow(value) {
      if (rows.length >= 9) return;
      var fieldset = el("details", "inquiry-product-row");
      fieldset.open = true;
      var row = {
        originPick:value?.originPick, sheetNote:validSheetNote(value?.sheetNote),
        sheetTitleLength:sheetTitleLength(validSheetNote(value?.sheetNote),value?.product,value?.sheetTitleLength),
        box:fieldset, legend:el("strong","inquiry-item-label"), remove:el("button","inquiry-item-remove", t[4]),
        feedback:el("small","inquiry-list-error"), summary:el("summary"),
        brief:el("bdi","inquiry-row-brief"), capacity:el("small","inquiry-capacity"),
        action:el("span","inquiry-row-action")
      };
      row.feedback.id = "product-row-error-" + (++sequence);
      row.legend.id = "product-row-" + sequence;
      var fields = el("div","inquiry-row-fields");
      fields.setAttribute("role","group");
      fields.setAttribute("aria-labelledby", row.legend.id);
      row.feedback.setAttribute("aria-live", "polite");
      row.summary.append(row.legend,row.brief,row.capacity,row.action);
      row.location = el("small","inquiry-field-hint inquiry-pick-location");
      fieldset.append(row.summary,fields);
      row.summary.addEventListener("click",function (event) {
        if (fieldset.open && !canFold(row)) {
          event.preventDefault();
          validate(row,true);
          (fieldset.querySelector("input:invalid") || row.product).focus();
        }
      });
      fieldset.addEventListener("toggle",function () { brief(row); });
      ["product", "quantity", "referenceUrl"].forEach(function (key) {
        var caption = el("label", "field item-" + key);
        var input = row[key] = el("input");
        input.type = "text";
        input.id = row.legend.id + "-" + key;
        input.dataset.itemField = key;
        input.setAttribute("autocomplete","off");
        input.setAttribute("aria-describedby", row.feedback.id);
        input.value = value && typeof value[key] === "string" ? value[key] : "";
        input.dir = key === "referenceUrl" ? "ltr" : "auto";
        if (key === "referenceUrl") {
          input.inputMode = "url";
          input.placeholder = "https://…";
        }
        if (key === "quantity") input.placeholder = controls[5];
        caption.append(el("span","",t[{product:1,referenceUrl:2,quantity:3}[key]]),input);
        fields.appendChild(caption);
        watchSheetRow(input,function () {
          if (!row.sheetNote || hasProductData(rowValues(row))) return;
          if (!transferNotes([row],false)) return false;
          delete row.sheetNote;
        });
        input.addEventListener("input",function () {
          validate(row, false);
          reviewTotal();
          changed();
        });
        input.addEventListener("blur",function () {
          if (key === "referenceUrl") {
            var completed = completeUrl(input.value.trim());
            if (completed !== input.value && !urlError(completed)) {
              input.value = completed;
              refreshReview();
              changed();
            }
          }
          validate(row, true);
        });
        input.addEventListener("invalid",function () { validate(row,true); });
      });
      row.remove.addEventListener("click",function () {
        if (row.referenceUrl === blockedInput) clearPaste();
        var i = rows.indexOf(row), before = form.elements.note.value;
        if (i < 0 || !transferNotes([row],false)) return;
        if (hasProductData(rowValues(row))) {
          clearUndo();
          removed = {row:row, index:i, expires:Date.now()+ITEM_UNDO_MS, before:before, after:form.elements.note.value};
          tick = window.setInterval(updateCountdown,1000);
          undoTimer = window.setTimeout(expireUndo,ITEM_UNDO_MS);
        } else if (removed && i < removed.index) removed.index--;
        rows.splice(i,1);
        fieldset.remove();
        sync();
        changed();
        if (removed?.row === row) undo.focus();
        else (rows[i] ? (rows[i].box.open ? rows[i].product : rows[i].summary) : add).focus();
      });
      fields.append(row.remove,row.feedback);
      rows.push(row);
      list.appendChild(fieldset);
      validate(row, !!value);
      return row;
    }
    // 行内校验会在失焦时撑高列表。等点击成立后再由新行接管焦点，拖离、键盘操作仍由浏览器处理。
    add.addEventListener("mousedown",function (event) {
      if (event.button === 0 && list.contains(document.activeElement)) event.preventDefault();
    });
    add.addEventListener("click",function () {
      var row = addRow();
      if (!row) return;
      sync();
      changed();
      row.product.focus();
      row.box.scrollIntoView({block:"nearest"});
    });
    function restore(data, overallValue, singleIsItem, confirmation) {
      clearUndo();
      clearPaste();
      rows.forEach(function (r) { r.box.remove(); });
      rows = [];
      total.value = overallValue || "";
      confirmedTotal = confirmation || "";
      firstIsItem = Boolean(singleIsItem);
      fromSheet = firstIsItem || Boolean(data?.length);
      placeReview();
      review.open = !attached.hidden || (fromSheet && (wide.matches || !getPlan() && (data?.length || 0)<3));
      if (Array.isArray(data)) data.slice(0, 9).forEach(addRow);
      // 恢复已填方案或长清单时，商品可直接展开编辑。错误、空行和待补数量保持展开。
      if (getPlan() || rows.length >= 3) rows.forEach(function (row) {
        if (row.quantity.value.trim() && canFold(row)) row.box.open = false;
      });
      sync(true);
    }
    function splitLinks(pasted) {
      var parts = pasted.split(/[\s,，;；、。]+(?=https?:\/\/|www\.|(?:[a-z\d-]+\.)+[a-z]{2,63}[:/?#])|[\r\n]+/i);
      return parts.map(function (part) {
        var value = part.trim();
        if (/^(?:[a-z\d-]+\.)+[a-z]{2,63}(?:[:/?#]|$)/i.test(value)) value = "https://" + value;
        return completeUrl(value);
      });
    }
    function applyLinks(input,links,keep) {
      if (links.some(function (link) { return !link || urlError(link); })) {
        rejectPaste(input, t[7]);
        return;
      }
      // 不覆盖没选中的原链接，不默默截断超出上限的商品。
      var nextSize = rows.length + links.length + (keep ? 1 : 0);
      if (nextSize > 10) {
        rejectPaste(input, t[6] + " " + q[3].replace("{n}",localCount(nextSize,locale)).replace("{x}",localCount(nextSize-10,locale)));
        return;
      }
      clearPaste();
      if (!keep) input.value = links.shift();
      links.forEach(function (link) { addRow({referenceUrl:link}); });
      sync();
      input.dispatchEvent(new Event("input",{bubbles:true}));
      note.textContent = t[1] + " × " + localCount(rows.length + 1, locale);
    }
    // 粘贴时只拆分明确分隔的独立网址，疑似粘连须由买家确认。
    form.addEventListener("paste",function (e) {
      var input = e.target;
      if (input !== url && input.dataset.itemField !== "referenceUrl") return;
      if (!e.clipboardData) return;
      var links = splitLinks(e.clipboardData.getData("text/plain").trim());
      if (links.length < 2) return;
      e.preventDefault();
      var keep = input.value.trim() && (input.selectionStart !== 0 || input.selectionEnd !== input.value.length);
      applyLinks(input,links,keep);
    });
    function suggestLink(input) {
      var value = input.value.trim(), prev = fixes.get(input);
      if (prev?.value === value) return;
      prev?.button.remove();
      fixes.delete(input);
      if (!value || value.length > 5000) return;
      var cleaned = value.replace(/^https?:\/\/(?=https?:\/\/)/i,"").replace(/[。，；、！？》」』”’.,;]+$/u,"");
      var links = splitLinks(cleaned);
      if (links.length === 1 && malformedReference(cleaned)) {
        var path = cleaned.split(/[?#]/,1)[0];
        var joined = path.search(/[a-z\d._~-]https?:\/\//i);
        if (joined > 0) links = [cleaned.slice(0,joined+1),cleaned.slice(joined+1)].map(completeUrl);
      }
      if ((links.length === 1 && cleaned === value) || links.some(link => !link || urlError(link))) return;
      var button = el("button","inquiry-link-fix field-wide",linkCopy[links.length===1 ? 0 : 1]+": ");
      var label = el("bdi","",links.length===1 ? links[0] : t[1]+" × "+localCount(links.length,locale));
      if (links.length===1) label.dir = "ltr";
      button.append(label);
      button.addEventListener("click",function () {
        if (input.value.trim() !== value) { suggestLink(input); return; }
        if (links.length > 1) applyLinks(input,links.slice(),false);
        else {
          input.value = links[0];
          input.dispatchEvent(new Event("input",{bubbles:true}));
        }
        input.focus();
      });
      input.closest("label").after(button);
      fixes.set(input,{value,button});
    }
    var hint = el("small","inquiry-paste-hint",t[7]);
    hint.id = "inquiry-paste-hint";
    url.before(hint);
    url.setAttribute("aria-describedby", [url.getAttribute("aria-describedby"), hint.id].filter(Boolean).join(" "));
    return {
      values:values, payload:payload, restore:restore, reviewEstimate:reviewEstimate, clearUndo:clearUndo,
      noteRows:function () { return rows.filter(row => row.sheetNote); },
      clearFirstDetails:function () {
        if (blockedInput === url) clearPaste();
        url.value = qty.value = total.value = "";
        firstIsItem = false;
        sync(true);
      },
      overall:function () { return total.value.trim(); },
      confirmedTotal:function () { return confirmedTotal; },
      reviewTotal:reviewTotal, suggestLink:suggestLink,
      firstIsItem:function () { return firstIsItem && !!qty.value.trim() && !values().length; },
      blocked:function () {
        if (!blockedInput) return false;
        var fold = blockedInput.closest("details");
        if (fold) fold.open = true;
        keepButton.focus();
        pasteAlert.scrollIntoView({block:"center"});
        return true;
      },
      invalid:function () { return !total.validity.valid ? total : list.querySelector("[data-item-field]:invalid"); },
      validate:function () { rows.forEach(function (r) { validate(r,true); }); }
    };
  }

  var PREVIOUS_RECEIPT = {
    zh: ["查看上一条询价 · 补发照片","仅在此标签页保留编号 30 分钟。","清除此编号"],
    en: ["Previous inquiry · Send photos","Only the reference is kept in this tab for 30 minutes.","Clear reference"],
    es: ["Consulta anterior · Enviar fotos","Solo se guarda el número en esta pestaña durante 30 minutos.","Borrar número"],
    ar: ["الاستفسار السابق · إرسال صور","يُحفظ الرقم فقط في علامة التبويب هذه لمدة ٣٠ دقيقة.","مسح الرقم"],
    fr: ["Demande précédente · Envoyer des photos","Seul le numéro est conservé dans cet onglet pendant 30 minutes.","Effacer le numéro"],
    pt: ["Consulta anterior · Enviar fotos","Apenas o número fica nesta aba por 30 minutos.","Apagar número"],
    ru: ["Прошлый запрос · Отправить фото","В этой вкладке на 30 минут сохраняется только номер.","Удалить номер"],
    de: ["Letzte Anfrage · Fotos senden","Nur die Nummer bleibt für 30 Minuten in diesem Tab.","Nummer löschen"],
    it: ["Richiesta precedente · Invia foto","Solo il numero resta in questa scheda per 30 minuti.","Cancella numero"],
    tr: ["Önceki talep · Fotoğraf gönder","Bu sekmede yalnızca numara 30 dakika saklanır.","Numarayı sil"]
  };
  var RECEIPT_STORAGE_ITEM = "jabbarLastReceiptV1";
  var RECEIPT_AGE = 30 * 60 * 1000;
  function validReceipt(id) {
    return typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id);
  }

  function photoLink(id, locale, className) {
    var photos = document.createElement("a");
    photos.className = className;
    photos.textContent = (ITEM_LABELS[locale] || ITEM_LABELS.en)[8];
    photos.href = "https://wa.me/8618658925544?text=" + encodeURIComponent(id);
    photos.target = "_blank";
    photos.rel = "noopener noreferrer";
    return photos;
  }

  var SHEET_NOTE_COPY = {
    zh:["替换时移除以下旧表备注，手写留言保留","新表明细和备注","也保留旧表备注","旧备注已修改或有重复。继续并保留这部分文字？取消可先编辑留言。"],
    en:["Replacing removes these Excel notes, not personal text","New items and notes","Keep the old Excel notes too","A note was edited or duplicated. Continue and keep that text? Cancel to review the message."],
    es:["Al sustituir se quitan estas notas de Excel, no tu mensaje","Nuevos artículos y notas","Conservar también las notas anteriores","Una nota se ha editado o duplicado. ¿Continuar y conservar ese texto? Cancela para revisar el mensaje."],
    ar:["يزيل الاستبدال ملاحظات Excel هذه ويحفظ رسالتك","البنود والملاحظات الجديدة","الاحتفاظ بالملاحظات السابقة أيضًا","تم تعديل ملاحظة أو تكرارها. هل تريد المتابعة والاحتفاظ بهذا النص؟ ألغِ لمراجعة الرسالة."],
    fr:["Le remplacement retire ces notes Excel, pas votre message","Nouveaux articles et notes","Conserver aussi les anciennes notes","Une note a été modifiée ou répétée. Continuer et garder ce texte ? Annulez pour vérifier le message."],
    pt:["A substituição remove estas notas do Excel, não a sua mensagem","Novos artigos e notas","Manter também as notas anteriores","Uma nota foi alterada ou duplicada. Continuar e manter esse texto? Cancele para rever a mensagem."],
    ru:["При замене удалятся эти заметки Excel, но не ваш текст","Новые товары и заметки","Также оставить старые заметки","Заметка изменена или повторяется. Продолжить и оставить этот текст? Отмените, чтобы проверить сообщение."],
    de:["Beim Ersetzen entfallen diese Excel-Notizen, nicht Ihr eigener Text","Neue Artikel und Notizen","Alte Notizen ebenfalls behalten","Eine Notiz wurde geändert oder dupliziert. Fortfahren und diesen Text behalten? Zum Prüfen abbrechen."],
    it:["La sostituzione elimina queste note Excel, non il tuo messaggio","Nuovi articoli e note","Conserva anche le vecchie note","Una nota è stata modificata o duplicata. Continuare mantenendo il testo? Annulla per verificare il messaggio."],
    tr:["Değiştirirken bu Excel notları kaldırılır, kendi mesajınız korunur","Yeni ürünler ve notlar","Eski notları da koru","Bir not düzenlendi veya tekrarlandı. Metni koruyarak devam edilsin mi? Mesajı incelemek için iptal edin."]
  };
  var IMPORT_OPTIONS = {
    zh: ["从 Excel 导入 {n} 款商品？","已有询价草稿。追加或替换商品会移除原估算，联系方式和手写留言保留。请重新核对整单总量。","追加到清单","替换原商品","已导入 {n} 款商品，请核对后再提交。","未导入，请返回计算器核对商品和链接后重新选择。"],
    en: ["Import {n} items from Excel?","You have a draft. Adding or replacing items removes its estimate but keeps contact details and personal text. Check the overall quantity.","Add to list","Replace items","Imported {n} items. Check them before sending.","Nothing imported. Review the items and links in the calculator and select again."],
    es: ["¿Importar {n} productos de Excel?","Hay un borrador. Añadir o sustituir productos quita la estimación, pero conserva el contacto y tu mensaje. Revisa la cantidad total.","Añadir a la lista","Sustituir productos","Se importaron {n} productos. Revísalos antes de enviar.","No se importó nada. Revisa productos y enlaces en la calculadora y vuelve a elegir."],
    ar: ["استيراد {n} من المنتجات من Excel؟","لديك مسودة. تؤدي الإضافة أو الاستبدال إلى إزالة التقدير مع الاحتفاظ ببيانات الاتصال ورسالتك. تحقق من الكمية الإجمالية.","إضافة إلى القائمة","استبدال المنتجات","تم استيراد {n} من المنتجات. راجعها قبل الإرسال.","لم يتم الاستيراد. راجع المنتجات والروابط في الحاسبة وأعد الاختيار."],
    fr: ["Importer {n} articles depuis Excel ?","Un brouillon existe. Ajouter ou remplacer retire l’estimation, mais conserve les coordonnées et votre message. Vérifiez la quantité totale.","Ajouter à la liste","Remplacer les articles","{n} articles importés. Vérifiez-les avant l’envoi.","Aucun import. Vérifiez les articles et les liens dans le calculateur, puis réessayez."],
    pt: ["Importar {n} produtos do Excel?","Já existe um rascunho. Adicionar ou substituir remove a estimativa, mas mantém contato e sua mensagem. Confira o total.","Adicionar à lista","Substituir produtos","{n} produtos importados. Confira antes de enviar.","Nada importado. Confira os produtos e links na calculadora e selecione novamente."],
    ru: ["Импортировать из Excel: {n}?","Уже есть черновик. При добавлении или замене товаров расчёт удалится, контакты и ваш текст останутся. Проверьте общее количество.","Добавить в список","Заменить товары","Добавлено позиций: {n}. Проверьте перед отправкой.","Импорт не выполнен. Проверьте товары и ссылки в калькуляторе и выберите заново."],
    de: ["{n} Artikel aus Excel übernehmen?","Ein Entwurf besteht. Hinzufügen oder Ersetzen entfernt die Berechnung. Kontakt und eigener Text bleiben erhalten. Gesamtmenge prüfen.","Zur Liste hinzufügen","Artikel ersetzen","{n} Artikel übernommen. Vor dem Senden prüfen.","Nichts importiert. Artikel und Links im Rechner prüfen und neu auswählen."],
    it: ["Importare {n} articoli da Excel?","Esiste una bozza. Aggiungere o sostituire elimina la stima, ma mantiene i contatti e il tuo messaggio. Verifica la quantità totale.","Aggiungi alla lista","Sostituisci articoli","Importati {n} articoli. Verifica prima di inviare.","Nessuna importazione. Verifica articoli e link nel calcolatore e riprova."],
    tr: ["Excel’den {n} ürün aktarılsın mı?","Bir taslağınız var. Ürün eklemek veya değiştirmek hesaplamayı kaldırır. İletişim ve kendi mesajınız korunur. Toplam miktarı kontrol edin.","Listeye ekle","Ürünleri değiştir","{n} ürün aktarıldı. Göndermeden önce kontrol edin.","Aktarılmadı. Hesaplayıcıda ürünleri ve bağlantıları kontrol edip tekrar seçin."]
  };

  function initializeForm(form) {
    if (form.getAttribute("data-direct-inquiry-ready") === "true") return;
    form.setAttribute("data-direct-inquiry-ready", "true");

    var locale = form.getAttribute("data-inquiry-locale") || "en";
    var messages = MESSAGES[locale] || MESSAGES.en;
    var textLimits = { product: 300, contact: 200, quantity: 120, budget: 120, market: 120, company: 160, note: 1500 };
    var limitedFields = Object.keys(textLimits).map(function (name) { return form.elements[name]; });
    var textCounters = {};
    var ownTextErrors = {};
    var textCopy = ({
      zh: ["请缩短内容后再发送，原文已保留。", "修改超长内容", "您好，我想咨询以下产品的采购报价。", "询价页面"],
      en: ["Shorten this text before sending. Nothing has been cut.", "Shorten text", "Hello, I would like a quote for the following products.", "Inquiry page"],
      es: ["Acorta el texto antes de enviarlo. Se ha conservado íntegro.", "Acortar texto", "Hola, quisiera un presupuesto para estos productos.", "Página de consulta"],
      ar: ["اختصر النص قبل الإرسال. تم الاحتفاظ بالنص كاملًا.", "تعديل النص الطويل", "مرحبًا، أود الحصول على عرض سعر للمنتجات التالية.", "صفحة الاستفسار"],
      fr: ["Raccourcissez le texte avant l’envoi. Rien n’a été supprimé.", "Raccourcir le texte", "Bonjour, je souhaite un devis pour les produits suivants.", "Page de demande"],
      pt: ["Encurte o texto antes de enviar. O conteúdo foi preservado.", "Encurtar texto", "Olá, gostaria de um orçamento para os seguintes produtos.", "Página da consulta"],
      ru: ["Сократите текст перед отправкой. Весь текст сохранён.", "Сократить текст", "Здравствуйте! Прошу рассчитать стоимость следующих товаров.", "Страница заявки"],
      de: ["Bitte kürzen Sie den Text vor dem Senden. Er wurde vollständig beibehalten.", "Text kürzen", "Guten Tag, ich bitte um ein Angebot für die folgenden Produkte.", "Anfrageseite"],
      it: ["Accorcia il testo prima di inviarlo. Non è stato tagliato.", "Accorcia il testo", "Buongiorno, vorrei un preventivo per i seguenti prodotti.", "Pagina della richiesta"],
      tr: ["Göndermeden önce metni kısaltın. Metnin tamamı korundu.", "Metni kısalt", "Merhaba, aşağıdaki ürünler için fiyat teklifi almak istiyorum.", "Talep sayfası"]
    })[locale] || [];
    Object.keys(textLimits).forEach(function (name) {
      var field = form.elements[name];
      field.removeAttribute("maxlength"); // 兼容已缓存的旧版 HTML。
      if (!field.id) field.id = "inquiry-" + name;
      var counter = document.createElement("small");
      counter.id = field.id + "-counter";
      counter.className = "inquiry-text-counter";
      counter.dir = "ltr";
      counter.setAttribute("aria-hidden", "true");
      field.closest("label").querySelector("span").appendChild(counter);
      field.setAttribute("aria-describedby", [field.getAttribute("aria-describedby"), counter.id].filter(Boolean).join(" "));
      textCounters[name] = counter;
    });
    var referenceField = form.elements.referenceUrl;
    var referenceFeedback = form.querySelector("#inquiry-reference-error");
    var referenceLimit = Number(referenceField && referenceField.dataset.urlLimit) || 500;
    // 较旧的缓存页面可能仍带原生 maxlength；不要在脚本接管后静默裁切网址。
    if (referenceField) {
      referenceField.removeAttribute("maxlength");
      referenceField.id = "inquiry-reference-url";
    }
    var referenceErrors = ({
      zh: ["请使用不含用户名或密码的产品链接。", "产品链接最多 500 个字符（含网址编码）。请缩短后再发送，原文已保留。"],
      en: ["Use a product link without a username or password.", "Product links are limited to 500 characters, including URL encoding. Shorten the link before sending. Your text has been kept."],
      es: ["Usa un enlace sin nombre de usuario ni contraseña.", "El enlace admite hasta 500 caracteres, incluidos los codificados. Acórtalo antes de enviarlo. Se ha conservado el texto."],
      ar: ["استخدم رابطًا لا يحتوي على اسم مستخدم أو كلمة مرور.", "الحد الأقصى لرابط المنتج ٥٠٠ حرف بعد ترميزه. اختصر الرابط قبل الإرسال؛ لم يُحذف النص الأصلي."],
      fr: ["Utilisez un lien sans nom d’utilisateur ni mot de passe.", "Le lien est limité à 500 caractères, encodage compris. Raccourcissez-le avant l’envoi. Le texte est conservé."],
      pt: ["Use um link sem nome de usuário ou senha.", "O link aceita até 500 caracteres, incluindo a codificação. Encurte-o antes de enviar. O texto foi mantido."],
      ru: ["Используйте ссылку без имени пользователя и пароля.", "Ссылка не должна превышать 500 символов с учётом кодирования. Сократите её перед отправкой. Исходный текст сохранён."],
      de: ["Verwenden Sie einen Link ohne Benutzernamen oder Passwort.", "Der Produktlink darf einschließlich URL-Kodierung höchstens 500 Zeichen enthalten. Bitte kürzen Sie ihn vor dem Senden. Ihr Text bleibt erhalten."],
      it: ["Usa un link senza nome utente o password.", "Il link può contenere al massimo 500 caratteri, inclusa la codifica. Accorcialo prima di inviarlo. Il testo originale è stato mantenuto."],
      tr: ["Kullanıcı adı veya parola içermeyen bir bağlantı kullanın.", "Ürün bağlantısı, URL kodlaması dahil en fazla 500 karakter olabilir. Göndermeden önce kısaltın. Yazdığınız metin korunur."]
    })[locale] || [];
    var omittedReference = ({
      zh: "当前参考链接无效，不会包含在 WhatsApp 消息中。", en: "The current link is invalid and will not be included in the WhatsApp message.",
      es: "El enlace no es válido y no se incluirá en el mensaje de WhatsApp.", ar: "الرابط الحالي غير صالح ولن يُدرج في رسالة واتساب.",
      fr: "Le lien actuel est invalide et ne sera pas inclus dans le message WhatsApp.", pt: "O link atual é inválido e não será incluído na mensagem do WhatsApp.",
      ru: "Эта ссылка недействительна и не войдёт в сообщение WhatsApp.", de: "Der aktuelle Link ist ungültig und wird nicht in die WhatsApp-Nachricht aufgenommen.",
      it: "Il link non è valido e non sarà incluso nel messaggio WhatsApp.", tr: "Geçerli olmayan bu bağlantı WhatsApp mesajına eklenmeyecek."
    })[locale];
    var endpoint = form.getAttribute("data-inquiry-endpoint") || "";
    var sourcePath = form.getAttribute("data-inquiry-source") || "";
    var privacyVersion = form.getAttribute("data-privacy-version") || "";
    var directButton = form.querySelector(".js-inquiry-direct");
    var status = form.querySelector(".inquiry-status");
    var feedbackRevision = 0, buyerActivity = 0, activityAtSubmit = 0;
    var feedbackDraftKey = null;
    document.addEventListener("focusin", function (event) {
      if (event.target !== status && event.target !== document.body && event.target !== document.documentElement) buyerActivity++;
    });
    form.addEventListener("input", function () { buyerActivity++; }, true);
    var turnstileElement = form.querySelector(".js-inquiry-turnstile");
    var widgetId = null;
    var verificationAttempt = 0;
    var verificationTimer = null;
    var resettingCheck = false, resetProblem = "", resetNotice = null, retryInNotice = false;
    var rejectedCheck = false;
    var turnstileToken = "";
    var retryRecord = null, retryContent = null, retryNotice = null, uncertainId = null, restoredRetryBaseline = null, retryTimer = null;
    var deliveryCopy = DELIVERY_COPY[locale] || DELIVERY_COPY.en;
    var waitRecord = null, waitTimer = null, waitStorageFailed = false;
    var submitting = false;
    var formStarted = false;
    var nativeValidationTracked = false;
    var attribution = sanitizeAttribution(window.jabbarCaptureAttribution());
    var additionalDetails = form.querySelector(".inquiry-additional-details");
    var draftPanel = form.querySelector(".inquiry-draft-panel");
    var draftNotice = form.querySelector(".inquiry-draft-notice");
    var draftClearButton = form.querySelector(".inquiry-draft-clear");
    var clearPrompt = form.querySelector(".inquiry-clear-prompt");
    var clearCancel = form.querySelector(".inquiry-clear-cancel");
    var clearConfirm = form.querySelector(".inquiry-clear-confirm");
    var draftFeedback = form.querySelector(".inquiry-draft-feedback");
    var draftNoticeText = draftNotice ? draftNotice.textContent : "";
    var draftLastSignature = "";
    var draftLastSavedAt = 0;
    // 只翻译设计室原样生成的片段。客户改过的字段、备注前后追加的文字保持原样。
    var planDelta = form.querySelector("#inquiry-plan-delta");
    var planTerms, storePlan = null;
    try { planTerms = JSON.parse(planDelta.getAttribute("data-plan-terms")); } catch (_) { planTerms = null; }
    // 方案关联属于这张询价，而不是一个必须原样保留的商品标题。
    var unlinkPlan = document.createElement("button");
    unlinkPlan.type = "button";
    unlinkPlan.id = "inquiry-plan-unlink";
    unlinkPlan.className = "plan-unlink";
    unlinkPlan.hidden = true;
    if (draftPanel && planTerms && planTerms.unlinkPlan) {
      unlinkPlan.textContent = planTerms.unlinkPlan;
      var quantityField = planDelta.closest("label");
      var planQuantity = document.createElement("div");
      planQuantity.className = "plan-quantity";
      unlinkPlan.addEventListener("click", function () {
        if (submitting) return;
        // 关闭数量比较不应抹掉系统摘要的出处，否则之后替换清单无法安全拆分。
        if (storePlan) storePlan.detached = true;
        draftLastSignature = "";
        saveDraft();
        form.elements.quantity.focus();
      });
    }
    // 方案只传已确认的短文本；草稿键、客户联系信息及图纸不进入网址。
    var editKey = "jabbar.planner.edit", revisedKey = "jabbar.planner.revised";
    // 初次进入时先取消旧回改；慢资源可能让首次 pageshow 晚于“返回修改方案”的点击。
    function cancelPreviousEdit() {
      try { sessionStorage.removeItem(editKey); } catch (_) {}
    }
    cancelPreviousEdit();
    var planCard, planWidgets, mergePanel, mergeReview, scopeBox;
    var omittedProducts = new WeakMap();
    var approvedGoods = new WeakMap();
    function scopeToken(plan) {
      return plan?.tokens.note.find(part => Array.isArray(part) && ["racksOnly","racksExtra"].includes(part[0]))?.[0];
    }
    function reviewScopeNeeded() {
      return scopeToken(storePlan) === "racksOnly" && items.payload().length > 0;
    }
    // 只按本页的商品和完整链接确认范围。数量、留言变化或换语不撤销确认；
    // 替换和新增商品时恢复原来的三选一，既不覆盖手写备注也不向设计室转交行内容。
    function checkExtraGoods(field) {
      if (scopeToken(storePlan) !== "racksExtra") return;
      var names = JSON.stringify(items.payload().map(row => [row.product,row.referenceUrl]));
      if (!approvedGoods.has(storePlan)) {
        approvedGoods.set(storePlan,names);
        return;
      }
      if (approvedGoods.get(storePlan) === names) return;
      var tokens = {...storePlan.tokens, note:storePlan.tokens.note.map(t => t[0] === "racksExtra" ? ["racksOnly"] : t)};
      var next = localizedPlan({...storePlan,tokens:tokens});
      if (!next) return;
      var merged = replaceSummary(field.value,storePlan.note,next.note);
      if (merged !== null) field.value = merged;
      storePlan.tokens = tokens;
      storePlan.note = next.note;
      approvedGoods.delete(storePlan);
    }
    // 附加行只在询价页处理。暂存跟随本标签页草稿；排除仅在本页提供撤销。
    function syncScopeReview() {
      var current = items.values(), parked = storePlan.parked || [], skipped = omittedProducts.get(storePlan) || [];
      var conflict = reviewScopeNeeded();
      scopeBox.hidden = !conflict && !parked.length && !skipped.length;
      scopeBox.replaceChildren();
      if (scopeBox.hidden) return;
      function lineList(key, rows) {
        var pattern = rows.length === 1 && planTerms[key + "One"] || planTerms[key];
        var caption = pattern.replace("{0}",localCount(rows.length,locale));
        scopeBox.append(planNode("strong","",caption));
        var list = planNode("ul","");
        rows.forEach(function (row) {
          var entry = planNode("li","");
          entry.append(planNode("bdi","",row.product || row.referenceUrl || "—")," · ",planNode("bdi","",row.quantity || "—"));
          list.append(entry);
        });
        scopeBox.append(list);
      }
      function action(key,run,disabled,label) {
        var button = planNode("button",key === "rackKeep" ? "plan-edit" : "plan-toggle",label || planTerms[key]);
        button.dataset.scopeAction = key;
        button.disabled = submitting || !!mergePanel || !!disabled;
        button.onclick = function () {
          if (submitting || mergePanel || !button.isConnected) return;
          if (run() === false) return;
          draftLastSignature = "";
          validateTextFields();
          saveDraft();
          forgetEditedRetry();
          refreshVerificationFallback();
          (mergePanel || (scopeBox.hidden ? planWidgets.open : scopeBox)).focus();
        };
        scopeBox.append(button);
      }
      if (conflict) {
        lineList("rackConflict",current);
        action("rackKeep",function () {
          var plan = localizedPlan({...storePlan,tokens:{...storePlan.tokens,
            note:storePlan.tokens.note.map(t => t[0] === "racksOnly" ? ["racksExtra"] : t)}});
          if (plan) reviewRevision(plan);
        });
        action("rackPark",function () {
          if (!transferSheetNotes(current,false)) return false;
          storePlan.parked = parked.concat(current);
          items.restore([],items.overall(),true);
        },!draftStorageReadable || parked.length + current.length > 9);
        action("rackSkip",function () {
          if (!transferSheetNotes(current,false)) return false;
          omittedProducts.set(storePlan,skipped.concat(current));
          items.restore([],items.overall(),true);
        },skipped.length + current.length > 9);
      }
      function recovery(lines,saved) {
        if (!lines.length) return;
        lineList(saved ? "rackParked" : "rackSkipped",lines);
        var full = current.length + lines.length > 9;
        action("rackRestore",function () {
          if (!transferSheetNotes(lines,true)) return false;
          if (saved) delete storePlan.parked;
          else omittedProducts.delete(storePlan);
          items.restore(current.concat(lines),items.overall(),true);
        },full,(saved ? planTerms.rackRestore : planTerms.rackUndoSkip).replace("{0}",localCount(lines.length,locale)));
        if (full) scopeBox.append(planNode("small","",ITEM_LABELS[locale][6]));
      }
      recovery(parked,true);
      recovery(skipped,false);
    }
    function clearPlanReview() {
      mergePanel?.remove();
      mergePanel = mergeReview = null;
    }
    function planNode(tag, cls, text) {
      var node = document.createElement(tag);
      node.className = cls;
      if (tag === "button") node.type = "button";
      if (text) node.textContent = text;
      return node;
    }

    function buildPlanCard() {
      var main = form.closest(".inquiry-panel").querySelector(".inquiry-copy-intro");
      var desktop = window.matchMedia(sideReviewQuery);
      planCard = planNode("section", "inquiry-plan-card field-wide");
      planCard.id = "inquiry-plan-card";
      planCard.setAttribute("aria-label", planTerms.shopDesign);
      var title = planNode("strong","plan-caption");
      var info = planNode("div","plan-facts");
      var compare = planNode("div","plan-difference");
      var actions = planNode("div","plan-buttons");
      var open = planNode("button","plan-toggle",planTerms.planView);
      var edit = planNode("button","plan-edit",planTerms.editDesign);
      edit.id = "inquiry-plan-edit";
      var editHint = planNode("small","plan-feedback");
      editHint.id = "inquiry-plan-edit-hint";
      var view = planNode("div","plan-full");
      var display = planNode("div","plan-body");
      display.dir = "auto";
      var copy = planNode("button","plan-copy",planTerms.quoteCopy);
      var feedback = planNode("small","plan-feedback");
      feedback.setAttribute("role","status");
      view.id = "inquiry-plan-full";
      view.hidden = true;
      open.setAttribute("aria-controls",view.id);
      open.setAttribute("aria-expanded","false");
      open.addEventListener("click",function () {
        view.hidden = !view.hidden;
        open.setAttribute("aria-expanded",String(!view.hidden));
        open.textContent = view.hidden ? planTerms.planView : planTerms.planHide;
        if (view.hidden) feedback.textContent = "";
      });
      copy.addEventListener("click",async function () {
        try {
          await navigator.clipboard.writeText(display.textContent);
          feedback.textContent = planTerms.quoteCopied;
        } catch (_) {
          var range = document.createRange();
          range.selectNodeContents(display);
          window.getSelection().removeAllRanges();
          window.getSelection().addRange(range);
          feedback.textContent = planTerms.copyManually;
        }
      });
      edit.addEventListener("click",function () {
        if (!storePlan || submitting) return;
        try {
          if (!storePlan.edition || !storePlan.canEdit || !draftStorageReadable) throw Error();
          draftLastSignature = "";
          saveDraft();
          var record = JSON.parse(sessionStorage.getItem(DRAFT_KEY));
          if (!record || record.storePlan?.edition !== storePlan.edition || Date.now()-record.savedAt >= DRAFT_MAX_AGE ||
            JSON.stringify(record.fields) !== JSON.stringify(draftFields())) throw Error();
          var onlyRacks = !!scopeToken(storePlan);
          var selection = separatePicks(storePlan);
          // 只传仍是原选品、同单位且件数明确的保留行合计，不复制客户输入的行名、链接或联系方式。
          var retained = selection.other.length && selection.other.every(function (row) {
            return row.originPick && row.product === row.originPick.product && /^[1-9]\d{0,5}$/.test(row.quantity);
          }) ? selection.other.reduce(function (sum,row) { return sum + Number(row.quantity); },0) : undefined;
          // 分开询价是已确认的第三种范围。仅转交选择，不向设计室复制附加行的文字。
          var separateGoods = scopeToken(storePlan) === "racksExtra" && selection.other.length > 0;
          sessionStorage.setItem(editKey, JSON.stringify({edition:storePlan.edition,onlyRacks:onlyRacks,separateGoods:separateGoods,retained:retained,
            picks:selection.picks,locked:selection.locked,limit:9-selection.other.length,
            attachFit:!onlyRacks && storePlan.attachFit === true,time:record.savedAt}));
          location.assign((locale === "zh" ? "/" : "/"+locale+"/")+"store-planner/");
        } catch (_) { feedback.textContent = planTerms.cannotEdit; }
      });
      actions.append(open,edit);
      view.append(display,copy);
      planCard.append(title,info,compare,actions,editHint,view,feedback);
      scopeBox = planNode("section","plan-scope-review");
      scopeBox.id = "inquiry-scope-review";
      scopeBox.tabIndex = -1;
      scopeBox.hidden = true;
      info.after(scopeBox);
      function position() {
        moveInquiryBlock(planCard, function () {
          if (desktop.matches && main) main.after(planCard);
          else draftPanel.before(planCard);
        });
      }
      position();
      desktop.addEventListener("change",position);
      var label = form.elements.note.closest("label");
      var caption = label.querySelector("span").firstChild;
      var memoBox = planNode("label","plan-memo field-wide");
      var memo = planNode("textarea","plan-message");
      memo.id = "inquiry-plan-memo";
      memo.rows = 2;
      memo.dir = "auto";
      memo.placeholder = form.elements.note.placeholder;
      var space = planNode("small","plan-space");
      space.id = "inquiry-plan-space";
      memo.setAttribute("aria-describedby",space.id);
      memo.setAttribute("aria-label",planTerms.planMemo);
      var warning = planNode("small","plan-review-warning field-wide",planTerms.planChanged);
      memoBox.append(planNode("span","",planTerms.planMemo),memo,space);
      label.before(memoBox,warning);
      memo.addEventListener("input",function () {
        if (!storePlan || memoBox.hidden) return;
        form.elements.note.value = storePlan.note + (memo.value ? "\n"+memo.value : "");
        form.elements.note.dispatchEvent(new Event("input",{bubbles:true}));
      });
      planWidgets = { title,info,compare,edit,editHint,open,view,display,feedback,memoBox,memo,space,warning,caption,original:caption.data };
    }
    function updatePlanEdit() {
      if (!planWidgets || !storePlan) return;
      var w = planWidgets;
      var canEdit = storePlan.edition && storePlan.canEdit && draftStorageReadable;
      w.edit.hidden = !canEdit;
      w.edit.disabled = !canEdit || submitting || !!pendingItems || !!pendingEstimate || !!mergePanel || reviewScopeNeeded();
      w.editHint.textContent = canEdit ? "" : planTerms.cannotEdit;
    }
    function updatePlanCard() {
      if (!planCard && !storePlan) return;
      if (!planCard) buildPlanCard();
      var w = planWidgets, field = form.elements.note;
      planCard.hidden = !storePlan;
      w.memoBox.hidden = w.warning.hidden = !storePlan;
      if (!storePlan) {
        if (planQuantity.isConnected) planQuantity.replaceWith(quantityField);
        w.view.hidden = true;
        w.open.setAttribute("aria-expanded","false");
        w.open.textContent = planTerms.planView;
        w.title.textContent = w.info.textContent = w.compare.textContent = w.display.textContent = "";
        w.feedback.textContent = w.memo.value = "";
        w.memo.setCustomValidity("");
        w.memo.removeAttribute("aria-invalid");
        w.caption.data = w.original;
        clearPlanReview();
        return;
      }
      if (!planQuantity.isConnected) {
        quantityField.before(planQuantity);
        planQuantity.append(quantityField,unlinkPlan);
      }
      checkExtraGoods(field);
      w.title.textContent = storePlan.product;
      var tokens = storePlan.tokens.note;
      var zone = tokens.find(t => Array.isArray(t) && t[0] === "cadSection");
      var summary = [storePlan.quantity];
      if (zone) summary.push(planTerms.cadSection.replace("{0}",zone[1]).replace("{1}",zone[2]));
      if (storePlan.count) summary.push(planTerms[scopeToken(storePlan) || (tokens.some(part => Array.isArray(part) && part[0] === "stockAdvice") ? "stockAdvice" : "stockScope")]);
      if (storePlan.catalogReview) summary.push(planTerms.pickReview);
      w.info.textContent = summary.join(" · ");
      syncScopeReview();
      w.compare.textContent = planDelta.hidden ? "" : planDelta.textContent;
      w.display.textContent = storePlan.note;
      updatePlanEdit();
      w.caption.data = planTerms.planSubmitText;
      var exact = field.value === storePlan.note;
      var separate = exact || field.value.startsWith(storePlan.note+"\n");
      w.memoBox.hidden = !separate;
      w.warning.hidden = separate;
      var excess = separate ? Math.max(0,field.value.length-textLimits.note) : 0;
      var error = excess ? planTerms.planExcess.replace("{0}",localCount(excess,locale)) : "";
      w.memo.setCustomValidity(error);
      if (excess) w.memo.setAttribute("aria-invalid","true");
      else w.memo.removeAttribute("aria-invalid");
      w.space.className = excess ? "inquiry-required-error" : "plan-space";
      if (excess) w.space.setAttribute("role","status");
      else w.space.removeAttribute("role");
      if (separate) {
        var val = exact ? "" : field.value.slice(storePlan.note.length+1);
        if (w.memo.value !== val) w.memo.value = val;
        w.space.textContent = error || planTerms.planRemaining.replace("{0}",localCount(Math.max(0,textLimits.note-storePlan.note.length-1-val.length),locale));
      }
    }

    // 设计页只移交公开模型的词条、已确认的柜号与采购件数。商品名称在本页重建。
    function planPicks(plan) {
      if (plan.picks === undefined) return [];
      if (!Array.isArray(plan.picks) || plan.picks.length > 9) throw Error();
      if (!plan.picks.length) return [];
      if (!plan.count || scopeToken(plan)) throw Error();
      var allowed = new Set(planDelta.dataset.productKeys.split(" "));
      return plan.picks.map(function (p) {
        if (!p || !allowed.delete(p.key) || !Object.hasOwn(planTerms,p.key) ||
            typeof p.quantity !== "string" || !/^[1-9]\d{0,5}$/.test(p.quantity) ||
            !Array.isArray(p.racks) || p.racks.length > plan.count ||
            !p.racks.every((n,i) => Number.isInteger(n) && n > (i ? p.racks[i-1] : 0) && n <= plan.count)) throw Error();
        var positions = p.racks.length ? p.racks.map(n => "#"+n).join(", ") : planTerms.pickAll;
        var name = planTerms[p.key]+" · "+positions;
        if (positions.length > 210 || name.length > textLimits.product) throw Error();
        return {key:p.key, quantity:p.quantity, racks:p.racks, product:name};
      });
    }
    function pickLines(plan) {
      // 关联随草稿行移动或删除，不依赖行序和可编辑的商品名称。payload() 仍只发三个业务字段。
      return plan.picks.map(p => ({product:p.product,quantity:p.quantity,referenceUrl:"",originPick:p}));
    }
    // 只替换仍与上次交接逐字一致的商品。客户改过的数量、链接和手填行仍属于询价单。
    function separatePicks(plan) {
      var other = items.values(), picks = [];
      (plan.picks || []).forEach(function (p) {
        var at = other.findIndex(row => row.originPick?.key === p.key);
        if (at < 0) at = other.findIndex(row => !row.originPick && row.product === p.product);
        if (at < 0) return;
        var line = other[at];
        line.originPick = p;
        if (line.product === p.product && line.quantity === p.quantity && !line.referenceUrl) {
          other.splice(at,1);
          picks.push({key:p.key,quantity:p.quantity,racks:p.racks});
        }
      });
      var locked = Array.from(new Set(other.concat(plan.parked || []).map(row => row.originPick?.key).filter(Boolean)));
      return {other:other,picks:picks,locked:locked};
    }
    function localizedPlan(plan) {
      if (!planTerms || !plan || !plan.tokens || !Number.isInteger(plan.count) || plan.count < 0 || plan.count > 9999) return null;
      var result = { count: plan.count, tokens: plan.tokens, detached: plan.detached === true };
      if (typeof plan.edition === "string" && /^[0-9a-f]{16}$/.test(plan.edition)) {
        result.edition = plan.edition;
        result.canEdit = plan.canEdit === true;
        result.attachFit = plan.attachFit === true;
      }
      try {
        ["product", "quantity", "note"].forEach(function (name) {
          var parts = plan.tokens[name];
          if (typeof plan[name] !== "string" || !plan[name] || plan[name].length > textLimits[name] ||
              !Array.isArray(parts) || parts.length > 240) throw Error();
          result[name] = parts.map(function (part) {
            if (typeof part === "string" && part.length <= 120) return part;
            if (!Array.isArray(part) || typeof part[0] !== "string" || !Object.hasOwn(planTerms, part[0]) ||
                part.length > 3 || !part.slice(1).every(function (a) { return /^\d{1,6}(?:\.\d{1,3})?$/.test(String(a)); })) throw Error();
            return planTerms[part[0]].replace(/\{(\d+)\}/g, function (_, n) { return String(part[1 + Number(n)]); });
          }).join("");
          if (!result[name] || (name !== "note" && (result[name].length > textLimits[name] || /[\r\n]/.test(result[name])))) throw Error();
        });
        result.picks = planPicks(plan);
      } catch (_) { return null; }
      return result;
    }

    function replaceSummary(text, source, target) {
      var at = text.indexOf(source);
      if (at < 0 || at !== text.lastIndexOf(source)) return null;
      return text.slice(0, at) + target + text.slice(at + source.length);
    }

    // 仅迁移本机的旧版方案，不接受已下架商品的新交接，也不按关键字清洗客户手填内容。
    var retiredPlanItems = new Set(["snack","can","cereal","miniTin"]);
    function migratePlanDraft(plan) {
      var note = plan?.tokens?.note;
      if (!Array.isArray(note) || note.length > 240 ||
          (plan.picks !== undefined && (!Array.isArray(plan.picks) || plan.picks.length > 9))) return plan;
      var review = plan.catalogReview === true;
      var tokens = note.map(function (part) {
        if (Array.isArray(part) && part.length === 1 && (part[0] === "pantry" || retiredPlanItems.has(part[0]))) {
          review = true;
          return ["unassigned"];
        }
        return part;
      });
      var picks = (plan.picks || []).filter(function (pick) {
        if (!retiredPlanItems.has(pick?.key)) return true;
        review = true;
        return false;
      });
      return review ? {...plan, catalogReview:true, tokens:{...plan.tokens,note:tokens}, picks:picks} : plan;
    }
    function keepDraftRow(row) {
      if (!hasProductData(row)) return false;
      var pick = row?.originPick;
      if (!retiredPlanItems.has(pick?.key)) return true;
      // 客户改过的商品、数量、链接或备注保留为独立手填行，不再与旧版商品关联。
      delete row.originPick;
      return !pick.product || !pick.quantity || row.product !== pick.product ||
        row.quantity !== pick.quantity || !!row.referenceUrl || !!row.memo;
    }

    function translatePlan(record) {
      var previous = migratePlanDraft(record.storePlan), next = localizedPlan(previous);
      if (!next) return null;
      var fields = record.fields;
      if (previous.catalogReview === true) next.catalogReview = true;
      if (fields.product === previous.product) fields.product = next.product;
      if (Array.isArray(previous.parked) && previous.parked.length <= 9 &&
          previous.parked.every(r => r && ["product","quantity","referenceUrl"].every(k => typeof r[k] === "string"))) {
        next.parked = previous.parked.filter(keepDraftRow);
        if (!next.parked.length) delete next.parked;
      }
      if (fields.additionalProducts) fields.additionalProducts = fields.additionalProducts.filter(keepDraftRow);
      if (fields.additionalProducts || next.parked) {
        // 手工修改行可能来自旧版门店，柜号按原方案保存，不能用新店的柜位数量覆盖。
        (fields.additionalProducts || []).concat(next.parked || []).forEach(function (row) {
          if (!row?.originPick) return;
          try {
            var before = row.originPick;
            var translatedPick = planPicks({picks:[before],count:9999,tokens:{note:[]}})[0];
            if (row.product === before.product) row.product = translatedPick.product;
            row.originPick = translatedPick;
          } catch (_) { delete row.originPick; }
        });
        next.picks.forEach(function (p,i) {
          var before = previous.picks[i].product;
          var row = fields.additionalProducts?.find(r => before && !r?.originPick && r?.product === before);
          if (row) { row.product = p.product; row.originPick = p; }
        });
      }
      function translatedQuantity(value) {
        if (value === previous.quantity) return next.quantity;
        if (!previous.count || previous.tokens.quantity.length !== 1 || previous.tokens.quantity[0][0] !== "rackTotal") return "";
        // 只替换内置数量模板的单位。客户另填的公斤、箱数、混合文本等逐字保留。
        var edited = String(value || "").match(/[0-9０-９٠-٩۰-۹]{1,6}/);
        if (!edited || previous.quantity.replace(String(previous.count), edited[0]) !== value) return "";
        return planTerms.rackTotal.replace("{0}", edited[0]);
      }
      fields.quantity = translatedQuantity(fields.quantity) || fields.quantity;
      // 修复旧草稿中被移至整单的节数；不推断用户自己输入的整单数量。
      if (previous.count && !fields.quantity && fields.additionalProducts?.length && fields.overallQuantity) {
        var original = translatedQuantity(fields.overallQuantity);
        if (original) {
          fields.quantity = original;
          fields.overallQuantity = "";
        }
      }
      var translated = replaceSummary(fields.note, previous.note, next.note);
      if (translated !== null && translated.length <= textLimits.note) {
        fields.note = translated;
      } else {
        // 记录实际保留的原语种摘要。超长时不截字，不把未显示的译文当成下一轮依据。
        next.note = previous.note;
        next.awaitingTranslation = translated !== null;
      }
      return next;
    }

    var noteMessage = document.createElement("small");
    noteMessage.className = "field-wide inquiry-field-hint";
    noteMessage.id = "inquiry-plan-note-limit";
    noteMessage.setAttribute("role", "status");
    var refreshNote = document.createElement("button");
    refreshNote.type = "button";
    refreshNote.className = "field-wide calculator-secondary-button";
    refreshNote.id = "inquiry-plan-refresh";
    function pendingTranslation() {
      if (!storePlan || !storePlan.awaitingTranslation) return null;
      var plan = localizedPlan(storePlan);
      if (!plan) return null;
      var text = replaceSummary(form.elements.note.value, storePlan.note, plan.note);
      return text === null ? null : { plan: plan, text: text };
    }
    function updateNoteChoice() {
      var pending = pendingTranslation();
      // 通用提示和按钮有自己的 display 规则；只挂载当前需要的控件。
      var node = pending && (pending.text.length > textLimits.note ? noteMessage : refreshNote);
      if (node !== noteMessage) noteMessage.remove();
      if (node !== refreshNote) refreshNote.remove();
      if (node && !node.isConnected) {
        node.textContent = node === noteMessage ? planTerms.noteLimit : planTerms.refreshNote;
        form.elements.note.closest("label").after(node);
      }
    }
    refreshNote.addEventListener("click", function () {
      var pending = pendingTranslation();
      if (submitting || !pending || pending.text.length > textLimits.note) return;
      storePlan = pending.plan;
      form.elements.note.value = pending.text;
      form.elements.note.dispatchEvent(new Event("input", { bubbles: true }));
      form.elements.note.focus();
    });
    function comparePlanQuantity() {
      if (!planDelta) return;
      var actual = readValue("quantity");
      var hint = form.querySelector("#inquiry-quantity-hint");
      var quantityField = form.elements.namedItem("quantity");
      if (hint && hint.dataset.planHidden) {
        hint.hidden = false;
        hint.classList.add("inquiry-field-hint");
        if (quantityField) quantityField.setAttribute("aria-describedby", hint.id);
        delete hint.dataset.planHidden;
      }
      planDelta.hidden = true;
      planDelta.textContent = "";
      // 包括多商品场景在内，均以第一项和原方案比较，不比较整单总量。
      unlinkPlan.hidden = !hasStorePlan() || !storePlan.count;
      if (!hasStorePlan() || !storePlan.count || !planTerms || !readValue("product")) return;
      if (actual === storePlan.quantity) return;
      var normalized = actual.normalize("NFKC").replace(/[٠-٩۰-۹]/g, function (c) { return c.charCodeAt(0) & 15; });
      // 仅接受纯整数、明确的货架单位或原摘要中的数量模板。不能把箱、重量、百分比当成节。
      var number = normalized.match(/^(\d{1,6})$/);
      if (!number) {
        var digits = normalized.match(/\d{1,6}/);
        if (digits && planTerms.rackTotal.replace("{0}",digits[0]).normalize("NFKC") === normalized) number = digits;
        else number = normalized.match(/^(\d{1,6})\s*(?:节(?:货架)?|货架|(?:shelving )?units?|racks?|estanterías?|módulos?|وحدة(?: رفوف)?|وحدات رفوف|rayonnages?|modules?|estantes?|секц\.?|секций|стеллажей|regale?|einheiten|scaffali|moduli|raf|ünite)$/i);
      }
      var values = document.createElement("strong");
      values.textContent = planTerms.plannedQty + ": " + storePlan.count + " · " + planTerms.askedQty + ": ";
      var output = document.createElement("bdi");
      output.textContent = actual || planTerms.noQty;
      values.append(output);
      if (number) {
        var difference = Number(number[1] || number[0]) - storePlan.count;
        if (!difference) return;
        var words = planTerms.qtyDelta.split("{0}"), diff = document.createElement("bdi");
        diff.dir = "ltr";
        diff.textContent = (difference > 0 ? "+" : "") + difference;
        values.append(" · " + words[0], diff, words[1] || "");
      }
      planDelta.append(values, " ", actual && !number ? (planTerms.checkUnits || planTerms.checkPlanQty) : planTerms.checkPlanQty);
      planDelta.hidden = false;
      if (hint && !hint.hidden) {
        hint.dataset.planHidden = "1";
        // 通用提示样式会覆盖 hidden 的 display:none，差异与填写说明不能同屏挤占空间。
        hint.classList.remove("inquiry-field-hint");
        hint.hidden = true;
        if (quantityField) quantityField.setAttribute("aria-describedby", planDelta.id);
      }
    }
    var draftStorageReadable = true;
    var draftRemovalPending = false;
    var restoringClearedPage = false;
    var draftExpiryTimer = null;
    var estimateText = "";
    var estimateProduct = "";
    var estimateReport = null;
    var pendingEstimate = null;
    var pendingItems = null;
    var importPanel = null;
    var importNotes = null, estimateNotes = null;
    var importCopy = IMPORT_OPTIONS[locale] || IMPORT_OPTIONS.en;
    var sheetCopy = SHEET_NOTE_COPY[locale] || SHEET_NOTE_COPY.en;
    var amountCopy = AMOUNT_REVIEW[locale] || AMOUNT_REVIEW.en;
    var summaryCopy = ({
      zh:["替换前请核对估算","新估算缺少","商品名称","估算备注","原估算","新估算","保留原估算","改用新估算"],
      en:["Compare before replacing","Missing from the new estimate","Product name","Estimate notes","Previous estimate","New estimate","Keep previous estimate","Use new estimate"],
      es:["Compara antes de sustituir","Falta en el nuevo cálculo","Producto","Notas del cálculo","Cálculo anterior","Nuevo cálculo","Mantener el anterior","Usar el nuevo"],
      ar:["راجع التقدير قبل استبداله","المعلومات الناقصة في التقدير الجديد","اسم المنتج","ملاحظات التقدير","التقدير السابق","التقدير الجديد","إبقاء التقدير السابق","استخدام التقدير الجديد"],
      fr:["Comparez avant de remplacer","Éléments absents du nouveau calcul","Nom du produit","Notes du calcul","Ancien calcul","Nouveau calcul","Garder l’ancien calcul","Utiliser le nouveau calcul"],
      pt:["Compare antes de substituir","Falta no novo cálculo","Nome do produto","Notas do cálculo","Cálculo anterior","Novo cálculo","Manter o cálculo anterior","Usar o novo cálculo"],
      ru:["Сравните перед заменой","В новом расчёте отсутствуют","Название товара","Примечания к расчёту","Предыдущий расчёт","Новый расчёт","Оставить предыдущий","Использовать новый"],
      de:["Vor dem Ersetzen vergleichen","In der neuen Berechnung fehlt","Produktname","Notizen zur Berechnung","Bisherige Berechnung","Neue Berechnung","Bisherige behalten","Neue verwenden"],
      it:["Confronta prima di sostituire","Dati mancanti nel nuovo calcolo","Nome del prodotto","Note del calcolo","Calcolo precedente","Nuovo calcolo","Mantieni il precedente","Usa il nuovo calcolo"],
      tr:["Değiştirmeden önce karşılaştırın","Yeni hesaplamada eksik","Ürün adı","Hesaplama notları","Önceki hesaplama","Yeni hesaplama","Öncekini koru","Yeni hesaplamayı kullan"]
    })[locale];
    var firstSheetNote = "";
    var firstSheetTitleLength = 0;
    var decisionPanel = null;
    // 产品名称来自买家，始终用 textContent 和独立的双向文本节点展示。
    var decisionCopy = ({
      zh: ["请选择要报价的产品", "询价产品", "估算产品", "保留询价产品，不附估算", "改用估算产品，并附上估算", "请填写想采购的产品。", "请填写可回复的联系方式。"],
      en: ["Which product should we quote?", "Inquiry product", "Calculator product", "Keep inquiry product without estimate", "Use calculator product and attach estimate", "Enter the product you want to source.", "Enter a way for us to contact you."],
      es: ["¿Para qué producto necesitas la cotización?", "Producto de la consulta", "Producto del cálculo", "Mantener el producto sin el cálculo", "Usar el producto del cálculo y adjuntarlo", "Indica el producto que quieres comprar.", "Indica cómo podemos contactarte."],
      ar: ["لأي منتج تريد عرض السعر؟", "منتج الاستفسار", "منتج الحاسبة", "الاحتفاظ بمنتج الاستفسار دون التقدير", "استخدام منتج الحاسبة وإرفاق التقدير", "أدخل المنتج الذي تريد شراءه.", "أدخل وسيلة للتواصل معك."],
      fr: ["Pour quel produit souhaitez-vous un devis ?", "Produit de la demande", "Produit du calcul", "Garder le produit sans le calcul", "Utiliser le produit du calcul et joindre le résultat", "Indiquez le produit recherché.", "Indiquez comment vous contacter."],
      pt: ["Para qual produto deseja uma cotação?", "Produto da consulta", "Produto do cálculo", "Manter o produto sem a estimativa", "Usar o produto do cálculo e anexar a estimativa", "Informe o produto que deseja comprar.", "Informe como podemos entrar em contato."],
      ru: ["Для какого товара нужен расчёт цены?", "Товар в заявке", "Товар в калькуляторе", "Оставить товар из заявки без расчёта", "Использовать товар из калькулятора и приложить расчёт", "Укажите товар, который хотите заказать.", "Укажите, как с вами связаться."],
      de: ["Für welches Produkt möchten Sie ein Angebot?", "Produkt der Anfrage", "Produkt aus dem Rechner", "Anfrageprodukt ohne Berechnung behalten", "Rechnerprodukt verwenden und Berechnung beifügen", "Geben Sie das gewünschte Produkt ein.", "Geben Sie eine Kontaktmöglichkeit an."],
      it: ["Per quale prodotto desideri un preventivo?", "Prodotto della richiesta", "Prodotto del calcolo", "Mantieni il prodotto senza il calcolo", "Usa il prodotto del calcolo e allega la stima", "Indica il prodotto che cerchi.", "Indica come possiamo contattarti."],
      tr: ["Hangi ürün için teklif istiyorsunuz?", "Talepteki ürün", "Hesaplanan ürün", "Talepteki ürünü hesaplama olmadan tut", "Hesaplanan ürünü kullan ve tahmini ekle", "Satın almak istediğiniz ürünü yazın.", "Size nasıl ulaşabileceğimizi belirtin."]
    })[locale];
    var estimateSection = null;
    var estimateWarning = null;
    var estimateCopy = ({
      zh: ["随询价发送的计算摘要", "移除计算摘要", "计算摘要超过 4,096 字符。请在计算器中缩短摘要，或移除它；询价备注不受影响。"],
      en: ["Attached calculator summary", "Remove summary", "The estimate exceeds 4,096 characters. Shorten it in the calculator or remove it. Your inquiry notes are unaffected."],
      es: ["Resumen de cálculo adjunto", "Quitar el resumen", "El cálculo supera los 4096 caracteres. Acórtalo en la calculadora o quítalo. No afecta a tus notas."],
      ar: ["ملخص الحساب المرفق", "إزالة الملخص", "يتجاوز التقدير ٤٠٩٦ حرفًا. اختصره في الحاسبة أو أزله. ملاحظات الاستفسار لا تتأثر."],
      fr: ["Récapitulatif du calcul joint", "Retirer le récapitulatif", "L’estimation dépasse 4 096 caractères. Raccourcissez-la dans le calculateur ou retirez-la. Vos notes ne sont pas concernées."],
      pt: ["Resumo do cálculo anexado", "Remover o resumo", "A estimativa excede 4096 caracteres. Reduza-a na calculadora ou remova-a. As suas notas não são afetadas."],
      ru: ["Приложенная сводка расчёта", "Убрать сводку", "Расчёт длиннее 4096 символов. Сократите его в калькуляторе или уберите. Примечания к заявке менять не нужно."],
      de: ["Beigefügte Berechnung", "Berechnung entfernen", "Die Berechnung überschreitet 4096 Zeichen. Kürzen Sie sie im Rechner oder entfernen Sie sie. Ihre Anfragenotizen bleiben unverändert."],
      it: ["Riepilogo del calcolo allegato", "Rimuovi il riepilogo", "La stima supera 4096 caratteri. Accorciala nel calcolatore o rimuovila. Le tue note non cambiano."],
      tr: ["Eklenen hesaplama özeti", "Özeti kaldır", "Tahmin 4096 karakteri aşıyor. Hesaplayıcıda kısaltın veya kaldırın. Talep notlarınız etkilenmez."]
    })[locale];

    if (!directButton || !turnstileElement || !endpoint || !sourcePath || !privacyVersion) {
      return;
    }

    var directButtonLabel = directButton.dataset.readyLabel || directButton.textContent;
    var waitingButtonLabel = directButton.dataset.readyLabel ? directButton.textContent : messages.turnstileChecking;
    var verificationFailed = false;
    var interactiveCheck = false;
    var referenceLayout = { moving:false };
    var refreshDisclosureLabels = arrangeNarrowInquiry(form, additionalDetails, locale, referenceLayout);
    function hasStorePlan() { return Boolean(storePlan && !storePlan.detached); }
    var items = productList(form, locale, referenceError, completedReference, textCopy[0], function () {
      syncSheetTitles();
      validateTextFields();
      saveDraft();
      markFormStart();
      forgetEditedRetry();
      updateStatusForDraftEdit();
      refreshDisclosureLabels();
    }, function () { return storePlan; },transferSheetNotes);
    ["product","quantity","referenceUrl"].forEach(function (key) {
      watchSheetRow(form.elements[key],function () {
        if (!firstSheetNote || readValue("product") || readValue("quantity") || readValue("referenceUrl")) return;
        if (!transferSheetNotes([{sheetNote:firstSheetNote}],false)) return false;
        firstSheetNote = "";
      });
    });
    keepInquiryFocusVisible(form);

    function analyticsParams(extra) {
      var params = {
        locale: locale,
        source_path: sourcePath
      };
      ATTRIBUTION_FIELDS.forEach(function (key) {
        params[key] = attribution[key] || "";
      });
      return Object.assign(params, extra || {});
    }

    function trackEvent(eventName, extra) {
      var params = analyticsParams(extra);
      if (typeof window.jabbarTrack === "function") {
        window.jabbarTrack(eventName, params);
      } else if (typeof window.gtag === "function") {
        window.gtag("event", eventName, params);
      }
    }

    function boundedDuration(startedAt) {
      var elapsed = Number.isFinite(startedAt) ? Date.now() - startedAt : 0;
      return Math.max(0, Math.min(60000, Math.round(elapsed)));
    }

    function trackSubmitError(errorCode, statusCode, stage, startedAt) {
      var normalizedCode = typeof errorCode === "string" && /^[a-z0-9_]{1,64}$/.test(errorCode)
        ? errorCode
        : "request_failed";
      trackEvent("inquiry_submit_error", {
        method: "direct",
        status: Number(statusCode) || 0,
        stage: stage,
        error_code: normalizedCode,
        duration_ms: boundedDuration(startedAt)
      });
    }

    function trackNativeValidationError() {
      if (nativeValidationTracked) return;
      nativeValidationTracked = true;
      trackSubmitError("native_validation", 0, "validation");
      window.setTimeout(function () { nativeValidationTracked = false; }, 0);
    }

    function decorateFieldLabels() {
      Array.prototype.forEach.call(form.querySelectorAll("label.field"), function (label) {
        if (label.querySelector(".field-label-marker")) return;
        var control = label.querySelector("input, select, textarea");
        var caption = label.firstElementChild;
        if (caption && caption.tagName !== "SPAN") caption = null;
        if (!control || !caption) return;
        var marker = document.createElement("small");
        marker.className = "field-label-marker";
        marker.setAttribute("aria-hidden", "true");
        if (control.required) {
          label.classList.add("is-required");
          marker.classList.add("is-required");
          marker.textContent = "*";
        } else {
          label.classList.add("is-optional");
          marker.textContent = "(" + (OPTIONAL_LABELS[locale] || OPTIONAL_LABELS.en) + ")";
        }
        // 必填星号和“可选”描述的是字段而非字数。
        caption.insertBefore(marker, caption.querySelector(".inquiry-text-counter"));
      });
    }

    function revealFieldDetails(field) {
      var details = field && field.closest("details.inquiry-additional-details, details.inquiry-reference-details");
      if (details) details.open = true;
    }

    function revealPopulatedDetails() {
      FIELD_NAMES.forEach(function (name) {
        var field = form.elements[name];
        if (field && String(field.value || "").trim()) revealFieldDetails(field);
      });
    }

    function localEstimate(text, product, report) {
      var helper = window.jabbarEstimateReport;
      var localized = helper && helper.format(document.documentElement.lang, report, product);
      if (localized && report.kind === "order" && report.referenceOnly === true) localized = amountCopy[4] + "\n" + localized;
      return { text: localized || (helper ? helper.legacy(locale, text) : text), product: product, report: localized ? report : null };
    }

    function consumeCalculatorResult() {
      var raw = null;
      try {
        raw = window.sessionStorage.getItem(CALCULATOR_RESULT_KEY);
        if (!raw) return;
        var result = JSON.parse(raw);
        var savedAt = Number(result && (result.savedAt || result.createdAt || result.timestamp));
        if (!Number.isFinite(savedAt)) return;
        if (savedAt < 1000000000000) savedAt *= 1000;
        var age = Date.now() - savedAt;
        if (age < -5 * 60 * 1000 || age > CALCULATOR_RESULT_MAX_AGE) return;
        if (result.kind === "excel-items-v1") return { lines: age >= 0 && age < 90000 && checkedLines(result.items) || null };
        if (result.withoutEstimate === true) return age >= 0 && age < 90000 &&
          { withoutEstimate:true, keepPrevious:result.keepPrevious === true };

        var message = result.note || result.message;
        if (typeof message === "string" && message.trim()) {
          return localEstimate(message.trim(), typeof result.product === "string" ? result.product.trim() : "", result.report);
        }
      } catch (error) {
      } finally {
        if (raw !== null) {
          try { window.sessionStorage.removeItem(CALCULATOR_RESULT_KEY); } catch (error) {}
        }
      }
    }

    function checkedLines(lines) {
      if (!Array.isArray(lines) || !lines.length || lines.length > 10 || !lines.every(function (line) {
        return line && typeof line.product === "string" && line.product.trim() && line.product.length <= 300 &&
          typeof line.quantity === "string" && line.quantity.length <= 120 &&
          typeof line.referenceUrl === "string" && !referenceError(line.referenceUrl) &&
          (line.memo === undefined || (typeof line.memo === "string" && line.memo.length <= textLimits.note && !/[\0\r]/.test(line.memo))) &&
          !/[\r\n\t]/.test(line.product + line.quantity + line.referenceUrl);
      })) return null;
      if (lineMemos(lines).length > textLimits.note) return null;
      return lines.map(function (line) {
        return { product:line.product, quantity:line.quantity, referenceUrl:line.referenceUrl,
          ...(line.memo ? {memo:line.memo} : {}) };
      });
    }
    function lineMemos(lines) {
      return lines.filter(line => line.memo).map(line => line.product + ": " + line.memo).join("\n");
    }

    function closeImport() {
      pendingItems = null;
      importNotes = null;
      if (importPanel) importPanel.remove();
      importPanel = null;
    }

    function importNotice(text) {
      closeImport();
      importPanel = document.createElement("div");
      importPanel.className = "field-wide inquiry-import";
      importPanel.id = "inquiry-import";
      importPanel.tabIndex = -1;
      importPanel.setAttribute("role","status");
      importPanel.textContent = text;
      var productLabel = form.elements.product.closest("label");
      (productLabel.previousElementSibling?.closest(".inquiry-review") || productLabel).before(importPanel);
    }

    // 只拆除唯一、完整匹配的系统段；不按关键词猜测用户写了什么。
    function planRemainder() {
      var value = form.elements.note.value;
      if (!storePlan || !value) return value;
      var index = value.indexOf(storePlan.note);
      if (index < 0 || index !== value.lastIndexOf(storePlan.note)) return null;
      var before = value.slice(0, index), after = value.slice(index + storePlan.note.length);
      if (!before && after.startsWith("\n")) after = after.slice(1);
      else if (!after && before.endsWith("\n")) before = before.slice(0, -1);
      return before + after;
    }

    function planChoice(panel) {
      if (!storePlan) return null;
      var choice = document.createElement("label");
      choice.className = "plan-replace-choice";
      var keep = document.createElement("input");
      keep.type = "checkbox";
      keep.setAttribute("data-keep-plan-note", "");
      choice.append(keep, document.createTextNode(planTerms.keepPlanText));
      panel.appendChild(choice);
      return keep;
    }

    function detachReplacedPlan(keep) {
      if (!storePlan) return true;
      if (!keep || !keep.checked) {
        var personal = planRemainder();
        if (personal === null) {
          // 有人直接改了原文，不覆盖改动。让用户在原备注中核对，再明确选择。
          if (additionalDetails) additionalDetails.open = true;
          var field = form.elements.note;
          var help = document.getElementById("inquiry-plan-review");
          if (!help) {
            help = document.createElement("p");
            help.className = "field-wide plan-review-warning";
            help.id = "inquiry-plan-review";
            help.setAttribute("role", "alert");
            help.textContent = planTerms.reviewEditedPlan;
            field.closest("label").before(help);
          }
          field.focus();
          return false;
        }
        form.elements.note.value = personal;
      }
      items.clearUndo();
      storePlan = null;
      draftLastSignature = "";
      return true;
    }

    // 来源仅随同标签页草稿保存；发单、附件、复制与备用联系均只读取最终留言和公开商品字段。
    function currentNoteRows() {
      return [{sheetNote:firstSheetNote,sheetTitleLength:firstSheetTitleLength,product:form.elements.product}].concat(items.noteRows());
    }
    function sheetNotes(rows) {
      return rows.map(row => validSheetNote(row.sheetNote)).filter(Boolean);
    }
    function syncSheetTitles() {
      if (!items) return;
      var rows = currentNoteRows(), field = form.elements.note, text = field.value;
      var {changes,uncertain} = noteSpans(text,rows);
      // 从末行往前替换标题。相同自动备注按清单顺序配对，不使用字符串全局替换。
      var spans = new Map(), ordered = changes.slice().reverse(), review = false;
      rows.forEach(function (row) {
        if (!row.sheetNote) return;
        var span = ordered.find(v => v.note === row.sheetNote && !spans.has(v));
        var name = row.product.value.trim(), n = row.sheetTitleLength;
        if (span) spans.set(span,row);
        if (n && row.sheetNote.slice(0,n) === name) return;
        if (!name) { review = true; return; }
        if (!span || !n || uncertain.has(row.sheetNote) || name.length > 300) { review = true; return; }
        span.title = name;
      });
      changes.forEach(function (span) {
        if (!span.title) return;
        var row = spans.get(span);
        var note = span.title + row.sheetNote.slice(row.sheetTitleLength);
        var next = text.slice(0,span.at) + note + text.slice(span.end);
        if (next.length > textLimits.note) { review = true; return; }
        text = next;
        row.sheetNote = note;
        row.sheetTitleLength = span.title.length;
      });
      firstSheetNote = rows[0].sheetNote;
      firstSheetTitleLength = rows[0].sheetTitleLength;
      if (field.value !== text) {
        field.value = text;
        checkRequired(field,false);
      }
      var warning = form.querySelector("[data-sheet-review]");
      if (!review) { warning?.remove(); return; }
      if (warning) return;
      warning = planNode("button","field-wide inquiry-keep-list",({
        zh:"请核对留言中的商品名，现有文字已保留", en:"Check the product names in your notes. Your text was kept.",
        es:"Revisa los productos en las notas. Conservamos tu texto.", ar:"راجع أسماء المنتجات في الملاحظات. احتفظنا بنصك.",
        fr:"Vérifiez les noms dans les notes. Votre texte est conservé.", pt:"Confira os produtos nas notas. Mantivemos o seu texto.",
        ru:"Проверьте названия в примечаниях. Ваш текст сохранён.", de:"Artikelnamen in den Notizen prüfen. Ihr Text bleibt erhalten.",
        it:"Controlla i nomi nelle note. Il tuo testo è stato mantenuto.", tr:"Notlardaki ürün adlarını kontrol edin. Metniniz korundu."
      })[locale]);
      warning.type = "button";
      warning.dataset.sheetReview = "";
      warning.addEventListener("click",reviewNote);
      (additionalDetails || field.closest("label")).before(warning);
    }
    function reviewNote() {
      if (additionalDetails) additionalDetails.open = true;
      (storePlan && planWidgets && !planWidgets.memoBox.hidden ? planWidgets.memo : form.elements.note).focus();
    }
    function noteSpans(text, rows) {
      var owned = sheetNotes(currentNoteRows()), changes = [], uncertain = new Set();
      var requested = sheetNotes(rows);
      // 删除一行时也须比较其余商品的多行备注，防止把嵌套的同名行当作本行。
      new Set(owned.concat(requested)).forEach(function (note) {
        var found = [], from = 0, at;
        while ((at = text.indexOf(note,from)) >= 0) {
          var end = at + note.length;
          if ((!at || text[at-1] === "\n") && (end === text.length || text[end] === "\n")) found.push({at,end,note});
          from = at + 1;
        }
        // 手写了相同内容、改了部分文字或多行备注互相嵌套时，都不能猜测是哪一段。
        if (found.length !== owned.filter(v => v === note).length) uncertain.add(note);
        changes.push(...found);
      });
      changes.sort((a,b) => b.at-a.at);
      changes.forEach(function (v,i) {
        for (var j = i - 1; j >= 0 && v.end > changes[j].at; j--) {
          uncertain.add(v.note);
          uncertain.add(changes[j].note);
        }
      });
      var wanted = requested.slice();
      return {
        changes:changes.filter(function (v) {
          var at = wanted.indexOf(v.note);
          if (at < 0) return false;
          wanted.splice(at,1);
          return true;
        }),
        uncertain:new Set(requested.filter(note => uncertain.has(note)))
      };
    }
    function separateNotes(text, rows) {
      var {changes,uncertain} = noteSpans(text, rows);
      if (uncertain.size && !window.confirm(sheetCopy[3])) { reviewNote(); return null; }
      changes.forEach(function (v) {
        if (uncertain.has(v.note)) return;
        var before = text.slice(0,v.at), after = text.slice(v.end);
        text = before ? before.slice(0,-1) + after : after.slice(1);
      });
      return {text,uncertain};
    }
    function transferSheetNotes(rows,restore) {
      var notes = sheetNotes(rows);
      if (!notes.length) return true;
      var field = form.elements.note;
      if (restore) {
        var next = [field.value,...notes].filter(Boolean).join("\n");
        if (next.length > textLimits.note) {
          var help = document.getElementById("inquiry-sheet-limit");
          if (!help) {
            help = planNode("p","field-wide plan-review-warning");
            help.id = "inquiry-sheet-limit";
            help.setAttribute("role","alert");
            field.closest("label").before(help);
            field.addEventListener("input",function () { help.remove(); },{once:true});
          }
          help.textContent = planTerms.planExcess.replace("{0}",localCount(next.length-textLimits.note,locale));
          reviewNote();
          return false;
        }
        field.value = next;
      } else {
        var parts = separateNotes(field.value,rows);
        if (!parts) return false;
        rows.forEach(function (row) {
          if (parts.uncertain.has(row.sheetNote)) delete row.sheetNote;
        });
        field.value = parts.text;
      }
      document.getElementById("inquiry-sheet-limit")?.remove();
      return true;
    }

    function oldNoteChoice(panel,firstOnly) {
      var anchor = document.createComment("notes"), previous = [];
      panel.append(anchor);
      var preview = document.createElement("ol");
      preview.dataset.memoPreview = "";
      var choice = planNode("label","plan-replace-choice");
      var keepNotes = document.createElement("input");
      keepNotes.type = "checkbox";
      keepNotes.dataset.keepSheetNotes = "";
      choice.append(keepNotes,sheetCopy[2]);
      var nodes = [planNode("strong","",sheetCopy[0]),preview,choice];
      if (!firstOnly) nodes.push(planNode("strong","",sheetCopy[1]));
      function update() {
        var next = firstOnly ? [firstSheetNote].filter(Boolean) : sheetNotes(currentNoteRows());
        if (previous.length === next.length && next.every((note,i) => note === previous[i])) return;
        previous = next;
        if (!next.length) { nodes.forEach(node => node.remove()); return; }
        preview.replaceChildren(...next.map(function (note) {
          var li = planNode("li","",note);
          li.dir = "auto";
          return li;
        }));
        if (!preview.parentNode) anchor.after(...nodes);
      }
      update();
      return { keepNotes, update };
    }

    function replacingNote(rows,keepPlan,keepNotes) {
      var existing = keepPlan?.checked ? form.elements.note.value : planRemainder();
      if (existing === null) { detachReplacedPlan(keepPlan); return null; }
      if (keepNotes?.checked) return existing;
      var parts = separateNotes(existing,rows);
      return parts ? parts.text : null;
    }

    function acceptLines(lines, append, keepPlan, keepNotes) {
      var extra = items.values();
      var total = items.overall();
      if (append && extra.length + lines.length > 9) return;
      // 先核算本次最终留言长度，再修改任何表单字段。绝不覆盖买家原有留言。
      var memo = lineMemos(lines);
      var existing = append ? form.elements.note.value : replacingNote(currentNoteRows(),keepPlan,keepNotes);
      if (existing === null) return false;
      var merged = [existing,memo].filter(Boolean).join("\n");
      var over = merged.length - textLimits.note;
      if (over > 0) {
        if (!pendingItems) offerImport(lines);
        var warning = importPanel.querySelector("[data-memo-over]");
        if (!warning) {
          warning = planNode("div","order-item-error");
          warning.dataset.memoOver = "";
          warning.tabIndex = -1;
          warning.setAttribute("role","alert");
          importPanel.append(warning);
        }
        warning.textContent = planTerms.planExcess.replace("{0}",localCount(over,locale));
        if (additionalDetails) additionalDetails.open = true;
        saveDraft();
        warning.focus();
        return false;
      }
      var incoming = lines.map(line => ({...line,sheetNote:lineMemos([line])}));
      if (append) {
        if (!extra.length && !storePlan && !items.firstIsItem() && readValue("quantity") && !total) {
          total = readValue("quantity");
          form.elements.quantity.value = "";
        }
        items.restore(extra.concat(incoming),total,true);
      } else {
        if (!detachReplacedPlan(keepPlan)) return false;
        form.elements.product.value = lines[0].product;
        referenceField.value = lines[0].referenceUrl;
        form.elements.quantity.value = lines[0].quantity;
        firstSheetNote = incoming[0].sheetNote;
        firstSheetTitleLength = lines[0].product.length;
        items.restore(incoming.slice(1),"",true);
        var fold = form.querySelector(".inquiry-reference-details");
        if (fold) fold.open = Boolean(referenceField.value);
        if (lines.length === 1 && lines[0].quantity && additionalDetails) additionalDetails.open = true;
      }
      form.elements.note.value = merged;
      if (memo && additionalDetails) additionalDetails.open = true;
      clearEstimate();
      importNotice(importCopy[4].replace("{n}",localCount(lines.length,locale)));
      validateReference(true);
      validateTextFields();
      forgetEditedRetry();
      saveDraft();
      refreshVerificationFallback();
      refreshDisclosureLabels();
      var allRows = form.querySelectorAll(".inquiry-product-row");
      if (allRows.length >= 2) Array.prototype.forEach.call(allRows,function (row) {
        if (!row.querySelector("input:invalid") && Array.prototype.some.call(row.querySelectorAll("input"), function (input) {
          return input.value.trim() !== "";
        })) row.open = false;
      });
    }

    function updateImportCapacity() {
      if (!pendingItems) return;
      var full = items.values().length + pendingItems.length > 9;
      importPanel.querySelector("[data-import-append]").disabled = full;
      importPanel.querySelector("small").hidden = !full;
    }

    function offerImport(lines) {
      importNotice(importCopy[0].replace("{n}",localCount(lines.length,locale)));
      pendingItems = lines;
      importPanel.removeAttribute("role");
      var guide = document.createElement("p");
      guide.textContent = storePlan ? planTerms.planImport : importCopy[1];
      var list = document.createElement("ol");
      lines.forEach(function (line) {
        var li = document.createElement("li");
        li.dir = "auto";
        li.textContent = [line.product,line.quantity,line.referenceUrl,line.memo].filter(Boolean).join(" · ");
        list.appendChild(li);
      });
      importPanel.append(guide);
      importNotes = oldNoteChoice(importPanel,false);
      var keepNotes = importNotes.keepNotes;
      importPanel.append(list);
      var keepPlan = planChoice(importPanel);
      function action(name, label, choose) {
        var button = document.createElement("button");
        button.type = "button";
        button.setAttribute("data-import-" + name,"");
        button.textContent = label;
        button.addEventListener("click",function () {
          if (pendingItems !== lines || submitting) return;
          if (choose() === false) return;
          updateStatusForDraftEdit();
          if (importPanel) importPanel.focus();
          else form.elements.product.focus();
        });
        importPanel.appendChild(button);
      }
      action("keep",QUANTITY_LABELS[locale][5],function () { closeImport(); saveDraft(); refreshVerificationFallback(); });
      action("append",importCopy[2],function () { return acceptLines(lines,true); });
      action("replace",importCopy[3],function () { return acceptLines(lines,false,keepPlan,keepNotes); });
      var limit = document.createElement("small");
      limit.textContent = ITEM_LABELS[locale][6];
      importPanel.appendChild(limit);
      updateImportCapacity();
    }

    function draftFieldValue(field) {
      if (!field) return "";
      if (field.name === "category" && field.tagName === "SELECT") {
        var option = field.options[field.selectedIndex];
        return option ? String(option.getAttribute("data-draft-value") || "") : "";
      }
      return String(field.value || "");
    }

    function draftFields() {
      var values = {};
      FIELD_NAMES.forEach(function (name) {
        var field = form.elements[name];
        values[name] = draftFieldValue(field);
      });
      var extra = items.values();
      if (firstSheetNote) {
        values.firstSheetNote = firstSheetNote;
        values.firstSheetTitleLength = firstSheetTitleLength;
      }
      if (extra.length) values.additionalProducts = extra;
      if (items.overall()) values.overallQuantity = items.overall();
      if (items.confirmedTotal()) values.confirmedTotal = items.confirmedTotal();
      if (items.firstIsItem()) values.firstIsItem = true;
      if (pendingItems) values.pendingItems = pendingItems;
      return values;
    }

    function estimateTooLong() {
      return estimateText.length > 4096;
    }

    function cancelCandidate() {
      pendingEstimate = null;
      estimateNotes = null;
      if (decisionPanel) decisionPanel.remove();
      decisionPanel = null;
      if (estimateSection) estimateSection.querySelector("button").disabled = false;
    }

    function clearEstimate() {
      estimateText = "";
      estimateProduct = "";
      estimateReport = null;
      cancelCandidate();
      if (estimateSection) estimateSection.remove();
      if (estimateWarning) estimateWarning.remove();
      estimateSection = estimateWarning = null;
      items.reviewEstimate();
      form.removeAttribute("data-calculator-prefill");
      var notice = form.querySelector(".calculator-prefill-notice");
      if (notice) notice.remove();
    }

    function showEstimate(text, product, report) {
      product = product || "";
      if (!pendingEstimate && text === estimateText && product === estimateProduct) {
        estimateReport = report || null;
        return;
      }
      clearEstimate();
      if (!text) return;
      estimateText = text;
      estimateProduct = product;
      estimateReport = report || null;
      estimateSection = document.createElement("details");
      estimateSection.className = "inquiry-estimate field-wide";
      var heading = document.createElement("summary");
      heading.textContent = report?.referenceOnly ? amountCopy[4] : estimateCopy[0];
      var content = document.createElement("pre");
      content.className = "inquiry-estimate-text";
      content.dir = "auto";
      content.textContent = text;
      var remove = document.createElement("button");
      remove.className = "inquiry-estimate-remove";
      remove.type = "button";
      remove.textContent = estimateCopy[1];
      remove.addEventListener("click", function () {
        clearEstimate();
        forgetEditedRetry();
        saveDraft();
        updateStatusForDraftEdit();
        refreshVerificationFallback();
        if (additionalDetails) additionalDetails.querySelector("summary").focus();
      });
      estimateSection.append(heading, content, remove);
      estimateWarning = document.createElement("p");
      estimateWarning.className = "inquiry-estimate-warning field-wide";
      estimateWarning.tabIndex = -1;
      estimateWarning.setAttribute("role", "status");
      estimateWarning.textContent = estimateCopy[2];
      estimateWarning.hidden = !estimateTooLong();
      form.insertBefore(estimateSection, directButton.closest(".inquiry-direct-panel"));
      estimateSection.before(estimateWarning);
      form.setAttribute("data-calculator-prefill", "true");
      items.reviewEstimate(heading.textContent,report);
    }

    function updateReuseChoice() {
      if (!decisionPanel) return;
      var option = decisionPanel.querySelector(".inquiry-reuse-product");
      if (!option) return;
      var details = option.querySelector("small");
      var total = items.overall();
      var values = [readValue("quantity"),total && QUANTITY_LABELS[locale][0] + ": " + total, readValue("referenceUrl")].filter(Boolean);
      option.hidden = !values.length;
      details.replaceChildren();
      values.forEach(function (value) {
        var line = document.createElement("bdi");
        line.textContent = value;
        details.appendChild(line);
      });
      option.querySelector("input").checked = false;
    }
    form.addEventListener("input",function (event) {
      if (decisionPanel && event.target.matches("[name=quantity],[name=referenceUrl],#inquiry-overall-quantity")) updateReuseChoice();
    });
    // 只在同名、单行、有明确数量和相同单位时允许买家选择改量。汇总数不能直接写进明细。
    function quantityReview(result) {
      var report = result.report, current = readValue("quantity");
      if (!current || report?.kind !== "order" || report.referenceOnly === true) return;
      var line = report.quoteLine;
      var next = purchaseAmount(line?.quantity), old = purchaseAmount(current);
      var totals = report.quantities, n = report.values?.[2];
      if (!next && !(n > 0) && !totals) return;
      var amount = totals && window.JabbarOrderSubtotals?.quantities(locale,totals);
      var single = next && next.unit && next.count > 0 && next.unit === line.unit && line.product === result.product &&
        totals && Object.keys(totals).length === 1 && totals[next.unit] === next.count && n === next.count;
      var same = single && old?.unit === next.unit && !items.values().some(row => row.product.trim() === result.product);
      if (same && old.count === next.count) return;
      return { current, incoming:single ? line.quantity : amount || String(n), replace:same && !hasStorePlan() };
    }
    function beginEstimateChoice(result, title, type) {
      cancelCandidate();
      pendingEstimate = result;
      if (estimateSection) estimateSection.querySelector("button").disabled = true;
      decisionPanel = planNode("fieldset","inquiry-estimate-choice field-wide");
      decisionPanel.id = "inquiry-estimate-choice";
      decisionPanel.dataset.review = type;
      decisionPanel.tabIndex = -1;
      decisionPanel.appendChild(planNode("legend","",title));
    }
    function decisionAction(name, label, action) {
      var button = planNode("button","inquiry-estimate-" + name,label);
      button.addEventListener("click",function () {
        if (submitting || !pendingEstimate || !decisionPanel?.contains(button) || action() === false) return;
        checkRequired(form.elements.product, false);
        saveDraft();
        forgetEditedRetry();
        updateStatusForDraftEdit();
        refreshVerificationFallback();
        form.elements.product.focus();
      });
      decisionPanel.appendChild(button);
      return button;
    }
    function offerQuantity(result, check) {
      if (decisionPanel?.dataset.review === "quantity" && pendingEstimate.report === result.report && pendingEstimate.text === result.text &&
          pendingEstimate.product === result.product && decisionPanel.querySelector("[data-current-amount]").textContent === check.current &&
          Boolean(decisionPanel.querySelector(".inquiry-estimate-use")) === Boolean(check.replace)) return;
      beginEstimateChoice(result,amountCopy[check.replace ? 0 : 1],"quantity");
      [check.current,check.incoming].forEach(function (number,i) {
        var row = planNode("p","",decisionCopy[i+1] + ": ");
        var amount = planNode("bdi","",number);
        if (!i) amount.dataset.currentAmount = "";
        row.append(planNode("bdi","",result.product)," · ",amount);
        decisionPanel.appendChild(row);
      });
      decisionAction("keep",QUANTITY_LABELS[locale][5],cancelCandidate);
      if (check.replace) decisionAction("use",amountCopy[2],function () {
        // 触发决定前再次核对当前输入，避免将后改的数量覆盖掉。
        var fresh = quantityReview(result);
        if (!fresh?.replace || fresh.current !== check.current || readValue("product") !== result.product) {
          holdEstimate(result);
          return false;
        }
        form.elements.quantity.value = fresh.incoming;
        items.reviewTotal();
        showEstimate(result.text,result.product,result.report);
        validateTextFields();
      });
      decisionAction("reference",amountCopy[3],function () {
        var report = { ...result.report, referenceOnly:true };
        showEstimate(amountCopy[4] + "\n" + result.text,result.product,report);
      });
      form.elements.product.closest("label").after(decisionPanel);
    }
    // 返回工具时只恢复数字。新估算缺字段时，保留两份独立摘要，不能把旧备注并进新参数。
    function offerReducedEstimate(result) {
      if (!estimateText || result.text === estimateText || !result.report?.dims || estimateReport?.kind === "order" ||
          (result.product && result.product !== readValue("product"))) return false;
      var missing = [];
      if (estimateProduct && !result.product) missing.push(summaryCopy[2]);
      if (estimateReport?.note?.trim() && !result.report.note.trim()) missing.push(summaryCopy[3]);
      if (!missing.length) return false;
      if (decisionPanel?.dataset.review === "summary" && pendingEstimate.text === result.text) return true;
      beginEstimateChoice(result,summaryCopy[0],"summary");
      decisionPanel.appendChild(planNode("p","",summaryCopy[1]+": "+missing.join(" · ")));
      [estimateText,result.text].forEach(function (value,i) {
        var details = planNode("details","inquiry-compare-estimate");
        var content = planNode("pre","",value);
        content.dir = "auto";
        details.append(planNode("summary","",summaryCopy[4+i]),content);
        decisionPanel.appendChild(details);
      });
      decisionAction("keep",summaryCopy[6],function () {
        cancelCandidate();
        verifyEstimateProduct();
      });
      decisionAction("use",summaryCopy[7],function () {
        showEstimate(result.text,result.product,result.report);
      });
      form.elements.product.closest("label").after(decisionPanel);
      return true;
    }
    function holdEstimate(result) {
      var field = form.elements.product;
      if (offerReducedEstimate(result)) return;
      if (!result.product) {
        showEstimate(result.text,"",result.report);
        return;
      }
      if (result.report?.kind === "order" && result.report.quoteLine?.product === readValue("product")) {
        result = { ...result, product:readValue("product") };
      }
      // 客户改回原商品（也包括恢复旧草稿）：只消解真正同名的冲突，不覆盖其手工输入。
      if (result.product && result.product === readValue("product") && result.product.length <= 300) {
        var check = quantityReview(result);
        if (check) {
          if (estimateText === result.text || estimateProduct && estimateProduct !== result.product) clearEstimate();
          offerQuantity(result,check);
          return;
        }
        showEstimate(result.text, result.product, result.report);
        return;
      }
      // 仅手工编辑到另一个商品时，原摘要才转为候选；新导入的 B 不动 A 的完整草稿。
      if (estimateText && estimateProduct && estimateProduct !== readValue("product")) clearEstimate();
      if (decisionPanel?.dataset.review === "product" && pendingEstimate.text === result.text && pendingEstimate.product === result.product) {
        pendingEstimate = result;
        decisionPanel.querySelector("bdi").textContent = field.value.trim() || "—";
        return;
      }
      beginEstimateChoice(result,decisionCopy[0],"product");
      [field.value.trim() || "—", result.product].forEach(function (value, i) {
        var row = document.createElement("p"), name = document.createElement("bdi");
        row.appendChild(document.createTextNode(decisionCopy[i + 1] + ": "));
        name.textContent = value;
        row.appendChild(name);
        decisionPanel.appendChild(row);
      });
      // 报价改用另一个商品时，旧链接、件数和整单预估量只能由买家明确保留。
      var reuse = document.createElement("input");
      reuse.type = "checkbox";
      var option = document.createElement("label");
      option.className = "inquiry-reuse-product";
      option.append(reuse, document.createTextNode({
        zh:"换商品时保留原链接和数量（含整单总量）", en:"Keep the old link and quantities, including the order total, when switching products",
        es:"Al cambiar, conservar el enlace y las cantidades anteriores, incluido el total", ar:"الاحتفاظ بالرابط والكميات السابقة بما فيها الإجمالي عند تغيير المنتج",
        fr:"Garder le lien et les quantités précédents, total compris, en changeant de produit",
        pt:"Ao trocar o produto, manter o link e as quantidades anteriores, inclusive o total",
        ru:"При замене сохранить прежнюю ссылку и количество, включая итог по заказу",
        de:"Beim Wechsel bisherigen Link und Mengen einschließlich Gesamtmenge behalten",
        it:"Cambiando prodotto, mantieni il link e le quantità precedenti, totale incluso",
        tr:"Ürünü değiştirirken eski bağlantıyı ve toplam dahil miktarları koru"
      }[locale]));
      option.appendChild(document.createElement("small"));
      decisionPanel.appendChild(option);
      estimateNotes = oldNoteChoice(decisionPanel,true);
      var keepNote = estimateNotes.keepNotes;
      var keepPlan = planChoice(decisionPanel);
      updateReuseChoice();
      [false, true].forEach(function (use) {
        var button = document.createElement("button");
        button.type = "button";
        button.className = use ? "inquiry-estimate-use" : "inquiry-estimate-keep";
        button.textContent = decisionCopy[use ? 4 : 3];
        if (!use && estimateText) button.textContent = {
          zh:"保留询价产品和原估算",en:"Keep inquiry product and its original estimate",es:"Conservar el producto y su cálculo original",
          ar:"الاحتفاظ بمنتج الاستفسار وتقديره الأصلي",fr:"Garder le produit et son estimation initiale",pt:"Manter o produto e a estimativa original",
          ru:"Оставить товар из заявки и его исходный расчёт",de:"Anfrageprodukt und ursprüngliche Berechnung behalten",
          it:"Mantieni il prodotto e la sua stima originale",tr:"Talepteki ürünü ve ilk tahminini koru"
        }[locale];
        // 产品名超过表单允许长度时，绝不静默截断或提交超长值。
        if (use && result.product.length > textLimits.product) {
          var shorten = {zh:"产品名称超过 300 字，请在体积工具中缩短后重新带入。",en:"Shorten the product name to 300 characters in the calculator, then try again.",es:"Acorta el nombre del producto a 300 caracteres en la calculadora y vuelve a intentarlo.",ar:"اختصر اسم المنتج إلى ٣٠٠ حرف في الحاسبة ثم أعد المحاولة.",fr:"Limitez le nom à 300 caractères dans le calculateur, puis réessayez.",pt:"Reduza o nome do produto para 300 caracteres na calculadora e tente novamente.",ru:"Сократите название в калькуляторе до 300 символов и повторите попытку.",de:"Kürzen Sie den Produktnamen im Rechner auf 300 Zeichen und versuchen Sie es erneut.",it:"Accorcia il nome del prodotto a 300 caratteri nel calcolatore, poi riprova.",tr:"Hesaplayıcıda ürün adını 300 karaktere kısaltıp tekrar deneyin."};
          var explanation = document.createElement("p");
          explanation.textContent = shorten[locale];
          decisionPanel.appendChild(explanation);
          button.disabled = true;
        }
        button.addEventListener("click", function () {
          if (use) {
            var chosen = pendingEstimate || result;
            var note = replacingNote([{sheetNote:firstSheetNote}],keepPlan,keepNote);
            if (note === null || !detachReplacedPlan(keepPlan)) return;
            form.elements.note.value = note;
            firstSheetNote = "";
            field.value = chosen.product;
            if (!reuse.checked) {
              items.clearFirstDetails();
              validateReference(false);
              validateTextFields();
            }
            holdEstimate(chosen);
          } else cancelCandidate();
          checkRequired(field, false);
          saveDraft();
          forgetEditedRetry();
          updateStatusForDraftEdit();
          refreshVerificationFallback();
          field.focus();
        });
        decisionPanel.appendChild(button);
      });
      field.closest("label").after(decisionPanel);
    }

    function verifyEstimateProduct() {
      if (pendingEstimate) holdEstimate(pendingEstimate);
      else if (estimateProduct && (estimateProduct !== readValue("product") || estimateReport?.kind === "order")) {
        holdEstimate({ text: estimateText, product: estimateProduct, report: estimateReport });
      }
    }

    function hasDraftContent(values) {
      return Boolean(values.pendingItems || values.overallQuantity) || FIELD_NAMES.some(function (name) { return Boolean(String(values[name] || "").trim()); }) ||
        Boolean(values.additionalProducts && values.additionalProducts.some(function (item) {
          return item && (item.product || item.quantity || item.referenceUrl);
        }));
    }

    function referenceOpen() {
      var panel = form.querySelector(".inquiry-reference-details");
      return panel ? panel.open : undefined;
    }
    function draftSignature(values, detailsOpen) {
      return JSON.stringify({ fields: values, detailsOpen: Boolean(detailsOpen), referenceOpen: referenceOpen(), estimate: estimateText, product: estimateProduct, pending: pendingEstimate,
        review: storePlan && mergeReview ? [mergeReview.next.edition, mergeReview.memo] : null });
    }

    function showDraftFeedback(kind) {
      if (!draftFeedback || !draftPanel) return;
      draftFeedback.textContent = draftPanel.getAttribute("data-draft-" + kind) || "";
      draftFeedback.hidden = !draftFeedback.textContent;
      if (kind === "restored") {
        draftNotice.textContent = draftFeedback.textContent + " " + draftNoticeText;
        draftFeedback.hidden = true;
      } else if (draftStorageReadable) draftNotice.textContent = draftNoticeText;
    }

    function draftStorageUnavailable() {
      draftStorageReadable = false;
      updatePlanEdit();
      if (draftNotice && draftPanel) draftNotice.textContent = draftPanel.getAttribute("data-draft-unavailable") || "";
      if (draftFeedback) draftFeedback.hidden = true;
    }

    function updateDraftControls() {
      if (!storePlan || (!pendingItems && !pendingEstimate)) document.getElementById("inquiry-plan-review")?.remove();
      comparePlanQuantity();
      updatePlanCard();
      updateNoteChoice();
      importNotes?.update();
      estimateNotes?.update();
      if (!currentNoteRows().some(row => row.sheetNote &&
          (!row.sheetTitleLength || row.product.value.trim() !== row.sheetNote.slice(0,row.sheetTitleLength)))) {
        form.querySelector("[data-sheet-review]")?.remove();
      }
      updateImportCapacity();
      if (refreshDisclosureLabels) refreshDisclosureLabels();
      if (draftClearButton) draftClearButton.hidden = !estimateText && !pendingEstimate && !hasDraftContent(draftFields());
      if (estimateWarning) estimateWarning.hidden = !estimateTooLong();
    }

    function removeDraft() {
      window.clearTimeout(draftExpiryTimer);
      draftExpiryTimer = null;
      try {
        window.sessionStorage.removeItem(DRAFT_KEY);
        draftRemovalPending = false;
        return true;
      } catch (error) {
        draftRemovalPending = true;
        draftStorageUnavailable();
        return false;
      }
    }

    function scheduleDraftExpiry(savedAt) {
      window.clearTimeout(draftExpiryTimer);
      draftExpiryTimer = window.setTimeout(function () {
        try {
          var current = JSON.parse(window.sessionStorage.getItem(DRAFT_KEY));
          if (!current || Number(current.savedAt) !== savedAt) return;
        } catch (error) { draftStorageUnavailable(); return; }
        items.clearUndo();
        removeDraft();
        draftLastSavedAt = 0;
        // 只删除过期的存储副本，不突然擦除用户正在编辑的表单。
        draftLastSignature = draftSignature(draftFields(), additionalDetails && additionalDetails.open);
        showDraftFeedback("expired");
      }, Math.max(0, savedAt + DRAFT_MAX_AGE - Date.now()));
    }

    function readDraft() {
      try {
        if (draftRemovalPending && !removeDraft()) return null;
        var raw = window.sessionStorage.getItem(DRAFT_KEY);
        draftStorageReadable = true;
        if (!raw) return null;
        var record = JSON.parse(raw);
        var age = Date.now() - Number(record && record.savedAt);
        if (!record || record.version !== 1 || !Number.isFinite(age) || age < 0
            || age >= DRAFT_MAX_AGE || !record.fields || typeof record.fields !== "object") {
          removeDraft();
          if (Number.isFinite(age) && age >= DRAFT_MAX_AGE) showDraftFeedback("expired");
          return null;
        }
        var fields = {};
        FIELD_NAMES.forEach(function (name) {
          var field = form.elements[name];
          var value = typeof record.fields[name] === "string" ? record.fields[name] : "";
          var maximum = field ? Number(field.getAttribute("maxlength")) : 0;
          if (maximum > 0) value = value.slice(0, maximum);
          if (field && field.tagName === "SELECT" && !Array.prototype.some.call(field.options, function (option) { return option.getAttribute("data-draft-value") === value; })) value = "";
          fields[name] = value;
        });
        var note = validSheetNote(record.fields.firstSheetNote);
        if (note) {
          fields.firstSheetNote = note;
          fields.firstSheetTitleLength = sheetTitleLength(note,fields.product,record.fields.firstSheetTitleLength);
        }
        if (Array.isArray(record.fields.additionalProducts)) fields.additionalProducts = record.fields.additionalProducts.slice(0, 9);
        if (typeof record.fields.overallQuantity === "string") fields.overallQuantity = record.fields.overallQuantity;
        if (typeof record.fields.confirmedTotal === "string" && record.fields.confirmedTotal.length < 256) fields.confirmedTotal = record.fields.confirmedTotal;
        if (record.fields.firstIsItem === true) fields.firstIsItem = true;
        if (record.fields.pendingItems) fields.pendingItems = checkedLines(record.fields.pendingItems);
        var savedEstimate = typeof record.estimate === "string" ? record.estimate : "";
        var pending = record.pendingEstimate;
        pending = pending && typeof pending.text === "string" && pending.text && typeof pending.product === "string"
          ? localEstimate(pending.text, pending.product, pending.report) : null;
        if (!pending?.product && (!savedEstimate || !pending?.report?.dims)) pending = null;
        // 旧版草稿只保存格式化摘要；从旧版计算器固定的第二行恢复命名的产品。
        var oldName = /^(?:产品|Product|Producto|المنتج|Produit|Produto|Товар|Produkt|Prodotto|Ürün): (.+)$/.exec(savedEstimate.split("\n")[1] || "");
        var product = typeof record.estimateProduct === "string" ? record.estimateProduct : oldName && oldName[1] !== "-" ? oldName[1].trim() : "";
        if (!savedEstimate && !pending && !hasDraftContent(fields)) {
          removeDraft();
          return null;
        }
        var restored = savedEstimate && localEstimate(savedEstimate, product, record.estimateReport);
        var localized = translatePlan({ fields: fields, storePlan: record.storePlan });
        return { fields: fields, storePlan: localized, planReview: record.planReview, estimate: restored ? restored.text : "", estimateProduct: product, estimateReport: restored && restored.report, pending: pending, detailsOpen: record.detailsOpen === true, referenceOpen: record.referenceOpen, savedAt: Number(record.savedAt) };
      } catch (error) {
        // 损坏的草稿或禁用存储不影响表单、原生校验和安全提交。
        removeDraft();
        draftStorageUnavailable();
        return null;
      }
    }

    function saveDraft() {
      if (!draftPanel || restoringClearedPage) return;
      // 删除失败时保留内存重试标记；可访问后先删除旧副本，不让它复活。
      if (draftRemovalPending && !removeDraft()) {
        updateDraftControls();
        return;
      }
      var fields = draftFields();
      var detailsOpen = Boolean(additionalDetails && additionalDetails.open);
      var signature = draftSignature(fields, detailsOpen);
      updateDraftControls();
      if (signature === draftLastSignature) return;
      draftLastSignature = signature;
      if (!estimateText && !pendingEstimate && !hasDraftContent(fields)) {
        storePlan = null;
        updateDraftControls();
        removeDraft();
        form.removeAttribute("data-calculator-prefill");
        draftLastSavedAt = 0;
        return;
      }
      try {
        var savedAt = Date.now();
        // 手填字段与可移除的计算摘要分开，不保存验证令牌或提交标识。
        var record = { version: 1, savedAt: savedAt, detailsOpen: detailsOpen, referenceOpen: referenceOpen(), fields: fields };
        if (storePlan) record.storePlan = storePlan;
        if (storePlan && mergeReview) record.planReview = mergeReview;
        if (estimateText) record.estimate = estimateText;
        if (estimateReport) record.estimateReport = estimateReport;
        if (estimateProduct) record.estimateProduct = estimateProduct;
        if (pendingEstimate) record.pendingEstimate = pendingEstimate;
        window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify(record));
        draftLastSavedAt = savedAt;
        if (!draftStorageReadable && draftNotice) draftNotice.textContent = draftNoticeText;
        draftStorageReadable = true;
        updatePlanEdit();
        if (draftFeedback) draftFeedback.hidden = true;
        scheduleDraftExpiry(savedAt);
      } catch (error) { draftStorageUnavailable(); }
    }

    function restoreInquiryContext(forceStored) {
      var calculatorPrefilled = consumeCalculatorResult();
      var previousSavedAt = draftLastSavedAt;
      var record = draftPanel ? readDraft() : null;
      var browserRestoredDetails = false;
      if (record) {
        storePlan = record.storePlan;
        var newerDraft = forceStored === true || (previousSavedAt > 0 && record.savedAt > previousSavedAt);
        FIELD_NAMES.forEach(function (name) {
          var field = form.elements[name];
          if (!field) return;
          // 保留浏览器已恢复或用户正在编辑的值；草稿补齐未恢复的字段。
          if (!newerDraft && String(field.value || "").trim()) {
            if (draftFieldValue(field) !== record.fields[name] && field.closest(".inquiry-additional-details")) browserRestoredDetails = true;
          } else {
            if (field.tagName === "SELECT") {
              Array.prototype.some.call(field.options, function (option) {
                if (option.getAttribute("data-draft-value") !== record.fields[name]) return false;
                field.value = option.value;
                return true;
              });
            } else {
              field.value = record.fields[name];
            }
          }
        });
        if (newerDraft || !items.values().length) {
          firstSheetNote = record.fields.firstSheetNote || "";
          firstSheetTitleLength = record.fields.firstSheetTitleLength || 0;
          items.restore(record.fields.additionalProducts, record.fields.overallQuantity, record.fields.firstIsItem,record.fields.confirmedTotal);
          syncSheetTitles();
        }
        if (record.fields.pendingItems && (newerDraft || !pendingItems)) offerImport(record.fields.pendingItems);
        else if (newerDraft && !record.fields.pendingItems) closeImport();
        if (additionalDetails) additionalDetails.open = record.detailsOpen;
        showEstimate(record.estimate, record.estimateProduct, record.estimateReport);
        if (record.pending) holdEstimate(record.pending);
        else verifyEstimateProduct();
        var refPanel = form.querySelector(".inquiry-reference-details");
        if (refPanel && previousSavedAt !== record.savedAt) {
          refPanel.open = Boolean(referenceError(referenceField.value)) || record.referenceOpen === true ||
            (record.referenceOpen === undefined && Boolean(referenceField.value));
        }
        // 核对中的候选跟随本标签页的询价草稿，一并过期和清除。恢复时绝不自动采用。
        if (newerDraft || !mergePanel) {
          clearPlanReview();
          var review = record.planReview;
          if (storePlan?.edition && review?.previous === storePlan.edition && typeof review.memo === "string") {
            var proposal = localizedPlan(review.next);
            if (proposal?.edition) reviewRevision(proposal,review.memo);
          }
        }
        draftLastSignature = draftSignature(record.fields, record.detailsOpen);
        draftLastSavedAt = record.savedAt;
        scheduleDraftExpiry(record.savedAt);
        if (previousSavedAt !== record.savedAt) showDraftFeedback("restored");
      } else {
        // 同标签页另一语言已清除/过期：BFCache 的旧表单不得复活该草稿。
        if (draftStorageReadable && (previousSavedAt > 0 || forceStored === true)) {
          storePlan = null;
          FIELD_NAMES.forEach(function (name) {
            if (form.elements[name]) form.elements[name].value = "";
          });
          if (additionalDetails) additionalDetails.open = false;
          firstSheetNote = "";
          items.restore([]);
          closeImport();
          var clearedReference = form.querySelector(".inquiry-reference-details");
          if (clearedReference) clearedReference.open = false;
          clearEstimate();
          draftLastSavedAt = 0;
          if (draftFeedback && draftFeedback.hidden) showDraftFeedback("cleared");
        }
        revealPopulatedDetails();
        draftLastSignature = draftSignature(draftFields(), additionalDetails && additionalDetails.open);
      }
      if (calculatorPrefilled) closeImport();
      if (calculatorPrefilled && "lines" in calculatorPrefilled) {
        if (!calculatorPrefilled.lines) importNotice(importCopy[5]);
        else if (storePlan || readValue("product") || readValue("referenceUrl") || readValue("quantity") || items.values().length ||
            estimateText || pendingEstimate || items.overall()) {
          offerImport(calculatorPrefilled.lines);
          saveDraft();
        } else acceptLines(calculatorPrefilled.lines,false);
      } else if (calculatorPrefilled && calculatorPrefilled.withoutEstimate) {
        // 明确区分保留旧摘要和不附任何估算；两者都不清空商品、联系信息或备注。
        if (calculatorPrefilled.keepPrevious) cancelCandidate();
        else clearEstimate();
        forgetEditedRetry();
        saveDraft();
      } else if (calculatorPrefilled) {
        var productField = form.elements.product;
        if (!firstSheetNote && !productField.value.trim() && calculatorPrefilled.product.length <= textLimits.product) productField.value = calculatorPrefilled.product;
        holdEstimate(calculatorPrefilled);
        // 新报告只替换旧报告：箱数不是采购件数，手填字段保持原样。
        draftLastSignature = "";
        saveDraft();
      }
      if (browserRestoredDetails) {
        revealPopulatedDetails();
        saveDraft();
      }
      validateReference(Boolean(referenceField.value));
      validateTextFields();
      updateDraftControls();
      refreshVerificationFallback();
    }

    function currentClearEpoch() {
      try { return window.sessionStorage.getItem(CLEAR_EPOCH) || "0"; } catch (_) { return null; }
    }
    function markHistoryEpoch(epoch) {
      if (epoch === null) return;
      try { history.replaceState(Object.assign({}, history.state, { jabbarInquiryClearEpochV1: epoch }), ""); } catch (_) {}
    }
    function recordExplicitClear() {
      try {
        var epoch = String(Number(currentClearEpoch()) + 1);
        window.sessionStorage.setItem(CLEAR_EPOCH, epoch);
        markHistoryEpoch(epoch);
      } catch (_) {}
    }
    function staleHistoryEntry() {
      var epoch = currentClearEpoch();
      if (epoch === null) return false;
      var saved = history.state && history.state[CLEAR_EPOCH];
      if (saved != null) return saved !== epoch;
      var nav = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
      if (epoch !== "0" && nav && nav.type === "back_forward") return true;
      markHistoryEpoch(epoch);
      return false;
    }

    if (draftPanel) {
      draftPanel.hidden = false;
      if (additionalDetails) additionalDetails.addEventListener("toggle", saveDraft);
      form.addEventListener("toggle", function (event) {
        if (event.target.matches(".inquiry-reference-details")) saveDraft();
      }, true);
      window.addEventListener("pagehide", saveDraft);
      function closeClearPrompt(restoreFocus) {
        if (!clearPrompt || clearPrompt.hidden) return;
        clearPrompt.hidden = true;
        draftClearButton.setAttribute("aria-expanded", "false");
        if (restoreFocus && !draftClearButton.hidden) draftClearButton.focus();
      }
      if (draftClearButton && clearPrompt && clearCancel && clearConfirm) {
        draftClearButton.addEventListener("click", function () {
          if (!clearPrompt.hidden) return closeClearPrompt(true);
          clearPrompt.hidden = false;
          draftClearButton.setAttribute("aria-expanded", "true");
          clearCancel.focus();
        });
        clearCancel.addEventListener("click", function () { closeClearPrompt(true); });
        clearPrompt.addEventListener("keydown", function (event) {
          if (event.key === "Escape") { event.preventDefault(); closeClearPrompt(true); }
        });
        form.addEventListener("focusin", function (event) {
          if (!clearPrompt.contains(event.target) && event.target !== draftClearButton) closeClearPrompt(false);
        });
        window.addEventListener("pagehide", function () { closeClearPrompt(false); });
      }
      if (clearConfirm) clearConfirm.addEventListener("click", function () {
        if (submitting || clearPrompt.hidden) return;
        storePlan = null;
        rejectedCheck = false;
        closeClearPrompt(false);
        clearEstimate();
        closeImport();
        firstSheetNote = "";
        items.restore([]);
        FIELD_NAMES.forEach(function (name) {
          if (form.elements[name]) form.elements[name].value = "";
        });
        if (additionalDetails) additionalDetails.open = false;
        var linkDetails = form.querySelector(".inquiry-reference-details");
        if (linkDetails) linkDetails.open = false;
        form.removeAttribute("data-calculator-prefill");
        validateTextFields(true);
        validateReference();
        forgetRetry();
        var draftRemoved = removeDraft();
        recordExplicitClear();
        draftLastSavedAt = 0;
        draftLastSignature = draftSignature(draftFields(), false);
        updateDraftControls();
        updateStatusForDraftEdit();
        showDraftFeedback(draftRemoved ? "cleared" : "delete-failed");
        var firstField = form.elements.product;
        if (firstField) {
          try { firstField.focus({ preventScroll: true }); } catch (error) { firstField.focus(); }
          firstField.scrollIntoView({ block: "nearest", behavior: "auto" });
        }
      });
    }
    // 不缓存表单或 WhatsApp 正文。只有服务器确认的编号可以跨刷新补图。
    var lastReceipt = document.createElement("div"), receiptTimer;
    lastReceipt.className = "inquiry-last-receipt field-wide";
    lastReceipt.hidden = true;
    status.closest(".inquiry-direct-panel").after(lastReceipt);
    function forgetReceipt() {
      window.clearTimeout(receiptTimer);
      lastReceipt.replaceChildren();
      delete lastReceipt.dataset.id;
      lastReceipt.hidden = true;
      try { window.sessionStorage.removeItem(RECEIPT_STORAGE_ITEM); } catch (_) {}
    }
    function refreshReceipt() {
      if (!lastReceipt) return;
      var saved;
      try { saved = JSON.parse(window.sessionStorage.getItem(RECEIPT_STORAGE_ITEM)); } catch (_) { forgetReceipt(); return; }
      var elapsed = saved && Date.now() - saved.at;
      if (!saved || !validReceipt(saved.id) || !Number.isFinite(saved.at) || elapsed < 0 || elapsed >= RECEIPT_AGE) {
        if (saved || !lastReceipt.hidden) {
          var currentId = status.querySelector(".inquiry-status-reference bdi")?.textContent;
          var removeStatus = currentId && currentId === lastReceipt.dataset.id;
          forgetReceipt();
          if (removeStatus) setStatus("", "");
        }
        return;
      }
      window.clearTimeout(receiptTimer);
      receiptTimer = window.setTimeout(refreshReceipt, RECEIPT_AGE - elapsed + 1);
      var current = status.classList.contains("is-success") && status.querySelector("bdi")?.textContent === saved.id;
      if (lastReceipt.dataset.id === saved.id && !lastReceipt.hidden && current === !lastReceipt.querySelector("details")) return;
      lastReceipt.replaceChildren();
      lastReceipt.dataset.id = saved.id;
      var labels = PREVIOUS_RECEIPT[locale] || PREVIOUS_RECEIPT.en;
      var panel = lastReceipt;
      if (!current) {
        panel = document.createElement("details");
        var summary = document.createElement("summary");
        summary.textContent = labels[0];
        var number = document.createElement("bdi");
        number.dir = "ltr";
        number.textContent = saved.id;
        panel.append(summary,number,photoLink(saved.id,locale,"inquiry-previous-photos"));
        lastReceipt.appendChild(panel);
      }
      var hint = document.createElement("small");
      hint.textContent = labels[1];
      var clear = document.createElement("button");
      clear.type = "button";
      clear.textContent = labels[2];
      clear.addEventListener("click", function () {
        forgetReceipt();
        if (current) setStatus("", "");
        if (!directButton.disabled) directButton.focus({preventScroll:true});
      });
      panel.append(hint,clear);
      lastReceipt.hidden = false;
    }
    refreshReceipt();
    restoreInquiryContext(staleHistoryEntry());
    receiveRevision();
    restoreRetry();
    restoreWait();
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) { refreshDirectButton(); refreshReceipt(); }
    });
    window.addEventListener("pageshow", function (event) {
      // 只有从浏览器的前进后退缓存恢复时，初始化逻辑才不会重新执行。
      if (event.persisted) cancelPreviousEdit();
      var stale = staleHistoryEntry();
      if (stale && status.classList.contains("is-success")) setStatus("", "");
      refreshReceipt();
      restoreInquiryContext(stale);
      if (stale) {
        // 另一页面可能已成功或清空；旧 BFCache 不能复活已作废的提交键。
        retryRecord = retryContent = restoredRetryBaseline = null;
        restoreRetry();
      }
      if (event.persisted) restoreWait();
      if (!stale) return;
      // 历史遍历时浏览器可能在 pageshow 返回后才回填旧值；在下一任务再以当前会话为准。
      restoringClearedPage = true;
      window.setTimeout(function () {
        restoringClearedPage = false;
        restoreInquiryContext(true);
        markHistoryEpoch(currentClearEpoch());
      }, 0);
    });

    decorateFieldLabels();

    function buildWhatsAppSummary() {
      var labels = {
        product: "Product",
        referenceUrl: "Product reference URL",
        category: "Product category",
        quantity: "Quantity",
        budget: "Budget",
        market: "Market",
        contact: "Contact",
        company: "Name / company",
        note: "Notes"
      };
      var lines = [textCopy[2]];
      if (items.overall()) lines.push(QUANTITY_LABELS[locale][0] + ": " + items.overall());
      Object.keys(labels).forEach(function (name) {
        var value = readValue(name);
        // 与安全表单一致，不将不合规的链接（尤其是登录凭据）写进第三方消息。
        if (name === "referenceUrl" && referenceError(value)) return;
        var caption = form.elements[name] && form.elements[name].closest("label");
        var title = caption && caption.querySelector("span");
        var text = title && title.firstChild && title.firstChild.nodeType === 3 && title.firstChild.textContent.trim();
        if (value) lines.push((text || labels[name]) + ": " + value);
      });
      var names = ITEM_LABELS[locale] || ITEM_LABELS.en;
      items.payload().forEach(function (line, index) {
        var title = names[1] + " " + localCount(index + 2, locale);
        lines.push(title + ": " + [line.product, line.quantity].filter(Boolean).join(" · "));
        if (line.referenceUrl && !referenceError(line.referenceUrl)) lines.push(line.referenceUrl);
      });
      if (estimateText) lines.push(estimateCopy[0] + ":\n" + estimateText);
      lines.push(textCopy[3] + ": " + window.location.origin + window.location.pathname);
      return "https://wa.me/8618658925544?text=" + encodeURIComponent(lines.join("\n"));
    }

    function refreshVerificationFallback() {
      [status, resetNotice].forEach(function (region) {
        var whatsapp = region && region.querySelector(".inquiry-status-whatsapp");
        if (whatsapp) configureWhatsApp(whatsapp);
        var hint = region && region.querySelector(".inquiry-reference-omitted");
        if (hint) updateReferenceHint(hint);
      });
    }

    function updateReferenceHint(hint) {
      var problem = referenceError(readValue("referenceUrl"));
      hint.hidden = !problem;
      hint.lastChild.textContent = problem === referenceErrors[1] ? referenceFeedbackText(problem) : omittedReference || referenceField.title;
    }

    function configureWhatsApp(link) {
      if (reviewScopeNeeded()) {
        link.href = "#inquiry-scope-review";
        link.target = "_self";
        link.textContent = planTerms.pickReview;
        return;
      }
      if (pendingItems) {
        link.href = "#inquiry-import";
        link.target = "_self";
        link.textContent = importCopy[0].replace("{n}",localCount(pendingItems.length,locale));
        return;
      }
      var over = items.invalid() || limitedFields.find(function (field) {
        return field.value.length > textLimits[field.name];
      });
      if (over) {
        link.href = "#" + over.id;
        link.target = "_self";
        link.textContent = textCopy[1];
        return over;
      }
      var mismatch = !pendingEstimate && items.reviewTotal();
      if (mismatch) {
        link.href = "#" + mismatch.id;
        link.target = "_self";
        link.textContent = mismatch.querySelector("legend").textContent;
        return;
      }
      var shorten = referenceError(readValue("referenceUrl")) === referenceErrors[1];
      link.href = pendingEstimate ? "#inquiry-estimate-choice" : shorten ? "#inquiry-reference-url" : buildWhatsAppSummary();
      link.target = pendingEstimate || shorten ? "_self" : "_blank";
      link.textContent = pendingEstimate ? decisionPanel.querySelector("legend").textContent : shorten ? (referenceField.dataset.fixLinkLabel || referenceErrors[1]) : messages.whatsappFallback;
    }

    function updateStatusForDraftEdit() {
      if (submitting) return;
      if (waitRecord) refreshDirectButton();
      // 失焦有时会补发 change。业务内容没变时，不能在按下复制按钮和 click 之间移除回执。
      if (feedbackDraftKey !== null && contentKey() === feedbackDraftKey) return;
      if (status && status.dataset.securityRelated === "true") refreshVerificationFallback();
      // 保留上一条已提交回执；若随后验证已过期，新一笔编辑必须重新露出重试入口。
      else if (verificationFailed && !turnstileToken && !resetProblem && !retryInNotice) showVerificationStatus(messages.turnstileUnavailable, "error", true);
      else setStatus("", "");
      if (resetProblem) showResetProblem();
      else if (retryInNotice) refreshVerificationFallback();
    }

    function setStatus(message, tone, options) {
      if (!status) return;
      options = options || {};
      var region = options.region || status, revision, activity = buyerActivity;
      // 仅在该条反馈可见时于内存比较；不另存客户资料。安全验证有自己的重试状态。
      if (region === status) {
        revision = ++feedbackRevision;
        if (options.delivery) status.dataset.delivery = options.delivery; else delete status.dataset.delivery;
        if (options.retryWait) status.dataset.retryWait = "true"; else delete status.dataset.retryWait;
        feedbackDraftKey = message && !options.securityRelated && (tone === "success" || tone === "error") ? contentKey() : null;
      }
      while (region.firstChild) region.removeChild(region.firstChild);
      region.classList.remove("is-success", "is-error", "is-pending");
      delete region.dataset.securityRelated;
      if (tone) region.classList.add("is-" + tone);
      if (region === status && tone !== "success") refreshReceipt();
      if (options.securityRelated) region.dataset.securityRelated = "true";
      if (!message) return;

      if (tone === "success") {
        var icon = document.createElement("span");
        icon.className = "inquiry-status-icon";
        icon.setAttribute("aria-hidden", "true");
        icon.textContent = "✓";
        var text = document.createElement("span");
        text.className = "inquiry-status-message";
        text.textContent = message;
        // 只显示服务端回执中的完整编号；客户端 submissionId 仅负责重试去重。
        if (validReceipt(options.reference)) {
          var reference = document.createElement("small");
          reference.className = "inquiry-status-reference";
          reference.textContent = messages.referenceLabel + ": ";
          var referenceId = document.createElement("bdi");
          referenceId.dir = "ltr";
          referenceId.textContent = options.reference;
          reference.appendChild(referenceId);
          text.appendChild(reference);
          var labels = RECEIPT_COPY[locale] || RECEIPT_COPY.en;
          var actions = document.createElement("span");
          actions.className = "inquiry-status-actions";
          var copy = document.createElement("button");
          copy.type = "button";
          copy.className = "inquiry-status-retry";
          copy.setAttribute("data-copy-reference", "");
          copy.textContent = labels[0];
          var feedback = document.createElement("small");
          var latestCopy = 0;
          copy.addEventListener("click", async function () {
            var attempt = ++latestCopy, activity = buyerActivity, focused = document.activeElement;
            var before = window.getSelection();
            // 只保存选区端点，不读取剪贴板或买家选中的文本；Safari 点按钮不一定改变焦点。
            var anchor = before && before.anchorNode, anchorOffset = before && before.anchorOffset;
            var end = before && before.focusNode, endOffset = before && before.focusOffset;
            try {
              await navigator.clipboard.writeText(referenceId.textContent);
              if (attempt === latestCopy && referenceId.isConnected) feedback.textContent = labels[1];
            } catch (_) {
              if (attempt !== latestCopy || !referenceId.isConnected) return;
              var selection = window.getSelection();
              if (selection && activity === buyerActivity && focused === document.activeElement &&
                  selection.anchorNode === anchor && selection.anchorOffset === anchorOffset &&
                  selection.focusNode === end && selection.focusOffset === endOffset) {
                var range = document.createRange();
                range.selectNodeContents(referenceId);
                selection.removeAllRanges();
                selection.addRange(range);
              }
              feedback.textContent = labels[2];
            }
          });
          // 只有服务器确认的编号能进入补图链接，不携带客户资料、网址或估算。
          var photos = photoLink(options.reference,locale,"inquiry-receipt-photos");
          actions.append(copy, photos, feedback);
          text.appendChild(actions);
        }
        status.appendChild(icon);
        status.appendChild(text);
        forgetReceipt();
        if (validReceipt(options.reference)) {
          try {
            window.sessionStorage.setItem(RECEIPT_STORAGE_ITEM,JSON.stringify({id:options.reference,at:Date.now()}));
            refreshReceipt();
          } catch (_) {}
        }
      } else if (options.whatsappFallback || options.retryVerification || options.retrySubmission) {
        var messageText = document.createElement("span");
        messageText.className = "inquiry-status-message";
        messageText.textContent = message;
        region.appendChild(messageText);

        var actions = document.createElement("span");
        actions.className = "inquiry-status-actions";
        if (options.retrySubmission) {
          var resend = document.createElement("button");
          resend.type = "button";
          resend.className = "inquiry-status-retry";
          resend.setAttribute("data-retry-submission", "");
          resend.textContent = deliveryCopy[2];
          resend.disabled = true;
          resend.addEventListener("click", function () {
            if (!directButton.disabled && validRetry(retryRecord) && retryRecord.id === options.retrySubmission && feedbackDraftKey === contentKey()) form.requestSubmit(directButton);
          });
          actions.appendChild(resend);
        }
        if (options.retryVerification) {
          var retryButton = document.createElement("button");
          retryButton.type = "button";
          retryButton.className = "inquiry-status-retry";
          retryButton.textContent = messages.turnstileRetryLabel;
          retryButton.addEventListener("click", function () {
            if (submitting) return;
            startTurnstile(region === resetNotice);
            if (region.isConnected) {
              try { region.focus({ preventScroll: true }); } catch (error) { region.focus(); }
            }
          });
          actions.appendChild(retryButton);
        }
        if (options.whatsappFallback) {
          var hint = document.createElement("span");
          hint.className = "inquiry-reference-omitted";
          hint.appendChild(document.createElement("br"));
          hint.appendChild(document.createTextNode(""));
          updateReferenceHint(hint);
          messageText.appendChild(hint);
          var whatsapp = document.createElement("a");
          whatsapp.className = "inquiry-status-whatsapp";
          configureWhatsApp(whatsapp);
          whatsapp.addEventListener("click", function (event) {
            if (mergePanel) { event.preventDefault(); mergePanel.focus(); return; }
            if (reviewScopeNeeded()) { event.preventDefault(); scopeBox.focus(); return; }
            if (pendingItems || items.blocked()) {
              event.preventDefault();
              if (pendingItems) importPanel.focus();
              return;
            }
            verifyEstimateProduct();
            var over = configureWhatsApp(whatsapp);
            if (over) {
              event.preventDefault();
              revealFieldDetails(over);
              if (over.dataset.itemField) items.validate();
              else checkRequired(over, true);
              over.focus();
            } else if (pendingEstimate) {
              event.preventDefault();
              saveDraft();
              decisionPanel.querySelector("button").focus();
            } else if (items.reviewTotal()) {
              event.preventDefault();
              items.reviewTotal().querySelector("button").focus();
            } else if (whatsapp.target === "_self") {
              event.preventDefault();
              revealFieldDetails(referenceField);
              validateReference(true);
              referenceField.focus();
            }
          });
          whatsapp.rel = "noopener noreferrer";
          actions.appendChild(whatsapp);
        }
        region.appendChild(actions);
      } else {
        region.textContent = message;
      }

      if (region !== status || options.skipScroll || (submitting && activity !== activityAtSubmit)) return;
      window.requestAnimationFrame(function () {
        // 回执仍可读，但过期的绘制、或买家已经开始的下一项操作，不得抢走视口和焦点。
        if (revision !== feedbackRevision || activity !== buyerActivity) return;
        var reducedMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        var header = document.querySelector(".site-nav");
        var topGap = Math.max(0, header ? header.getBoundingClientRect().bottom : 0) + 12;
        status.style.scrollMarginTop = topGap + "px";
        try {
          if (tone === "success") status.scrollIntoView({ block: "center", behavior: reducedMotion ? "instant" : "smooth" });
          else status.scrollIntoView({ block: "nearest", behavior: reducedMotion ? "auto" : "smooth" });
        } catch (error) {
          status.scrollIntoView();
        }
        if (tone === "success" && reducedMotion) window.requestAnimationFrame(function () {
          // 多行表单清空后浏览器可能补做滚动锚定；只校正被页头遮盖的当前回执。
          if (revision !== feedbackRevision || activity !== buyerActivity) return;
          var rect = status.getBoundingClientRect();
          if (rect.top < topGap || rect.bottom > window.innerHeight) {
            status.scrollIntoView({ block: rect.height + topGap >= window.innerHeight ? "start" : "center", behavior:"instant" });
          }
        });
        if (tone === "success" || tone === "error") {
          var activeElement = document.activeElement;
          var mayMoveFocus = !activeElement
            || activeElement === document.body
            || activeElement === document.documentElement
            || activeElement === directButton
            || activeElement === status;
          if (mayMoveFocus) {
            try { status.focus({ preventScroll: true }); } catch (error) { status.focus(); }
          }
        }
      });
    }

    function setSubmitting(value) {
      submitting = value;
      updatePlanEdit();
      unlinkPlan.disabled = value;
      if (value) activityAtSubmit = buyerActivity;
      if (draftClearButton) draftClearButton.disabled = value;
      refreshDirectButton();
      if (!value && resetProblem) showResetProblem();
    }

    function storeWait(record) {
      waitRecord = record;
      try {
        if (record) window.sessionStorage.setItem(WAIT_STORAGE_ITEM, JSON.stringify(record));
        else window.sessionStorage.removeItem(WAIT_STORAGE_ITEM);
        waitStorageFailed = false;
      } catch (_) { waitStorageFailed = true; }
    }
    function restoreWait() {
      try {
        var saved = window.sessionStorage.getItem(WAIT_STORAGE_ITEM);
        if (saved) waitRecord = JSON.parse(saved);
        else if (!waitStorageFailed) waitRecord = null;
      } catch (_) { /* 存储不可用仍在当前页面等待。 */ }
      if (waitRecord && (!Number.isSafeInteger(waitRecord.until) || waitRecord.until <= Date.now() ||
          waitRecord.until - Date.now() > DRAFT_MAX_AGE || !["form", "request"].includes(waitRecord.scope))) storeWait(null);
      // 换语时是另一份业务内容，不拦新询价；若只是回到原语种且仍是原编号，仍遵守原截止时间。
      if (waitRecord && waitRecord.scope === "request" &&
          (!retryRecord || waitRecord.id !== retryRecord.id || waitRecord.locale !== locale)) waitRecord = null;
      var restored = waitRecord;
      if (restored && restored.scope === "request" && retryRecord && retryRecord.hash) {
        var record = retryRecord;
        matchRetryNotice(record, contentKey()).then(function (notice) {
          if (restored === waitRecord && !notice) { storeWait(null); refreshDirectButton(); }
        }).catch(function () { /* 验证条件不齐时，遵守原有的短期等待。 */ });
      }
      refreshDirectButton();
    }
    function startWait(header, scope, id, key) {
      var seconds = waitSeconds(header);
      if (!seconds || (scope === "request" && key !== contentKey())) return 0;
      var record = { scope:scope, until:Date.now() + seconds * 1000 };
      if (scope === "request") { record.id = id; record.locale = locale; }
      storeWait(record);
      return seconds;
    }
    function remainingWait() {
      if (!waitRecord) return 0;
      var remaining = Math.ceil((waitRecord.until - Date.now()) / 1000);
      if (remaining > 0 && (waitRecord.scope === "form" || (retryRecord && waitRecord.id === retryRecord.id &&
          (retryContent || restoredRetryBaseline) === contentKey()))) return remaining;
      storeWait(null);
      if (status && status.dataset.retryWait === "true") setStatus("", "");
      return 0;
    }
    function refreshDirectButton() {
      var remaining = remainingWait();
      var state = submitting ? "sending" : turnstileToken ? "ready" : verificationFailed ? "failed" : "waiting";
      directButton.disabled = submitting || !turnstileToken || remaining > 0;
      var resend = status && status.querySelector("[data-retry-submission]");
      if (resend) resend.disabled = directButton.disabled || !validRetry(retryRecord) || retryContent !== contentKey();
      directButton.dataset.verificationState = state;
      // 复用验证区域保留的高度，挑战、失效或发送中均不显示通过提示。
      if (state === "ready" && !remaining) {
        turnstileElement.dataset.verifiedLabel = VERIFICATION_READY[locale] || VERIFICATION_READY.en;
      } else {
        turnstileElement.removeAttribute("data-verified-label");
      }
      directButton.setAttribute("aria-busy", submitting ? "true" : "false");
      var label = state === "sending" ? messages.sendingLabel : remaining ?
        (WAIT_COPY[locale] || WAIT_COPY.en).replace("{n}", "\u2068" + localCount(remaining, locale) + "\u2069")
        : state === "ready" ? directButtonLabel : state === "failed" ? (directButton.dataset.unverifiedLabel || messages.verifyError)
        // 验证框旁只保留一条操作提示；未收到有效凭证时提交按钮仍禁用。
        : interactiveCheck ? directButtonLabel : waitingButtonLabel;
      if (directButton.textContent !== label) directButton.textContent = label;
      window.clearTimeout(waitTimer);
      if (remaining) waitTimer = window.setTimeout(refreshDirectButton, Math.max(1, (waitRecord.until - Date.now()) - (remaining - 1) * 1000));
    }

    function resetTurnstile() {
      interactiveCheck = false;
      stopVerificationTimer();
      resettingCheck = true;
      resetProblem = "";
      turnstileToken = "";
      verificationFailed = false;
      refreshDirectButton();
      // 先启动计时：组件可能同步返回新 token，也可能因网络中断既不成功也不报错。
      var attempt = verificationAttempt;
      verificationTimer = window.setTimeout(function () {
        if (attempt !== verificationAttempt || !resettingCheck || turnstileToken) return;
        verificationTimer = null;
        resetProblem = messages.turnstileSlow;
        showResetProblem();
      }, 8000);
      if (widgetId !== null && window.turnstile && typeof window.turnstile.reset === "function") {
        try { window.turnstile.reset(widgetId); return; } catch (_) {}
      }
      showTurnstileFailure("turnstile_reset_failed");
    }

    function readValue(name) {
      var field = form.elements[name];
      return field ? String(field.value || "").trim() : "";
    }

    function contentKey() {
      var extras = items.payload();
      return JSON.stringify(FIELD_NAMES.map(readValue).concat([
        estimateText,
        pendingEstimate,
        locale,
        sourcePath,
        privacyVersion,
        JSON.stringify(attribution)
      ], extras.length ? [extras] : [], items.overall() ? [{overallQuantity:items.overall()}] : []));
    }

    function forgetRetry(onlyId) {
      if (onlyId && retryRecord && retryRecord.id !== onlyId) return;
      retryRecord = retryContent = restoredRetryBaseline = null;
      window.clearTimeout(retryTimer);
      try {
        if (onlyId && JSON.parse(window.sessionStorage.getItem(RETRY_KEY))?.id !== onlyId) return;
        window.sessionStorage.removeItem(RETRY_KEY);
      } catch (_) {}
    }

    function forgetEditedRetry() {
      if (!submitting && retryRecord && (retryContent || restoredRetryBaseline) !== contentKey()) forgetRetry();
    }

    function validRetry(record) {
      var age = record && Date.now() - record.createdAt;
      return record && typeof record.createdAt === "number" && age >= 0 && age < DRAFT_MAX_AGE &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(record.id);
    }

    function expireRetry(record) {
      window.clearTimeout(retryTimer);
      retryTimer = window.setTimeout(function () {
        if (retryRecord !== record) return;
        retryRecord = retryContent = restoredRetryBaseline = null;
        if (status && status.querySelector("[data-retry-submission]")) {
          var unknown = status.dataset.delivery === "unknown";
          setStatus(unknown ? deliveryCopy[1] + " " + deliveryCopy[5] : deliveryCopy[0], "error",
            { delivery:unknown ? "unknown" : "rejected", whatsappFallback:!unknown, skipScroll:true });
        }
        refreshDirectButton();
        try {
          var stored = JSON.parse(window.sessionStorage.getItem(RETRY_KEY));
          if (stored && stored.id === record.id) window.sessionStorage.removeItem(RETRY_KEY);
        } catch (_) {}
      }, Math.max(0, record.createdAt + DRAFT_MAX_AGE - Date.now()));
    }

    function restoreRetry() {
      try {
        var raw = window.sessionStorage.getItem(RETRY_KEY);
        if (!raw) return;
        // 新窗口可能从 opener 复制 sessionStorage；独立发起的询价不可继承重试资格。
        var nav = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
        if (window.opener && history.length === 1 && (!nav || nav.type === "navigate")) { forgetRetry(); return; }
        var record = JSON.parse(raw);
        if (!validRetry(record) || !/^[a-f0-9]{64}$/.test(record.hash)) { forgetRetry(); return; }
        retryRecord = record;
        uncertainId = record.id; // A restored attempt has no confirmed receipt.
        // 只用于忽略没有实际变化的 change 事件；恢复的编号仍必须由摘要校验才能发送。
        restoredRetryBaseline = contentKey();
        expireRetry(record);
      } catch (_) { forgetRetry(); }
    }

    // 存储只含随机编号、以该编号加盐的摘要和首次尝试时间，不含表单、来源原文或验证令牌。
    async function retryHash(id, key) {
      var bytes = await window.crypto.subtle.digest("SHA-256", new TextEncoder().encode(id + "\u0000" + key));
      return Array.from(new Uint8Array(bytes), function (n) { return n.toString(16).padStart(2, "0"); }).join("");
    }

    async function matchRetryNotice(record, key) {
      if (record.hash === await retryHash(record.id, key)) return privacyVersion;
      // On refresh across the release, replay the original payload, not a new inquiry.
      if (privacyVersion === "2026-12-02") {
        var prior = JSON.parse(key);
        prior[FIELD_NAMES.length + 4] = "2026-07-22";
        if (record.hash === await retryHash(record.id, JSON.stringify(prior))) return "2026-07-22";
      }
      return null;
    }

    async function prepareRetry(payload, key) {
      var record = retryRecord;
      if (validRetry(record) && retryContent === key) {
        payload.submissionId = record.id; payload.privacyVersion = retryNotice || privacyVersion; return;
      }
      retryNotice = null;
      try {
        if (validRetry(record) && record.hash) retryNotice = await matchRetryNotice(record, key);
        if (!retryNotice) {
          var id = payload.submissionId;
          record = { id: id, hash: await retryHash(id, key), createdAt: Date.now() };
        }
      } catch (_) {
        // 摘要 API 不可用时，同页仍可去重，不落盘未验证的指纹。
        record = { id: payload.submissionId, createdAt: Date.now() };
      }
      // 写入失败不应丢弃刚刚验证过的旧编号；也不能阻止正常发送。
      try { if (record.hash) window.sessionStorage.setItem(RETRY_KEY, JSON.stringify(record)); } catch (_) {}
      retryRecord = record;
      retryContent = key;
      expireRetry(record);
      payload.submissionId = record.id;
      payload.privacyVersion = retryNotice || privacyVersion;
    }

    function showDeliveryFailure(refused, key, id) {
      var knownNotSent = refused && uncertainId !== id;
      if (!knownNotSent) uncertainId = id;
      var unchanged = contentKey() === key && validRetry(retryRecord) && retryRecord.id === id;
      var message = knownNotSent ? deliveryCopy[0] : deliveryCopy[1];
      if (!unchanged) message += " " + deliveryCopy[3];
      else if (!knownNotSent) message += " " + deliveryCopy[4];
      setStatus(message, "error", { delivery:knownNotSent ? "rejected" : "unknown",
        retrySubmission:unchanged && id, whatsappFallback:knownNotSent && unchanged, skipScroll:!unchanged });
    }

    function buildPayload() {
      var extras = items.payload();
      var overallQuantity = items.overall();
      return {
        ...(extras.length ? { additionalProducts: extras } : {}),
        product: readValue("product"),
        referenceUrl: readValue("referenceUrl"),
        category: readValue("category"),
        quantity: readValue("quantity"),
        budget: readValue("budget"),
        market: readValue("market"),
        contact: contactForDelivery(readValue("contact")),
        company: readValue("company"),
        note: readValue("note"),
        ...(estimateText ? { estimate: estimateText } : {}),
        ...(overallQuantity ? { overallQuantity: overallQuantity } : {}),
        locale: locale,
        sourcePath: sourcePath,
        privacyAcknowledged: true,
        privacyVersion: privacyVersion,
        submissionId: newSubmissionId(),
        turnstileToken: turnstileToken,
        attribution: attribution
      };
    }

    function completeSubmission(message, submittedContentKey, statusCode, startedAt, requestId, submissionId) {
      items.clearUndo();
      var hasNewEdits = Boolean(submittedContentKey && contentKey() !== submittedContentKey);
      if (!hasNewEdits) {
        storePlan = null;
        form.reset();
        firstSheetNote = "";
        items.restore([]);
        closeImport();
        validateTextFields(true);
        var linkDetails = form.querySelector(".inquiry-reference-details");
        if (linkDetails) linkDetails.open = false;
        validateReference();
        clearEstimate();
      }
      var submittedDraftRemoved = removeDraft();
      if (submittedDraftRemoved) recordExplicitClear();
      draftLastSavedAt = 0;
      // 仅清除已提交副本；请求期间的新输入仍是未提交草稿，不能丢失。
      draftLastSignature = hasNewEdits ? "" : draftSignature(draftFields(), additionalDetails && additionalDetails.open);
      if (hasNewEdits) saveDraft();
      updateDraftControls();
      if (submittedDraftRemoved) {
        if (draftFeedback) draftFeedback.hidden = true;
        if (draftNotice && draftStorageReadable) draftNotice.textContent = draftNoticeText;
      } else {
        showDraftFeedback("delete-failed");
      }
      forgetRetry(submissionId);
      resetTurnstile();
      setStatus(message, "success", { reference: requestId, skipScroll: hasNewEdits });
      trackEvent("inquiry_submit", {
        method: "direct",
        status: Number(statusCode),
        duration_ms: boundedDuration(startedAt)
      });
    }
    function validateTextFields(reset) {
      limitedFields.forEach(function (field) { checkRequired(field, false, reset); });
    }

    function checkRequired(field, announce, reset) {
      if (!Object.prototype.hasOwnProperty.call(textLimits, field.name)) return;
      var id = "inquiry-" + field.name + "-error";
      var feedback = document.getElementById(id);
      if (!feedback) {
        feedback = document.createElement("small");
        feedback.className = "inquiry-required-error";
        feedback.id = id;
        feedback.setAttribute("aria-live", "polite");
        field.after(feedback);
        var caption = field.closest("label").querySelector("span");
        if (caption && !field.hasAttribute("aria-labelledby")) {
          if (!caption.id) caption.id = "inquiry-" + field.name + "-label";
          field.setAttribute("aria-labelledby", caption.id);
        }
        field.setAttribute("aria-describedby", [field.getAttribute("aria-describedby"), id].filter(Boolean).join(" "));
      }
      var error = !field.required || field.value.replace(/[\u0000-\u001f\u007f]/g, " ").trim() ? "" : decisionCopy[field.name === "product" ? 5 : 6];
      var limit = textLimits[field.name];
      if (!error && field.name === "contact" && field.value.length <= limit) {
        var contact = contactForDelivery(field.value.replace(/＠/gu,"@"));
        var problem = contactProblem(contact);
        if (problem) error = (CONTACT_HINT[locale] || CONTACT_HINT.en) +
          (problem !== contact.trim() ? " · \u2068" + problem + "\u2069" : "");
      }
      var over = limit && field.value.length > limit;
      if (limit) {
        var count = localCount(field.value.length, locale) + " / " + localCount(limit, locale);
        if (["contact","budget","market","company"].indexOf(field.name) !== -1) {
          textCounters[field.name].hidden = field.value.length < limit * 0.8;
        }
        if (textCounters[field.name].textContent !== count) textCounters[field.name].textContent = count;
        if (over) error = textCopy[0];
      }
      // 仍由原生 required 拦截空值；显示错误时，浏览器气泡使用网页语种而非系统语种。
      // 不撤销其他规则注册的错误，例如折叠字段的独立原生校验。
      if (!reset && field.validity.customError && field.validationMessage !== ownTextErrors[field.name]) {
        error = field.validationMessage;
      } else {
        ownTextErrors[field.name] = (field.value || (!reset && (announce || field.hasAttribute("aria-invalid")))) ? error : "";
        field.setCustomValidity(ownTextErrors[field.name]);
      }
      var visible = !reset && error && (over || announce || field.hasAttribute("aria-invalid"));
      if (visible) field.setAttribute("aria-invalid", "true");
      else field.removeAttribute("aria-invalid");
      if (feedback.textContent !== (visible ? error : "")) feedback.textContent = visible ? error : "";
    }

    function markFormStart() {
      if (formStarted) return;
      formStarted = true;
      trackEvent("inquiry_form_start", { form_name: "sourcing_inquiry" });
    }

    function completedReference(value) {
      // 只给明确的 www 主机补协议，不猜测邮箱、相对路径或其他文本。
      if (!/[\s\\]/.test(value) && /^www\.(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z]{2,63}$/i.test(value.split(/[/?#]/, 1)[0])) return "https://" + value;
      return value.replace(/^https?(?=:\/\/)/i, function (scheme) { return scheme.toLowerCase(); });
    }

    function referenceError(value) {
      if (!value || !referenceField) return "";
      var invalid = referenceField.title;
      if (/^https?:\/\/(?:https?:\/\/|[/\\])/i.test(value)) return invalid;
      if (malformedReference(value)) return (ITEM_LABELS[locale] || ITEM_LABELS.en)[7];
      var candidate = completedReference(value);
      if (candidate.length > referenceLimit) return referenceErrors[1] || invalid;
      if (!/^https?:\/\//i.test(candidate)) return invalid;
      try {
        var url = new URL(candidate);
        if (!url.hostname) return invalid;
        if (url.username || url.password) return referenceErrors[0] || invalid;
        if (url.href.length > referenceLimit) return referenceErrors[1] || invalid;
      } catch (error) { return invalid; }
      if (!/^https?:\/\//i.test(value)) return invalid;
      return "";
    }
    function referenceFeedbackText(error) {
      if (error !== referenceErrors[1]) return error;
      var raw = referenceField.value;
      var candidate = completedReference(raw);
      var used = Math.max(raw.length, candidate.length);
      try {
        if (/^https?:\/\//i.test(candidate)) used = Math.max(used, new URL(candidate).href.length);
      } catch (parseError) { /* 不完整的地址按原文和候选协议计数。 */ }
      return error + " \u2066" + localCount(used, locale) + " / " + localCount(referenceLimit, locale) + "\u2069";
    }
    function validateReference(showError) {
      if (!referenceField) return;
      items?.suggestLink(referenceField);
      var error = referenceError(referenceField.value);
      var message = referenceFeedbackText(error);
      referenceField.setCustomValidity(message);
      // 不在首次打字时抢报错；失焦、恢复草稿或尝试提交后，随修改就地刷新。
      var feedback = error && (showError === true || error === referenceErrors[1] || referenceField.hasAttribute("aria-invalid")) ? message : "";
      if (feedback) referenceField.setAttribute("aria-invalid", "true");
      else referenceField.removeAttribute("aria-invalid");
      if (referenceFeedback && referenceFeedback.textContent !== feedback) referenceFeedback.textContent = feedback;
      var summaryError = form.querySelector(".inquiry-reference-summary-error");
      if (summaryError && summaryError.textContent !== feedback) summaryError.textContent = feedback;
    }
    function completeReferenceLink() {
      if (referenceLayout.moving) return;
      var value = referenceField.value;
      var completed = completedReference(value);
      if (completed !== value && !referenceError(completed)) {
        referenceField.value = completed;
        saveDraft();
        updateStatusForDraftEdit();
      }
      validateReference(true);
    }
    if (referenceField) {
      referenceField.addEventListener("input", validateReference);
      referenceField.addEventListener("change", completeReferenceLink);
      referenceField.addEventListener("blur", completeReferenceLink);
      // 提交按钮的默认动作才发起原生校验；也涵盖在输入框回车的隐式提交。
      directButton.addEventListener("click", completeReferenceLink);
    }

    FIELD_NAMES.forEach(function (name) {
      var field = form.elements[name];
      if (!field) return;
      if (name === "product" || name === "contact") {
        field.addEventListener("blur", function () { checkRequired(field, true); });
      }
      field.addEventListener("input", function () {
        if (name === "product") syncSheetTitles();
        checkRequired(field, false);
        if (name === "product" || (name === "quantity" && pendingEstimate?.report?.kind === "order")) verifyEstimateProduct();
        revealFieldDetails(field);
        saveDraft();
        markFormStart();
        forgetEditedRetry();
        updateStatusForDraftEdit();
      });
      field.addEventListener("change", function () {
        if (name === "product") syncSheetTitles();
        checkRequired(field, false);
        if (name === "product" || name === "quantity") verifyEstimateProduct();
        revealFieldDetails(field);
        saveDraft();
        markFormStart();
        forgetEditedRetry();
        updateStatusForDraftEdit();
      });
    });

    form.addEventListener("invalid", function (event) {
      var field = event.target;
      checkRequired(field, true);
      var details = field.closest("details.inquiry-additional-details, details.inquiry-reference-details");
      if (field === referenceField) validateReference(true);
      var wasClosed = details && !details.open;
      var firstInvalid = form.querySelector("input:invalid, select:invalid, textarea:invalid");
      // 原生校验先展开详情；WebKit 需等布局后才能聚焦原先隐藏的字段。
      revealFieldDetails(event.target);
      if (wasClosed && field === firstInvalid) {
        window.requestAnimationFrame(function () {
          if (!field.isConnected || field.validity.valid
              || form.querySelector("input:invalid, select:invalid, textarea:invalid") !== field) return;
          try { field.focus({ preventScroll: true }); } catch (error) { field.focus(); }
          field.scrollIntoView({ block: "nearest", behavior: "instant" });
        });
      }
      trackNativeValidationError();
    }, true);

    trackEvent("inquiry_view", { form_name: "sourcing_inquiry" });

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      if (submitting) return;
      if (remainingWait()) { refreshDirectButton(); return; }
      if (mergePanel) { mergePanel.focus(); return; }
      if (reviewScopeNeeded()) { scopeBox.focus(); return; }
      if (items.blocked()) return;
      if (pendingItems) { importPanel.focus(); return; }

      verifyEstimateProduct();
      if (pendingEstimate) {
        refreshVerificationFallback();
        decisionPanel.querySelector("button").focus();
        return;
      }
      var mismatch = items.reviewTotal();
      if (mismatch) {
        refreshVerificationFallback();
        mismatch.querySelector("button").focus();
        return;
      }
      validateTextFields();
      if (estimateTooLong()) {
        estimateWarning.focus();
        return;
      }
      validateReference(true);
      items.validate();
      if (typeof form.reportValidity === "function" && !form.reportValidity()) {
        trackNativeValidationError();
        return;
      }
      if (!turnstileToken) {
        if (!status || status.dataset.securityRelated !== "true") {
          setStatus(messages.verifyError, "error", { securityRelated: true });
        }
        trackSubmitError("turnstile_missing", 0, "turnstile");
        return;
      }

      var payload;
      var submittedContentKey;
      try {
        payload = buildPayload();
        submittedContentKey = contentKey();
      } catch (error) {
        setStatus(deliveryCopy[0], "error", { whatsappFallback:true });
        trackSubmitError("payload_build_failed", 0, "client");
        return;
      }

      var controller = typeof AbortController === "function" ? new AbortController() : null;
      var timeoutId = controller ? window.setTimeout(function () { controller.abort(); }, 20000) : null;
      var submissionStartedAt = Date.now();
      rejectedCheck = false;
      setSubmitting(true);
      setStatus(messages.sending, "pending");
      trackEvent("inquiry_submit_start", { method: "direct", duration_ms: 0 });

      prepareRetry(payload, submittedContentKey).then(function () {
        return fetch(endpoint, {
          method: "POST",
          credentials: "omit",
          headers: { "Content-Type": payload.additionalProducts || payload.overallQuantity ? "application/json; profile=items-v1" : payload.estimate ? "application/json; profile=estimate-v1" : "application/json" },
          body: JSON.stringify(payload),
          signal: controller ? controller.signal : undefined
        });
      }).then(function (response) {
        return parseResponse(response).then(function (body) {
          return { response: response, body: body };
        });
      }).then(function (result) {
        var response = result.response;
        var body = result.body || {};

        if (response.status === 200 || response.status === 201) {
          completeSubmission(messages.success, submittedContentKey, response.status, submissionStartedAt, body.requestId, payload.submissionId);
          return;
        }
        if (response.status === 202) {
          completeSubmission(messages.accepted, submittedContentKey, response.status, submissionStartedAt, body.requestId, payload.submissionId);
          return;
        }

        trackSubmitError(body.error, response.status, "response", submissionStartedAt);
        resetTurnstile();
        if (response.status === 409 && body.error === "submission_in_progress") {
          var pendingSeconds = startWait(response.headers.get("Retry-After"), "request", payload.submissionId, submittedContentKey);
          setStatus(messages.pending + formatRetryAfter(pendingSeconds ? String(pendingSeconds) : "", messages.retryAfterUnit, locale), "pending", { retryWait: !!pendingSeconds });
          return;
        }
        if (response.status === 409 && body.error === "submission_id_conflict") {
          forgetRetry(payload.submissionId);
          setStatus(messages.conflict, "error");
          return;
        }
        if (response.status === 422 && uncertainId === payload.submissionId) {
          showDeliveryFailure(false, submittedContentKey, payload.submissionId);
          return;
        }
        if (response.status === 422) {
          rejectedCheck = !turnstileToken;
          verificationFailed = !turnstileToken;
          refreshDirectButton();
          if (turnstileToken) setStatus(messages.verifiedResubmit, "pending", { skipScroll:true });
          else setStatus(messages.verifyRetry, "error", { securityRelated: true, whatsappFallback: true, retryVerification: true });
          return;
        }
        if (response.status === 429) {
          var limitedSeconds = startWait(response.headers.get("Retry-After"), "form");
          setStatus(messages.rateLimit + formatRetryAfter(limitedSeconds ? String(limitedSeconds) : "", messages.retryAfterUnit, locale), "error", { retryWait: !!limitedSeconds });
          return;
        }
        var refused = body.ok === false && ((response.status === 503 && body.error === "turnstile_service_unavailable") ||
          (response.status === 502 &&
          ["turnstile_service_unavailable", "turnstile_service_invalid_response"].includes(body.error)) ||
          ([400, 413, 415].includes(response.status) && typeof body.error === "string"));
        showDeliveryFailure(refused, submittedContentKey, payload.submissionId);
      }).catch(function () {
        resetTurnstile();
        showDeliveryFailure(false, submittedContentKey, payload.submissionId);
        trackSubmitError("network_or_timeout", 0, "network", submissionStartedAt);
      }).finally(function () {
        if (timeoutId !== null) window.clearTimeout(timeoutId);
        if (submittedContentKey && contentKey() !== submittedContentKey) forgetRetry(payload.submissionId);
        setSubmitting(false);
      });
    });

    function stopVerificationTimer() {
      if (verificationTimer !== null) window.clearTimeout(verificationTimer);
      verificationTimer = null;
    }

    function clearResetNotice() {
      if (resetNotice) resetNotice.remove();
      resetNotice = null;
    }
    function resetNoticeRegion() {
      if (!resetNotice) {
        resetNotice = document.createElement("div");
        resetNotice.className = "inquiry-reset-notice field-wide";
        resetNotice.setAttribute("role", "status");
        resetNotice.setAttribute("aria-atomic", "true");
        resetNotice.tabIndex = -1;
        status.after(resetNotice);
      }
      return resetNotice;
    }
    function showResetProblem() {
      if (!status || submitting || !resetProblem || turnstileToken) return;
      // 成功件已完成，不提示买家再次发送；开始另一笔后才说明下一笔需要重新验证。
      if ((status.classList.contains("is-success") && !FIELD_NAMES.some(readValue)) ||
          (status.dataset.securityRelated === "true" && status.querySelector(".inquiry-status-whatsapp"))) {
        clearResetNotice();
        return;
      }
      var region = resetNoticeRegion();
      var allowAlternate = status.dataset.delivery !== "unknown" && !status.querySelector(".inquiry-status-whatsapp");
      if (region.dataset.notice !== resetProblem || region.dataset.alternate !== String(allowAlternate)) {
        region.dataset.alternate = String(allowAlternate);
        region.dataset.notice = resetProblem;
        var verificationMessage = status.dataset.delivery === "unknown" ? messages.verifyError : resetProblem;
        var needsInteraction = resetProblem === messages.verifyError && interactiveCheck && !verificationFailed;
        setStatus(verificationMessage, resetProblem === messages.turnstileUnavailable ? "error" : "pending", {
          region:region, securityRelated:true, retryVerification:!needsInteraction, whatsappFallback:!needsInteraction && allowAlternate
        });
      } else refreshVerificationFallback();
    }

    function showVerificationStatus(message, tone, showActions) {
      if (showActions && status.dataset.delivery === "unknown") message = messages.verifyError;
      setStatus(message, tone, {
        region: retryInNotice || status.dataset.delivery ? resetNoticeRegion() : status,
        securityRelated: true,
        skipScroll: true,
        whatsappFallback: showActions && !status.dataset.delivery,
        retryVerification: showActions
      });
    }

    function showTurnstileFailure(errorCode) {
      stopVerificationTimer();
      turnstileToken = "";
      verificationFailed = true;
      refreshDirectButton();
      if (resettingCheck) {
        resetProblem = messages.turnstileUnavailable;
        showResetProblem();
      } else if (!submitting && (retryInNotice || !status || !status.classList.contains("is-success"))) {
        showVerificationStatus(messages.turnstileUnavailable, "error", true);
      }
      trackSubmitError(errorCode, 0, "turnstile");
    }

    function startTurnstile(inNotice) {
      var attempt = ++verificationAttempt;
      interactiveCheck = false;
      resettingCheck = false;
      resetProblem = "";
      retryInNotice = Boolean(inNotice);
      if (!retryInNotice) clearResetNotice();
      turnstileToken = "";
      verificationFailed = false;
      refreshDirectButton();
      stopVerificationTimer();
      if (cancelTurnstileLoad) cancelTurnstileLoad();
      if (widgetId !== null) {
        try {
          window.turnstile.remove(widgetId);
          widgetId = null;
        } catch (error) {
          showTurnstileFailure("turnstile_remove_failed");
          return;
        }
      }
      showVerificationStatus(messages.turnstileLoading, "pending", false);
      verificationTimer = window.setTimeout(function () {
        verificationTimer = null;
        if (attempt === verificationAttempt && !turnstileToken && !submitting) {
          showVerificationStatus(messages.turnstileSlow, "pending", true);
        }
      }, 8000);
      loadTurnstileApi().then(function (turnstileApi) {
        if (attempt === verificationAttempt) renderTurnstile(turnstileApi, attempt);
      }).catch(function (error) {
        if (attempt === verificationAttempt) showTurnstileFailure(error.message);
      });
    }

    function renderTurnstile(turnstileApi, attempt) {
      if (verificationTimer !== null) showVerificationStatus(messages.turnstileChecking, "pending", false);
      try {
          widgetId = turnstileApi.render(turnstileElement, {
            sitekey: turnstileElement.getAttribute("data-sitekey"),
            action: turnstileElement.getAttribute("data-action") || "turnstile-spin-v1",
            language: turnstileElement.getAttribute("data-language") || "auto",
            size: "flexible",
            theme: "light",
            appearance: "interaction-only",
            callback: function (token) {
              if (attempt !== verificationAttempt || !token) return;
              stopVerificationTimer();
              turnstileToken = String(token || "");
              verificationFailed = false;
              resettingCheck = retryInNotice = false;
              resetProblem = "";
              var returnToSubmit = resetNotice && resetNotice.contains(document.activeElement);
              refreshDirectButton();
              clearResetNotice();
              if (returnToSubmit && !directButton.disabled) directButton.focus({ preventScroll:true });
              if (rejectedCheck) {
                rejectedCheck = false;
                setStatus(messages.verifiedResubmit, "pending", { skipScroll:true });
              } else if (status && status.dataset.securityRelated === "true") setStatus("", "");
            },
            "before-interactive-callback": function () {
              if (attempt !== verificationAttempt || turnstileToken) return;
              interactiveCheck = true;
              refreshDirectButton();
              if (resettingCheck) {
                stopVerificationTimer();
                resetProblem = messages.verifyError;
                showResetProblem();
                return;
              }
              if (submitting
                  || !status || (!retryInNotice && status.dataset.securityRelated !== "true")) return;
              stopVerificationTimer();
              showVerificationStatus(messages.verifyError, "pending", false);
            },
            "expired-callback": function () {
              if (attempt !== verificationAttempt) return;
              showTurnstileFailure("turnstile_expired");
            },
            "timeout-callback": function () {
              if (attempt === verificationAttempt) showTurnstileFailure("turnstile_timeout");
            },
            "error-callback": function () {
              if (attempt === verificationAttempt) showTurnstileFailure("turnstile_widget_error");
            },
            "unsupported-callback": function () {
              if (attempt === verificationAttempt) showTurnstileFailure("turnstile_unsupported");
            }
          });
      } catch (error) {
        showTurnstileFailure("turnstile_render_failed");
      }
    }

    // 设计室在另一标签页等待确认。仅凭一次性、同源通道读取经过买家确认的文字；
    // 不从地址接收字段，不触发提交，不覆盖草稿或在等待时手动输入的内容。
    function receiveRevision() {
      var update;
      try {
        update = JSON.parse(sessionStorage.getItem(revisedKey));
        if (!update) return;
        sessionStorage.removeItem(revisedKey);
      } catch (_) { return; }
      var prior = storePlan, next = localizedPlan(update.plan);
      if (mergePanel || !prior || prior.edition !== update.previous || !next?.edition ||
          !Number.isFinite(update.time) || update.time > Date.now() || Date.now()-update.time > 90000 ||
          update.plan.note !== next.note || update.plan.product !== next.product || update.plan.quantity !== next.quantity) {
        reportRevision(planTerms.cannotEdit);
        return;
      }
      reviewRevision(next);
    }
    function reportRevision(text) {
      var notice = form.querySelector("#inquiry-plan-notice");
      notice.textContent = text;
      notice.hidden = false;
    }
    function reviewRevision(next,savedMemo) {
      var prior = storePlan;
      // 修订只换自动生成的段落；用户调整过的数量、商品名、联系方式和附加商品保留。
      function commit(text) {
        // pageshow 会重读草稿，不能按 JS 对象引用比较同一个版本。
        if (submitting || storePlan?.edition !== prior.edition || storePlan.note !== prior.note ||
            text.length > textLimits.note) return false;
        if (prior.picks?.length || next.picks.length) {
          var selection = separatePicks(prior);
          if (selection.other.length + next.picks.length > 9 || next.picks.some(p => selection.locked.includes(p.key))) {
            reportRevision(planTerms.pickReview);
            return false;
          }
        }
        if (form.elements.product.value === prior.product) form.elements.product.value = next.product;
        if (form.elements.quantity.value === prior.quantity) form.elements.quantity.value = next.quantity;
        next.detached = !!storePlan.detached;
        if (storePlan.parked) next.parked = storePlan.parked;
        if (omittedProducts.has(storePlan)) omittedProducts.set(next,omittedProducts.get(storePlan));
        items.clearUndo();
        storePlan = next;
        if (selection) items.restore(pickLines(next).concat(selection.other),items.overall(),true);
        form.elements.note.value = text;
        if (additionalDetails) additionalDetails.open = true;
        clearPlanReview();
        validateTextFields();
        forgetEditedRetry();
        draftLastSignature = "";
        saveDraft();
        refreshVerificationFallback();
        reportRevision(planTerms.planUpdated);
        return true;
      }
      var merged = replaceSummary(form.elements.note.value,prior.note,next.note);
      if (savedMemo === undefined && merged !== null && commit(merged)) return;
      // 无法无损合并时，保留整张旧表单。必须明确确认后才采用候选。
      mergePanel = planNode("section","plan-merge field-wide");
      mergePanel.id = "inquiry-plan-merge";
      mergePanel.tabIndex = -1;
      mergePanel.setAttribute("aria-label",planTerms.mergePlan);
      var field = planNode("textarea","plan-message");
      field.rows = 5;
      field.value = savedMemo ?? planRemainder() ?? form.elements.note.value;
      mergeReview = { previous:prior.edition, next:next, memo:field.value };
      field.setAttribute("aria-label",planTerms.planMemo);
      var proposed = planNode("details","plan-proposed");
      proposed.append(planNode("summary","",next.product),planNode("div","plan-body",next.note));
      var keep = planNode("button","plan-toggle",planTerms.keepCurrent);
      var use = planNode("button","plan-edit",planTerms.updateDesign);
      var measure = planNode("small","plan-space");
      var originalText = form.elements.note.value;
      function candidate() { return next.note+(field.value ? "\n"+field.value : ""); }
      function check() {
        measure.textContent = candidate().length+" / "+textLimits.note;
        use.disabled = candidate().length>textLimits.note || form.elements.note.value!==originalText;
      }
      field.addEventListener("input",function () {
        mergeReview.memo = field.value;
        check();
        saveDraft();
      });
      keep.addEventListener("click",function () {
        clearPlanReview();
        saveDraft();
        form.elements.product.focus();
      });
      use.addEventListener("click",function () {
        check();
        if (!use.disabled && commit(candidate())) form.elements.product.focus();
      });
      check();
      mergePanel.append(planNode("strong","",planTerms.mergePlan),proposed,field,measure,use,keep);
      draftPanel.before(mergePanel);
      if (savedMemo === undefined) saveDraft();
      else updatePlanCard();
    }

    function receiveStorePlan() {
      var match = /^#plan-([0-9a-f]{32})$/.exec(window.location.hash);
      var notice = form.querySelector("#inquiry-plan-notice");
      if (!notice) return;
      function hideNotice() { notice.hidden = true; }
      if (clearConfirm) clearConfirm.addEventListener("click", hideNotice);
      form.addEventListener("reset", hideNotice);
      form.addEventListener("input", function (event) {
        if (["product","note","quantity"].includes(event.target.name)) hideNotice();
      });
      if (!match) return;
      try {
        history.replaceState(history.state, "", location.pathname + location.search);
      } catch (_) {}
      var link, timeout, done = false;
      function finish(applied) {
        if (done) return;
        done = true;
        window.clearTimeout(timeout);
        if (link) {
          link.postMessage(applied ? "received" : "declined");
          link.close();
        }
        notice.textContent = notice.getAttribute(applied ? "data-plan-ready" : "data-plan-retry");
        notice.hidden = false;
      }
      form.addEventListener("reset", function () {
        if (!done) finish(false);
        hideNotice();
      });
      form.addEventListener("input", function (event) {
        // 买家已开始录入时取消本次交接。即使随后清空字段，也不能让迟到的方案重新填表。
        if (!done && event.isTrusted) finish(false);
      });
      window.addEventListener("pagehide", function () {
        done = true;
        window.clearTimeout(timeout);
        if (link) link.close();
      }, { once: true });
      try {
        link = new BroadcastChannel("jabbar-plan-" + match[1]);
        link.onmessage = function (event) {
          if (done) return;
          var plan = event.data;
          if (!plan || typeof plan.product !== "string" || typeof plan.note !== "string" || typeof plan.quantity !== "string" ||
              (plan.expires != null && (!Number.isFinite(plan.expires) || Date.now() >= plan.expires)) ||
              plan.quantity.length > textLimits.quantity || /[\r\n]/.test(plan.quantity) ||
              !plan.product.trim() || !plan.note.trim() || plan.product.length > textLimits.product ||
              plan.note.length > textLimits.note || /[\r\n]/.test(plan.product) ||
              readValue("product") || readValue("note") || readValue("referenceUrl") ||
              readValue("quantity") || estimateText || pendingEstimate || items.payload().length ||
              submitting || restoringClearedPage) {
            finish(false);
            return;
          }
          var source = localizedPlan(plan);
          storePlan = source && source.product === plan.product && source.note === plan.note && source.quantity === plan.quantity ? source : null;
          if (plan.picks !== undefined && !storePlan) { finish(false); return; }
          items.clearUndo();
          firstSheetNote = "";
          form.elements.product.value = plan.product;
          form.elements.quantity.value = plan.quantity;
          form.elements.note.value = plan.note;
          if (storePlan?.picks.length) items.restore(pickLines(storePlan),"",true);
          if (additionalDetails) additionalDetails.open = true;
          ["product", "quantity", "note"].forEach(function (name) {
            form.elements[name].dispatchEvent(new Event("input", { bubbles:true }));
          });
          saveDraft();
          finish(true);
        };
        timeout = window.setTimeout(function () { finish(false); }, 9000);
        link.postMessage("ready");
      } catch (_) { finish(false); }
    }
    receiveStorePlan();
    startTurnstile();
    // 只有提交拦截和验证恢复都已就位，才收起不依赖脚本的联系入口。
    var loadHelp = form.querySelector(".inquiry-load-help");
    if (loadHelp) loadHelp.hidden = true;
  }

  function initialize() {
    var header = document.querySelector("body.inquiry-page-compact > header.site-nav");
    if (header) {
      function measureHeader() {
        document.documentElement.style.setProperty("--inquiry-anchor-clearance", Math.max(80, Math.ceil(header.getBoundingClientRect().height) + 12) + "px");
      }
      measureHeader();
      if (window.ResizeObserver) new ResizeObserver(measureHeader).observe(header);
      else window.addEventListener("resize", measureHeader);
    }
    document.querySelectorAll(".js-inquiry-form").forEach(initializeForm);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initialize, { once: true });
  } else {
    initialize();
  }
})();
