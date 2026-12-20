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
const pages = JSON.parse(process.env.PERF_PAGES || '["/dashboard","/admin/accounts"]')
const DURATION = 3000
fs.mkdirSync(OUT, { recursive: true })
const user = { id: 1, username: 'demo', email: 'demo@example.test', role: 'admin', balance: 1288.5, concurrency: 5, status: 'active', allowed_groups: null }

function pct(a, q) { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.min(s.length - 1, Math.floor(s.length * q))] : 0 }
function median(a) { return pct(a, 0.5) }

async function scenario(p, kind, route) {
  const start = Date.now()
  if (kind === 'scroll') {
    await p.mouse.move(900, 560)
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
  await p.waitForTimeout(500)
  await p.evaluate(() => {
    window.__perf = { frames: [], long: [], on: true }
    let last = performance.now()
    const loop = (t) => { window.__perf.frames.push(t - last); last = t; if (window.__perf.on) requestAnimationFrame(loop) }
    requestAnimationFrame((t) => { last = t; requestAnimationFrame(loop) })
    try { window.__perfObs = new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__perf.long.push(e.duration) }); window.__perfObs.observe({ type: 'longtask' }) } catch (e) {}
  })
  await scenario(p, kind, route)
  const r = await p.evaluate(() => { window.__perf.on = false; if (window.__perfObs) window.__perfObs.disconnect(); return window.__perf })
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 })
  await ctx.close()
  const f = r.frames.slice(1)
  return { frames: f.length, p50: +pct(f, 0.5).toFixed(1), p95: +pct(f, 0.95).toFixed(1), max: +Math.max(0, ...f).toFixed(1), over50: f.filter(x => x > 50).length, longtasks: r.long.length, longMs: Math.round(r.long.reduce((a, x) => a + x, 0)) }
}

;(async () => {
  const b = await chromium.launch({ executablePath: process.env.CHROME_EXE || undefined })
  const raw = []
  for (const route of pages) for (const kind of ['scroll', 'mouse']) for (let i = 0; i < RUNS; i++) for (const [name, port] of targets) {
    const m = await once(b, port, route, kind)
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
      rows.push({ route, kind, target: name, frames: median(rs.map(r => r.frames)), p50: median(rs.map(r => r.p50)), p95, max: median(rs.map(r => r.max)), over50: median(rs.map(r => r.over50)), longtasks: median(rs.map(r => r.longtasks)), longMs: median(rs.map(r => r.longMs)), ratio: +(p95 / baseP95).toFixed(2) })
    }
  }
  fs.writeFileSync(path.join(OUT, 'perf.json'), JSON.stringify({ rate: RATE, runs: RUNS, mode: MODE, durationMs: DURATION, targets, raw, rows }, null, 1))
  const kindName = { scroll: '滚动 3 秒', mouse: '鼠标移动 3 秒' }
  const lines = [`CPU 降速 ${RATE} 倍，1440×900，${MODE}，每格 ${RUNS} 次取中位数。`, '', '| 页面 | 场景 | 版本 | 帧数 | p50 帧耗时 ms | p95 帧耗时 ms | 最大 ms | >50ms 帧 | 长任务数 | 长任务总 ms | p95 比基线 | ≤1.20 |', '|---|---|---|---|---|---|---|---|---|---|---|---|']
  for (const r of rows) lines.push(`| ${r.route} | ${kindName[r.kind]} | ${r.target} | ${r.frames} | ${r.p50} | ${r.p95} | ${r.max} | ${r.over50} | ${r.longtasks} | ${r.longMs} | ${r.ratio} | ${r.target === targets[0][0] ? '基线' : r.ratio <= 1.2 ? '是' : '否'} |`)
  for (const route of pages) for (const kind of ['scroll', 'mouse']) {
    const bse = rows.find(r => r.route === route && r.kind === kind && r.target === targets[0][0])
    for (const r of rows.filter(x => x.route === route && x.kind === kind && x.target !== targets[0][0])) lines.push(`- ${route} ${kindName[kind]}：${r.target} 比 ${bse.target} 长任务 ${r.longtasks - bse.longtasks >= 0 ? '+' : ''}${r.longtasks - bse.longtasks} 个（中位数）`)
  }
  fs.writeFileSync(path.join(OUT, 'perf.md'), lines.join('\n') + '\n')
  console.log(lines.join('\n'))
})().catch(e => { console.error(e); process.exit(1) })
