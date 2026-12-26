import { Component, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { GlassButton } from '@/components/liquid-glass/glass-button'
import { GlassCard } from '@/components/liquid-glass/glass-card'
import { GlassCounter } from '@/components/liquid-glass/glass-counter'
import { GlassTabs } from '@/components/liquid-glass/glass-tabs'
import { FAMILY, families, slots, snapshot, previousCost, type Range, type Snapshot } from './data'
import { formatMoney } from './currency'
import './index.css'

const V = (window as { __otV?: string }).__otV, img = (n: string) => `/_theme/img/${n}.webp${V ? `?v=${V}` : ''}`
const zh = () => (localStorage.getItem('sub2api_locale') ?? navigator.language).startsWith('zh')
const L = (a: string, b: string) => (zh() ? a : b)
/** 走官方自己的链接跳转，不整页刷新 */
const go = (href: string) => { const a = document.querySelector<HTMLAnchorElement>(`a[href="${href}"]`); if (a) a.click(); else location.href = href }
function useMob(q = '(max-width: 799px)') {
  const [matches, setMatches] = useState(() => matchMedia(q).matches)
  useEffect(() => {
    const media = matchMedia(q), sync = () => setMatches(media.matches)
    media.addEventListener('change', sync)
    sync()
    return () => media.removeEventListener('change', sync)
  }, [q])
  return matches
}
const Candy = ({ children, size = 'md', onClick }: { children: ReactNode; size?: 'md' | 'lg' | 'xl'; onClick: () => void }) => <GlassButton size={size} material="tinted" className="bg-candy text-on" onClick={onClick}>{children}</GlassButton>
const PLUM = { dark: { tintColor: '#281b32', tint: 0.8, borderAlpha: 0.14 } }
const Card = ({ children, className = '' }: { children: ReactNode; className?: string }) => <GlassCard tint={0.74} blur={5} optics={PLUM} className={`rounded-[28px] text-ink! ${className}`}>{children}</GlassCard>

const CREW = FAMILY.slice(3)
const EN: Record<string, string> = { 千问: 'Qwen', 智谱: 'GLM', 豆包: 'Doubao', other: 'Other' }
const nm = (n: string) => (n === 'other' ? L('其他', 'Other') : L(n, EN[n] ?? n))

function useStill() {
  const reduced = useMob('(prefers-reduced-motion: reduce)')
  const [paused, setPaused] = useState(document.documentElement.classList.contains('ot-still'))
  const toggle = () => {
    document.documentElement.classList.toggle('ot-still', !paused)
    try { localStorage.setItem('ot_motion', paused ? 'on' : 'off') } catch { /* Session only */ }
    setPaused(!paused)
  }
  const button = !reduced && <button type="button" className="motion" onClick={toggle} aria-pressed={paused}>
    <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden><path d={paused ? 'M4 2 14 8 4 14Z' : 'M3 2h3v12H3zM10 2h3v12h-3z'} /></svg>
    {paused ? L('开启动画', 'Play motion') : L('暂停动画', 'Pause motion')}
  </button>
  return { still: reduced || paused, button }
}

function Home() {
  const m = useMob('(max-width: 767px)'), { still, button } = useStill()
  const start = () => {
    const a = document.querySelector<HTMLAnchorElement>('header a[href="/login"], header a[href$="dashboard"]')
    if (a) a.click(); else location.href = '/login'
  }
  return <section className="journey">
    {!still && <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">{Array.from({ length: m ? 6 : 12 }, (_, i) => <i key={i} className="petal" style={{ left: ((i * 37 + 12) % 104) + '%', '--t': (15 + i * 5 % 9) + 's', '--d': -i * 3.1 + 's' } as CSSProperties} />)}</div>}
    <div className="hero">
      <div className="intro">
        <h1 className={zh() ? 'title' : 'title english'}>{L('条条大路', 'All roads lead')}<br />{L('通模型', 'to models')}</h1>
        <p>{L('GPT、Claude、DeepSeek 带队，', 'Led by GPT, Claude and DeepSeek.')}<br />{L('主流模型，一个接口就能用。', 'One API for the models you use.')}</p>
        <div className="flex flex-wrap items-center gap-3"><Candy size={m ? 'lg' : 'xl'} onClick={start}>{L('出发去罗马', 'Set off for Rome')}</Candy>{button}</div>
      </div>
      <img src={img(m ? 'trio_m' : 'trio')} alt={L('Claude、GPT、DeepSeek 坐在马车上', 'Claude, GPT and DeepSeek on a chariot')} className="chariot" />
    </div>
    <div className="parade" role="region" aria-label={L('更多模型，左右滑动查看', 'More models, scroll horizontally')} tabIndex={m ? 0 : undefined}>
      {CREW.map(([id, n], i) => <figure key={id}><img src={img('s_' + id)} alt="" className="bob" style={{ animationDelay: -i * .55 + 's' }} /><figcaption>{nm(n)}</figcaption></figure>)}
    </div>
  </section>
}

const short = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(2)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K` : String(Math.round(n)))
const CURRENCY = '$'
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

function showAccounts(status: 'error' | 'rate_limited') {
  // AccountsView reads the saved filter only once at mount. Restore it in theme.js after mount.
  const key = 'account-filter-values'
  try {
    const value = JSON.stringify({ platform: '', status })
    sessionStorage.setItem('ot_account_link', JSON.stringify({ prior: localStorage.getItem(key), value }))
    localStorage.setItem(key, value)
    window.dispatchEvent(new Event('ot-accounts'))
  } catch { /* A browser blocking storage can still navigate to the list. */ }
  go('/admin/accounts')
}

function Laurel() {
  return <svg className="laurel" viewBox="0 0 64 28" role="img" aria-label={L('花费第一', 'Top spender')}>
    {[false, true].map(mirror => <g key={String(mirror)} transform={mirror ? 'translate(64 0) scale(-1 1)' : undefined} stroke="#a86513" strokeWidth="1.2" fill="#ffcf4a">
      <path d="M32 24 Q16 26 6 8 M8 12 Q0 10 2 2 Q10 4 8 12 M15 19 Q4 20 3 13 Q11 12 15 19 M16 19 Q8 13 13 6 Q20 10 16 19 M25 23 Q14 29 10 22 Q16 19 25 23 M25 22 Q16 17 20 11 Q28 13 25 22" />
    </g>)}<path fill="#ffe171" stroke="#a86513" d="m32 14 5 7-5 6-5-6Z" />
  </svg>
}

function Ranking({ models }: { models: Snapshot['models'] }) {
  const fam = families(models), five = fam.slice(0, 5), rest = fam.slice(5).reduce((a, x) => a + x.cost, 0)
  return <Card className="ranking pane">
    <div className="flex flex-wrap items-baseline justify-between gap-2"><h2>{L('谁花得最多', 'Top spenders')}</h2>{rest > 0 && <span className="text-sm text-mid">{L('其余 ', 'Others ')}{money(rest)}</span>}</div>
    {five.length ? <ol className="columns" style={{ '--count': Math.max(3, five.length) } as CSSProperties}>
      {five.map((x, i) => <li key={x.k} style={{ '--share': x.cost / five[0].cost } as CSSProperties}>
        <div className="mascot">{x.k && <img src={img('s_' + x.k)} alt="" />}{i === 0 && <Laurel />}</div>
        <div className="pillar"><div className="cap" /><div className="shaft" /><div className="cap" /></div>
        <b>{nm(x.n)}</b><span title={money(x.cost, 2)}>{money(x.cost)}</span>
      </li>)}
    </ol> : <div className="grid flex-1 place-items-center py-6 text-center"><img src={img('s_clnap')} alt="" className="h-[96px] w-auto" /><p>{L('这个时段暂无消费', 'No spend in this range yet.')}</p></div>}
  </Card>
}

function Health({ stats: st }: { stats: Snapshot['stats'] }) {
  const statuses = [
    { status: 'error', n: st.error_accounts, pic: 's_dsdown', label: L('个账号异常', 'accounts failing'), action: L('处理', 'Fix') },
    { status: 'rate_limited', n: st.ratelimit_accounts, pic: 's_clnap', label: L('个账号限流中', 'accounts rate limited'), action: L('查看', 'View') },
  ] as const
  const alerts = statuses.filter(a => a.n > 0)
  return <>
    {!!alerts.length && <div className="issues">{alerts.map(({ status, n, pic, label, action }) =>
      <Card key={status} className="issue"><img src={img(pic)} alt="" /><strong>{n} {label}</strong><Candy onClick={() => showAccounts(status)}>{action}</Candy></Card>
    )}</div>}
    <Card className="health">
      <div className="status-line"><strong>{L('账号健康', 'Accounts')}</strong>
        <span>{L('正常', 'Normal')} <b>{count(st.normal_accounts)} / {count(st.total_accounts)}</b></span>
        <span>{L('异常', 'Errors')} <b>{count(st.error_accounts)}</b></span><span>{L('限流', 'Limited')} <b>{count(st.ratelimit_accounts)}</b></span>
        {!!st.overload_accounts && <span>{L('过载', 'Overloaded')} <b>{st.overload_accounts}</b></span>}
      </div>
      <div className="status-line"><strong>{L('近 5 分钟均值', '5 min average')}</strong><span>RPM <b>{count(st.rpm)}</b></span><span>TPM <b>{count(st.tpm)}</b></span></div>
    </Card>
  </>
}
const count = (value?: number) => Number.isFinite(value) ? value!.toLocaleString('en-US') : '—'

function Dash({ first }: { first: Snapshot }) {
  const m = useMob(), { still, button } = useStill()
  const [r, setR] = useState<Range>('d'), [attempt, retry] = useState(0)
  const [current, setCurrent] = useState({ range: 'd' as Range, data: first })
  const [failed, setFailed] = useState(false)
  const [previous, setPrevious] = useState<{ day: string; value: number | null }>()
  const day = current.data.day
  useEffect(() => {
    let live = true
    previousCost(day).then(value => { if (live) setPrevious({ day, value }) }).catch(() => {})
    return () => { live = false }
  }, [day])
  useEffect(() => {
    let live = true, loading = false
    const load = async () => {
      if (loading) return
      loading = true
      try {
        const data = await snapshot(r)
        if (live) { setCurrent({ range: r, data }); setFailed(false) }
      } catch { if (live) setFailed(true) } finally { loading = false }
    }
    if (r !== current.range || attempt > 0 || current.data !== first) void load()
    const t = setInterval(() => { if (!document.hidden) void load() }, 60_000)
    return () => { live = false; clearInterval(t) }
  }, [r, attempt])
  const s = current.range === r ? current.data : null, st = current.data.stats, today = r === 'd'
  const sum = (k: 'actual_cost' | 'cost' | 'requests' | 'total_tokens') => (s?.trend ?? []).reduce((a, t) => a + t[k], 0)
  const cost = today ? st.today_actual_cost : sum('actual_cost'), list = today ? st.today_cost : sum('cost')
  const req = today ? st.today_requests : sum('requests'), tok = today ? st.today_tokens : sum('total_tokens')
  const base = previous?.day === day ? previous.value : null
  const change = today && base && base > 0 ? (cost / base - 1) * 100 : null
  const facts = [[L('请求', 'Requests'), count(req)], ['Token', short(tok)], today ? [L('平均响应', 'Avg response'), Number.isFinite(st.average_duration_ms) ? (st.average_duration_ms / 1000).toFixed(2) + 's' : '—'] : [L('日均花费', 'Per day'), money(cost / (r === 'w' ? 7 : 30), 2)]]
  const stamp = current.data.updated.toLocaleString(zh() ? 'zh-CN' : 'en-GB', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return <div className="overview">
    <Card className="summary pane">
      <div className="summary-top">
        <GlassTabs className="tabs" aria-label={L('时间范围', 'Range')} size={m ? 'sm' : 'md'} highlightClassName="bg-candy" value={r} onValueChange={value => { if (value !== r) { setFailed(false); setR(value) } }} options={[{ value: 'd', label: L('今天', 'Today') }, { value: 'w', label: L('7 天', '7 days') }, { value: 'm', label: L('30 天', '30 days') }]} />
        <div className="freshness">{st.stats_stale && <strong>{L('数据延迟', 'Stale data')}</strong>}<span>{L('更新于 ', 'Updated ')}{stamp}</span>{button}</div>
      </div>
      {failed && <div role="alert" className="retry"><span>{L('刷新失败', 'Refresh failed')}{s && L('，保留上次数据', '. Showing previous data.')}</span><button type="button" onClick={() => { setFailed(false); retry(n => n + 1) }}>{L('重试', 'Retry')}</button></div>}
      <div className="spending">
        <div className="figures" aria-live="polite">{s ? <>
          <p className="amount">{still || money(cost, 2).length > 12 ? money(cost, 2) : <>{CURRENCY}<GlassCounter value={cost} locales="en-US" format={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }} /></>}</p>
          <p>{L('实际花费 · 标准价 ', 'Spend · List ')}{money(list, 2)}</p>
          {change !== null && <p className="change">{L('较昨日全天 ', 'vs. yesterday (full day) ')}<b>{change > 0 ? '+' : ''}{change.toFixed(1)}%</b></p>}
        </> : !failed && <p role="status">{L('加载中…', 'Loading…')}</p>}</div>
        <div aria-hidden className="company">{FAMILY.map(([id], i) => <img key={id} src={img('s_' + id)} alt="" className="bob" style={{ animationDelay: -i * 1.1 + 's' }} />)}</div>
      </div>
    </Card>
    <Health stats={st} />
    {s && <div className="insights">
      <Card className="pane trend"><div className="facts">{facts.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
        <h2>{L('Token 用量', 'Token usage')}</h2><Arches w={m ? 322 : 580} h={m ? 150 : 205} data={slots(r, s.trend)} />
      </Card>
      <Ranking models={s.models} />
    </div>}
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
