import { Component, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassCard } from '@/components/liquid-glass/glass-card'
import { GlassCounter } from '@/components/liquid-glass/glass-counter'
import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { FAMILY, families, slots, snapshot, type Range, type Snapshot } from './data'
import { formatMoney, getConfiguredCurrencySymbol } from './currency'
import './index.css'

const V = (window as { __otV?: string }).__otV, img = (n: string) => `/_theme/img/${n}.webp${V ? `?v=${V}` : ''}`
const zh = () => (localStorage.getItem('sub2api_locale') ?? navigator.language).startsWith('zh')
const L = (a: string, b: string) => (zh() ? a : b)
/** 走官方自己的链接跳转，不整页刷新 */
const go = (href: string) => { const a = document.querySelector<HTMLAnchorElement>(`a[href="${href}"]`); if (a) a.click(); else location.href = href }
const useMob = (q = '(max-width: 799px)') => { const [m, s] = useState(matchMedia(q).matches); useEffect(() => { const l = matchMedia(q), f = () => s(l.matches); l.addEventListener('change', f); return () => l.removeEventListener('change', f) }, []); return m }
const Candy = ({ children, size = 'md', onClick }: { children: ReactNode; size?: 'md' | 'lg' | 'xl'; onClick: () => void }) => <GlassButton size={size} material="tinted" className="bg-candy text-on" onClick={onClick}>{children}</GlassButton>
const PLUM = { dark: { tintColor: '#281b32', tint: 0.8, borderAlpha: 0.14 } }
const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => <GlassCard tint={0.74} blur={5} optics={PLUM} className={`rounded-[28px] text-ink! ${className}`}>{children}</GlassCard>

const CREW = FAMILY.slice(3)
const EN: Record<string, string> = { 千问: 'Qwen', 智谱: 'GLM', 豆包: 'Doubao', other: 'Other' }
const nm = (n: string) => (n === 'other' ? L('其他', 'Other') : L(n, EN[n] ?? n))

function Home() {
  const m = useMob(), mid = useMob('(max-width: 1023px)'), start = () => { const a = document.querySelector<HTMLAnchorElement>('header a[href="/login"], header a[href$="dashboard"]'); if (a) a.click(); else location.href = '/login' }
  const row = (k: number) => <div key={k} aria-hidden={k > 0} className={m ? 'flex shrink-0 gap-1 pr-1' : 'flex w-full justify-between'}>{CREW.map(([id, n], i) => <figure key={id} className="text-center"><img src={img(`s_${id}`)} alt="" className="bob mx-auto h-[128px] w-auto max-w-none md:h-[21vh] md:max-h-[214px]" style={{ animationDelay: `${-i * .55}s` }} /><figcaption className="mt-1 text-[14px] font-semibold md:text-[15px]">{nm(n)}</figcaption></figure>)}</div>
  return <section className="relative h-[calc(100svh-68px)] min-h-[700px] w-full overflow-hidden">
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">{Array.from({ length: m ? 6 : 12 }, (_, i) => <i key={i} className="petal" style={{ left: `${(i * 37 + 12) % 104}%`, '--t': `${15 + (i * 5) % 9}s`, '--d': `${-i * 3.1}s` } as CSSProperties} />)}</div>
    <img src={img(m ? 'trio_m' : 'trio')} alt={L('Claude、GPT、DeepSeek 坐在马车上', 'Claude, GPT and DeepSeek on a chariot')} className="absolute h-auto w-auto max-w-none" style={m ? { height: 'min(216px, 54vw)', right: 4, bottom: 178 } : mid ? { height: '44vw', right: 24, top: 330 } : { height: 'min(53vh, (100vw - 480px) * .56)', right: 64, top: '4vh' }} />
    {m ? <div className="absolute inset-x-0 bottom-2 overflow-hidden pt-3"><div className="march flex w-max">{row(0)}{row(1)}</div></div> : <div className="absolute inset-x-14 bottom-3">{row(0)}</div>}
    <div className="relative z-2 px-5 pt-1 md:px-14 md:pt-3"><h1 className={`title leading-[1.1] ${zh() ? 'text-[66px] md:text-[88px]' : 'text-[46px] md:text-[72px]'}`}>{L('条条大路', 'All roads lead')}<br />{L('通模型', 'to models')}</h1>
      <p className="mt-2 text-[16px] leading-relaxed font-medium md:mt-3 md:text-[19px]">{L('GPT、Claude、DeepSeek 带队，', 'Led by GPT, Claude and DeepSeek.')}<br />{L('主流模型，一个接口就能用。', 'One API for the models you use.')}</p>
      <div className="mt-3.5 md:mt-5"><Candy size={m ? 'lg' : 'xl'} onClick={start}>{L('出发去罗马', 'Set off for Rome')}</Candy></div></div>
  </section>
}

const short = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(Math.round(n)))
const CURRENCY = getConfiguredCurrencySymbol()
const money = (n: number, d = n < 100 ? 2 : 0) => formatMoney(n, CURRENCY, d)

function Arches({ w, h, data }: { w: number; h: number; data: { label: string; v: number }[] }) {
  const n = data.length, slot = w / n, b = Math.min(34, slot * .76), max = Math.max(...data.map((d) => d.v)), top = data.findIndex((d) => d.v === max), total = data.reduce((sum, d) => sum + d.v, 0)
  const x = (i: number) => i * slot + slot / 2, ticks = [0, Math.floor((n - 1) / 2), n - 1]
  const tx = Math.min(w - 26, Math.max(26, x(top)))
  const summary = max > 0 ? L(`Token 用量走势，共 ${short(total)}，最高时段 ${data[top]!.label}，${short(max)}`, `Token usage, ${short(total)} total, peak at ${data[top]!.label} with ${short(max)}`) : L('Token 用量走势，暂无数据', 'Token usage, no data yet')
  return <svg viewBox={`0 0 ${w} ${h + 26}`} className="block h-auto w-full" role="img" aria-label={summary}>
    {max > 0 && data.map((d, i) => { const q = d.v / max * (h - 24), ry = Math.min(b / 2, q); return q > 0 && <path key={d.label} d={`M${x(i) - b / 2} ${h}V${h - q + ry}a${b / 2} ${ry} 0 0 1 ${b} 0V${h}Z`} style={{ fill: i === top ? 'var(--candy)' : 'var(--candy-soft)' }}><title>{`${d.label}  ${short(d.v)}`}</title></path> })}
    <path d={`M0 ${h + 1}H${w}`} strokeWidth="2.5" strokeLinecap="round" style={{ stroke: 'var(--ink3)' }} />
    {max > 0 && <text x={tx} y={h - (h - 24) - 8} fontSize="14" fontWeight="600" textAnchor="middle" style={{ fill: 'var(--title)' }}>{short(max)}</text>}
    {ticks.map((t, i) => <text key={t} x={i === 0 ? 0 : i === 2 ? w : x(t)} y={h + 22} fontSize="13" textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'} style={{ fill: 'var(--ink2)' }}>{data[t]!.label}</text>)}
  </svg>
}

function Dash({ first }: { first: Snapshot }) {
  const m = useMob(), [r, setR] = useState<Range>('d'), [all, setAll] = useState<Partial<Record<Range, Snapshot>>>({ d: first })
  useEffect(() => {
    let live = true
    const load = () => snapshot(r).then((s) => { if (live) setAll((o) => ({ ...o, [r]: s })) }).catch(() => {})
    if (!all[r]) load()
    const t = setInterval(() => { if (!document.hidden) load() }, 60_000)
    return () => { live = false; clearInterval(t) }
  }, [r]) // eslint-disable-line
  const s = all[r], st = (all[r] ?? first).stats!, today = r === 'd'
  const sum = (k: 'actual_cost' | 'cost' | 'requests' | 'total_tokens') => (s?.trend ?? []).reduce((a, t) => a + (t[k] || 0), 0)
  const cost = today ? st.today_actual_cost : sum('actual_cost'), list = today ? st.today_cost : sum('cost')
  const req = today ? st.today_requests : sum('requests'), tok = today ? st.today_tokens : sum('total_tokens')
  const fam = families(s?.models ?? []), five = fam.slice(0, 5), rest = fam.slice(5).reduce((a, x) => a + x.cost, 0), mx = Math.max(...five.map((x) => x.cost), 1e-9)
  const facts: [string, string][] = [[L('请求', 'Requests'), req.toLocaleString('en-US')], ['Token', short(tok)], today ? [L('平均响应', 'Avg response'), `${(st.average_duration_ms / 1000).toFixed(2)}s`] : [L('日均花费', 'Per day'), money(cost / (r === 'w' ? 7 : 30), 2)]]
  const alerts = [[st.error_accounts, 's_dsdown', L('个账号出错', 'accounts failing'), L('她饿趴了，去看看原因', 'Out of fuel. See why.')], [st.ratelimit_accounts, 's_clnap', L('个账号限流中', 'accounts rate limited'), L('先睡一会儿，到点自动恢复', 'Napping until the limit resets.')]].filter((x) => (x[0] as number) > 0) as [number, string, string, string][]
  const crew = m ? ['claude', 'gpt', 'ds', 'qwen', 'gemini'] : FAMILY.map((x) => x[0])
  return <div className="mb-6" data-loading={!s || undefined}>
    <div className="relative h-[262px] md:h-[212px]"><Card className="absolute! inset-x-0 bottom-0 h-full p-5 md:h-[184px] md:px-8 md:py-6">
      <GlassTabs className="tabs" aria-label={L('时间范围', 'Range')} size="md" highlightClassName="bg-candy" value={r} onValueChange={setR} options={[{ value: 'd', label: L('今天', 'Today') }, { value: 'w', label: L('7 天', '7 days') }, { value: 'm', label: L('30 天', '30 days') }]} />
       <p className="mt-1 text-[44px] leading-[1.2] font-bold tracking-[-.035em] md:text-[52px]" aria-live="polite">{s ? <>{CURRENCY}<GlassCounter value={cost} locales="en-US" format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }} /></> : '…'}</p>
       <p className="text-[15px] text-mid">{L('花费，标准价 ', 'Spent. List price ')}{s ? money(list, 2) : '…'}</p></Card>
      <div aria-hidden className="pointer-events-none absolute right-2 bottom-1 flex items-end md:right-6 md:bottom-2">{crew.map((k, i) => <img key={k} src={img(`s_${k}`)} alt="" className="bob -ml-7 h-[min(104px,26vw)] w-auto max-w-none md:-ml-[3.3vw] md:h-[min(172px,9.6vw)] min-[1800px]:-ml-14" style={{ animationDelay: `${-i * 1.1}s` }} />)}</div></div>
    <div className="mt-3 grid gap-3 md:mt-4 md:gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
      <Card className="p-5 md:p-6"><div className="mb-4 flex justify-between md:justify-start md:gap-11">{facts.map(([a, b]) => <div key={a}><p className="text-[14px] text-mid">{a}</p><p className="text-[21px] leading-tight font-semibold tracking-[-.02em] md:text-[27px]">{s ? b : '…'}</p></div>)}</div><Arches w={m ? 322 : 640} h={m ? 150 : 236} data={slots(r, s?.trend ?? [])} /></Card>
       <Card className="flex flex-col p-5 md:p-6"><div className="flex items-baseline justify-between gap-3"><h2 className="text-[17px] font-semibold">{L('谁花得最多', 'Top spenders')}</h2>{rest > 0 && <span className="text-[14px] text-mid">{L('其余 ', 'Others ')}{money(rest)}</span>}</div>
         {five.length ? <div className="mt-auto grid min-h-[292px] items-end pt-2" style={{ gridTemplateColumns: `repeat(${Math.max(3, five.length)}, minmax(0, 1fr))` }}>{five.map((x) => <div key={x.k} className="mx-auto w-full max-w-[96px] min-w-0 text-center">{x.k && <div className="relative z-1 -mb-5 flex justify-center md:-mb-6"><img src={img(`s_${x.k}`)} alt="" className="h-[88px] w-auto max-w-none shrink-0 md:h-[106px]" /></div>}<div className="cap mx-1" /><div className="shaft mx-2.5" style={{ height: x.cost / mx * 128 }} /><div className="cap mx-1.5" /><p className="mt-2 text-[13px] leading-tight font-semibold md:text-[14px]">{nm(x.n)}<br /><span className="font-normal text-mid">{money(x.cost)}</span></p></div>)}</div>
          : <div className="grid flex-1 place-items-center py-6 text-center"><div><img src={img('s_clnap')} alt="" className="mx-auto h-[96px] w-auto" /><p className="mt-3 text-[15px] text-mid">{s ? L('还没有人出发，来第一个请求就有了', 'No requests in this range yet.') : L('正在数金币…', 'Counting coins…')}</p></div></div>}</Card></div>
    {alerts.length > 0 && <div className={`mt-3 grid gap-3 md:mt-4 md:gap-4 ${alerts.length > 1 ? 'md:grid-cols-2' : ''}`}>{alerts.map(([n, pic, t, d]) => <Card key={pic} className="flex h-[92px] items-center gap-3.5 px-4 md:px-5"><img src={img(pic)} alt="" className="h-[58px] w-auto md:h-[72px]" /><div className="min-w-0 flex-1"><p className="text-[16px] font-semibold">{n} {t}</p><p className="text-[14px] text-mid">{d}</p></div><Candy onClick={() => go('/admin/accounts')}>{pic === 's_clnap' ? L('查看', 'View') : L('处理', 'Fix')}</Candy></Card>)}</div>}
  </div>
}

/* ---------- 挂载：出任何问题就撤掉自己，露出官方页面 ---------- */
const html = document.documentElement
class Guard extends Component<{ children: ReactNode; fail: () => void }, { bad: boolean }> {
  state = { bad: false }
  static getDerivedStateFromError() { return { bad: true } }
  componentDidCatch() { setTimeout(this.props.fail) }
  render() { return this.state.bad ? null : this.props.children }
}
function Ready({ children, on }: { children: ReactNode; on: () => void }) { useEffect(on, []); return children } // eslint-disable-line
let now: { host: HTMLElement; root: Root; page: string; lang: boolean } | null = null, busy = false
const given = new Set<string>()
function drop() { html.classList.remove('ot-rome-home', 'ot-wait'); if (!now) return; const n = now; now = null; n.root.unmount(); n.host.remove() }
function put(page: string, parent: Element, before: Element | null, node: ReactNode, ready: () => void) {
  drop()
  const host = document.createElement('div'); host.id = 'ot-rome'
  parent.insertBefore(host, before)
  const root = createRoot(host); now = { host, root, page, lang: zh() }
  root.render(<Guard fail={() => { given.add(page); drop() }}><Ready on={ready}>{node}</Ready></Guard>)
}
async function check() {
  if (now && !now.host.isConnected) drop()
  const path = location.pathname.replace(/\/$/, '')
  if (now && (now.page !== path || now.lang !== zh())) drop()
  if (now || busy || given.has(path)) return
  if (path === '/home') {
    const main = document.querySelector('main:has(.terminal-container)')
    if (main) put(path, main, null, <Home />, () => { html.classList.add('ot-rome-home'); html.classList.remove('ot-wait') })
  } else if (path === '/admin/dashboard') {
    if (!document.querySelector('main > .space-y-6')) return
    busy = true
    try {
      const first = await snapshot('d'), box = document.querySelector('main > .space-y-6')
      if (box && location.pathname.replace(/\/$/, '') === path) put(path, box.parentElement!, box, <Dash first={first} />, () => {})
    } catch (e) { given.add(path); console.warn('[one-theme] 改用官方仪表盘：', e) } finally { busy = false }
  }
}
let queued = false
const tick = () => { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; void check() }) } }
new MutationObserver(tick).observe(html, { childList: true, subtree: true })
tick()
