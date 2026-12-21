// Start both review servers with ACCT_N=40 and the same dist. The first target is the baseline.
// PERF_TARGETS='[["2fe4d9357",4796],["new",4797]]' PERF_OUT=<dir> node review-perf.cjs
const fs = require('fs')
const path = require('path')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const targets = JSON.parse(process.env.PERF_TARGETS || '[["base",4796],["new",4797]]')
const out = process.env.PERF_OUT || path.join(require('os').tmpdir(), 'one-theme-perf')
const runs = Number(process.env.PERF_RUNS || 3)
const rate = Number(process.env.PERF_RATE || 4)
const mode = process.env.PERF_MODE || 'light'
const pages = JSON.parse(process.env.PERF_PAGES || '["/dashboard","/admin/accounts"]')
const kinds = JSON.parse(process.env.PERF_KINDS || '["scroll","mouse"]')
const attempts = Number(process.env.PERF_MAX_ATTEMPTS || Math.max(runs * 3, 9))
const duration = 3000
const viewport = { width: 1440, height: 900 }
const rowsExpected = 40
const baselineLimit = 9
const performanceThresholds = {
  meanRatio: 1.2,
  p95Ratio: 1.2,
  maxMeanMs: baselineLimit,
  minScrollTravelPx: 1,
  longTaskRule: '新版长任务中位数 <= 基线长任务中位数',
}
const user = { id: 1, username: 'demo', email: 'demo@example.test', role: 'admin', balance: 1288.5, concurrency: 5, status: 'active', allowed_groups: null }

function quantile(values, q) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.max(0, Math.ceil(sorted.length * q) - 1)]
}
function metricDelta(before, after, name) {
  if (!Number.isFinite(before[name]) || !Number.isFinite(after[name])) throw Error(`Missing CDP metric ${name}`)
  return after[name] - before[name]
}

async function once(browser, name, port, route, kind) {
  const context = await browser.newContext({ viewport })
  try {
    await context.addInitScript(([u, theme]) => {
      localStorage.setItem('theme', theme)
      localStorage.setItem('admin_guide_1_admin_v4_interactive', 'true')
      localStorage.setItem('auth_token', 'x')
      localStorage.setItem('auth_user', JSON.stringify(u))
    }, [user, mode])
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(`http://127.0.0.1:${port}${route}`, { waitUntil: 'networkidle' })
    await page.waitForSelector('main')
    const isAccounts = route === '/admin/accounts'
    const fixture = await page.evaluate(async accounts => {
      if (!accounts) return null
      const response = await fetch('/api/v1/admin/accounts')
      return (await response.json()).data.items.length
    }, isAccounts)
    const rows = isAccounts ? await page.locator('.table-wrapper tbody tr').count() : null
    if (isAccounts && (fixture !== rowsExpected || rows !== rowsExpected)) {
      throw Error(`${name} accounts fixture must have ${rowsExpected} rows. API=${fixture}, DOM=${rows}`)
    }
    const scrollTarget = kind === 'scroll' ? await page.evaluate(accounts => {
      const target = accounts ? document.querySelector('.table-wrapper') : document.scrollingElement
      if (!target || target.scrollHeight <= target.clientHeight) throw Error('Expected a vertical scroll container')
      target.scrollTop = 0
      window.__perfTarget = target
      const r = target.getBoundingClientRect()
      return accounts ? [Math.min(innerWidth - 20, r.left + r.width / 2), Math.min(innerHeight - 20, r.top + r.height / 2)] : [1200, 620]
    }, isAccounts) : null
    if (scrollTarget) await page.mouse.move(...scrollTarget)
    const cdp = await context.newCDPSession(page)
    await cdp.send('Emulation.setCPUThrottlingRate', { rate })
    await cdp.send('Performance.enable')
    await page.waitForTimeout(600)
    const getMetrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]))
    const before = await getMetrics()
    await page.evaluate(ms => {
      const target = window.__perfTarget
      const start = performance.now()
      const end = start + ms
      const frames = []
      const longTasks = []
      let minScroll = target?.scrollTop ?? 0
      let maxScroll = minScroll
      let last
      const sampleScroll = () => {
        const top = target.scrollTop
        minScroll = Math.min(minScroll, top)
        maxScroll = Math.max(maxScroll, top)
      }
      const scrollSource = target === document.scrollingElement ? document : target
      scrollSource?.addEventListener('scroll', sampleScroll, { passive: true })
      const addLongTasks = entries => {
        for (const entry of entries) if (entry.startTime >= start && entry.startTime < end) longTasks.push(entry.duration)
      }
      const obs = new PerformanceObserver(list => addLongTasks(list.getEntries()))
      obs.observe({ type: 'longtask' })
      function frame(t) {
        if (t >= start && t <= end) {
          if (last !== undefined) frames.push(t - last)
          last = t
        }
        if (t < end) requestAnimationFrame(frame)
      }
      requestAnimationFrame(frame)
      window.__finishPerf = () => {
        addLongTasks(obs.takeRecords())
        obs.disconnect()
        scrollSource?.removeEventListener('scroll', sampleScroll)
        if (target) sampleScroll()
        return { frames, longTasks, scrollTravel: maxScroll - minScroll }
      }
    }, duration)
    const start = Date.now()
    let inputs = 0
    while (Date.now() - start < duration) {
      const elapsed = Date.now() - start
      if (kind === 'scroll') await page.mouse.wheel(0, elapsed < duration / 2 ? 120 : -120)
      else {
        const phase = (elapsed % 1000) / 500
        const x = 310 + (1 - Math.abs(phase - 1)) * 1070
        const y = (isAccounts ? [130, 420] : [150, 300])[Math.floor(elapsed / 1000) % 2]
        await page.mouse.move(x, y)
      }
      inputs++
      await page.waitForTimeout(kind === 'scroll' ? 240 : 12)
    }
    const result = await page.evaluate(() => window.__finishPerf())
    const after = await getMetrics()
    const frameCount = result.frames.length
    const recalcStyleMs = 1000 * metricDelta(before, after, 'RecalcStyleDuration')
    const layoutMs = 1000 * metricDelta(before, after, 'LayoutDuration')
    return {
      name, route, kind, rows, fixture, inputs, errors, frameCount, scrollTravel: result.scrollTravel,
      mean: frameCount ? result.frames.reduce((sum, x) => sum + x, 0) / frameCount : null,
      p95: quantile(result.frames, 0.95) ?? null, recalcStyleMs, layoutMs,
      styleAndLayoutMs: recalcStyleMs + layoutMs, layoutCount: metricDelta(before, after, 'LayoutCount'),
      longTasks: result.longTasks.length, longTaskMs: result.longTasks.reduce((sum, x) => sum + x, 0),
    }
  } finally {
    await context.close()
  }
}

function report(data) {
  const fmt = n => n == null ? '—' : n.toFixed(2)
  const lines = [`Chrome ${data.browser}，1440×900，CPU ${data.rate} 倍降速。每格 ${data.runs} 个有效配对取中位数。`, '',
    `门槛：平均帧比 ≤${data.thresholds?.meanRatio ?? 1.2}、p95 比 ≤${data.thresholds?.p95Ratio ?? 1.2}、任一边平均帧 >${data.thresholds?.maxMeanMs ?? 9}ms 的配对作废；新版长任务中位数不得超过基线。`,
    '| 页面 | 场景 | 版本 | 有效配对 | 行数 | 平均帧 ms | p95 ms | 平均比 | p95 比 | 样式 ms | 布局 ms | 样式加布局 ms | 布局次数 | 长任务 | 新增长任务 | 滚动距离 px | 结果 |',
    '|---|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|']
  for (const r of data.rows) {
    lines.push(`| ${r.route} | ${r.kind === 'scroll' ? '滚动' : '鼠标'} | ${r.name} | ${r.valid} | ${r.fixture ?? '—'} | ${fmt(r.mean)} | ${fmt(r.p95)} | ${fmt(r.meanRatio)} | ${fmt(r.p95Ratio)} | ${fmt(r.recalcStyleMs)} | ${fmt(r.layoutMs)} | ${fmt(r.styleAndLayoutMs)} | ${r.layoutCount ?? '—'} | ${r.longTasks ?? '—'} | ${r.longTaskDelta ?? '—'} | ${r.kind === 'scroll' ? fmt(r.scrollTravel) : '—'} | ${r.result} |`)
  }
  lines.push('', '每次基线平均帧耗时（ms）', '')
  for (const route of data.pages) for (const kind of data.kinds) {
    const values = data.raw.filter(r => r.name === data.targets[0][0] && r.route === route && r.kind === kind)
    lines.push(`- ${route} ${kind === 'scroll' ? '滚动' : '鼠标'}：${values.map(r => fmt(r.mean) + (r.accepted ? '' : `（${r.reason}）`)).join('、')}`)
  }
  return lines.join('\n') + '\n'
}

;(async () => {
  if (!Number.isInteger(runs) || runs < 1 || !Number.isInteger(attempts) || attempts < runs) {
    throw Error('PERF_RUNS must be a positive integer and PERF_MAX_ATTEMPTS must be at least PERF_RUNS')
  }
  if (targets.length !== 2 || targets[0][0] === targets[1][0] || targets[0][1] === targets[1][1]) {
    throw Error('PERF_TARGETS must identify a baseline and a candidate with distinct labels and ports')
  }
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXE || undefined })
  const data = { browser: browser.version(), rate, runs, attempts, mode, duration, targets, pages, kinds, thresholds: performanceThresholds, raw: [], rows: [] }
  fs.mkdirSync(out, { recursive: true })
  const save = () => fs.writeFileSync(path.join(out, 'perf.json'), JSON.stringify(data, null, 2))
  try {
    for (const route of pages) for (const kind of kinds) {
      let valid = 0
      for (let attempt = 1; valid < runs && attempt <= attempts; attempt++) {
        const pair = []
        const order = attempt % 2 === 1 ? targets : [...targets].reverse()
        for (const target of order) pair.push(await once(browser, ...target, route, kind))
        const invalidReasons = []
        for (const sample of pair) {
          if (sample.errors.length || !sample.frameCount) invalidReasons.push(`${sample.name}: 页面错误或缺少帧样本`)
          if (sample.mean > baselineLimit) invalidReasons.push(`${sample.name}: 平均帧超过 ${baselineLimit} ms`)
          if (kind === 'scroll' && sample.scrollTravel <= performanceThresholds.minScrollTravelPx) invalidReasons.push(`${sample.name}: 滚动未移动`)
        }
        const reason = invalidReasons.join('；')
        if (!reason) valid++
        for (const r of pair) {
          Object.assign(r, { attempt, accepted: !reason, reason })
          data.raw.push(r)
          console.log(JSON.stringify(r))
        }
        save()
      }
      const baseline = {}
      for (const [name] of targets) {
        const records = data.raw.filter(r => r.name === name && r.route === route && r.kind === kind && r.accepted)
        const summary = { route, kind, name, valid: records.length, fixture: data.raw.find(r => r.name === name && r.route === route)?.fixture }
        if (records.length === runs) {
          for (const key of ['mean', 'p95', 'recalcStyleMs', 'layoutMs', 'styleAndLayoutMs', 'layoutCount', 'longTasks', 'scrollTravel']) {
            summary[key] = quantile(records.map(r => r[key]), 0.5)
          }
          if (name === targets[0][0]) Object.assign(baseline, summary)
          summary.meanRatio = summary.mean / baseline.mean
          summary.p95Ratio = summary.p95 / baseline.p95
          summary.longTaskDelta = summary.longTasks - baseline.longTasks
          summary.longTaskPass = name === targets[0][0] || summary.longTasks <= baseline.longTasks
          summary.result = name === targets[0][0] ? '基线' : (summary.meanRatio <= performanceThresholds.meanRatio && summary.p95Ratio <= performanceThresholds.p95Ratio && summary.longTaskPass ? '通过' : '未通过')
        } else summary.result = '有效样本不足'
        data.rows.push(summary)
      }
    }
  } finally {
    save()
    fs.writeFileSync(path.join(out, 'perf.md'), report(JSON.parse(fs.readFileSync(path.join(out, 'perf.json'), 'utf8'))))
    await browser.close()
  }
  console.log(report(data))
  if (data.rows.some(r => !['基线', '通过'].includes(r.result))) process.exitCode = 1
})().catch(error => { console.error(error); process.exitCode = 1 })
