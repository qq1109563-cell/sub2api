// 数据层：只读 sub2api 自己的接口，用的是当前登录者自己的令牌
export type Trend = { date: string; requests: number; total_tokens: number; cost: number; actual_cost: number }
export type Model = { model: string; requests: number; total_tokens: number; cost: number; actual_cost: number }
export type Stats = {
  today_actual_cost: number; today_cost: number; today_requests: number; today_tokens: number
  average_duration_ms: number; error_accounts: number; ratelimit_accounts: number
  total_accounts?: number; normal_accounts?: number; overload_accounts?: number
  rpm?: number; tpm?: number; stats_stale?: boolean; stats_updated_at?: string
}
export type Range = 'd' | 'w' | 'm'
export type Snapshot = { stats: Stats; trend: Trend[]; models: Model[]; updated: Date; day: string }

const DAYS: Record<Range, number> = { d: 1, w: 7, m: 30 }
const p2 = (n: number) => String(n).padStart(2, '0')
const ymd = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return d }

async function get(url: string) {
  const token = localStorage.getItem('auth_token')
  if (!token) throw new Error('not signed in')
  return fetch(url, { signal: AbortSignal.timeout(12_000), headers: { Authorization: `Bearer ${token}` } })
}
export async function previousCost(day: string): Promise<number | null> {
  const previous = new Date(day + 'T12:00:00')
  previous.setDate(previous.getDate() - 1)
  const date = ymd(previous)
  const q = new URLSearchParams({ start_date: date, end_date: date, granularity: 'day', timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })
  const response = await get(`/api/v1/admin/dashboard/trend?${q}`)
  const body = response.ok ? await response.json() : null
  const rows: Trend[] = body?.data?.trend
  if (body?.code !== 0 || !Array.isArray(rows) || !rows.length || !rows.every(t => t?.date?.startsWith(date) && Number.isFinite(t.actual_cost))) return null
  return rows.reduce((sum, t) => sum + t.actual_cost, 0)
}

export async function snapshot(r: Range): Promise<Snapshot> {
  const q = new URLSearchParams({
    start_date: ymd(daysAgo(DAYS[r] - 1)), end_date: ymd(new Date()), granularity: r === 'd' ? 'hour' : 'day',
    include_stats: 'true', include_trend: 'true', include_model_stats: 'true', include_group_stats: 'false', include_users_trend: 'false',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  })
  const url = `/api/v1/admin/dashboard/snapshot-v2?${q}`
  let res = await get(url)
  // 令牌过期由官方页面自己去换，等它换完再试一次
  if (res.status === 401) { await new Promise((f) => setTimeout(f, 2500)); res = await get(url) }
  const body = res.ok ? await res.json() : null
  const d = body?.data
  if (body?.code !== 0 || typeof d !== 'object' || !d) throw new Error(`snapshot ${res.status}`)
  const s = d.stats
  if (!s || !['today_actual_cost', 'today_cost', 'today_requests', 'today_tokens'].every((k) => Number.isFinite(s[k]))) throw new Error('snapshot stats changed')
  const trend = d.trend ?? [], models = d.models ?? []
  if (!Array.isArray(trend) || !Array.isArray(models)) throw new Error('snapshot shape changed')
  if ([...trend, ...models].some((x) => !Number.isFinite(x?.actual_cost) || !Number.isFinite(x?.total_tokens))) throw new Error('snapshot rows changed')
  if (trend.some(t => typeof t.date !== 'string' || !Number.isFinite(t.cost) || !Number.isFinite(t.requests))) throw new Error('snapshot trend changed')
  const stamp = [s.stats_updated_at, d.generated_at].find(x => typeof x === 'string' && Date.parse(x) > 0)
  return { stats: s, trend, models, updated: stamp ? new Date(stamp) : new Date(), day: q.get('end_date')! }
}
/** 补齐没有请求的时段，让每根柱子对应固定的时间 */
export function slots(r: Range, trend: Trend[]) {
  const by = new Map(trend.map((t) => [t.date.replace('T', ' ').slice(0, r === 'd' ? 13 : 10), t]))
  const keys = r === 'd' ? Array.from({ length: 24 }, (_, i) => `${ymd(new Date())} ${p2(i)}`) : Array.from({ length: DAYS[r] }, (_, i) => ymd(daysAgo(DAYS[r] - 1 - i)))
  return keys.map((k) => ({ label: r === 'd' ? `${k.slice(11)}:00` : k.slice(5), v: by.get(k)?.total_tokens ?? 0 }))
}
export const FAMILY = [
  ['claude', 'Claude', /claude/i], ['gpt', 'GPT', /gpt|codex|^o\d|dall|sora/i], ['ds', 'DeepSeek', /deepseek/i], ['qwen', '千问', /qwen|qwq/i],
  ['kimi', 'Kimi', /kimi|moonshot/i], ['minimax', 'MiniMax', /minimax|abab/i], ['gemini', 'Gemini', /gemini|gemma/i], ['grok', 'Grok', /grok/i],
  ['glm', '智谱', /glm|zhipu/i], ['doubao', '豆包', /doubao|seed/i],
] as const
/** 按厂家合并模型花费 */
export function families(models: Model[]) {
  const sum = new Map<string, { k: string; n: string; cost: number }>()
  for (const m of models) {
    const f = FAMILY.find((x) => x[2].test(m.model)), k = f?.[0] ?? '', o = sum.get(k) ?? { k, n: f?.[1] ?? 'other', cost: 0 }
    o.cost += m.actual_cost; sum.set(k, o)
  }
  return [...sum.values()].filter((x) => x.cost > 0).sort((a, b) => b.cost - a.cost)
}
