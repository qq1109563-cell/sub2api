/* one.jqai.si theme bootstrap v5：纯白极简，默认浅色；用户手动切换后尊重用户选择 */
(function () {
  try {
    // v5 迁移（只做一次）：清掉旧试穿状态，统一回到浅色
    if (localStorage.getItem("ot_theme_v") !== "5") {
      localStorage.removeItem("ot_variant");
      localStorage.removeItem("ot_pal");
      localStorage.setItem("theme", "light");
      localStorage.setItem("ot_theme_v", "5");
    }
    document.documentElement.classList.toggle("dark", localStorage.getItem("theme") === "dark");
  } catch (e) {}
  document.documentElement.classList.add("one-theme");
  var head = document.head || document.getElementsByTagName("head")[0];
  function meta(name, content) {
    var m = document.querySelector('meta[name="' + name + '"]');
    if (!m) { m = document.createElement("meta"); m.setAttribute("name", name); head.appendChild(m); }
    m.setAttribute("content", content);
  }
  meta("theme-color", "#ffffff");
  meta("apple-mobile-web-app-capable", "yes");
  meta("apple-mobile-web-app-status-bar-style", "default");

  // 充值页：自定义金额前缀 $ → ¥（站点按人民币收款，1 元 = 1 余额）
  function fixAmountPrefix() {
    if (location.pathname.indexOf("/purchase") !== 0) return;
    var inputs = document.querySelectorAll('input[inputmode="decimal"]');
    for (var i = 0; i < inputs.length; i++) {
      var prev = inputs[i].previousElementSibling;
      if (prev && prev.tagName === "SPAN" && prev.textContent.trim() === "$") prev.textContent = "¥";
    }
  }
  new MutationObserver(fixAmountPrefix).observe(document.documentElement, { childList: true, subtree: true });
})();
