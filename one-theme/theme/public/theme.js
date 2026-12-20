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

  /* v17 动效。都只写 CSS 变量和 data 属性，不改组件结构；减少动效时不开镜片动画。 */
  var mq = function (q) { return window.matchMedia ? window.matchMedia(q) : { matches: false }; };
  var finePointer = mq("(hover: hover) and (pointer: fine)");
  var calm = mq("(prefers-reduced-motion: reduce)");
  if (calm.addEventListener) calm.addEventListener("change", function () { scheduleLens(); });

  /* 1. 鼠标高光：rAF 节流，只更新鼠标下面那一个元素；触屏、含表格的大卡片不启用。 */
  var GLOW = ".btn-primary, .btn-secondary, button[class*='bg-primary-500'], button[class*='bg-primary-600'], a[class*='bg-primary-500'], a[class*='bg-primary-600'], a[class*='from-primary'], .card, .card-glass, .stat-card, .group.rounded-2xl.border, .terminal-window, [data-ot-lens]:not(.sidebar-nav)";
  var glowEl = null, glowTarget = null, glowCandidate = null, glowRect = null, gx = 0, gy = 0, glowQueued = false, glowSkip = new WeakMap(), glowRectCache = new WeakMap();
  var glowLayer = document.createElement("div");
  glowLayer.setAttribute("aria-hidden", "true");
  glowLayer.style.cssText = "position:fixed;left:0;top:0;width:260px;height:260px;pointer-events:none;z-index:2147483000;border-radius:50%;opacity:0;will-change:transform;mix-blend-mode:soft-light;background:radial-gradient(circle,rgba(150,105,255,.20),transparent 68%)";
  function setGlow(el) {
    if (el === glowEl) return;
    if (glowEl) glowEl.removeAttribute("data-ot-glow");
    glowEl = el;
    glowRect = null;
    if (el) { el.setAttribute("data-ot-glow", ""); if (!glowLayer.parentNode) (document.body || document.documentElement).appendChild(glowLayer); glowLayer.style.opacity = "1"; }
    else glowLayer.style.opacity = "0";
  }
  function applyGlow() {
    glowQueued = false;
    /* closest 在事件阶段完成，rAF 阶段只更新当前元素的 CSS 变量。 */
    var el = glowCandidate;
    if (el) {
      /* 含表格的大卡片、含固定层的元素不发光。只缓存需要跳过的元素，异步填充表格时不会留下错误的 0。 */
      var skip = glowSkip.get(el);
      if (skip === undefined) {
        if (el.querySelector("table")) { skip = 1; glowSkip.set(el, skip); }
        else if (el.querySelector(".fixed.inset-0")) { skip = 2; glowSkip.set(el, skip); }
        else skip = 0;
      }
      if (skip || el.disabled) el = null;
    }
    setGlow(el);
    if (!el) return;
    glowLayer.style.transform = "translate3d(" + Math.round(gx - 130) + "px," + Math.round(gy - 130) + "px,0)";
  }
  document.addEventListener("pointermove", function (e) {
    if (e.pointerType !== "mouse" || !finePointer.matches) return;
    if (e.target && e.target.closest && e.target.closest("table, .table-wrapper")) {
      glowCandidate = null;
      if (glowEl) setGlow(null);
      return;
    }
    gx = e.clientX; gy = e.clientY; glowTarget = e.target; glowCandidate = e.target && e.target.closest ? e.target.closest(GLOW) : null;
    if (!glowQueued) { glowQueued = true; requestAnimationFrame(applyGlow); }
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", function () { glowTarget = null; glowCandidate = null; setGlow(null); });

  /* 2. 滑动镜片：标签页、购买页切换、侧边栏选中项。 */
  var LENS = [
    [".sidebar-nav", ".sidebar-link-active"],
    [".tabs", ".tab-active"],
    ["[class~='rounded-xl'][class~='bg-gray-100'][class~='p-1']", ":scope > [class~='bg-white']"]
  ];
  function placeLens(box, act) {
    var b = box.getBoundingClientRect(), a = act.getBoundingClientRect();
    box.style.setProperty("--lx", Math.round(a.left - b.left - box.clientLeft + box.scrollLeft) + "px");
    box.style.setProperty("--ly", Math.round(a.top - b.top - box.clientTop + box.scrollTop) + "px");
    box.style.setProperty("--lw", Math.round(a.width) + "px");
    box.style.setProperty("--lh", Math.round(a.height) + "px");
    if (!box.hasAttribute("data-ot-lens")) {
      box.setAttribute("data-ot-lens", "");
      if (!calm.matches) requestAnimationFrame(function () { requestAnimationFrame(function () { box.setAttribute("data-ot-lens-ready", ""); }); });
    }
  }
  function updateLenses() {
    lensQueued = false;
    for (var i = 0; i < LENS.length; i++) {
      var boxes = document.querySelectorAll(LENS[i][0]);
      for (var j = 0; j < boxes.length; j++) {
        var box = boxes[j], act = box.querySelector(LENS[i][1]);
        if (act && act.offsetWidth && !box.querySelector(".fixed.inset-0")) placeLens(box, act);
        else if (box.hasAttribute("data-ot-lens")) { box.removeAttribute("data-ot-lens"); box.removeAttribute("data-ot-lens-ready"); }
      }
    }
  }
  var lensQueued = false;
  function scheduleLens() { if (!lensQueued) { lensQueued = true; requestAnimationFrame(updateLenses); } }

  /* 5. 首页 / 登录页：给 html 标记，CSS 用它加强光斑和主卡片。 */
  function markPage() {
    var page = document.querySelector("h1[class*='lg:text-6xl']") ? "home" : document.querySelector(".card-glass.p-8") ? "auth" : "";
    if (page) { if (root.getAttribute("data-ot-page") !== page) root.setAttribute("data-ot-page", page); }
    else if (root.hasAttribute("data-ot-page")) root.removeAttribute("data-ot-page");
  }
  var uiQueued = false;
  function scheduleUi() {
    if (uiQueued) return;
    uiQueued = true;
    requestAnimationFrame(function () { uiQueued = false; markPage(); updateLenses(); });
    /* 侧边栏收起/展开有 300ms 宽度动画，结束后再量一次 */
    setTimeout(scheduleLens, 360);
  }
  /* 只对相关节点反应：class 变化只看选中项本身，新增节点只看里面有没有镜片容器或页面标志。
     提示框、表格行这类无关变动直接跳过，不做任何布局读取。 */
  var UI_ITEM = ".sidebar-link, .tab, [class~='bg-gray-100'] > button, aside, .sidebar-nav";
  var UI_BOX = ".sidebar-nav, .tabs, [class~='rounded-xl'][class~='bg-gray-100'][class~='p-1'], h1, .card-glass";
  function relevant(n) { return n.nodeType === 1 && (n.matches(UI_BOX) || !!n.querySelector(UI_BOX)); }
  new MutationObserver(function (records) {
    for (var i = 0; i < records.length; i++) {
      var r = records[i];
      if (r.type === "childList") {
        if (r.target.nodeType === 1) glowRectCache.delete(r.target);
        var owner = r.target.nodeType === 1 && r.target.closest ? r.target.closest(GLOW) : null;
        if (owner) glowSkip.delete(owner);
        if (glowEl && (r.target === glowEl || glowEl.contains(r.target))) glowSkip.delete(glowEl);
      }
      if (r.type === "attributes") { if (r.target.nodeType === 1) glowRectCache.delete(r.target); if (r.target.nodeType === 1 && r.target.matches(UI_ITEM)) scheduleUi(); continue; }
      for (var j = 0; j < r.addedNodes.length; j++) if (relevant(r.addedNodes[j])) { scheduleUi(); return; }
      for (var k = 0; k < r.removedNodes.length; k++) if (relevant(r.removedNodes[k])) { scheduleUi(); return; }
    }
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });

  /* 3. 滚动时暂停极光：页面静止时背后的玻璃才不用每帧重算模糊。用 data 属性，不触发上面的 class 监听。 */
  var scrollTimer = 0;
  document.addEventListener("scroll", function () {
    glowRect = null;
    if (!scrollTimer) root.setAttribute("data-ot-scrolling", "");
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(function () { scrollTimer = 0; root.removeAttribute("data-ot-scrolling"); }, 400);
  }, { passive: true, capture: true });
  window.addEventListener("resize", scheduleLens, { passive: true });
  window.addEventListener("resize", function () { glowRectCache = new WeakMap(); glowRect = null; }, { passive: true });
  document.addEventListener("scroll", function () { if (glowEl) { glowRectCache.delete(glowEl); glowRect = glowEl.getBoundingClientRect(); glowRectCache.set(glowEl, glowRect); } }, { passive: true, capture: true });
  scheduleUi();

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
