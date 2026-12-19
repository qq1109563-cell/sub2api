const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const fs = require('fs')
const OUT = process.env.MEASURE_OUT || process.env.OUT || require('path').join(require('os').tmpdir(), 'one-theme-shots')
const EXE = process.env.CHROME_EXE
const widths = [1024, 1280, 1366, 1440, 1536, 1920]
const modes = ['light', 'dark']
const cases = [
  { name: 'default', balance: '¥1,288.50', cost: '¥10.0200' },
  { name: 'long', balance: '¥123,456.78', cost: '¥12,345.6789' },
]
const user = { id: 1, username: 'demo', email: 'demo@example.test', role: 'admin', balance: 1288.5, status: 'active' }
;(async () => {
  const browser = await chromium.launch(EXE ? { executablePath: EXE } : {})
  const rows = []
  for (const mode of modes) for (const width of widths) for (const amount of cases) {
    const ctx = await browser.newContext({ viewport: { width, height: 900 }, locale: 'zh-CN' })
    await ctx.addInitScript(([mode, user, amount]) => {
      localStorage.setItem('theme', mode); localStorage.setItem('locale', 'zh')
      localStorage.setItem('auth_token', 'measure'); localStorage.setItem('auth_user', JSON.stringify(user))
      localStorage.setItem('__one_measure_amount', JSON.stringify(amount))
    }, [mode, user, amount])
    const page = await ctx.newPage()
    await page.goto(`http://127.0.0.1:${process.env.MEASURE_PORT || 4794}/dashboard`, { waitUntil: 'networkidle' })
    await page.waitForTimeout(500)
    const result = await page.evaluate((amount) => {
      const primary = [...document.querySelectorAll('[data-ot-primary]')]
      if (amount.name === 'long') {
        if (primary[0]) { primary[0].textContent = amount.balance; primary[0].setAttribute('data-ot-long', 'true') }
        if (primary[1]) {
          const first = primary[1].querySelector('span:first-child')
          if (first) { first.textContent = amount.cost; primary[1].setAttribute('data-ot-long', 'true') }
        }
      }
      const ranges = primary.map(el => {
        const target = el.querySelector('span:first-child') || el
        const range = document.createRange(); range.selectNodeContents(target)
        const rects = [...range.getClientRects()]; const last = rects[rects.length - 1]
        const card = el.closest('.card'); const cr = card.getBoundingClientRect(); const cs = getComputedStyle(card)
        return { text: el.textContent.trim(), lines: rects.length, fontSize: getComputedStyle(el).fontSize, right: last?.right ?? null, innerRight: cr.right - parseFloat(cs.paddingRight || 0), truncated: getComputedStyle(el).textOverflow === 'ellipsis' || el.scrollWidth > el.clientWidth, long: el.hasAttribute('data-ot-long') }
      })
      return { rows: ranges, horizontal: document.documentElement.scrollWidth > window.innerWidth }
    }, amount)
    rows.push({ mode, width, amount: amount.name, ...result })
    await ctx.close()
  }
  fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(require('path').join(OUT, 'measure.json'), JSON.stringify(rows, null, 2))
  await browser.close()
})()
