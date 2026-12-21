const fs = require('fs')
const path = require('path')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || path.join(__dirname, '..', 'liquid', 'node_modules', 'playwright-core'))
const root = path.resolve(__dirname)
const out = path.join(root, 'shots', 'baseline')
const port = Number(process.env.PORT || 4880)
const chrome = process.env.CHROME_EXE || path.join(process.env.LOCALAPPDATA, 'ms-playwright/chromium-1255/chrome-win64/chrome.exe')
const user = { id: 1, username: 'demo', email: 'demo@example.test', role: 'admin', balance: 1288.5, concurrency: 5, status: 'active', allowed_groups: null }
const pages = [['login', '/login', false], ['home', '/home', false], ['dashboard', '/admin/dashboard', true], ['keys', '/keys', true], ['settings', '/admin/settings', true]]
fs.mkdirSync(out, { recursive: true })
;(async () => {
  const browser = await chromium.launch({ executablePath: chrome, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
  const report = []
  for (const mode of ['light', 'dark']) for (const [name, route, auth] of pages) {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'zh-CN' })
    await context.addInitScript(({ mode, auth, user }) => {
      localStorage.setItem('theme', mode); localStorage.setItem('ot_theme_v', '5'); localStorage.setItem('sub2api_locale', 'zh'); localStorage.setItem('locale', 'zh'); localStorage.setItem('admin_guide_1_admin_v4_interactive', 'true')
      if (auth) { localStorage.setItem('auth_token', 'local-mock'); localStorage.setItem('auth_user', JSON.stringify(user)) }
    }, { mode, auth, user })
    const page = await context.newPage(); const errors = []
    page.on('pageerror', error => errors.push(error.message)); page.on('console', message => { if (message.type() === 'error') errors.push(message.text()) })
    await page.goto('http://127.0.0.1:' + port + route, { waitUntil: 'networkidle', timeout: 45000 }).catch(error => errors.push('goto ' + error.message))
    await page.waitForFunction(mode => document.documentElement.classList.contains('dark') === (mode === 'dark'), mode)
    await page.waitForTimeout(1200)
    const file = path.join(out, mode + '-' + name + '.png'); await page.screenshot({ path: file })
    const probe = await page.evaluate(() => {
      const styles = [...document.querySelectorAll('*')].map(el => getComputedStyle(el)); const backdropCount = styles.filter(style => style.backdropFilter !== 'none').length
      const cards = [...document.querySelectorAll('.card, .stat-card, .table-container, .table-wrapper')]; const first = cards[0]; const cs = first ? getComputedStyle(first) : null
      const inputs = [...document.querySelectorAll('input.input, select.input, textarea.input')]; const buttons = [...document.querySelectorAll('.btn, button')].filter(el => el.getClientRects().length)
      return { path: location.pathname, width: innerWidth, theme: { className: document.documentElement.className, stored: localStorage.getItem('theme'), background: getComputedStyle(document.documentElement).backgroundColor, ink: getComputedStyle(document.body).color }, backdropCount, cardCount: cards.length,
        firstCard: cs ? { width: first.getBoundingClientRect().width, borderRadius: cs.borderRadius, padding: cs.padding, background: cs.backgroundColor, shadow: cs.boxShadow } : null,
        inputs: inputs.slice(0, 8).map(el => { const style = getComputedStyle(el); return { width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height, fontSize: style.fontSize, color: style.color, background: style.backgroundColor, border: style.borderColor } }),
        buttons: buttons.slice(0, 12).map(el => { const style = getComputedStyle(el); return { text: el.textContent.trim().slice(0, 24), width: el.getBoundingClientRect().width, height: el.getBoundingClientRect().height, fontSize: style.fontSize, background: style.backgroundColor, color: style.color } }),
        bodyBackground: getComputedStyle(document.body).backgroundColor, rootBackground: getComputedStyle(document.documentElement).backgroundColor }
    })
    report.push({ mode, name, file, errors, ...probe }); await context.close()
  }
  await browser.close(); fs.writeFileSync(path.join(out, 'probe.json'), JSON.stringify(report, null, 2)); console.log(JSON.stringify(report, null, 2))
})().catch(error => { console.error(error); process.exitCode = 1 })
