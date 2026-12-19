# one-theme 升级检查单

每次 sub2api 升级后，在本地构建产物上完成以下检查，再考虑部署。全程不需要改 sub2api 源码。

## 构建与配色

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

金额符号回归位置（主题 JS 白名单）：顶栏 `header .group.relative` 余额按钮和下拉余额；`/dashboard` 的 `#app .card` 余额卡、今日消费卡；`/purchase` 的 `#app .card`（含 AmountInput 前缀和充值摘要）；`/orders` 的 `#app .table-container`、`.table-wrapper` 和订单卡；`/usage` 的 `#app .card`（含 UsageStatsCards 和用量表）。新增金额组件请先放入对应结构，再扩展白名单。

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
$shots = 'C:\Users\Administrator\AppData\Local\Temp\sub2api-theme-round2-shots'
node one-theme/scripts/review-server.mjs $dist (Resolve-Path one-theme/theme/public).Path 4780 themed.log
node one-theme/scripts/review-server.mjs $dist (Resolve-Path one-theme/theme/public).Path 4781 plain.log plain
node one-theme/scripts/review-server.mjs $dist (Resolve-Path one-theme/theme/public).Path 4782 orig.log orig
$env:VARIANTS='[["themed",4780],["plain",4781],["orig",4782]]'
node one-theme/scripts/review-shoot.cjs
```

截图完成后关闭三个本地服务，并检查 `probe.json`：2FA fixed overlay 应为 `[1440,900]`，`errors` 为空，充值页/仪表盘/顶栏的 `$` 应为 0，仪表盘渐变数字应包含 logo gradient。
