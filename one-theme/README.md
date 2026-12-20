# sub2api 白色主题（one 主题）

给 [sub2api](https://github.com/Wei-Shaw/sub2api) 换外观的一套文件：白底、单色按钮、新 logo。

**sub2api 本身一行没改。** 主题由 nginx 在网页返回时插进去，所以 sub2api 升级不受影响；关掉主题就立刻恢复官方外观。

在 sub2api 0.2.28 上用过。

## 里面有什么

- `theme/public/theme.css`：主题样式（白底、卡片、按钮、输入框等）
- `theme/public/palette.css`：把官方的青绿色换成新配色，由 `gen_palette.py` 自动生成
- `theme/public/theme.js`：默认用浅色，记住用户自己切换的深浅色
- `theme/public/brand/`：logo 和网页图标（几种备选，现在用的是 `one-line.svg`）
- `theme/gen_palette.py`：读取网站正在用的 CSS，重新算配色。sub2api 升级换了样式后跑一次就行
- `scripts/one-theme`：开关命令，可以 `status` / `refresh` / `on` / `off`，必须设置 `ONE_THEME_SITE`
- `nginx/`：两段 nginx 配置，一段提供主题文件，一段把主题插进网页
- `systemd/`：定时器，每 15 分钟检查一次，sub2api 的样式变了就自动重算配色
- `pay-theme/`：可选。给 BEpusdt 收银台用的样式和中英文字，没用 BEpusdt 就不用管

## 安装（Debian/Ubuntu，sub2api 跑在本机 8080 端口）

```bash
# 1. 放文件
mkdir -p /opt/one-theme
cp -r theme/public theme/gen_palette.py /opt/one-theme/
install -m 755 scripts/one-theme /usr/local/sbin/one-theme
cp nginx/one-theme-*.conf /etc/nginx/snippets/
cp systemd/one-theme-refresh.* /etc/systemd/system/

# 2. 为实际站点设置环境变量。示例站点为 one.088520.xyz
cat >/etc/default/one-theme <<'EOF'
ONE_THEME_SITE=one.088520.xyz
EOF
export ONE_THEME_SITE=one.088520.xyz
```

3. 改你网站的 nginx 配置，在 443 的 `server { }` 里加两行：

```nginx
server {
    listen 443 ssl;
    server_name one.088520.xyz;
    # ...证书等原有配置...

    include /etc/nginx/snippets/one-theme-static.conf;   # 加这行：提供主题文件

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_set_header Accept-Encoding "";              # 加这行：让 nginx 能改写网页
        include /etc/nginx/snippets/one-theme-inject.conf;  # 加这行：把主题插进网页
        # ...原有的 proxy_set_header 等...
    }
}
```

```bash
# 4. 生成配色、打开定时器、重载 nginx
ONE_THEME_SITE=one.088520.xyz python3 /opt/one-theme/gen_palette.py http://127.0.0.1:8080 /opt/one-theme/public/palette.css --force
systemctl daemon-reload && systemctl enable --now one-theme-refresh.timer
nginx -t && systemctl reload nginx
ONE_THEME_SITE=one.088520.xyz one-theme status
```

## 常用命令

```bash
ONE_THEME_SITE=one.088520.xyz one-theme status            # 看主题开没开、配色是否最新
ONE_THEME_SITE=one.088520.xyz one-theme refresh --force   # sub2api 升级后手动重算配色
ONE_THEME_SITE=one.088520.xyz one-theme off               # 关闭主题，马上恢复官方外观
ONE_THEME_SITE=one.088520.xyz one-theme on                # 重新打开
```

## 换 logo

把 `/opt/one-theme/public/brand/one-line.svg` 换成你自己的 SVG。网页左上角和浏览器标签图标都会跟着变。

## BEpusdt 收银台（可选）

参考 `pay-theme/` 里的文件，在收银台的 nginx 配置里用 `sub_filter` 插入 `pay-brand.css` 和 `pay-brand.js`。`zh.json` / `en.json` 会替换收银台的文字。
