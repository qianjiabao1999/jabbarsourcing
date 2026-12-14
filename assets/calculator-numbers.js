// 使用文本输入以保留本地键盘的分隔符；原生 number 在部分 Chrome 环境会吞掉逗号。
(function () {
  "use strict";
  var form = document.getElementById("cbm-calculator");
  if (!form) return;
  var labels = {
    zh: "请选择实际数值", en: "Which value did you mean?", es: "¿Qué valor querías introducir?",
    ar: "ما القيمة المقصودة؟", fr: "Quelle valeur vouliez-vous saisir ?", pt: "Qual valor você quis inserir?",
    ru: "Какое значение вы имели в виду?", de: "Welchen Wert meinen Sie?",
    it: "Quale valore intendevi inserire?", tr: "Hangi değeri kastettiniz?"
  };
  var question = labels[document.documentElement.lang.split("-")[0]] || labels.en;
  var fields = ["length", "width", "height", "qty", "weight"].map(function (key) {
    return form.elements.namedItem(key);
  });
  function digits(s) {
    return s.trim().replace(/[٠-٩۰-۹０-９]/g, function (x) {
      return String(x.charCodeAt(0) - (x >= "０" ? 65296 : x >= "۰" ? 1776 : 1632));
    }).replace(/，/g, ",").replace(/[。．]/g, ".");
  }
  function ambiguous(s) {
    return /^[1-9]\d{0,2},\d{3}$/.test(s);
  }
  // 仅保留可识别的数字写法。切换语言或后退时，“1,234”仍需本人判定，不变成空白或猜测值。
  form.cbmNotation = function (v) {
    return typeof v === "string" && v.length <= 320 && /^\d+[,٫]\d+$/.test(digits(v));
  };
  form.cbmText = function (f) {
    if (f.validity.badInput || f.hasAttribute("data-reenter-number")) return null;
    if (!f.value) return "";
    var s = digits(f.value);
    if (ambiguous(s)) return null;
    if (/^\d{1,3}(?:٬\d{3})+(?:٫\d+)?$/.test(s)) s = s.replace(/٬/g, "");
    s = s.replace(/[,٫]/, ".");
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(s) || !Number.isFinite(Number(s))) return null;
    return s.replace(/^\+/, "");
  };

  var box = document.createElement("div");
  box.className = "calculator-number-choice";
  box.setAttribute("role", "group");
  box.setAttribute("aria-live", "polite");
  box.hidden = true;
  form.querySelector(".calculator-form-grid").after(box);
  function render() {
    var field = fields.find(function (input) { return ambiguous(digits(input.value)); });
    box.hidden = !field;
    box.textContent = "";
    if (!field) return;
    var value = digits(field.value);
    var title = document.createElement("strong");
    title.textContent = field.labels[0].textContent + " · " + question;
    box.appendChild(title);
    [value.replace(",", "."), value.replace(",", "")].forEach(function (choice) {
      if (field.name === "qty" && choice.includes(".")) return;
      var b = document.createElement("button");
      b.type = "button";
      b.dir = "ltr";
      b.textContent = choice;
      b.addEventListener("click", function () {
        field.value = choice;
        field.dispatchEvent(new Event("input", { bubbles: true }));
        field.focus({ preventScroll: true });
      });
      box.appendChild(b);
    });
  }
  form.addEventListener("input", render);
  render();
  form.dispatchEvent(new Event("input", { bubbles: true }));
})();
