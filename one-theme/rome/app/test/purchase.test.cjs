const { test } = require('node:test')
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const { join } = require('node:path')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')

test('purchase currency updates settle and leave the entered amount unchanged', async (t) => {
  const theme = readFileSync(join(__dirname, '../../theme/public/theme.js'), 'utf8')
  const browser = await chromium.launch()
  t.after(() => browser.close())
  const page = await browser.newPage()
  await page.route('**/*', route => route.fulfill({
    contentType: 'text/html',
    body: '<html><head></head><body><div id="app"></div></body></html>',
  }))

  for (const [path, currency, before, after, writes] of [
    ['/purchase', 'CNY', '$', '¥', 1],
    ['/purchase', 'USD', '$', '$', 0],
    ['/purchase', '', '¥', '¥', 0],
    ['/purchase', 'invalid', '€', '€', 0],
    ['/purchase-history', 'CNY', '$', '$', 0],
  ]) {
    await page.goto('https://rome.test' + path)
    await page.evaluate(code => { document.documentElement.dataset.otCurrency = code }, currency)
    await page.addScriptTag({ content: theme })
    const result = await page.evaluate(async (symbol) => {
      const app = document.querySelector('#app')
      const field = document.createElement('div')
      field.innerHTML = '<span></span><input type="text" class="input" inputmode="decimal" value="125.00">'
      const prefix = field.firstElementChild
      prefix.textContent = symbol
      let changes = 0
      const guard = new MutationObserver(records => {
        changes += records.length
        // Break a mutation loop before it can block the browser event loop.
        if (changes > 5) field.remove()
      })
      guard.observe(prefix, { childList: true, characterData: true, subtree: true })
      app.append(field)
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      guard.disconnect()
      return { changes, prefix: prefix.textContent, amount: field.lastElementChild.value }
    }, before)
    assert.deepEqual(result, { changes: writes, prefix: after, amount: '125.00' }, path + ' ' + currency)
  }
})
