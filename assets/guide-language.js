// 英语独有指南的语言选择只更新目标链接；买家主动点击才离开文章。
window.jabbarGuideLanguages = function (tools, select, element, route) {
  "use strict";
  var homeLabels = {zh:"前往中文首页",en:"Visit the English homepage",es:"Ir al inicio en español",
    ar:"زيارة الصفحة الرئيسية بالعربية",fr:"Voir l’accueil en français",pt:"Ir para a página inicial em português",
    ru:"На главную на русском",de:"Zur deutschen Startseite",it:"Vai alla home in italiano",tr:"Türkçe ana sayfaya git"};
  var note = element("p", "guide-language-note", "This guide is only available in English. Choose a language to visit its homepage.");
  note.id = "guide-language-note";
  select.setAttribute("aria-describedby", note.id);
  tools.classList.add("site-footer-guide-languages");
  tools.prepend(note);
  var actions = element("div", "guide-language-actions");
  var home = element("a", "guide-language-home"), stay = element("button", "guide-language-stay", "Stay on this guide");
  stay.type = "button";
  actions.append(home, stay);
  tools.appendChild(actions);
  function updateHomeLink() {
    var choice = select.options[select.selectedIndex];
    home.textContent = homeLabels[choice.value];
    home.href = route(choice.value);
    home.lang = choice.lang;
    home.dir = choice.dir;
    stay.hidden = choice.value === "en";
  }
  select.addEventListener("change", updateHomeLink);
  stay.addEventListener("click", function () {
    select.value = "en";
    updateHomeLink();
    select.focus({preventScroll:true});
  });
  window.addEventListener("pageshow", updateHomeLink);
  updateHomeLink();
};
