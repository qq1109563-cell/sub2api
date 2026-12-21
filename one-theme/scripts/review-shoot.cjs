const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const fs = require('fs')
const OUT = process.env.OUT || 'sub2api-theme-shots'
const EXE = process.env.CHROME_EXE
const only = process.argv[2]
const pages = [
  ['home', '/home', false],
  ['login', '/login', false],
  ['dashboard', '/dashboard', true],
  ['admin-dashboard', '/admin/dashboard', true],
  ['admin-accounts', '/admin/accounts', true],
  ['purchase', '/purchase', true],
  ['profile', '/profile', true],
  ['profile-2fa-modal', '/profile', true, 'totp'],
  ['mobile-dashboard', '/dashboard', true, 'mobile'],
  ['mobile-accounts', '/admin/accounts', true, 'mobile'],
]
const user = { id: 1, username: 'demo', email: 'demo@example.test', role: 'admin', balance: 1288.5, concurrency: 5, status: 'active', allowed_groups: null }
;(async () => {
  const browser = await chromium.launch(EXE ? { executablePath: EXE } : {})
  const report = []
  for (const [variant, port] of (process.env.VARIANTS ? JSON.parse(process.env.VARIANTS) : [['themed', 4780], ['plain', 4781], ['orig', 4782]])) {
    for (const mode of ['light', 'dark']) {
      for (const [name, route, auth, action] of pages) {
        if (only && !name.includes(only)) continue
        const ctx = await browser.newContext({ viewport: action === 'mobile' ? { width: 390, height: 844 } : { width: 1440, height: 900 }, deviceScaleFactor: 1, locale: 'zh-CN' })
        await ctx.addInitScript(([mode, auth, user]) => {
          if (sessionStorage.getItem('__init')) return
          sessionStorage.setItem('__init', '1')
          localStorage.setItem('theme', mode)
          localStorage.setItem('sub2api_locale', 'zh')
          localStorage.setItem('locale', 'zh')
          localStorage.setItem('admin_guide_1_admin_v4_interactive','true')
          if (auth) { localStorage.setItem('auth_token', 'local-mock'); localStorage.setItem('auth_user', JSON.stringify(user)) }
        }, [mode, auth, user])
        const page = await ctx.newPage()
        const errors = []
        page.on('pageerror', e => errors.push(String(e.message).slice(0, 160)))
        await page.goto(`http://127.0.0.1:${port}${route}`, { waitUntil: 'networkidle' }).catch(e => errors.push('goto ' + e.message))
        await page.waitForTimeout(1200)
        if (action === 'totp') {
          const btn = page.locator('.card button').filter({ hasText: /启用|开启|Enable/ }).first()
          try { await btn.click({ timeout: 4000 }); await page.waitForTimeout(800) } catch (e) { errors.push('totp click failed') }
        }
        const file = `${OUT}/${variant}-${mode}-${name}.png`
        await page.screenshot({ path: file, fullPage: false })
        const probe = await page.evaluate(() => {
          const cs = (el) => el && getComputedStyle(el)
          const sv = document.querySelector('.stat-value, .card p.text-xl.font-bold, .card p.text-2xl.font-bold, .card p.text-3xl.font-bold'); const fx = [...document.querySelectorAll('.fixed.inset-0')].map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)] }).filter(([w, h]) => w > 0 && h > 0)
          const dollarNodes = [...document.querySelectorAll('#app *')].filter(e => e.children.length === 0 && /\$\s*[\d.,]+/.test(e.textContent || ''))
          const dollars = dollarNodes.length
          const yuan = [...document.querySelectorAll('#app *')].filter(e => e.children.length === 0 && /¥/.test(e.textContent || '')).length
          return { dollarTexts: dollarNodes.map(e => e.textContent.trim().slice(0,80)), url: location.pathname, dark: document.documentElement.classList.contains('dark'), themeColor: document.querySelector('meta[name=theme-color]')?.content, statValue: sv ? cs(sv).webkitTextFillColor + ' ' + cs(sv).backgroundImage.slice(0, 30) : null, statValues: document.querySelectorAll('.stat-value, .card p.text-xl.font-bold, .card p.text-2xl.font-bold, .card p.text-3xl.font-bold').length, fixedOverlays: fx, dollars, yuan, bodyBg: cs(document.body).backgroundColor }
        })
        report.push({ variant, mode, name, errors, ...probe })
        await ctx.close()
      }
    }
  }
  await browser.close()
  fs.writeFileSync(`${OUT}/probe.json`, JSON.stringify(report, null, 1))
  console.log(JSON.stringify(report))
})()
