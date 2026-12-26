/* one-theme「条条大路通模型」：深浅色、背景、账号头像、图表配色、充值页货币符号。沿用 ot_theme_v=5，不重置用户已选的深浅色。 */
(function () {
  var root = document.documentElement;
  /* 版本号由 app/stamp.py 写入 */
  var V = "45238a398e";
  window.__otV = V;
  function currencySymbol(value) {
    var symbols = { USD: "$", CNY: "¥", EUR: "€", GBP: "£", KRW: "₩", INR: "₹", RUB: "₽", VND: "₫", TRY: "₺", UAH: "₴", ILS: "₪" };
    var raw = String(value || "").trim(), code = raw.toUpperCase();
    return symbols[code] || (Object.values(symbols).includes(raw) ? raw : null);
  }
  try {
    root.classList.toggle('ot-still', localStorage.getItem('ot_motion') === 'off');
    var configuredCurrency = root.getAttribute("data-ot-currency") || localStorage.getItem("ot_currency");
    if (configuredCurrency) window.__otCurrency = currencySymbol(configuredCurrency);
    if (localStorage.getItem("ot_theme_v") !== "5") {
      localStorage.removeItem("ot_variant");
      localStorage.removeItem("ot_pal");
      localStorage.setItem("theme", "light");
      localStorage.setItem("ot_theme_v", "5");
    }
    root.classList.toggle("dark", localStorage.getItem("theme") === "dark");
  } catch (e) {}
  root.classList.add("one-theme");

  var head = document.head || document.getElementsByTagName("head")[0];
  function meta(name, content) {
    var m = document.querySelector('meta[name="' + name + '"]');
    if (!m) { m = document.createElement("meta"); m.setAttribute("name", name); head.appendChild(m); }
    if (m.getAttribute("content") !== content) m.setAttribute("content", content);
  }
  function syncBar() { meta("theme-color", root.classList.contains("dark") ? "#15122A" : "#EAF4FD"); }
  meta("apple-mobile-web-app-capable", "yes");
  meta("apple-mobile-web-app-status-bar-style", "default");
  syncBar();
  new MutationObserver(syncBar).observe(root, { attributes: true, attributeFilter: ["class"] });

  /* 图表画在 canvas 上，CSS 管不到：只把 sub2api 写死的那几种颜色换成主题色，其他颜色原样放行 */
  var LINE = {
    "3b82f6": "ee4480", "10b981": "3fa796", "f59e0b": "f2ae45", "ef4444": "d9485f", "8b5cf6": "a48be0", "ec4899": "ff9dbd",
    "14b8a6": "58b4d2", "f97316": "ee8a58", "6366f1": "7f8be8", "84cc16": "9dbb5c", "06b6d4": "4f9fd6", "a855f7": "c79ae8", "94a3b8": "cbb6c0"
  };
  /* 深色底上换成亮一档的 */
  var LINE_DARK = { "3b82f6": "ff7aa8", "10b981": "62c9b7", "ef4444": "ff8b98", "94a3b8": "8f7a88" };
  var GRID = { "e5e7eb": "f1e1e8", "374151": "4a3658" };
  function hex2(n) { return (n < 16 ? "0" : "") + (+n).toString(16); }
  function recolor(v, stroke) {
    if (typeof v !== "string") return v;
    var h, a = "", m = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(v);
    if (m) { h = m[1].toLowerCase(); a = m[2] || ""; }
    else {
      m = /^rgba?\(\s*(\d+)[, ]+(\d+)[, ]+(\d+)(?:\s*[,/]\s*([\d.]+))?\s*\)$/.exec(v);
      if (!m) return v;
      h = hex2(m[1]) + hex2(m[2]) + hex2(m[3]);
      if (m[4] !== undefined) a = hex2(Math.round(Math.min(1, +m[4]) * 255));
    }
    var to = (root.classList.contains("dark") && LINE_DARK[h]) || LINE[h] || (stroke && GRID[h]);
    return to ? "#" + to + a : v;
  }
  try {
    var proto = CanvasRenderingContext2D.prototype;
    ["fillStyle", "strokeStyle"].forEach(function (k) {
      var d = Object.getOwnPropertyDescriptor(proto, k);
      Object.defineProperty(proto, k, {
        configurable: true, enumerable: d.enumerable, get: d.get,
        set: function (v) { d.set.call(this, recolor(v, k === "strokeStyle")); }
      });
    });
    var f = Object.getOwnPropertyDescriptor(proto, "font");
    Object.defineProperty(proto, "font", {
      configurable: true, enumerable: f.enumerable, get: f.get,
      set: function (v) { f.set.call(this, typeof v === "string" ? v.replace(/'Helvetica Neue', ?'Helvetica', ?'Arial', ?sans-serif/, '"Outfit", "PingFang SC", "Microsoft YaHei", sans-serif') : v); }
    });
    /* 坐标轴的长日期（2026-12-21 04:00）会斜着占掉半张图：电脑上去掉年份，手机上只留时刻。悬停提示的标题是粗体，保留完整日期 */
    var narrow = window.matchMedia("(max-width: 767px)");
    ["fillText", "strokeText", "measureText"].forEach(function (k) {
      var raw = proto[k];
      proto[k] = function (v) {
        if (typeof v === "string" && v.length < 17 && !/bold|[67]00/.test(this.font)) {
          var m = /^\d{4}-(\d{2}-\d{2})(?: (\d{2}:\d{2}))?$/.exec(v);
          if (m) arguments[0] = !m[2] ? m[1] : narrow.matches ? m[2] : m[1] + " " + m[2];
        }
        return raw.apply(this, arguments);
      };
    });
  } catch (e) {}

  /* 整站背景。放成真的图片，玻璃组件才能折射到它 */
  function background() {
    if (!document.body) return;
    var src = "/_theme/img/" + (root.classList.contains("dark") ? "bg_night" : "bg_sky") + ".webp?v=" + V, b = document.getElementById("ot-bg");
    if (!b) { b = document.createElement("img"); b.id = "ot-bg"; b.alt = ""; b.setAttribute("aria-hidden", "true"); document.body.insertBefore(b, document.body.firstChild); }
    if (b.getAttribute("src") !== src) b.setAttribute("src", src);
  }
  new MutationObserver(background).observe(root, { childList: true, attributes: true, attributeFilter: ["class"] });
  document.addEventListener("DOMContentLoaded", background);

  /* 首页和仪表盘的新画面在 rome.js 里，用到才加载。加载失败或 3 秒没画好，就显示官方页面 */
  function path() { return location.pathname.replace(/\/$/, ""); }
  function preload(href, as) {
    var p = document.createElement("link"); p.rel = "preload"; p.as = as; p.href = href; head.appendChild(p);
  }
  function rome() {
    if (rome.done || !/^(\/home|\/admin\/dashboard)?$/.test(path())) return;
    rome.done = true;
    if (path() !== "/admin/dashboard") { root.classList.add("ot-wait"); setTimeout(function () { root.classList.remove("ot-wait"); }, 3000); }
    var l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/_theme/rome.css?v=" + V;
    /* 和样式同时下载，不用一个等一个 */
    preload("/_theme/rome.js?v=" + V, "script");
    if (path() !== "/admin/dashboard") preload("/_theme/img/" + (matchMedia("(max-width: 767px)").matches ? "trio_m" : "trio") + ".webp?v=" + V, "image");
    /* 样式到位才执行脚本，避免没样式的画面闪一下 */
    l.onload = function () { var s = document.createElement("script"); s.src = "/_theme/rome.js?v=" + V; s.onerror = function () { root.classList.remove("ot-wait"); }; head.appendChild(s); };
    l.onerror = function () { root.classList.remove("ot-wait"); };
    head.appendChild(l);
  }

  /* 账号列表：按平台和状态标出头像。只加标记，不碰任何按钮和开关 */
  var WHO = [["claude", /anthropic|claude/i], ["gpt", /openai|chatgpt|codex/i], ["ds", /deepseek/i], ["qwen", /qwen|千问|dashscope/i], ["kimi", /kimi|moonshot/i], ["minimax", /minimax/i], ["gemini", /gemini|antigravity/i], ["grok", /grok|xai/i], ["glm", /zhipu|智谱|glm|z\.ai/i], ["doubao", /doubao|豆包|volc/i]];
  function set(el, k, v) { if (v ? el.getAttribute(k) !== v : el.hasAttribute(k)) v ? el.setAttribute(k, v) : el.removeAttribute(k); }
  function label(zh, en) {
    var locale = navigator.language;
    try { locale = localStorage.getItem('sub2api_locale') || locale; } catch (e) {}
    return locale.indexOf('zh') === 0 ? zh : en;
  }
  var filterKey = 'account-filter-values', linkKey = 'ot_account_link';
  function restoreFilter() {
    try {
      var link = JSON.parse(sessionStorage.getItem(linkKey));
      if (!link) return;
      if (localStorage.getItem(filterKey) === link.value) {
        if (link.prior === null) localStorage.removeItem(filterKey);
        else localStorage.setItem(filterKey, link.prior);
      }
      sessionStorage.removeItem(linkKey);
    } catch (e) {}
  }
  function watchLink() {
    try {
      if (sessionStorage.getItem(linkKey)) setTimeout(restoreFilter, 15000);
    } catch (e) {}
  }
  window.addEventListener('ot-accounts', watchLink);
  watchLink();
  var compact = false;
  try { compact = localStorage.getItem('ot_compact') === '1'; } catch (e) {}
  function accountTools() {
    var tools = appRoot.querySelector('.table-page-layout .layout-section-fixed .flex-wrap-reverse > .flex.flex-wrap');
    if (!tools) return;
    restoreFilter();
    var layout = tools.closest('.table-page-layout');
    var toggle = tools.querySelector('.ot-density');
    if (!toggle) {
      toggle = document.createElement('button');
      toggle.className = 'btn btn-secondary ot-density';
      toggle.type = 'button';
      toggle.addEventListener('click', function () {
        compact = !compact;
        try { localStorage.setItem('ot_compact', compact ? '1' : '0'); } catch (e) {}
        accountTools();
      });
      tools.insertBefore(toggle, tools.firstChild);
    }
    var text = label('紧凑模式', 'Compact');
    if (toggle.textContent !== text) toggle.textContent = text;
    set(toggle, 'aria-pressed', String(compact));
    layout.classList.toggle('ot-compact', compact);
  }

  // Use the official tooltip and message for both pointer and keyboard users.
  function accessibleError(group) {
    if (!group || group.hasAttribute('data-ot-reason')) return;
    group.dataset.otReason = '';
    group.tabIndex = 0;
    group.setAttribute('role', 'button');
    group.setAttribute('aria-label', label('查看异常原因', 'Show error details'));
    group.setAttribute('aria-expanded', 'false');
    function expand(on) { group.setAttribute('aria-expanded', String(on)); }
    group.addEventListener('click', function (event) {
      event.stopPropagation();
      group.focus({ preventScroll: true });
      expand(group.getAttribute('aria-expanded') !== 'true');
    });
    group.addEventListener('blur', function () { expand(false); });
    group.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') expand(false);
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); group.click(); }
    });
  }
  function mood(row, cards) {
    var status = cards ? row.querySelector('[data-field="status"]') : row;
    if (!status) return '';
    var flag = status.querySelector('.flex.items-center.gap-2 > .badge.text-xs, .flex.items-center.gap-2 > .flex.flex-col.items-center > .badge.text-xs');
    if (!flag) return '';
    if (flag.classList.contains('badge-danger')) {
      accessibleError(status.querySelector('[class~="group/error"]'));
      return 'down';
    }
    if (flag.classList.contains('badge-warning') && flag.tagName === 'SPAN' && flag.nextElementSibling) return 'nap';
    if (!flag.classList.contains('badge-success')) return '';
    var count = row.querySelector('.flex.flex-col[class~="gap-0.5"] > span.inline-flex:first-child > span.font-mono');
    return count && Number(count.textContent) > 0 ? 'busy' : 'ready';
  }
  function faces() {
    if (path() !== "/admin/accounts") return;
    accountTools();
    var rows = appRoot.querySelectorAll("tr[data-row-id], .space-y-3:has(> [data-field='name'])");
    for (var i = 0; i < rows.length; i++) {
      var row = rows[i], cards = row.tagName !== "TR", cells = cards ? row.querySelectorAll(":scope > [data-field]") : row.cells, name = null, who = "", k, c;
      for (c = 0; c < cells.length && !name; c++) if (cards ? cells[c].dataset.field === "name" : !cells[c].querySelector("input[type=checkbox]")) name = cells[c];
      if (!name) continue;
      /* 先认平台那一格，认不出再看账号名 */
      var badge = null;
      for (c = 0; c < cells.length && !badge; c++) if (cells[c] !== name && (cards ? cells[c].dataset.field === "platform_type" : cells[c].querySelector("span.inline-flex > svg"))) badge = cells[c];
      [badge, name].forEach(function (el) { for (k = 0; el && !who && k < WHO.length; k++) if (WHO[k][1].test(el.textContent)) who = WHO[k][0]; });
      var face = name.querySelector(".flex.flex-col");
      if (face && who) { if (!face.classList.contains("ot-face")) face.classList.add("ot-face"); }
      set(row, "data-ot-who", face && who);
      set(row, 'data-ot-mood', mood(row, cards));
    }
  }
  var queued = false;
  function tick() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(function () { queued = false; try { rome(); faces(); fixAmountPrefix(); } catch (e) {} });
  }
  try { rome(); } catch (e) {}
  // nginx 在 head 中加载此脚本，此时 #app 可能还没有解析出来。
  var appRoot;
  function observeApp() {
    appRoot = document.getElementById("app") || document.body;
    new MutationObserver(tick).observe(appRoot, { childList: true, subtree: true, characterData: true });
    tick();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", observeApp, { once: true });
  else observeApp();

  function markUSD(el) {
    if (!el || /\bUSD\b/i.test(el.textContent)) return;
    var unit = document.createElement('small');
    unit.className = 'ot-usd';
    unit.textContent = ' USD';
    el.appendChild(unit);
  }
  function wallet(el) {
    if (!el) return;
    var zero = /[$:：]\s*(?:0(?:[.,]0+)?|-\d+(?:[.,]\d+)?)(?:\s*USD)?\s*$/.test(el.textContent);
    var icon = el.querySelector('.ot-empty-wallet');
    if (!zero && icon) icon.remove();
    if (zero && !icon) {
      icon = document.createElement('span');
      icon.className = 'ot-empty-wallet';
      icon.setAttribute('role', 'img');
      icon.title = label('余额不足', 'Balance depleted');
      icon.setAttribute('aria-label', icon.title);
      el.appendChild(icon);
    }
  }
  // Use the payment button's currency. Never calculate a rate, discount or fee here.
  function fixAmountPrefix() {
    wallet(appRoot.querySelector('header.glass .group.relative.bg-primary-50 > span.text-primary-700'));
    if (path() !== '/purchase') return;
    var method = appRoot.querySelector('[data-testid="payment-method-grid"]');
    var form = method && method.closest('.card')?.parentElement;
    var confirm = form && form.querySelector(':scope > button.btn.w-full');
    var match = confirm && confirm.textContent.match(/((?:[A-Z]{1,3})?\p{Sc}|[A-Z]{3}|RM)\s*[\d.,\s]+$|[\d.,]\s*((?:[A-Z]{1,3})?\p{Sc}|[A-Z]{3}|RM)\s*$/u);
    var symbol = match ? match[1] || match[2] : !method && window.__otCurrency;
    if (form) {
      var quick = form.querySelector('button[data-testid^="quick-amount-"]');
      var heading = quick && quick.closest('.card')?.querySelector('label');
      if (heading && symbol) {
        var hint = heading.querySelector('.ot-unit');
        if (!hint) { hint = document.createElement('small'); hint.className = 'ot-unit'; heading.appendChild(hint); }
        var text = label('支付 ', 'Pay ') + symbol + label(' · 到账 USD', ' · Credit USD');
        if (hint.textContent !== text) hint.textContent = text;
      }
      var balance = form.querySelector('.card.p-5 > p.text-green-600');
      markUSD(balance);
      wallet(balance);
      form.querySelectorAll('[data-testid="recharge-bonus-row"] > span:first-child, [data-testid="recharge-credited-row"] > span:first-child').forEach(markUSD);
    }
    if (!symbol) return;
    var inputs = (form || appRoot).querySelectorAll('input.input[inputmode="decimal"]');
    for (var i = 0; i < inputs.length; i++) {
      var prev = inputs[i].previousElementSibling;
      if (!prev || prev.tagName !== 'SPAN') continue;
      var current = prev.textContent.trim();
      if (current === symbol || (currencySymbol(current) !== current && prev.dataset.otPrefix !== current)) continue;
      set(prev, 'data-ot-prefix', symbol);
      set(inputs[i], 'data-ot-wide-unit', symbol.length > 1 ? 'true' : '');
      prev.textContent = symbol;
    }
  }
})();
