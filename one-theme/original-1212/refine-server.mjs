// Local-only review server for the 12-12 theme and additive precision layer.
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
const DIST = process.argv[2]
const THEME = process.argv[3]
const REFINE = process.argv[4]
const PORT = Number(process.argv[5] || 4881)
const LOG = process.argv[6]
const MODE = process.argv[7] || 'refined'
const types = { '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.html': 'text/html', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon' }
const now = new Date().toISOString()
const user = { id: 1, username: 'demo', email: 'demo@example.test', role: 'admin', balance: 1288.5, concurrency: 5, status: 'active', allowed_groups: null, created_at: now, updated_at: now }
const page = items => ({ items, total: items.length, page: 1, page_size: 20, pages: 1 })
const keys = [1, 2, 3, 4, 5].map((id, i) => ({ id, user_id: 1, key: 'sk-mock-' + String(id).padStart(4, '0') + '-placeholder', name: ['Production', 'Staging', 'CI runner', 'Notebook', 'Old laptop'][i], group_id: 1, status: i === 2 ? 'inactive' : i === 4 ? 'expired' : 'active', quota: i === 1 ? 50 : 0, quota_used: [12.4, 18.2, 10, 0.8, 3.1][i], ip_whitelist: [], ip_blacklist: [], last_used_at: now, created_at: now, updated_at: now, current_concurrency: i % 3, group: { id: 1, name: 'Default', platform: 'anthropic', rate_multiplier: 1, status: 'active', subscription_type: 'standard' }, rate_limit_5h: 0, rate_limit_1d: 0, rate_limit_7d: 0, usage_5h: 0, usage_1d: 0, usage_7d: 0 }))
const settings = { registration_enabled: true, email_verify_enabled: false, registration_email_suffix_whitelist: [], promo_code_enabled: true, password_reset_enabled: true, invitation_code_enabled: false, turnstile_enabled: false, site_name: 'Sub2API', site_subtitle: 'AI API Gateway', doc_url: '', contact_info: '', home_content: '', purchase_subscription_enabled: true, payment_enabled: true, backend_mode_enabled: false, totp_enabled: true, model_plaza_enabled: true, passkey_enabled: true, onboarding_enabled: false, custom_menu_items: [], table_default_page_size: 20, table_page_size_options: [10, 20, 50, 100] }
const routes = {
  'GET /settings/public': settings,
  'GET /setup/status': { needs_setup: false, step: 'done' },
  'GET /auth/me': user,
  'GET /user/profile': user,
  'GET /keys': page(keys),
  'GET /groups/available': [{ id: 1, name: 'Default', platform: 'anthropic', rate_multiplier: 1, status: 'active', subscription_type: 'standard' }],
  'GET /groups/rates': {},
  'POST /usage/dashboard/api-keys-usage': { stats: Object.fromEntries(keys.map((key, i) => [key.id, { api_key_id: key.id, today_actual_cost: [0.42, 1.8, 0, 0.05, 0][i], total_actual_cost: key.quota_used }])) },
  'GET /admin/settings': settings,
  'GET /admin/settings/admin-api-key': { exists: false },
  'GET /admin/settings/admin-api-keys': { items: [] },
  'GET /admin/settings/registration-email-blacklist': { items: [] },
  'GET /admin/settings/web-search-emulation': { enabled: false, providers: [] },
  'GET /admin/settings/email-templates': { events: [], locales: ['zh', 'en'], templates: [], placeholders: [] },
  'GET /admin/groups/all': [],
  'GET /admin/backups/s3-config': { endpoint: '', region: '', bucket: '', access_key_id: '', prefix: '', force_path_style: false },
  'GET /admin/backups/image-storage': { config: { enabled: false, reuse_backup_s3: true, bucket: '', prefix: '', public_base_url: '', presign_expiry_hours: 24, max_download_bytes: 0, endpoint: '', region: '', access_key_id: '', force_path_style: false }, secret_configured: false },
  'GET /admin/backups/schedule': { enabled: false, cron_expr: '0 3 * * *', retain_days: 30, retain_count: 10 },
  'GET /admin/backups': { items: [] },
  'GET /usage/dashboard/stats': { total_api_keys: 6, active_api_keys: 4, total_requests: 128430, total_input_tokens: 92000000, total_output_tokens: 21000000, total_cache_creation_tokens: 1000000, total_cache_read_tokens: 3000000, total_tokens: 117000000, total_cost: 342.18, total_actual_cost: 298.4, today_requests: 1820, today_input_tokens: 1200000, today_output_tokens: 300000, today_tokens: 1500000, today_cost: 12.34, today_actual_cost: 10.02, average_duration_ms: 1830, rpm: 12, tpm: 42000 },
  'GET /admin/dashboard/stats': { total_users: 312, today_new_users: 7, active_users: 58, hourly_active_users: 9, stats_updated_at: now, stats_stale: false, total_api_keys: 820, active_api_keys: 611, total_accounts: 42, normal_accounts: 37, error_accounts: 2, ratelimit_accounts: 2, overload_accounts: 1, total_requests: 9812345, total_input_tokens: 3100000000, total_output_tokens: 800000000, total_cache_creation_tokens: 10000000, total_cache_read_tokens: 200000000, total_tokens: 4100000000, total_cost: 18234.5, total_actual_cost: 16420.2, total_account_cost: 9000, today_requests: 45120, today_input_tokens: 20000000, today_output_tokens: 5000000, today_tokens: 25000000, today_cost: 820.4, today_actual_cost: 760.1, today_account_cost: 400, average_duration_ms: 2100, uptime: 864000, rpm: 140, tpm: 320000 },
  'GET /admin/dashboard/snapshot-v2': { generated_at: now, start_date: now.slice(0, 10), end_date: now.slice(0, 10), granularity: 'day', stats: { total_users: 312, today_new_users: 7, active_users: 58, hourly_active_users: 9, stats_updated_at: now, stats_stale: false, total_api_keys: 820, active_api_keys: 611, total_accounts: 42, normal_accounts: 37, error_accounts: 2, ratelimit_accounts: 2, overload_accounts: 1, total_requests: 9812345, total_input_tokens: 3100000000, total_output_tokens: 800000000, total_cache_creation_tokens: 10000000, total_cache_read_tokens: 200000000, total_tokens: 4100000000, total_cost: 18234.5, total_actual_cost: 16420.2, total_account_cost: 9000, today_requests: 45120, today_input_tokens: 20000000, today_output_tokens: 5000000, today_tokens: 25000000, today_cost: 820.4, today_actual_cost: 760.1, today_account_cost: 400, average_duration_ms: 2100, uptime: 864000, rpm: 140, tpm: 320000 }, trend: [], models: [{ model: 'gpt-5', requests: 88000, total_tokens: 64416000, actual_cost: 1410, cost: 1940, account_cost: 880 }, { model: 'claude-sonnet-4-6', requests: 52500, total_tokens: 38430000, actual_cost: 850.5, cost: 1155, account_cost: 525 }, { model: 'gemini-3-pro', requests: 25700, total_tokens: 18812400, actual_cost: 421.48, cost: 565.4, account_cost: 257 }], groups: [] },
  'GET /admin/dashboard/users-trend': { trend: [] },
  'GET /admin/dashboard/users-ranking': { ranking: [], total_actual_cost: 0, total_requests: 0, total_tokens: 0 },
  'GET /announcements': [], 'GET /totp/status': { enabled: false, enabled_at: null, feature_enabled: true }, 'GET /user/totp/status': { enabled: false, enabled_at: null, feature_enabled: true }, 'GET /user/passkeys': [], 'GET /user/passkey/list': [],
}
const seen = new Map()
function mock(req, res, url) { const key = req.method + ' ' + url.pathname.replace(/^\/api\/v1/, ''); seen.set(key, (seen.get(key) || 0) + 1); let data = routes[key]; if (data === undefined) data = url.searchParams.has('page') ? page([]) : req.method === 'GET' && /s$/.test(key) ? [] : {}; res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ code: 0, message: 'ok', data })) }
const server = http.createServer((req, res) => { const url = new URL(req.url, 'http://x'); if (url.pathname.startsWith('/api/')) return mock(req, res, url); let file = url.pathname.startsWith('/_theme/') ? path.join(THEME, url.pathname.slice(8)) : url.pathname === '/logo.svg' || url.pathname === '/favicon.ico' ? path.join(THEME, 'brand/one-line.svg') : path.join(DIST, url.pathname); if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(DIST, 'index.html'); let body = fs.readFileSync(file); if (file.endsWith('index.html')) { const refine = MODE === 'baseline' ? '' : '<link rel="stylesheet" href="/_theme/refine.css">'; body = Buffer.from(body.toString().replace('</head>', '<link rel="stylesheet" href="/_theme/palette.css"><link rel="stylesheet" href="/_theme/theme.css">' + refine + '<script src="/_theme/theme.js"></script></head>')) }; const ext = path.extname(file); res.writeHead(200, { 'content-type': (types[ext] || 'application/octet-stream') + (ext === '.css' || ext === '.html' || ext === '.js' ? '; charset=utf-8' : ''), 'cache-control': 'no-store' }); res.end(body) })
server.listen(PORT, '127.0.0.1', () => console.log('listening', PORT, 'refined'))
setInterval(() => { if (LOG) fs.writeFileSync(LOG, [...seen].map(([key, count]) => count + '\t' + key).join('\n')) }, 2000)
