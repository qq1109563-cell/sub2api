// 网络名显示为 BSC (BEP20)
(function () {
  function fix() {
    document.querySelectorAll('.network-tag, #payNetworkQ, #payNetwork').forEach(function (el) {
      if (/^\s*(区块网络 · |Network · )?Bsc\s*$/i.test(el.textContent)) el.textContent = el.textContent.replace(/Bsc\s*$/i, 'BSC (BEP20)');
    });
  }
  new MutationObserver(fix).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  document.addEventListener('DOMContentLoaded', fix);
})();
