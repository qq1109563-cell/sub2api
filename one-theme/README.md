# sub2api 白色主题（one 主题）

给 [sub2api](https://github.com/Wei-Shaw/sub2api) 换外观的一套文件：白底、单色按钮、新 logo。

**sub2api 本身一行没改。** nginx 在返回的 HTML 里注入主题的 CSS 和 JS。`one-theme off` 停止注入。logo 和 favicon 由单独的 nginx 配置覆盖，完整恢复见下文。

在 sub2api 0.2.28 上用过。

新版外观「条条大路通模型」（二次元、液态玻璃）在 [rome/](rome/README.md)。

## 里面有什么

- `theme/public/theme.css`：主题样式（白底、卡片、按钮、输入框等）
- `theme/public/palette.css`：把官方的青绿色换成新配色，由 `gen_palette.py` 自动生成
- `theme/public/theme.js`：默认用浅色，记住用户自己切换的深浅色
- `theme/public/brand/`：logo 和网页图标（几种备选，现在用的是 `one-line.svg`）
- `theme/gen_palette.py`：读取网站正在用的 CSS，重新算配色。sub2api 升级换了样式后跑一次就行
- `scripts/one-theme`：`status`、`on` 和 `off` 要求设置 `ONE_THEME_SITE`。`refresh` 直接读取本地后端，不需要域名。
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

# 2. 写入可选的站点配置。当前线上域名为 one.088520.xyz，其他站点换成自己的域名。
cat >/etc/default/one-theme <<'EOF'
ONE_THEME_SITE=one.088520.xyz
EOF
export ONE_THEME_SITE=one.088520.xyz
```

systemd 用 `EnvironmentFile=-/etc/default/one-theme` 读取可选配置。`-` 表示文件不存在时仍可刷新配色。

3. 在站点的 443 `server` 块中加入下列主题配置，并使用实际域名。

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
/usr/local/sbin/one-theme refresh --force
systemctl daemon-reload && systemctl enable --now one-theme-refresh.timer
nginx -t && systemctl reload nginx
/usr/local/sbin/one-theme status
```

## 常用命令

```bash
ONE_THEME_SITE=one.088520.xyz one-theme status            # 看主题开没开、配色是否最新
one-theme refresh --force                               # sub2api 升级后手动重算配色
ONE_THEME_SITE=one.088520.xyz one-theme off               # 停止向 HTML 注入主题 CSS 和 JS
ONE_THEME_SITE=one.088520.xyz one-theme on                # 重新打开
```

`sudo` 默认会清理环境变量，可能丢弃 shell 中 `export` 的值。可直接运行 `sudo ONE_THEME_SITE=one.088520.xyz /usr/local/sbin/one-theme status`；若 sudo 策略允许保留环境，也可在 `export` 后用 `sudo -E /usr/local/sbin/one-theme status`。

### 完整恢复官方外观

1. 运行 `sudo ONE_THEME_SITE=one.088520.xyz /usr/local/sbin/one-theme off`。这会关闭 CSS 和 JS 注入。
2. 在站点引用的 `/etc/nginx/snippets/one-theme-static.conf` 中移除或注释 `location = /logo.svg` 和 `location = /favicon.ico` 两个块。若该片段由多个站点共享，且只想还原当前站点，可移除当前站点对该片段的 `include`。
3. 运行 `sudo nginx -t && sudo systemctl reload nginx`，然后重新加载页面。如仍看到旧图标，清除该站点的浏览器缓存后再核对。

## 换 logo

把 `/opt/one-theme/public/brand/one-line.svg` 换成你自己的 SVG。网页左上角和浏览器标签图标都会跟着变。

## BEpusdt 收银台（可选）

参考 `pay-theme/` 里的文件，在收银台的 nginx 配置里用 `sub_filter` 插入 `pay-brand.css` 和 `pay-brand.js`。`zh.json` / `en.json` 会替换收银台的文字。
