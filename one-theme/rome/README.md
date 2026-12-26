# 条条大路通模型

给 [sub2api](https://github.com/Wei-Shaw/sub2api) 换的一套二次元外观：浅蓝天、糖果粉、液态玻璃，十位“模型娘”坐着罗马马车出场。

![首页](preview/home.webp)
![仪表盘（演示数据）](preview/dashboard.webp)
![账号管理（演示数据）](preview/accounts.webp)
![深色仪表盘（演示数据）](preview/dashboard-dark.webp)

## 特点

- **不改 sub2api 一行代码。** 由 nginx 把样式和脚本插进网页，去掉那段配置就恢复原样。
- **数据是真的。** 仪表盘上半部分读 sub2api 自己的接口，用的是当前登录者自己的令牌，不往别处发数据。原来的统计卡、筛选、图表都保留在下面。
- **对不上就退回官方页面。** sub2api 升级后如果接口或页面结构变了，新画面会自动撤掉。
- 支持深色模式、手机、中英文和“减少动态效果”。
- 手机首页角色可横向滑动。首页与仪表盘可暂停角色动画，系统已开启减少动态效果时自动停用。
- 仪表盘按实际美元花费汇总，用今天截至当前的消费与昨日全天对比。RPM 和 TPM 是近 5 分钟均值。异常和限流可进入对应筛选，官方账号页读取筛选后还原浏览器原偏好。
- 账号列表按平台与状态显示头像。容量中有正在处理的请求时显示工作标记，限流和异常沿用官方倒计时与错误详情。紧凑模式保存在当前浏览器。
- 充值金额前缀跟随支付确认按钮。余额、赠送与到账使用 USD，金额和优惠沿用官方报价。

在 sub2api 0.2.32 上使用。Chromium 和 WebKit 内核测过，Firefox 没测。

## 文件

- `theme/public/theme.css`：全站换肤，改颜色只改开头的变量
- `theme/public/theme.js`：深浅色、背景、账号头像、图表配色，按需加载 `rome.js`
- `theme/public/rome.js`、`rome.css`：首页和仪表盘，由 `app/` 编译得到
- `theme/gen_palette.py`：读取网站正在用的 CSS，生成 `palette.css`
- `theme/public/refine.css`：空文件，只为兼容旧的注入配置
- `app/`：React 19 + Tailwind CSS 4 源码

## 一键安装（推荐）

适用于全新的 Debian 12/13、Ubuntu 22.04/24.04，用 root 运行。装好就是“sub2api 官方程序 + 这套界面 + 每天自动更新”。

有域名（先把域名解析到这台服务器，放行 80 和 443 端口），会自动申请 HTTPS 证书：

```bash
curl -fsSL https://raw.githubusercontent.com/qq1109563-cell/sub2api/main/one-theme/install.sh -o install.sh && bash install.sh 你的域名
```

没有域名，用 IP 访问：

```bash
curl -fsSL https://raw.githubusercontent.com/qq1109563-cell/sub2api/main/one-theme/install.sh -o install.sh && bash install.sh
```

- 装完会显示网址、管理员和初始密码，登录后马上改密码。
- 装过 sub2api 的机器会拒绝运行，不会覆盖。中途断了，重新运行同一条命令就能接着装。
- 自动更新前会停机备份数据库，新版不正常就自动退回。备份在 `/root/sub2api-backups`，留 5 份。立即更新：`systemctl start sub2api-update`；关掉自动更新：`systemctl disable --now sub2api-update.timer`。
- 没装 Docker 时，会用 Docker 官方脚本安装；有域名时，会代你同意 Let's Encrypt 的服务条款。

## 用现成镜像安装（暂不可用）

> 镜像还没有发布，等仓库的 Actions 恢复后才能用。现在请用上面的一键安装。

镜像 `ghcr.io/qq1109563-cell/sub2api-rome` 是“官方版本 + 这套界面”，只有 x86-64（amd64）版。在新服务器的空目录里执行：

```bash
curl -fsSLO https://raw.githubusercontent.com/Wei-Shaw/sub2api/main/deploy/docker-compose.yml
curl -fsSL https://raw.githubusercontent.com/Wei-Shaw/sub2api/main/deploy/.env.example -o .env
curl -fsSLO https://raw.githubusercontent.com/qq1109563-cell/sub2api/main/one-theme/rome/install/docker-compose.override.yml
sed -i "s/^POSTGRES_PASSWORD=.*/POSTGRES_PASSWORD=$(openssl rand -hex 24)/" .env
chmod 600 .env
docker compose up -d
```

默认端口 8080。没在 `.env` 里填管理员密码的话，用 `docker compose logs sub2api` 看自动生成的。

更新：先备份数据库，再执行 `docker compose pull && docker compose up -d`。要退回，把 override 里的 `latest` 改成旧版本号。

用这个镜像就不要再配 nginx 主题注入，否则会加载两遍。后台只提示新版本，不显示“一键更新”，因为它会换回官方程序。

### 怎么跟进官方更新

`.github/workflows/rome-image.yml` 每天检查官方新版本，自动打包、测试、发布。官方改动对不上或测试没过就不发布，并开 issue 提醒。每次发布的 Release 附有对应的完整源码。

## 用 nginx 给官方版套界面

服务器步骤见上一级的 [README](../README.md)，把其中的 `theme/` 换成 `rome/theme/`。上传后执行一次：

```bash
one-theme refresh --force
```

上传前先备份 `/opt/one-theme`，回退就是把备份拷回去。

旧版充值页面没有支付方式选择器时，可给 `html` 设置 `data-ot-currency`，或设置 `localStorage.ot_currency` 作为金额符号的后备配置。主题不换算金额。

### nginx 主题自动更新（可选）

适用于使用本目录静态文件、独立调色板和本机 HTTPS 的 Linux 服务器。先确认信任 `qq1109563-cell/sub2api` 的 `main` 分支，分支上的浏览器脚本会在本站运行。只有发布者手动安装或更换更新器和 systemd 单元。服务从 GitHub 获取最新提交号，按完整提交号获取清单和有变化的资源。清单和资源在同一仓库，校验可以发现文件损坏或版本混用，无法防御仓库本身被篡改。

在仓库根目录执行以下命令，把域名换成本站实际域名。首次安装前保留原有 `/opt/one-theme/public` 的备份。

```bash
install -m 0644 one-theme/scripts/one-theme-rome.py /usr/local/sbin/
install -m 0644 one-theme/systemd/one-theme-rome.{service,timer} /etc/systemd/system/
printf 'ONE_THEME_SITE=%s\n' theme.example.com > /etc/default/one-theme-rome
systemctl daemon-reload
python3 -I /usr/local/sbin/one-theme-rome.py --site theme.example.com --check
systemctl start one-theme-rome.service && systemctl enable --now one-theme-rome.timer
journalctl -u one-theme-rome.service -n 20 --no-pager
```

每 15 分钟左右检查一次。注入关闭时跳过。有变化时按 `theme/manifest.json` 核验 SHA-256、资源版本和 CSS 引用，保留服务器调色板和清单外的文件，再用 Linux 的 `renameat2` 一次交换目录。检查本机 HTTPS 的首页注入和关键资源哈希，失败时立即换回。进程在切换时被中断，下次启动会先恢复。默认保留最近五个备份，路径见服务日志中的 `Backup`。

手动回退时先用 `systemctl disable --now one-theme-rome.timer` 暂停更新，确认本次服务已结束。核对日志中要恢复的 `/opt/one-theme/.rome-updates/backup-*`，保留当前目录副本后恢复该备份，执行 `one-theme refresh --force` 再检查站点。主分支修复前保持暂停。后端镜像及调色板定时器独立运行。

## 改界面

```bash
cd app
npm install
npm run build   # 输出到 ../theme/public/rome.js 和 rome.css
python stamp.py
```

发布时一起提交源码、编译产物和 `theme/manifest.json`。用 `python -B test/test_update.py` 做离线更新测试，Linux 会实际验证目录交换。

使用 Node.js 22.14 或更新版本运行 `node --experimental-strip-types --test test/*.test.*`。充值页测试需要 Playwright 和 Chromium，可按上级目录的升级检查清单设置 `PLAYWRIGHT_CORE` 指向已安装的 playwright-core。

## 来源和许可

- 代码：沿用本仓库的许可证。
- 液态玻璃组件 `app/src/components/liquid-glass/`：来自 [bilalgursen/liquid-glass](https://github.com/bilalgursen/liquid-glass)，MIT，见 `licenses/`。改动：减轻了按钮的内阴影，只保留用到的组件。
- 字体：Outfit、站酷快乐体（只保留了标题用字），SIL OFL 1.1，见 `licenses/`。

**`theme/public/img/` 和 `preview/` 里的图片不在上述许可范围内。**

- 图片由 AI 生成，人物设计参考了社区流传的模型娘化形象，不是官方形象，和 OpenAI、Anthropic、深度求索等公司没有关系。
- DeepSeek 鲸鱼娘原设：上善无形；女仆版：ZipZipPipe，标注为 CC BY-NC-SA 4.0（要署名、不可商用、相同方式共享）。其他几位多参考 ZipZipPipe 的设计，没有找到明确的授权说明。
- 所以这些图片**没有授予任何使用许可**。要用在自己的站点，尤其是商业站点，请先取得原作者同意，或换成自己的图（文件名保持一致即可）。
- 原作者如果不希望图片出现在这里，提 issue 就会移除。
- 各模型名称和商标归各自公司所有。
