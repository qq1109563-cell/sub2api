// Measures the dashboard primary amounts (balance, today cost) with real page data from review-server.mjs.
// Main amount and secondary amount are measured separately with Range.getClientRects.
//
// Servers (start them first; BAL/TODAY/TODAYSTD set the amounts):
//   default amounts: node review-server.mjs <dist> <theme> 4790 themed   and   ... 4791 plain
//   long amounts:    BAL=123456.78 TODAY=12345.6789 TODAYSTD=23456.789  ... 4792 themed  and  ... 4793 plain
// Env:
//   PLAYWRIGHT_CORE, CHROME_EXE   runtime (same as review-shoot.cjs)
//   MEASURE_OUT                   output dir (default: %TEMP%/one-theme-measure)
//   MEASURE_PLAIN=1               also measure the unthemed control (ports 4791 / 4793, light only)
//   MEASURE_TARGETS               JSON override: [["themed","default",4790],["plain","long",4793],...]
//   MEASURE_WIDTHS                JSON, default [360,390,1024,1280,1366,1440,1536,1920]
//   MEASURE_DARK_WIDTHS           JSON, themed widths also measured in dark mode, default [1280,1536]
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const fs = require('fs')
const path = require('path')
const OUT = process.env.MEASURE_OUT || path.join(require('os').tmpdir(), 'one-theme-measure')
const EXE = process.env.CHROME_EXE
const widths = process.env.MEASURE_WIDTHS ? JSON.parse(process.env.MEASURE_WIDTHS) : [360, 390, 1024, 1280, 1366, 1440, 1536, 1920]
const darkWidths = process.env.MEASURE_DARK_WIDTHS ? JSON.parse(process.env.MEASURE_DARK_WIDTHS) : [1280, 1536]
let targets = [['themed', 'default', 4790], ['themed', 'long', 4792]]
if (process.env.MEASURE_PLAIN === '1') targets = targets.concat([['plain', 'default', 4791], ['plain', 'long', 4793]])
if (process.env.MEASURE_TARGETS) targets = JSON.parse(process.env.MEASURE_TARGETS)
const user = { id: 1, username: 'demo', email: 'demo@example.test', role: 'admin', balance: 0, concurrency: 5, status: 'active', allowed_groups: null }
const fixtures = {
  default: { balance: 1288.5, actual: 10.02, standard: 12.34 },
  long: { balance: 123456.78, actual: 12345.6789, standard: 23456.789 },
}

async function checkFixture(port, amount) {
  const base = `http://127.0.0.1:${port}/api/v1`
  const [profile, stats] = await Promise.all(['/auth/me', '/usage/dashboard/stats'].map(async (route) => {
    const response = await fetch(base + route)
    if (!response.ok) throw Error(`${port}${route}: HTTP ${response.status}`)
    return (await response.json()).data
  }))
  const actual = { balance: profile.balance, actual: stats.today_actual_cost, standard: stats.today_cost }
  const expected = fixtures[amount]
  if (!expected || Object.keys(expected).some(key => expected[key] !== actual[key])) {
    throw Error(`Fixture ${amount} on port ${port} returned ${JSON.stringify(actual)}, expected ${JSON.stringify(expected)}`)
  }
  return { amount, port, ...actual }
}

function measurePage() {
  const rangeOf = (node) => { const r = document.createRange(); r.selectNodeContents(node); return r }
  const linesOf = (node) => new Set([...rangeOf(node).getClientRects()].filter(x => x.width > 0).map(x => Math.round(x.top))).size
  const clipped = (el) => { const c = getComputedStyle(el); return (c.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1) || (c.textOverflow === 'ellipsis' && el.scrollWidth > el.clientWidth + 1) }
  const cards = [...document.querySelectorAll('#app .card')]
  const find = (label) => cards.find(card => [...card.querySelectorAll('p')].some(p => p.textContent.trim() === label) && card.querySelector('p.text-xl'))
  const metric = (label) => {
    const card = find(label)
    if (!card) return null
    const p = card.querySelector('p.text-xl')
    const main = p.firstElementChild && p.firstElementChild.tagName === 'SPAN' ? p.firstElementChild : p
    const secondary = main !== p ? p.children[1] || null : null
    const cs = getComputedStyle(card); const cr = card.getBoundingClientRect()
    const inner = cr.right - parseFloat(cs.paddingRight) - parseFloat(cs.borderRightWidth)
    const mr = rangeOf(main).getBoundingClientRect()
    const out = {
      text: main.textContent.trim(),
      chars: main.textContent.replace(/\s+/g, '').length,
      lines: linesOf(main),
      fontSize: getComputedStyle(main).fontSize,
      right: Math.round(mr.right),
      innerRight: Math.round(inner),
      borderRight: Math.round(cr.right),
      overPadding: mr.right > inner + 0.5,
      overBorder: mr.right > cr.right + 0.5,
      truncated: clipped(p) || (main !== p && clipped(main)),
      primary: p.hasAttribute('data-ot-primary'),
      long: p.hasAttribute('data-ot-long'),
    }
    if (secondary) {
      const sr = rangeOf(secondary).getBoundingClientRect()
      out.secondary = { text: secondary.textContent.trim(), lines: linesOf(secondary), fontSize: getComputedStyle(secondary).fontSize, right: Math.round(sr.right), overPadding: sr.right > inner + 0.5, overBorder: sr.right > cr.right + 0.5 }
    }
    return out
  }
  const balance = metric('余额'); const today = metric('今日消费')
  const grid = find('余额') && find('余额').closest('.grid')
  const heights = grid ? [...grid.children].map(x => Math.round(x.getBoundingClientRect().height)) : []
  const horizontal = document.documentElement.scrollWidth > window.innerWidth
  let culprits = []
  if (horizontal) {
    culprits = [...document.querySelectorAll('#app *')]
      .filter(e => e.getBoundingClientRect().right > window.innerWidth + 0.5 && !e.querySelector('*'))
      .slice(0, 5).map(e => e.tagName + '.' + String(e.className).slice(0, 60) + ' «' + e.textContent.trim().slice(0, 24) + '» right=' + Math.round(e.getBoundingClientRect().right))
  }
  return { balance, today, heights, horizontal, scrollWidth: document.documentElement.scrollWidth, culprits }
}

;(async () => {
  fs.mkdirSync(OUT, { recursive: true })
  const sources = await Promise.all(targets.map(([, amount, port]) => checkFixture(port, amount)))
  fs.writeFileSync(path.join(OUT, 'fixtures.json'), JSON.stringify(sources, null, 2))
  const browser = await chromium.launch(EXE ? { executablePath: EXE } : {})
  const rows = []
  for (const [variant, amount, port] of targets) {
    const modes = variant === 'themed' ? ['light', 'dark'] : ['light']
    for (const mode of modes) for (const width of widths) {
      if (mode === 'dark' && !darkWidths.includes(width)) continue
      const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, locale: 'zh-CN' })
      await ctx.addInitScript(([mode, user]) => {
        localStorage.setItem('theme', mode); localStorage.setItem('admin_guide_1_admin_v4_interactive', 'true')
        localStorage.setItem('auth_token', 'local-mock'); localStorage.setItem('auth_user', JSON.stringify(user))
      }, [mode, user])
      const page = await ctx.newPage()
      const errors = []
      page.on('pageerror', e => errors.push(String(e.message).slice(0, 120)))
      await page.goto(`http://127.0.0.1:${port}/dashboard`, { waitUntil: 'networkidle' })
      await page.waitForTimeout(1200)
      const result = await page.evaluate(measurePage)
      const shot = `measure-${variant}-${amount}-${mode}-${width}.png`
      await page.screenshot({ path: path.join(OUT, shot) })
      rows.push({ variant, amount, mode, width, shot, errors, ...result })
      await ctx.close()
    }
  }
  await browser.close()
  fs.writeFileSync(path.join(OUT, 'measure.json'), JSON.stringify(rows, null, 2))
  // Markdown table generated straight from measure.json rows.
  const cell = (m) => m ? `${m.text} · ${m.lines}行 · ${m.fontSize} · ${m.right}/${m.innerRight}${m.overBorder ? ' 出边框' : m.overPadding ? ' 进内边距' : ''}${m.truncated ? ' 截断' : ''}${m.long ? ' long' : ''}` : '—'
  const sec = (m) => m && m.secondary ? `${m.secondary.text} · ${m.secondary.lines}行 · ${m.secondary.fontSize} · ${m.secondary.right}${m.secondary.overBorder ? ' 出边框' : m.secondary.overPadding ? ' 进内边距' : ''}` : '—'
  const md = ['| 版本 | 金额 | 模式 | 宽度 | 余额（主金额 · 行数 · 字号 · 右边界/内边界） | 今日消费主金额 | 今日消费副金额 | 卡片高度 | 横向滚动 | JS 报错 |', '|---|---|---|---|---|---|---|---|---|---|']
  for (const r of rows) md.push(`| ${r.variant} | ${r.amount} | ${r.mode} | ${r.width} | ${cell(r.balance)} | ${cell(r.today)} | ${sec(r.today)} | ${r.heights.join('/')} | ${r.horizontal ? '有（' + r.scrollWidth + '）' : '无'} | ${r.errors.length} |`)
  fs.writeFileSync(path.join(OUT, 'measure.md'), md.join('\n') + '\n')
  console.log(`measured ${rows.length} cells -> ${OUT}`)
})()
