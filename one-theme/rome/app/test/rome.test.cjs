const { test } = require('node:test')
const assert = require('node:assert/strict')
const { join, resolve, sep } = require('node:path')
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
const root = resolve(__dirname, '../../theme/public')
const shell = (markup) => '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0}img{display:block}button{font:inherit}</style><link rel="stylesheet" href="/_theme/theme.css"><script src="/_theme/theme.js"></script></head><body><div id="app"><main>'+markup+'</main></div></body></html>'
let browser
test.before(async () => { browser = await chromium.launch() })
test.after(async () => { await browser?.close() })
async function open(t, path, markup, answer) {
  const page = await browser.newPage({locale:'zh-CN', reducedMotion:'reduce',viewport:{width:375,height:812}})
  t.after(() => page.close())
  page.setDefaultTimeout(6000)
  await page.addInitScript(() => { localStorage.setItem('auth_token','offline-fixture') })
  await page.route('**/*', async route => {
    const u = new URL(route.request().url())
    if (u.host !== 'rome.test') return route.abort()
    if (u.pathname.startsWith('/_theme/')) {
      const file = join(root,u.pathname.slice(8))
      if (file.startsWith(root+sep)) return route.fulfill({path:file})
    }
    if (u.pathname.startsWith('/api/') && answer) return route.fulfill(answer(u))
    return route.fulfill({contentType:'text/html',body:shell(markup)})
  })
  await page.goto('https://rome.test'+path)
  return page
}

test('changing payment method only changes the recharge unit, never the amount or credited USD', async t => {
  const page = await open(t, '/purchase', '<div class="max-w-4xl"><div class="card p-5"><p>充值账户</p><p>demo</p><p>当前余额: 0.00</p></div><div class="card"><button data-testid="quick-amount-20">20</button><div><span>$</span><input class="input" inputmode="decimal" value="100"></div></div><div class="card"><div data-testid="payment-method-grid"></div></div><div data-testid="recharge-credited-row"><span>到账余额</span><span>$110.00</span></div><button class="btn w-full"><span>确认支付 ¥100.00</span></button><code>$ curl</code></div>')
  const prefix = () => page.locator('input').evaluate(el=>el.previousElementSibling.textContent)
  await page.waitForFunction(()=>document.querySelector('input').previousElementSibling.textContent==='¥')
  assert.equal(await prefix(),'¥')
  await page.locator('.btn span').evaluate(el=>{el.textContent='确认支付 $100.00'})
  await page.waitForFunction(()=>document.querySelector('input').previousElementSibling.textContent==='$')
  assert.equal(await page.locator('input').inputValue(),'100')
  assert.match(await page.locator('[data-testid="recharge-credited-row"]').innerText(),/USD/)
  assert.equal(await page.locator('code').innerText(),'$ curl')
  await page.locator('.btn span').evaluate(el=>{el.textContent='确认支付 ฿100.00'})
  await page.waitForFunction(()=>document.querySelector('input').previousElementSibling.textContent==='฿')
  await page.locator('.btn span').evaluate(el=>{el.textContent='确认支付 100.00 €'})
  await page.waitForFunction(()=>document.querySelector('input').previousElementSibling.textContent==='€')
  assert.equal(await page.locator('input').inputValue(),'100')
})

test('the chariot clears the parade on tablets and all names are reachable without animation', async t => {
  const page=await open(t,'/home','<div class="max-w-6xl"><div class="terminal-container"></div></div>')
  await page.waitForSelector('#ot-rome figure')
  for(const [width,height] of [[960,768],[800,800],[768,1024],[320,568],[375,812],[1440,900]]) {
    await page.setViewportSize({width,height})
    const m=await page.evaluate(async()=>{
      await document.fonts.ready
      await Promise.all([...document.querySelectorAll('#ot-rome img')].map(i=>i.decode()))
      await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
      const pictures = [...document.querySelectorAll('#ot-rome figure')].slice(0,7)
      const chariot=document.querySelector('#ot-rome img[alt]:not([alt=""])').getBoundingClientRect()
      pictures.at(-1).scrollIntoView({inline:'end',block:'nearest',behavior:'instant'})
      return [chariot.bottom<=pictures[0].getBoundingClientRect().top+1,pictures.at(-1).getBoundingClientRect().right<=innerWidth+1,document.documentElement.scrollWidth<=innerWidth]
    })
    assert.deepEqual(m,[true,true,true],String(width))
  }
})

const stats={today_actual_cost:120,today_cost:140,today_requests:400,today_tokens:123456,average_duration_ms:900,rpm:4,tpm:5040,total_accounts:5,normal_accounts:3,ratelimit_accounts:1,error_accounts:1}
test('mobile dashboard prioritizes health, formats yesterday and recovers from a failed range', async t=>{
  let attempts=0
  const page=await open(t,'/admin/dashboard','<div class="space-y-6"></div>',u=>{
    const date=u.searchParams.get('end_date')
    if(u.pathname.endsWith('/trend')) return {json:{code:0,data:{trend:[{date,actual_cost:100}]}}}
    if (u.searchParams.get('granularity')==='day' && ++attempts===1) return {status:503,json:{code:503}}
    return {json:{code:0,data:{stats,trend:[{date:date+' 09:00',total_tokens:123456,cost:140,actual_cost:120,requests:400}],models:[]}}}
  })
  const dash=page.locator('#ot-rome')
  await dash.waitFor()
  await dash.getByText(/20(\.0)?%/).first().waitFor()
  assert.match(await dash.innerText(),/RPM/)
  assert.match(await dash.innerText(),/TPM/)
  const fix = await dash.getByText('处理',{exact:true}).first().boundingBox()
  assert.ok(fix && fix.y+fix.height<812)
  await dash.getByText('7 天',{exact:true}).first().click()
  await dash.getByRole('button',{name:'重试'}).click()
  await dash.getByText('日均花费',{exact:true}).waitFor()
  assert.match(await dash.innerText(),/17\.14/)
  assert.equal(await dash.locator('[role="alert"]').count(),0)
})

test('account density can be toggled without touching scheduling controls and survives a reload',async t=>{
  const page=await open(t,'/admin/accounts','<div class="table-page-layout"><div class="layout-section-fixed"><div class="flex-wrap-reverse"><div class="flex flex-wrap"><button class="btn btn-primary">添加账号</button></div></div></div><div class="table-wrapper"><table><tbody><tr data-row-id="1"><td><div class="flex flex-col">Claude</div></td><td><button role="switch" aria-checked="true">调度</button></td></tr></tbody></table></div></div>')
  await page.getByRole('button',{name:'紧凑模式'}).click()
  await page.reload()
  const toggle=page.getByRole('button',{name:'紧凑模式'})
  await toggle.waitFor()
  assert.equal(await toggle.getAttribute('aria-pressed'),'true')
  assert.equal(await page.getByRole('switch').getAttribute('aria-checked'),'true')
  await toggle.click()
  assert.equal(await toggle.getAttribute('aria-pressed'),'false')
})

test('first snapshot failure leaves the host dashboard available', async t => {
  const page = await open(t, '/admin/dashboard', '<div class="space-y-6">官方统计</div>', () => ({status:503,json:{code:503}}))
  await page.waitForLoadState('networkidle')
  assert.ok(await page.getByText('官方统计').isVisible())
  assert.equal(await page.locator('#ot-rome').count(),0)
})

test('zero baseline has no percentage and a long balance stays inside a narrow card', async t => {
  const page = await open(t, '/admin/dashboard', '<div class="space-y-6"></div>', u => {
    if (u.pathname.endsWith('/trend')) return {json:{code:0,data:{trend:[{date:u.searchParams.get('end_date'),actual_cost:0}]}}}
    return {json:{code:0,data:{stats:{...stats,stats_stale:true,today_actual_cost:999999999999.99},models:['claude','gpt','deepseek','gemini','qwen'].map(model => ({model,actual_cost:12.5,total_tokens:500}))}}}
  })
  await page.setViewportSize({width:320,height:568})
  await page.locator('#ot-rome .amount').waitFor()
  assert.equal(await page.locator('#ot-rome .change').count(),0)
  assert.match(await page.locator('#ot-rome').innerText(),/数据延迟/)
  assert.equal(await page.locator('#ot-rome .laurel').count(),1)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  assert.equal(await page.locator('#ot-rome .amount').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true)
})

test('an empty wallet is indicated without modifying the reported balance', async t => {
  const page = await open(t, '/purchase', '<div><div class="card p-5"><p class="text-green-600">当前余额: 0.00</p></div><div class="card"><div data-testid="payment-method-grid"></div></div></div>')
  const wallet = page.getByRole('img',{name:'余额不足'})
  await wallet.waitFor()
  assert.match(await page.locator('.card p').innerText(), /0.00 USD/)
  await page.locator('.card p').evaluate(e=>{e.textContent='当前余额: 42.50'})
  await wallet.waitFor({state:'detached'})
  await page.waitForFunction(()=>document.querySelector('.card p').innerText.includes('USD'))
  assert.equal(await page.locator('.ot-usd').count(),1)
})

test('pausing character animation persists across page loads',async t=>{
  const page=await open(t,'/home','<div class="max-w-6xl"><div class="terminal-container"></div></div>')
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.getByRole('button',{name:'暂停动画'}).click()
  await page.reload()
  await page.getByRole('button',{name:'开启动画'}).waitFor()
  assert.equal(await page.locator('.bob').first().evaluate(el=>getComputedStyle(el).animationName),'none')
  assert.equal(await page.locator('.petal').count(),0)
})

test('collapsing the desktop sidebar immediately releases page width on mobile', async t => {
  const page=await open(t,'/admin/accounts','<div>账号管理</div>')
  await page.emulateMedia({reducedMotion:'no-preference'})
  await page.setViewportSize({width:1280,height:800})
  await page.addStyleTag({content:'.transition-all{transition:all 300ms}@media(min-width:1024px){.transition-all{margin-left:256px}}'})
  await page.evaluate(()=>{
    const main=document.querySelector('main'), shell=document.createElement('div')
    shell.className='relative min-h-screen transition-all duration-300'
    main.replaceWith(shell)
    shell.appendChild(main)
    shell.getBoundingClientRect()
  })
  await page.setViewportSize({width:320,height:568})
  const duration=await page.locator('main').evaluate(el=>getComputedStyle(el.parentElement).transitionDuration)
  assert.equal(duration,'0s')
  assert.equal(await page.locator('main').evaluate(el=>el.getBoundingClientRect().width),320)
})
