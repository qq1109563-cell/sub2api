# 12-12 原版 one-theme 本地基准与精修

## 运行和文件

桌面 zip 未修改，也没有在桌面解压。zip 已解到 one-theme/original-1212/sub2api-one-theme/。原版主题文件保留在 theme/public/，精修层是同目录的 refine.css。两套服务均复用工作区已有的 backend/internal/web/dist 和本地 mock 数据，未修改 sub2api 上游业务代码，未接触线上 release。

启动原版和精修服务都使用 one-theme/original-1212/refine-server.mjs，第五个参数分别为 baseline 和 refined，端口分别是 4880 和 4881。重截前先启动了 4880，并执行 Invoke-WebRequest http://127.0.0.1:4880/，得到 HTTP 200、RawContentLength 1007。原版十张截图是在这个 200 响应确认之后生成的，shots/baseline/probe.json 的十项均记录了正确路径和空 errors。

    node one-theme/original-1212/baseline-shoot.cjs
    node one-theme/original-1212/refined-shoot.cjs
    python one-theme/original-1212/compose.py
    python one-theme/original-1212/verify-collage.py

## 基准观察

- 登录页在 1440px 下表单主体宽 448px，输入框实测 382×42px，字号 14px。原版首个输入框因为截图时仍获得焦点，边框是 rgb(106,69,255)，第二个字段边框为 rgba(23,24,28,.07)。主登录按钮 382×40px，背景由渐变图层绘制，密码显示按钮位于右侧输入框内。原版字段层级清晰，但焦点环偏厚，字段标签和输入框间距偏紧。
- 首页主导航高 64px，hero 左侧标题约 112px，右侧终端卡宽约 420px。三个功能卡横向排列，卡片内容垂直留白较大，卡片之间的基线一致。原版背景为 #f4f4f1，未使用彩色光斑。主按钮采用蓝紫到粉色渐变，符合原版品牌气质。
- 仪表盘原版在本地 mock 补齐后有 13 个卡片容器，首张统计卡实测宽 268px、内边距 16px、圆角 16px。侧栏链接高 40px，顶部栏高 64px。统计卡图标、主数字和说明文字的垂直间距偏松，卡片间距与表格区的节奏不完全统一。
- API key 原版初始 mock 结构不完整，真实截图中触发 ke.value.filter is not a function 和 ke.value.map is not a function，列表显示空状态。该问题记录在 baseline/probe.json，精修服务将响应规范化为 5 条本地演示 key，并保留相同页面布局。原版列表搜索框实测 256×42px，筛选框各 160×42px，工具按钮 42px 高。
- 设置页原版有 47 个卡容器，其中部分非活动 tab 内容实际宽高为 0。设置 tab 约 120×40px。设置页在缺少备份、邮件、Web Search mock 字段时会弹出 Cannot read properties of undefined (reading map) 和 Cannot read properties of undefined (reading prefix)，精修 mock 补齐这些响应。设置页的错误 toast 会覆盖右上角内容，影响首屏层级判断。
- 原版 theme.css 33,297 字节，包含 20 处 backdrop-filter、1 个媒体查询和 331 个 !important。层叠规则较多，导致部分状态覆盖需要较高选择器优先级。
- 深色原版仍使用同一布局和品牌渐变，侧栏、顶部栏与卡片边界清楚。深色输入框和 tab 非活动文本的层级差较小，焦点环需要更明确。
- 390px 手机宽度未纳入这轮十张桌面并排图，作为未完成项保留。原版 CSS 只提供一个 max-width:640px 媒体查询，精修层增加了窄屏 tab、卡片圆角和按钮高度约束，但尚未生成手机对照图。

本次重新截图前读取了原版 theme.js。它在 ot_theme_v 不是 5 时会把 localStorage.theme 重置为 light，因此截图脚本现在同时写入 localStorage.theme 和 localStorage.ot_theme_v=5，然后等待 html 的 dark class 与目标模式一致。基准和精修 probe 都记录了 localStorage、html class、根背景、body 文字色。浅色五页为 theme=light、背景 rgb(244,244,241)、文字 rgb(74,76,85)。深色五页为 theme=dark、html class 含 dark、body 背景 rgb(11,11,13)、文字 rgb(243,244,246)。这证明深色是实际页面状态。

## 精修清单

精修层只通过注入 CSS 处理，不改业务代码和原版资源。

1. 统一字段最小高度为 42px，输入标签字号 13px、标签与字段间距 7px，提示字号 12px、上间距 5px。
2. 统一按钮最小高度为 40px，小按钮为 32px，恢复 disabled 光标语义，并给渐变主按钮补键盘焦点轮廓。
3. 统一表头高度 48px、单元格垂直内边距 14px，卡片和表格边框使用原版中性线色。
4. 统一侧栏链接最小高度 40px 和上下 2px 节奏，减少连续导航项挤压感。
5. 设置 tab 保持横向滚动，窄屏下 tab 最小宽 7rem，卡片圆角在手机降到 12px。
6. 本地 mock 补齐 API key、设置页和 dashboard snapshot 响应，消除原版演示中的数据结构错误。

## 对照图

左侧为原版，右侧为精修版，浅色和深色共十张。

| 页面 | 浅色 | 深色 |
|---|---|---|
| 登录 | shots/compare-light-login.png | shots/compare-dark-login.png |
| 首页 | shots/compare-light-home.png | shots/compare-dark-home.png |
| 仪表盘 | shots/compare-light-dashboard.png | shots/compare-dark-dashboard.png |
| API key | shots/compare-light-keys.png | shots/compare-dark-keys.png |
| 设置 | shots/compare-light-settings.png | shots/compare-dark-settings.png |

原版单张基准位于 shots/baseline/，精修单张位于 shots/refined/。原版测量与错误证据见 shots/baseline/probe.json，精修测量见 shots/refined/probe.json。

逐张检查由 verify-collage.py 完成。它读取十张合图，分别计算左右半图 RGB 均值，确认浅色左右均值首通道大于 150、深色左右均值首通道小于 180，确认左右半图均有可见页面像素，并计算顶部标题条方差。十张结果全部 pass: true，十张均为 2896×944，标题条方差均为 280.2，labelRendered: true。合图标题使用 Windows C:/Windows/Fonts/msyh.ttc，文字改为英文 Original 12-12 和 Refined 12-12，因此不会出现中文字体缺失方块。

## 资源体积

使用 Node zlib gzip level 9 计算：

| 文件 | 原版字节 | 原版 gzip | 精修字节 | 精修 gzip |
|---|---:|---:|---:|---:|
| theme.css | 33,297 | 7,085 | 33,297 | 7,085 |
| theme.js | 1,670 | 963 | 1,670 | 963 |
| palette.css | 74,944 | 7,173 | 74,944 | 7,173 |
| refine.css | 0 | 0 | 2,848 | 996 |
| 合计 | 109,911 | 15,221 | 112,759 | 16,217 |

精修注入层增加 2,848 字节，gzip 增加 996 字节，未引入 JavaScript 或 WebGL 资源。

## 验证

- node --check one-theme/original-1212/refine-server.mjs
- node --check one-theme/original-1212/baseline-shoot.cjs
- node --check one-theme/original-1212/refined-shoot.cjs
- node --check one-theme/original-1212/compare.cjs
- python one-theme/original-1212/compose.py
- git diff --check

这些命令均以退出码 0 完成。未完成项是 390px 手机宽度十张对照图，以及实体 GPU、其他浏览器下的性能测量。

本次修复后的逐张核验结果已写入 shots/verification.json。十张图片全部通过：左侧和右侧页面均可见，浅色左右 RGB 均值首通道为 242.3–246.9，深色为 15.6–32.8，均符合对应模式。十张标题条方差均为 280.2，标签使用 Windows 微软雅黑字体并改为英文 Original 12-12 / Refined 12-12，没有字体方块。4880 端口的确认命令得到 HTTP 200 后才执行 baseline-shoot.cjs。

## 精修 r2（2026-12-22，已上线）

只改 `sub2api-one-theme/theme/public/refine.css`，theme.css / palette.css / theme.js / nginx 都没动。上线时替换这一个文件，回退时换回旧的 refine.css。上文关于 refine.css 体积和精修清单的描述对应 r1。

修掉的问题和根因：

- 弹窗、下拉透底：`--glass-strong` 是 78% 透明，且嵌套的 backdrop-filter 不生效。现在表面全部实底，只有顶栏和遮罩保留模糊。
- 残留的官方青绿：palette.css 只重算主样式文件，按需加载的样式里写死了青绿（设置标签、下拉选中、日期选择、渠道标签、正文链接）。r2 第 10 节逐条覆盖。sub2api 升级后若出现新的青绿，先查这里。
- 莫名其妙的小浮块：theme.css 的 `[class*="p-2"]` 会匹配到 `gap-2`。
- 深色顶栏的黑底块、页面和卡片同色：`[class*="bg-gray-100"]` 会匹配到 `hover:bg-gray-100`；整页容器也被刷成了卡片色。
- 模型分布表最后一列被切：收小环形图、列间留白，窄卡片改上下排。

检查结果（19 个页面 × 浅色/深色，1440px，本地模拟数据；改前 → 改后）：青绿残留 6 → 0；对比度低于 3.5 的文字 352 → 0；带 backdrop-filter 的元素 326 → 48。
