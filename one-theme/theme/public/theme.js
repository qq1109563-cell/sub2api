/* one.jqai.si theme bootstrap v6: respects existing preference and keeps mobile chrome in sync. */
(function () {
  "use strict";
  var root = document.documentElement;
  try {
    if (!localStorage.getItem("theme")) localStorage.setItem("theme", "light");
    root.classList.toggle("dark", localStorage.getItem("theme") === "dark");
  } catch (e) {}
  root.classList.add("one-theme");
  var head = document.head || document.getElementsByTagName("head")[0];
  function meta(name, content) {
    var m = document.querySelector('meta[name="' + name + '"]');
    if (!m) { m = document.createElement("meta"); m.setAttribute("name", name); head.appendChild(m); }
    m.setAttribute("content", content);
  }
  function syncChrome() {
    var dark = root.classList.contains("dark");
    meta("theme-color", dark ? "#0b0b0d" : "#f4f4f1");
    meta("apple-mobile-web-app-capable", "yes");
    meta("apple-mobile-web-app-status-bar-style", dark ? "black" : "default");
  }
  syncChrome();
  new MutationObserver(function (records) {
    for (var i = 0; i < records.length; i++) {
      if (records[i].attributeName === "class") { syncChrome(); break; }
    }
  }).observe(root, { attributes: true, attributeFilter: ["class"] });

  /* 金额覆盖只处理明确的金额语义节点，避免扫描整页文本。 */
  var moneySelector = '[data-currency], [data-money], [data-amount], [class~="money"], [class~="amount"], [class~="balance"], [class~="cost"], [class~="price"], [class~="text-green-600"], [class~="text-primary-600"]';
  function currencyOf(el) {
    var owner = el.closest ? el.closest('[data-currency], [data-money]') : null;
    var value = owner && (owner.getAttribute("data-currency") || owner.getAttribute("data-money"));
    return value ? value.toUpperCase() : "CNY";
  }
  function replacePrefix(el) {
    if (currencyOf(el) !== "CNY" && currencyOf(el) !== "RMB") return;
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var node;
    while ((node = walker.nextNode())) {
      if (/^\s*\$/.test(node.nodeValue || "")) node.nodeValue = node.nodeValue.replace(/^\s*\$/, function (m) { return m.replace("$", "¥"); });
    }
  }
  function fixMoney() {
    var nodes = document.querySelectorAll(moneySelector);
    for (var i = 0; i < nodes.length; i++) replacePrefix(nodes[i]);
    /* 充值、订单、用量页面的旧版金额没有语义属性，限制在卡片文字节点内。 */
    if (/\/(purchase|orders|usage)(?:\/|$)/.test(location.pathname)) {
      var cards = document.querySelectorAll("#app .card");
      for (var c = 0; c < cards.length; c++) replacePrefix(cards[c]);
    }
    if (location.pathname.indexOf("/purchase") === 0) {
      var inputs = document.querySelectorAll('input[inputmode="decimal"]');
      for (var j = 0; j < inputs.length; j++) {
        var prev = inputs[j].previousElementSibling;
        if (prev && prev.tagName === "SPAN" && /^\s*\$\s*$/.test(prev.textContent || "")) prev.textContent = "¥";
      }
    }
  }
  var queued = false;
  function scheduleMoney() {
    if (queued) return;
    queued = true;
    if (window.requestAnimationFrame) window.requestAnimationFrame(function () { queued = false; fixMoney(); });
    else window.setTimeout(function () { queued = false; fixMoney(); }, 0);
  }
  scheduleMoney();
  var app = document.getElementById("app") || document.body;
  new MutationObserver(scheduleMoney).observe(app, { childList: true, subtree: true });
})();
