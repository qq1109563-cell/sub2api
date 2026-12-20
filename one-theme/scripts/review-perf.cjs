// 性能验收：1440 宽，Chrome 4 倍 CPU 降速，在仪表盘和账号表页上分别量“滚动 3 秒”和“鼠标来回移动 3 秒”。
// 指标：rAF 帧间隔（p50 / p95 / 最大）、长任务（PerformanceObserver longtask）个数和总时长。
// 每个组合跑 PERF_RUNS 次（默认 3），取中位数。输出 perf.json（每次原始数据）和 perf.md（由 json 生成）。
// 用法（服务先起好，账号页建议 ACCT_N=40 让表格够长可滚动）：
//   PERF_TARGETS='[["2fe4d9357",4796],["new",4797]]' PERF_OUT=<目录> node one-theme/scripts/review-perf.cjs
// 第一个目标是基线，表里的“p95 比基线”= 其它目标 p95 / 基线 p95，验收线 ≤ 1.20。
const fs = require('fs')
const path = require('path')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const targets = JSON.parse(process.env.PERF_TARGETS || '[["base",4796],["new",4797]]')
const OUT = process.env.PERF_OUT || path.join(require('os').tmpdir(), 'one-theme-perf')
const RUNS = Number(process.env.PERF_RUNS || 3)
const RATE = Number(process.env.PERF_RATE || 4)
const MODE = process.env.PERF_MODE || 'light'
const ACCT_N_EXPECTED = Number(process.env.ACCT_N || 0)
const pages = JSON.parse(process.env.PERF_PAGES || '["/dashboard","/admin/accounts"]')
const DURATION = 3000
fs.mkdirSync(OUT, { recursive: true })
const user = { id: 1, username: 'demo', email: 'demo@example.test', role: 'admin', balance: 1288.5, concurrency: 5, status: 'active', allowed_groups: null }

function pct(a, q) { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : 0 }
function median(a) { return pct(a, 0.5) }
function mean(a) { return a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0 }

async function scenario(p, kind, route) {
  const start = Date.now()
  if (kind === 'scroll') {
    const scroller = await p.evaluate(() => {
      const els = [...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 8 && ['auto', 'scroll'].includes(getComputedStyle(e).overflowY))
      const e = els.sort((a, b) => (b.scrollHeight - b.clientHeight) - (a.scrollHeight - a.clientHeight))[0]
      if (!e) return null
      const r = e.getBoundingClientRect(); return { x: Math.max(10, Math.min(innerWidth - 10, r.left + r.width / 2)), y: Math.max(10, Math.min(innerHeight - 10, r.top + r.height / 2)) }
    })
    await p.mouse.move(scroller ? scroller.x : 900, scroller ? scroller.y : 560)
    while (Date.now() - start < DURATION) {
      const dir = Date.now() - start < DURATION / 2 ? 1 : -1
      await p.mouse.wheel(0, dir * 100)
      await p.waitForTimeout(40)
    }
  } else {
    const ys = route === '/dashboard' ? [150, 300] : [130, 420]
    let x = 300, dx = 36, row = 0
    while (Date.now() - start < DURATION) {
      x += dx
      if (x > 1400 || x < 300) { dx = -dx; row ^= 1 }
      await p.mouse.move(x, ys[row])
      await p.waitForTimeout(12)
    }
  }
}

async function once(b, port, route, kind) {
  const ctx = await b.newContext({ viewport: { width: 1440, height: 900 } })
  await ctx.addInitScript(([u, m]) => { localStorage.setItem('theme', m); localStorage.setItem('admin_guide_1_admin_v4_interactive', 'true'); localStorage.setItem('auth_token', 'x'); localStorage.setItem('auth_user', JSON.stringify(u)) }, [user, MODE])
  const p = await ctx.newPage()
  await p.goto(`http://127.0.0.1:${port}${route}`, { waitUntil: 'networkidle' })
  await p.waitForTimeout(1500)
  const cdp = await ctx.newCDPSession(p)
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: RATE })
  await cdp.send('Performance.enable')
  await p.waitForTimeout(500)
  const beforeScroll = await p.evaluate(() => { const els = [...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 8 && ['auto', 'scroll'].includes(getComputedStyle(e).overflowY)); const e = els.sort((a, b) => (b.scrollHeight - b.clientHeight) - (a.scrollHeight - a.clientHeight))[0]; return { height: document.documentElement.scrollHeight, viewport: window.innerHeight, top: window.scrollY, rows: document.querySelectorAll('tbody tr').length, container: e ? { top: e.scrollTop, max: e.scrollHeight - e.clientHeight } : null } })
  await p.evaluate(() => {
    window.__perf = { frames: [], long: [], on: true }
    window.__perfScroll = { max: window.scrollY, min: window.scrollY }
    window.addEventListener('scroll', () => { window.__perfScroll.max = Math.max(window.__perfScroll.max, window.scrollY); window.__perfScroll.min = Math.min(window.__perfScroll.min, window.scrollY) }, { passive: true })
    let last = performance.now()
    const loop = (t) => { window.__perf.frames.push(t - last); last = t; if (window.__perf.on) requestAnimationFrame(loop) }
    requestAnimationFrame((t) => { last = t; requestAnimationFrame(loop) })
    try { window.__perfObs = new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.long.push(e.duration) }); window.__perfObs.observe({ type: 'longtask' }) } catch (e) {}
  })
  await scenario(p, kind, route)
  const r = await p.evaluate(() => { window.__perf.on = false; if (window.__perfObs) window.__perfObs.disconnect(); return { ...window.__perf, scroll: window.__perfScroll } })
  const afterScroll = await p.evaluate(() => { const els = [...document.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 8 && ['auto', 'scroll'].includes(getComputedStyle(e).overflowY)); const e = els.sort((a, b) => (b.scrollHeight - b.clientHeight) - (a.scrollHeight - a.clientHeight))[0]; return { height: document.documentElement.scrollHeight, viewport: window.innerHeight, top: window.scrollY, container: e ? { top: e.scrollTop, max: e.scrollHeight - e.clientHeight } : null } })
  const metrics = await cdp.send('Performance.getMetrics')
  const metric = (name) => (metrics.metrics.find(x => x.name === name) || {}).value || 0
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
  await ctx.close()
  const f = r.frames.slice(1)
  const containerScrollable = !!beforeScroll.container && beforeScroll.container.max > 1
  const containerMoved = !!beforeScroll.container && !!afterScroll.container && Math.abs(afterScroll.container.top - beforeScroll.container.top) > 1
  return { frames: f.length, mean: +mean(f).toFixed(2), p50: +pct(f, 0.5).toFixed(1), p95: +pct(f, 0.95).toFixed(1), max: +Math.max(0, ...f).toFixed(1), over50: f.filter(x => x > 50).length, longtasks: r.long.length, longMs: Math.round(r.long.reduce((a, x) => a + x, 0)), recalcStyleMs: +((metric('RecalcStyleDuration') * 1000).toFixed(1)), layoutMs: +((metric('LayoutDuration') * 1000).toFixed(1)), layoutCount: metric('LayoutCount'), rows: beforeScroll.rows, scrollable: afterScroll.height > afterScroll.viewport + 1 || containerScrollable, scrollMoved: (r.scroll && (r.scroll.max - r.scroll.min > 1)) || containerMoved }
}

async function onceValid(b, name, port, route, kind) {
  let last
  for (let attempt = 1; attempt <= 6; attempt++) {
    last = await once(b, port, route, kind)
    const invalidScroll = kind === 'scroll' && !last.scrollMoved
    const overloadedBaseline = name === targets[0][0] && last.mean > 9
    if (!invalidScroll && !overloadedBaseline) return { ...last, attempt, discarded: 0 }
    console.log('discard', name, route, kind, attempt, JSON.stringify({ mean: last.mean, scrollMoved: last.scrollMoved }))
  }
  return { ...last, attempt: 6, discarded: 1 }
}

;(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME_EXE || undefined })
  const raw = []
  for (const route of pages) for (const kind of ['scroll', 'mouse']) for (let i = 0; i < RUNS; i++) for (const [name, port] of targets) {
    const m = await onceValid(b, name, port, route, kind)
    raw.push({ target: name, route, kind, run: i + 1, ...m })
    console.log(name, route, kind, i + 1, JSON.stringify(m))
  }
  await b.close()
  const rows = []
  for (const route of pages) for (const kind of ['scroll', 'mouse']) {
    const base = raw.filter(r => r.target === targets[0][0] && r.route === route && r.kind === kind)
    const baseP95 = median(base.map(r => r.p95))
    for (const [name] of targets) {
      const rs = raw.filter(r => r.target === name && r.route === route && r.kind === kind)
      const p95 = median(rs.map(r => r.p95))
      const baseMean = median(base.map(r => r.mean))
      const avg = median(rs.map(r => r.mean))
      rows.push({ route, kind, target: name, frames: median(rs.map(r => r.frames)), mean: avg, meanRatio: +(avg / baseMean).toFixed(2), p50: median(rs.map(r => r.p50)), p95, ratio: +(p95 / baseP95).toFixed(2), max: median(rs.map(r => r.max)), over50: median(rs.map(r => r.over50)), longtasks: median(rs.map(r => r.longtasks)), longMs: median(rs.map(r => r.longMs)), recalcStyleMs: median(rs.map(r => r.recalcStyleMs)), layoutMs: median(rs.map(r => r.layoutMs)), layoutCount: median(rs.map(r => r.layoutCount)), rows: median(rs.map(r => r.rows)), scrollable: rs.every(r => r.scrollable), scrollMoved: rs.every(r => r.scrollMoved) })
    }
  }
  fs.writeFileSync(path.join(OUT, 'perf.json'), JSON.stringify({ rate: RATE, runs: RUNS, mode: MODE, durationMs: DURATION, targets, raw, rows }, null, 1))
  const kindName = { scroll: '滚动 3 秒', mouse: '鼠标移动 3 秒' }
  const lines = [`CPU 降速 ${RATE} 倍，1440×900，${MODE}，每格 ${RUNS} 次取中位数。`, '', '| 页面 | 场景 | 版本 | 帧数 | 平均帧 ms | p95 ms | p95 比例 | 平均比率 | 样式重算 ms | 布局 ms | 布局次数 | 长任务数 | 可滚动 | 合格 |', '|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|---|']
  for (const r of rows) { const pass = r.target === targets[0][0] ? '基线' : (r.ratio <= 1.2 && r.meanRatio <= 1.2 && r.scrollable && (r.kind !== 'scroll' || r.scrollMoved) ? '是' : '否'); lines.push(`| ${r.route} | ${kindName[r.kind]} | ${r.target} | ${r.frames} | ${r.mean} | ${r.p95} | ${r.ratio} | ${r.meanRatio} | ${r.recalcStyleMs} | ${r.layoutMs} | ${r.layoutCount} | ${r.longtasks} | rows=${r.rows},${r.scrollable && (r.kind !== 'scroll' || r.scrollMoved) ? '动' : '未动'} | ${pass} |`) }
  for (const route of pages) for (const kind of ['scroll', 'mouse']) {
    const bse = rows.find(r => r.route === route && r.kind === kind && r.target === targets[0][0])
    for (const r of rows.filter(x => x.route === route && x.kind === kind && x.target !== targets[0][0])) lines.push(`- ${route} ${kindName[kind]}：${r.target} 比 ${bse.target} 长任务 ${r.longtasks - bse.longtasks >= 0 ? '+' : ''}${r.longtasks - bse.longtasks} 个（中位数）`)
  }
  fs.writeFileSync(path.join(OUT, 'perf.md'), lines.join('\n') + '\n')
  console.log(lines.join('\n'))
})().catch(e => { console.error(e); process.exit(1) })
