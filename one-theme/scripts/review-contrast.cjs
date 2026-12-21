// 玻璃上文字对比度实测：先记下每段文字的颜色和位置，再把全页文字隐藏截图，拿文字背后的真实像素算 WCAG 对比度。
// 用法：CONTRAST_URL=http://127.0.0.1:4780 CONTRAST_OUT=<目录> node one-theme/scripts/review-contrast.cjs
// 输出 contrast.json（每段文字一条）和 contrast.md（按类别汇总，worst = 背景像素第 5 百分位那一档）。
// 渐变字（任何 background-clip:text 的元素）取渐变里最不利的那个色标，截背景前先去掉它的渐变；禁用控件（WCAG 豁免）跳过。
// 另外量：鼠标停在卡片上的高光状态、未登录的登录页和首页。
const fs = require('fs')
const path = require('path')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const BASE = process.env.CONTRAST_URL || 'http://127.0.0.1:4780'
const OUT = process.env.CONTRAST_OUT || path.join(require('os').tmpdir(), 'one-theme-contrast')
const WIDTH = Number(process.env.CONTRAST_WIDTH || 1440)
fs.mkdirSync(OUT, { recursive: true })
const user = { id: 1, username: 'demo', email: 'demo@example.test', role: 'admin', balance: 1288.5, concurrency: 5, status: 'active', allowed_groups: null }

const HIDE = `html body *:not(#z1):not(#z2):not(#z3):not(#z4), html body *:not(#z1):not(#z2):not(#z3):not(#z4)::before, html body *:not(#z1):not(#z2):not(#z3):not(#z4)::after { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important; caret-color: transparent !important; }
html body :is([data-ot-primary], [data-ct-grad]):not(#z1):not(#z2):not(#z3):not(#z4), html body :is([data-ot-primary], [data-ct-grad]):not(#z1):not(#z2):not(#z3):not(#z4) * { background-image: none !important; } svg, img { visibility: hidden !important; } ::placeholder { color: transparent !important; }`

// 在页面里收集：root 选择器下所有带自身文字的可见元素
function collect([cat, rootSel, skipSel]) {
  const out = []
  for (const root of document.querySelectorAll(rootSel)) {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
    let n
    while ((n = w.nextNode())) {
      if (!n.nodeValue.trim()) continue
      const el = n.parentElement
      if (!el || (skipSel && el.closest(skipSel))) continue
      if (el.closest('button:disabled, [aria-disabled="true"], input:disabled')) continue
      const cs = getComputedStyle(el)
      if (cs.visibility === 'hidden' || cs.display === 'none') continue
      let op = 1; for (let e = el; e; e = e.parentElement) op *= Number(getComputedStyle(e).opacity)
      if (op < 0.99) continue
      const r = document.createRange(); r.selectNodeContents(n)
      const rects = [...r.getClientRects()].filter(b => b.width > 2 && b.height > 4 && b.bottom > 0 && b.top < innerHeight && b.right > 0 && b.left < innerWidth)
        .map(b => ({ x: Math.max(0, b.left), y: Math.max(0, b.top), w: Math.min(innerWidth, b.right) - Math.max(0, b.left), h: Math.min(innerHeight, b.bottom) - Math.max(0, b.top) }))
      if (!rects.length) continue
      // 渐变字：自身或父级 background-clip:text
      let grad = null
      for (const g of [el, el.parentElement]) {
        if (!g) continue
        const gs = getComputedStyle(g)
        if (gs.backgroundClip === 'text' || gs.webkitBackgroundClip === 'text') { grad = (gs.backgroundImage.match(/rgba?\([^)]+\)/g) || []); g.setAttribute('data-ct-grad', ''); break }
      }
      out.push({ cat, text: n.nodeValue.trim().slice(0, 24), color: cs.color, fill: cs.webkitTextFillColor, size: cs.fontSize, weight: cs.fontWeight, grad, rects })
    }
  }
  return out
}

function parse(c) { const m = c.match(/[\d.]+/g).map(Number); return { r: m[0], g: m[1], b: m[2], a: m.length > 3 ? m[3] : 1 } }
function lum({ r, g, b }) { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b) }
function ratio(a, b) { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
function over(fg, bg) { return { r: fg.r * fg.a + bg.r * (1 - fg.a), g: fg.g * fg.a + bg.g * (1 - fg.a), b: fg.b * fg.a + bg.b * (1 - fg.a) } }

async function pixels(helper, png) {
  return helper.evaluate(async (b64) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode()
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height
    const x = c.getContext('2d'); x.drawImage(img, 0, 0)
    window.__px = x.getImageData(0, 0, img.width, img.height); return [img.width, img.height]
  }, png.toString('base64'))
}

async function analyse(helper, items) {
  return helper.evaluate((items) => {
    const d = window.__px
    return items.map(it => {
      const px = []
      for (const r of it.rects) for (let y = Math.floor(r.y); y < r.y + r.h; y += 1) for (let x = Math.floor(r.x); x < r.x + r.w; x += 2) {
        const i = (y * d.width + x) * 4; px.push([d.data[i], d.data[i + 1], d.data[i + 2]])
      }
      return px
    })
  }, items)
}

async function run() {
  const b = await chromium.launch({ executablePath: process.env.CHROME_EXE || undefined })
  const helper = await (await b.newContext()).newPage()
  const rows = []
  for (const mode of ['light', 'dark']) {
    const ctx = await b.newContext({ viewport: { width: WIDTH, height: 900 }, deviceScaleFactor: 1 })
    await ctx.addInitScript(([u, m]) => { localStorage.setItem('theme', m); localStorage.setItem('admin_guide_1_admin_v4_interactive', 'true'); localStorage.setItem('auth_token', 'x'); localStorage.setItem('auth_user', JSON.stringify(u)) }, [user, mode])
    let p = await ctx.newPage()
    const go = async (r) => { await p.goto(BASE + r, { waitUntil: 'networkidle' }); await p.waitForTimeout(1200) }
    const measure = async (state, specs) => {
      const items = (await Promise.all(specs.map(s => p.evaluate(collect, s)))).flat()
      const h = await p.addStyleTag({ content: HIDE }); await p.waitForTimeout(150)
      const png = await p.screenshot()
      await h.evaluate(el => el.remove())
      await pixels(helper, png)
      const px = await analyse(helper, items)
      items.forEach((it, i) => {
        const bgs = px[i]; if (!bgs.length) return
        const stops = it.grad && it.grad.length ? it.grad.map(parse) : [parse(it.fill && it.fill !== 'rgba(0, 0, 0, 0)' ? it.fill : it.color)]
        const rs = []
        for (const [r, g, bb] of bgs) { const bg = { r, g, b: bb }; rs.push(Math.min(...stops.map(s => ratio(over(s, bg), bg)))) }
        rs.sort((a, c) => a - c)
        rows.push({ mode, state, cat: it.cat, text: it.text, size: it.size, weight: it.weight, gradient: !!(it.grad && it.grad.length), p5: +rs[Math.floor(rs.length * 0.05)].toFixed(2), median: +rs[Math.floor(rs.length / 2)].toFixed(2) })
      })
    }
    await go('/dashboard')
    await measure('dashboard', [['卡片文字', 'main .card', '[data-ot-primary]'], ['金额渐变字', '[data-ot-primary]', null], ['顶栏', 'header', '.dropdown'], ['侧边栏', 'aside', null]])
    // 鼠标停在“今日消费”卡上：内部高光在文字下面，量高光状态下的对比度
    const hot = await p.locator('main .card').nth(3).boundingBox()
    if (hot) { await p.mouse.move(hot.x + hot.width * 0.55, hot.y + hot.height * 0.45); await p.waitForTimeout(400)
      await measure('dashboard-鼠标高光', [['卡片文字(鼠标高光下)', 'main [data-ot-glow]', '[data-ot-primary]'], ['金额渐变字(鼠标高光下)', '[data-ot-glow] [data-ot-primary]', null]]) }
    await p.mouse.move(5, 890)
    await p.mouse.wheel(0, 260); await p.waitForTimeout(500)
    await measure('dashboard-滚动后', [['顶栏(内容滚到下面)', 'header', '.dropdown']])
    await go('/purchase')
    await measure('purchase', [['标签页', 'main [class~="rounded-xl"][class~="bg-gray-100"]', null], ['卡片文字', 'main .card', null], ['主按钮', 'main .btn-primary', null]])
    await go('/admin/accounts')
    await measure('accounts', [['主按钮', 'main .btn-primary, main button[class*="bg-primary-5"]', null], ['次按钮', 'main .btn-secondary', null], ['表格', 'main table', null]])
    const um = p.locator('header button').filter({ hasText: 'demo' }).first()
    if (await um.count()) { await um.click(); await p.waitForTimeout(500); await measure('user-menu', [['下拉菜单', 'header .dropdown', null]]); await p.keyboard.press('Escape'); await p.mouse.click(700, 600); await p.waitForTimeout(300) }
    await go('/admin/accounts')
    await p.locator('main button', { hasText: '添加账号' }).first().click(); await p.waitForTimeout(900)
    await measure('add-account-dialog', [['弹窗', '.modal-content', null]])
    await ctx.close()
    // 未登录页面：登录页、首页（主视觉，光斑更浓）
    const pub = await b.newContext({ viewport: { width: WIDTH, height: 900 }, deviceScaleFactor: 1 })
    await pub.addInitScript((m) => { localStorage.setItem('theme', m) }, mode)
    const q = await pub.newPage()
    await q.goto(BASE + '/login', { waitUntil: 'networkidle' }); await q.waitForTimeout(1200)
    const pp = p
    p = q
    await measure('login', [['登录页', '#app', null]])
    await q.goto(BASE + '/home', { waitUntil: 'networkidle' }); await q.waitForTimeout(1200)
    await measure('home', [['首页', '#app', null]])
    p = pp
    await pub.close()
  }
  await b.close()
  fs.writeFileSync(path.join(OUT, 'contrast.json'), JSON.stringify(rows, null, 1))
  // 汇总表直接由 rows 生成
  const key = r => `${r.mode}|${r.cat}`
  const groups = new Map()
  for (const r of rows) { const k = key(r); if (!groups.has(k) || groups.get(k).p5 > r.p5) groups.set(k, r) }
  const counts = new Map(); for (const r of rows) counts.set(key(r), (counts.get(key(r)) || 0) + 1)
  const lines = ['| 模式 | 类别 | 文字段数 | 最差一段 | 字号 | 最差(p5) | 该段中位 | ≥4.5 |', '|---|---|---|---|---|---|---|---|']
  for (const [k, r] of [...groups].sort()) lines.push(`| ${r.mode} | ${r.cat} | ${counts.get(k)} | ${r.text.replace(/\|/g, '/')} | ${r.size}${r.gradient ? ' 渐变' : ''} | ${r.p5} | ${r.median} | ${r.p5 >= 4.5 ? '是' : '否'} |`)
  const fails = rows.filter(r => r.p5 < 4.5)
  lines.push('', `共 ${rows.length} 段文字，p5 < 4.5 的 ${fails.length} 段。`)
  for (const f of fails) lines.push(`- ${f.mode} ${f.state} ${f.cat}「${f.text}」${f.size} p5=${f.p5} 中位=${f.median}`)
  fs.writeFileSync(path.join(OUT, 'contrast.md'), lines.join('\n') + '\n')
  console.log(lines.join('\n'))
}
run().catch(e => { console.error(e); process.exit(1) })
