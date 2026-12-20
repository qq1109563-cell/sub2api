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

  /* 液态玻璃折射：只有 Chromium 支持 backdrop-filter:url(#svg)，其它浏览器不注入，CSS 自动是纯磨砂。
     位移图只在四周一圈把背后内容往里拉（边缘折射），中间不动；自写，非参考站代码。 */
  function liquidGlass() {
    var brands = navigator.userAgentData && navigator.userAgentData.brands;
    var chromium = brands ? brands.some(function (b) { return /Chromium/.test(b.brand); }) : /\bChrome\/\d+/.test(navigator.userAgent) && !/Firefox|FxiOS|CriOS/.test(navigator.userAgent);
    if (!chromium || document.getElementById("ot-lg-svg")) return;
    if (!document.body) { document.addEventListener("DOMContentLoaded", liquidGlass); return; }
    var ns = "http://www.w3.org/2000/svg";
    function el(tag, attrs, parent) { var n = document.createElementNS(ns, tag); for (var k in attrs) n.setAttribute(k, attrs[k]); if (parent) parent.appendChild(n); return n; }
    function ramp(id, vertical, edge, hi) {
      var g = vertical ? ' x2="0" y2="1"' : "";
      return "data:image/svg+xml," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100" preserveAspectRatio="none"><linearGradient id="' + id + '"' + g + '><stop offset="0" stop-color="#000"/><stop offset="' + edge + '" stop-color="' + hi.mid + '"/><stop offset="' + (1 - edge) + '" stop-color="' + hi.mid + '"/><stop offset="1" stop-color="' + hi.max + '"/></linearGradient><rect width="100" height="100" fill="url(#' + id + ')"/></svg>');
    }
    var svg = el("svg", { id: "ot-lg-svg", width: "0", height: "0", "aria-hidden": "true", focusable: "false", style: "position:absolute;width:0;height:0;overflow:hidden;pointer-events:none" });
    var f = el("filter", { id: "ot-lg", x: "0", y: "0", width: "1", height: "1", primitiveUnits: "objectBoundingBox", "color-interpolation-filters": "sRGB" }, svg);
    el("feImage", { href: ramp("x", false, 0.03, { mid: "#800000", max: "#ff0000" }), x: "0", y: "0", width: "1", height: "1", preserveAspectRatio: "none", result: "mx" }, f);
    el("feImage", { href: ramp("y", true, 0.3, { mid: "#008000", max: "#00ff00" }), x: "0", y: "0", width: "1", height: "1", preserveAspectRatio: "none", result: "my" }, f);
    el("feComposite", { "in": "mx", in2: "my", operator: "arithmetic", k2: "1", k3: "1", result: "m" }, f);
    el("feDisplacementMap", { "in": "SourceGraphic", in2: "m", scale: "0.04", xChannelSelector: "R", yChannelSelector: "G" }, f);
    document.body.appendChild(svg);
    root.classList.add("ot-lg-svg");
  }
  liquidGlass();

  /* 金额覆盖只处理真实页面结构，避免扫描整页文本。 */
  function replacePrefix(el) {
    var walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    var node;
    while ((node = walker.nextNode())) {
      var parent = node.parentElement;
      if (!parent || parent.closest('pre, code, .markdown-body, [class*="prose"]')) continue;
      var row = parent.closest('tr, [role="row"], .order-row, .payment-method, .plan-card, [data-currency], [data-plan-currency]');
      var rowText = row ? (row.innerText || row.textContent || "") : "";
      var rowCurrency = /(?:USD|US\s*DOLLAR|美元|stripe)/i.test(rowText);
      if (rowCurrency) continue;
      if (/(^|[\s\/(])\$(?=\s*[\d.,])/g.test(node.nodeValue || "")) {
        node.nodeValue = node.nodeValue.replace(/(^|[\s\/(])\$(?=\s*[\d.,])/g, function (_, prefix) { return prefix + "¥"; });
      }
    }
  }
  function replaceSelector(selector) {
    var nodes = document.querySelectorAll(selector);
    for (var i = 0; i < nodes.length; i++) replacePrefix(nodes[i]);
  }
  function fixMoney() {
    /* 顶栏余额：桌面余额按钮与移动端下拉余额。 */
    replaceSelector('header .group.relative, header .dropdown');
    /* UserDashboardStats：余额卡和今日消费卡的叶子金额节点。 */
    if (location.pathname === "/dashboard") {
      var cards = document.querySelectorAll('#app .card');
      for (var cardIndex = 0; cardIndex < cards.length; cardIndex++) {
        var card = cards[cardIndex];
        var cardText = card.textContent || "";
        var primary = /余额|balance/i.test(cardText) || /今日\s*(消费|费用)|today\s*(cost|spend)/i.test(cardText);
        if (!primary) continue;
        var value = card.querySelector('p.text-xl.font-bold, p[class~="text-xl"][class~="font-bold"]');
        if (value) {
          value.setAttribute("data-ot-primary", "true");
          /* 只按主金额判断长度：余额看 <p> 本身，今日消费只看第一个 span（不含“/ 标准价”副金额）。 */
          var mainAmount = value.firstElementChild && value.firstElementChild.tagName === "SPAN" ? value.firstElementChild : value;
          var amountLength = (mainAmount.textContent || "").replace(/\s+/g, "").length;
          if (amountLength > 9) value.setAttribute("data-ot-long", "true");
          else value.removeAttribute("data-ot-long");
        }
      }
      replaceSelector('#app .card');
    }
    /* 充值页：AmountInput 前缀以及充值摘要/套餐限额。 */
    if (location.pathname.indexOf("/purchase") === 0) replaceSelector('#app .card');
    /* 订单页：OrderTable 与退款确认卡。 */
    if (/\/orders(?:\/|$)/.test(location.pathname)) replaceSelector('#app .table-container, #app .table-wrapper, #app .card');
    /* 用量页：UsageStatsCards 和用量表。 */
    if (/\/usage(?:\/|$)/.test(location.pathname)) replaceSelector('#app .card');
    if (location.pathname.indexOf("/profile") === 0) replaceSelector('#app .card');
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
  // nginx 注入发生在 body/#app 之前，documentElement 始终存在。
  /* characterData：Vue 更新金额时只改文字节点，需要重新判断符号和长金额标记；处理是幂等的，不会循环。 */
  new MutationObserver(scheduleMoney).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
})();
