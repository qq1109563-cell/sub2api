# one-theme 升级检查单

每次 sub2api 升级后，在本地构建产物上完成以下检查，再考虑部署。全程不需要改 sub2api 源码。

## 构建与配色

- [ ] 从 `one-theme/` 运行 `install -m 755 scripts/one-theme /usr/local/sbin/one-theme`。现网域名为 `one.088520.xyz`，其他站点换成自己的域名。
- [ ] 如需保存域名，在 `/etc/default/one-theme` 写入 `ONE_THEME_SITE=one.088520.xyz`。服务使用 `EnvironmentFile=-/etc/default/one-theme`，缺少文件也能 `refresh`。安装后运行 `systemctl daemon-reload && systemctl enable --now one-theme-refresh.timer`。
- [ ] 用 `sudo ONE_THEME_SITE=one.088520.xyz /usr/local/sbin/one-theme status` 核对当前状态。`status`、`on` 和 `off` 缺少域名时会提示并退出。完整还原 logo 和 favicon 的步骤见 README。

- [ ] `cd frontend && pnpm build` 通过（包括多语言检查、类型检查和 Vite 构建）。
- [ ] 用本地构建目录重算配色：`python one-theme/theme/gen_palette.py <dist目录> one-theme/theme/public/palette.css --force`。
- [ ] 检查 `palette.css` 的头部构建签名已变化，确认未读取线上地址。
- [ ] 运行 `git diff --check`，确认没有空白错误或意外二进制文件。

## 页面与主题

- [ ] 首页：浅色、深色各看一次，主按钮、终端卡、logo 和移动端没有溢出。
- [ ] 仪表盘：统计卡数字渐变只出现在数值，成功/警告/错误仍保留语义色，图表图例可读。
- [ ] 账号表：表头、固定列、横向滚动、状态徽章和金额列可读；数据多时滚动不卡。
- [ ] 充值页：自定义金额、套餐金额和订单金额的货币符号一致，切换语言后仍正常。
- [ ] 个人资料：浅色、深色各打开一次；两步验证开启/关闭弹窗和删除通行密钥弹窗的遮罩覆盖整个视口。
- [ ] 低端或窄屏设备：毛玻璃已降级为纯色面板，按钮能点，表格可横向滚动。
- [ ] 设置、渠道、风控、账号编辑页：弹窗不被卡片裁剪，输入框焦点环清晰。

金额符号回归位置（主题 JS 白名单）：顶栏 `header .group.relative` 余额按钮和下拉余额；`/dashboard` 的 `#app .card` 余额卡、今日消费卡；`/profile` 的余额卡；`/purchase` 的 `#app .card`（含 AmountInput 前缀和充值摘要）；`/orders` 的 `#app .table-container`、`.table-wrapper` 和订单卡；`/usage` 的 `#app .card`（含 UsageStatsCards 和用量表）。替换仅针对行首、空格、`/` 或 `(` 后紧跟数字的 `$`，跳过代码/Markdown，并保留含 USD 的订单行、套餐行和支付行。管理后台金额暂时保持 `$`，等待主人决定。

## 截图留档

建议保存到 `C:\Users\Administrator\AppData\Local\Temp\sub2api-theme-upgrade-screenshots\<日期>\`，命名包含页面和 `light`/`dark`，并保留升级前后同尺寸截图。

## 风险记录

- 主题通过 nginx 注入，若上游重命名语义类，需要同步选择器。
- 金额符号只处理带 `data-currency`、`data-money`、`data-amount` 或明确金额类名的节点；新增金额组件应补语义钩子。
- `:has()` 用于开关和弹窗祖先识别；旧浏览器会退化为基础样式，应在支持的浏览器中验收。

## 真实浏览器回归命令

升级后用本地构建目录执行三套回归截图（新主题、无主题、上一版主题）：

```powershell
$dist = (Resolve-Path backend/internal/web/dist).Path
$theme = (Resolve-Path one-theme/theme/public).Path
$shots = Join-Path $env:TEMP 'one-theme-shots'
$servers = @()
$servers += Start-Process node -ArgumentList @('one-theme/scripts/review-server.mjs',$dist,$theme,'4780','themed',"$env:TEMP\\one-theme-themed.log") -PassThru
$servers += Start-Process node -ArgumentList @('one-theme/scripts/review-server.mjs',$dist,$theme,'4781','plain',"$env:TEMP\\one-theme-plain.log") -PassThru
$old = Join-Path $env:TEMP 'one-theme-old'
Remove-Item $old -Recurse -Force -ErrorAction SilentlyContinue
New-Item $old -ItemType Directory | Out-Null
$oldTar = Join-Path $old 'old-theme.tar'
git archive -o $oldTar 814ce6b76 one-theme/theme/public
& "$env:SystemRoot\System32\tar.exe" -xf $oldTar -C $old
if (-not (Test-Path (Join-Path $old 'one-theme/theme/public/theme.js'))) { throw '旧主题解压失败' }
$servers += Start-Process node -ArgumentList @('one-theme/scripts/review-server.mjs',$dist,(Join-Path $old 'one-theme/theme/public'),'4782','orig',"$env:TEMP\\one-theme-orig.log") -PassThru
$env:VARIANTS='[["themed",4780],["plain",4781],["orig",4782]]'
$env:OUT=$shots
$env:PLAYWRIGHT_CORE='C:\path\to\playwright-core' # 先安装 playwright-core，或填绝对路径
$env:CHROME_EXE='C:\path\to\chrome.exe' # 必须填写 Chromium/Chrome 可执行文件
node one-theme/scripts/review-shoot.cjs
$servers | ForEach-Object { Stop-Process -Id $_.Id -Force }
```

截图完成后关闭三个本地服务，并检查 `probe.json`：2FA fixed overlay 应为 `[1440,900]`，`errors` 为空，用户侧页面的 `$数字` 应为 0（USD 订单行保留 `$20.00`），`$ curl` 保持原样，仪表盘渐变数字应包含 logo gradient。脚本通过 `PLAYWRIGHT_CORE`、`CHROME_EXE`、`OUT` 环境变量配置运行时依赖和输出目录。

主数字按卡片文案中的“余额 / balance / 今日消费 / today cost”识别；上游改了这些文案后会恢复普通大小，需要重新检查选择器。

该回归命令需要 pwsh 7 或以上版本；PowerShell 5.1 可能破坏 git archive 的二进制 tar 输出。


## 仪表盘主金额测量

主金额规则：1280px 以上，普通金额 30px；主金额（余额看数字本身，今日消费只看第一段实付金额，不含“/ 标准价”）超过 9 个字符时加 `data-ot-long`，只放大到 22px。1280px 以下保持上游 20px。

用真实接口数据测量（不要在页面里改写文字）。`BAL`、`TODAY`、`TODAYSTD` 设定余额、今日实付和今日标准价：

```powershell
$dist = (Resolve-Path backend/internal/web/dist).Path
$theme = (Resolve-Path one-theme/theme/public).Path
$m = @()
$m += Start-Process node -ArgumentList @('one-theme/scripts/review-server.mjs',$dist,$theme,'4790','themed') -PassThru
$m += Start-Process node -ArgumentList @('one-theme/scripts/review-server.mjs',$dist,$theme,'4791','plain') -PassThru
$env:BAL='123456.78'; $env:TODAY='12345.6789'; $env:TODAYSTD='23456.789'
$m += Start-Process node -ArgumentList @('one-theme/scripts/review-server.mjs',$dist,$theme,'4792','themed') -PassThru
$m += Start-Process node -ArgumentList @('one-theme/scripts/review-server.mjs',$dist,$theme,'4793','plain') -PassThru
Remove-Item Env:BAL, Env:TODAY, Env:TODAYSTD
$env:MEASURE_OUT = Join-Path $env:TEMP 'one-theme-measure'
$env:MEASURE_PLAIN = '1'   # 同时量无主题对照（浅色）
node one-theme/scripts/review-measure.cjs
$m | ForEach-Object { Stop-Process -Id $_.Id -Force }
```

输出 `measure.json`（原始数据）、`measure.md`（由 json 直接生成的表）和每格截图。合格标准：1280px 以上没有横向滚动，主金额 1 行、无截断，普通金额 30px、长金额 22px；1280px 以下与无主题对照一致。

## 液态玻璃（v15）检查

- 任何 `.fixed.inset-0` 的祖先都不能有 `backdrop-filter` / `filter` / `transform`。玻璃效果直接加在元素本身上，含固定层的元素由 theme.css 末尾的“逃逸”规则（两个 ID 优先级）清掉。新加玻璃选择器时，要同时加进逃逸规则的列表。
- 宽度 <900px、`prefers-reduced-transparency: reduce` 时一律用实底；`prefers-reduced-motion: reduce` 时没有悬停放大和弹窗升起动画。含 `table` 的卡片不做实时模糊。
- 折射（SVG 位移滤镜）只在 Chromium 的顶栏上用：theme.js 注入 `#ot-lg`，并给 html 加 `.ot-lg-svg`。其它浏览器是纯磨砂。
- 对比度用真实像素测（全页文字隐藏后截图取背景，渐变字取最不利色标），要求每段文字的第 5 百分位都 ≥4.5:1：

```powershell
# 主题服务先在 4790 起好（见上一节）
$env:CONTRAST_URL = 'http://127.0.0.1:4790'
$env:CONTRAST_OUT = Join-Path $env:TEMP 'one-theme-contrast'
node one-theme/scripts/review-contrast.cjs
```

输出 `contrast.json`（每段文字一条）和 `contrast.md`（按类别取最差的一段）。
- v16：背景光斑画在 `body::before`（z-index:-1）上，所以 `body` 和上游根容器 `#app > div.min-h-screen` 的底色必须保持透明，基础底色留在 `html` 上。上游若改了根容器的类名，光斑会被盖住，要先检查这一点。
