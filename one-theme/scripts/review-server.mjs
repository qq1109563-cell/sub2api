// Local review server: serves built dist, optionally injects one-theme like nginx sub_filter, mocks /api/v1.
// Env ACCT_N sets the number of mock accounts (performance check).
// Env BAL / TODAY / TODAYSTD override the dashboard balance, today actual cost and today standard cost (long-amount checks).
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'

const DIST = process.argv[2]
const THEME = process.argv[3]
const PORT = Number(process.argv[4] || 4780)
const INJECT = process.argv[5] !== 'plain'
const LOG = process.argv[6]
const types = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon' }
const now = new Date().toISOString()
const user = { id: 1, username: 'demo', email: 'demo@example.test', role: 'admin', balance: Number(process.env.BAL || 1288.5), frozen_balance: 0, concurrency: 5, status: 'active', allowed_groups: null, balance_notify_enabled: false, balance_notify_threshold: null, balance_notify_extra_emails: [], created_at: now, updated_at: now, totp_enabled: false, email_bound: true, run_mode: 'standard' }
const settings = { registration_enabled: true, email_verify_enabled: false, registration_email_suffix_whitelist: [], promo_code_enabled: true, password_reset_enabled: true, invitation_code_enabled: false, turnstile_enabled: false, site_name: 'Sub2API', site_subtitle: 'AI API Gateway', doc_url: '', contact_info: '', home_content: '', purchase_subscription_enabled: true, payment_enabled: true, backend_mode_enabled: false, linuxdo_oauth_enabled: false, version: 'dev', totp_enabled: true, model_plaza_enabled: true, passkey_enabled: true, onboarding_enabled: false, custom_menu_items: [] }
const page = (items = []) => ({ items, total: items.length, page: 1, page_size: 20, pages: 1 })
const acct = (i, st) => ({ id: i, name: `account-${i}`, platform: ['anthropic', 'openai', 'gemini'][i % 3], type: 'oauth', status: st, schedulable: i % 2 === 0, priority: 1, concurrency: 3, current_concurrency: i % 3, groups: [], group_ids: [], proxy_id: null, credentials: {}, extra: {}, created_at: now, updated_at: now, last_used_at: now, error_message: st === 'error' ? 'token expired' : '', rate_multiplier: 1 })
const routes = {
  'GET /settings/public': settings,
  'GET /setup/status': { needs_setup: false, step: 'done' },
  'GET /auth/me': { ...user, run_mode: 'standard' },
  'GET /user/profile': user,
  'GET /usage/dashboard/stats': { total_api_keys: 6, active_api_keys: 4, total_requests: 128430, total_input_tokens: 9.2e7, total_output_tokens: 2.1e7, total_cache_creation_tokens: 1e6, total_cache_read_tokens: 3e6, total_tokens: 1.17e8, total_cost: 342.18, total_actual_cost: 298.4, today_requests: 1820, today_input_tokens: 1.2e6, today_output_tokens: 3e5, today_cache_creation_tokens: 0, today_cache_read_tokens: 0, today_tokens: 1.5e6, today_cost: Number(process.env.TODAYSTD || 12.34), today_actual_cost: Number(process.env.TODAY || 10.02), average_duration_ms: 1830, rpm: 12, tpm: 42000 },
  'GET /admin/dashboard/stats': { total_users: 312, today_new_users: 7, active_users: 58, hourly_active_users: 9, stats_updated_at: now, stats_stale: false, total_api_keys: 820, active_api_keys: 611, total_accounts: 42, normal_accounts: 37, error_accounts: 2, ratelimit_accounts: 2, overload_accounts: 1, total_requests: 9812345, total_input_tokens: 3.1e9, total_output_tokens: 8e8, total_cache_creation_tokens: 1e7, total_cache_read_tokens: 2e8, total_tokens: 4.1e9, total_cost: 18234.5, total_actual_cost: 16420.2, total_account_cost: 9000, today_requests: 45120, today_input_tokens: 2e7, today_output_tokens: 5e6, today_cache_creation_tokens: 0, today_cache_read_tokens: 0, today_tokens: 2.5e7, today_cost: 820.4, today_actual_cost: 760.1, today_account_cost: 400, average_duration_ms: 2100, uptime: 864000, rpm: 140, tpm: 320000 },
  // ACCT_N=40 gives a long accounts table for the performance check (review-perf.cjs); default keeps the 6 fixed rows.
  'GET /admin/accounts': process.env.ACCT_N ? page(Array.from({ length: Number(process.env.ACCT_N) }, (_, i) => acct(i + 1, ['active', 'active', 'error', 'disabled'][i % 4]))) : page([acct(1, 'active'), acct(2, 'active'), acct(3, 'error'), acct(4, 'active'), acct(5, 'disabled'), acct(6, 'active')]),
  'GET /payment/checkout-info': { methods: { alipay: { currency: 'CNY', display_name: '支付宝', daily_limit: 0, daily_used: 0, daily_remaining: 0, single_min: 1, single_max: 10000, fee_rate: 0, available: true }, wxpay: { currency: 'CNY', display_name: '微信支付', daily_limit: 0, daily_used: 0, daily_remaining: 0, single_min: 1, single_max: 10000, fee_rate: 0, available: true } }, subscription_usd_to_cny_rate: 0, global_min: 1, global_max: 10000, balance_disabled: false, balance_recharge_multiplier: 1, recharge_fee_rate: 0, help_image_url: '', stripe_publishable_key: '', plans: [ { id: 1, group_id: 1, group_name: 'Pro', name: 'USD 计价套餐', description: 'plan priced in USD', price: 29, original_price: 39, currency: 'USD', validity_days: 30, validity_unit: 'day', features: ['$5/day quota'], for_sale: true, sort_order: 1, daily_limit_usd: 5, weekly_limit_usd: 30, monthly_limit_usd: 100 } ], help_text: '$ curl https://api.example.test/v1/messages', amount_options: [10, 50, 100, 200, 500], currency: 'CNY' },
  'GET /totp/status': { enabled: false, enabled_at: null, feature_enabled: true },
  'GET /user/totp/status': { enabled: false, enabled_at: null, feature_enabled: true },
  'GET /user/passkeys': [], 'GET /user/passkey/list': [],
  'GET /announcements': [],
  'GET /payment/orders/my': page([
    { id: 11, user_id: 1, amount: 100, pay_amount: 100, currency: 'CNY', fee_rate: 0, payment_type: 'alipay', out_trade_no: 'T1', status: 'COMPLETED', order_type: 'balance', created_at: now, expires_at: now, refund_amount: 0 },
    { id: 12, user_id: 1, amount: 20, pay_amount: 20, currency: 'USD', fee_rate: 0, payment_type: 'stripe', out_trade_no: 'T2', status: 'COMPLETED', order_type: 'balance', created_at: now, expires_at: now, refund_amount: 0 }]),
  'GET /payment/plans': [ { id: 1, group_id: 1, group_name: 'Pro', name: 'USD 计价套餐', description: 'plan priced in USD', price: 29, original_price: 39, currency: 'USD', validity_days: 30, validity_unit: 'day', features: ['$5/day quota'], for_sale: true, sort_order: 1, daily_limit_usd: 5, weekly_limit_usd: 30, monthly_limit_usd: 100 } ],

}
const seen = new Map()
function mock(req, res, url) {
  const p = url.pathname.replace(/^\/api\/v1/, '')
  const key = `${req.method} ${p}`
  seen.set(key, (seen.get(key) || 0) + 1)
  let data = routes[key]
  if (data === undefined) {
    if (/\/(list|logs|history)$/.test(p) || url.searchParams.has('page') || url.searchParams.has('page_size')) data = page([])
    else if (req.method === 'GET') data = /s$/.test(p) ? [] : {}
    else data = {}
  }
  res.writeHead(200, { 'content-type': 'application/json' })
  res.end(JSON.stringify({ code: 0, message: 'ok', data }))
}
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x')
  if (url.pathname.startsWith('/api/')) return mock(req, res, url)
  let file
  if (INJECT && url.pathname.startsWith('/_theme/')) file = path.join(THEME, url.pathname.slice(8))
  else if (INJECT && (url.pathname === '/logo.svg' || url.pathname === '/favicon.ico')) file = path.join(THEME, 'brand/one-line.svg')
  else file = path.join(DIST, url.pathname)
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html')
  let body = fs.readFileSync(file)
  const ext = path.extname(file)
  if (file.endsWith('index.html') && INJECT) body = Buffer.from(body.toString().replace('</head>', '<link rel="stylesheet" href="/_theme/palette.css"><link rel="stylesheet" href="/_theme/theme.css"><script src="/_theme/theme.js"></script></head>'))
  res.writeHead(200, { 'content-type': (types[ext] || 'application/octet-stream') + (ext === '.css' || ext === '.html' || ext === '.js' ? '; charset=utf-8' : ''), 'cache-control': 'no-store' })
  res.end(body)
})
server.listen(PORT, '127.0.0.1', () => console.log('listening', PORT, INJECT ? 'themed' : 'plain'))
setInterval(() => { if (LOG) fs.writeFileSync(LOG, [...seen].map(([k, v]) => `${v}\t${k}`).join('\n')) }, 2000)
