#!/bin/bash
# sub2api 一键安装：官方程序 + 罗马界面 + 每天自动更新。适用于全新的 Debian 12/13、Ubuntu 22.04/24.04。
#   有域名（先把域名解析到这台服务器）：bash install.sh 你的域名
#   没有域名，用 IP 访问：            bash install.sh
set -euo pipefail
REPO=${REPO:-qq1109563-cell/sub2api}
REF=${REF:-main}
SRC=${SRC:-}
DIR=/opt/sub2api
IMAGE=ghcr.io/wei-shaw/sub2api:latest

say() { printf '\n\033[1;35m== %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31m停止：%s\033[0m\n' "$*" >&2; exit 1; }
busy() { ss -Hltn "sport = :$1" | grep . >/dev/null; }

main() {
  local domain=${1:-} email fresh_nginx=0 tmp ip url i
  [ "$(id -u)" = 0 ] || die "请用 root 运行（sudo bash install.sh …）"
  command -v apt-get >/dev/null && command -v systemctl >/dev/null || die "只支持 Debian 或 Ubuntu"
  [ -z "$domain" ] || [[ "$domain" =~ ^([a-zA-Z0-9]([a-zA-Z0-9-]*[a-zA-Z0-9])?\.)+[a-zA-Z]{2,}$ ]] || die "域名格式不对：$domain"
  case "$(uname -m)" in x86_64 | aarch64) ;; *) die "不支持这种 CPU：$(uname -m)" ;; esac
  [ "$(df -Pm /opt | awk 'NR==2{print $4}')" -gt 3000 ] || die "磁盘剩余不足 3GB"

  # 上次装到一半可以接着装；已经装好的绝不覆盖
  if [ ! -e "$DIR/.installing" ]; then
    [ ! -e "$DIR" ] || die "$DIR 已存在，这台机器装过 sub2api，不会覆盖"
    if command -v docker >/dev/null && docker ps -a --format '{{.Names}}' | grep -x sub2api >/dev/null; then die "已有名为 sub2api 的容器"; fi
    ! busy 8080 || die "8080 端口被占用"
    if busy 80 && ! command -v nginx >/dev/null; then die "80 端口被其他程序占用"; fi
  fi
  umask 022
  export DEBIAN_FRONTEND=noninteractive

  say "1/6 安装依赖"
  # 记下 nginx 是不是这次新装的，中断后接着装也认得
  if [ ! -e "$DIR/.installing" ]; then
    mkdir -p -m 700 "$DIR"
    if command -v nginx >/dev/null; then echo 0; else echo 1; fi > "$DIR/.installing"
  fi
  fresh_nginx=$(cat "$DIR/.installing")
  apt-get update -qq
  apt-get install -y -qq nginx curl ca-certificates python3 openssl iproute2 ${domain:+certbot python3-certbot-nginx} >/dev/null
  docker compose version >/dev/null 2>&1 || { curl -fsSL https://get.docker.com -o /tmp/get-docker.sh; sh /tmp/get-docker.sh >/tmp/get-docker.log 2>&1 || die "Docker 没装上，看 /tmp/get-docker.log"; rm -f /tmp/get-docker.sh; }
  systemctl enable --now docker nginx >/dev/null 2>&1

  say "2/6 下载罗马界面和官方配置"
  tmp=$(mktemp -d); trap "rm -rf '$tmp'" EXIT
  if [ -n "$SRC" ]; then cp -r "$SRC" "$tmp/one-theme"
  else curl -fsSL "https://codeload.github.com/$REPO/tar.gz/$REF" | tar xz -C "$tmp" --strip-components=1 --wildcards '*/one-theme/*'; fi
  curl -fsSL https://raw.githubusercontent.com/Wei-Shaw/sub2api/main/deploy/docker-compose.yml -o "$tmp/compose.yml"
  [ "$(grep -c 'image: .*/sub2api:' "$tmp/compose.yml")" = 1 ] || die "官方安装配置变了，请等脚本更新"
  sed "s#image: .*/sub2api:.*#image: $IMAGE#" "$tmp/compose.yml" > "$DIR/docker-compose.yml"
  email="admin@${domain:-example.com}"
  if [ ! -e "$DIR/.env" ]; then
    ( umask 077; cat > "$DIR/.env.new" <<ENV
BIND_HOST=127.0.0.1
SERVER_PORT=8080
TZ=Asia/Shanghai
POSTGRES_PASSWORD=$(openssl rand -hex 24)
JWT_SECRET=$(openssl rand -hex 32)
TOTP_ENCRYPTION_KEY=$(openssl rand -hex 32)
ADMIN_EMAIL=$email
ADMIN_PASSWORD=$(openssl rand -hex 10)
POSTGRES_MAX_CONNECTIONS=100
POSTGRES_SHARED_BUFFERS=128MB
POSTGRES_EFFECTIVE_CACHE_SIZE=1GB
POSTGRES_MAINTENANCE_WORK_MEM=64MB
ENV
    ); mv "$DIR/.env.new" "$DIR/.env"
  fi

  say "3/6 启动 sub2api"
  ( cd "$DIR" && docker compose --progress quiet pull && docker compose --progress quiet up -d )
  for i in $(seq 120); do curl -sf -m 4 http://127.0.0.1:8080/health >/dev/null 2>&1 && break; sleep 2; done
  curl -sf -m 4 http://127.0.0.1:8080/health >/dev/null || die "sub2api 没启动起来，看日志：docker logs sub2api"

  say "4/6 套上罗马界面"
  mkdir -p /opt/one-theme
  cp -r "$tmp/one-theme/rome/theme/public" "$tmp/one-theme/rome/theme/gen_palette.py" /opt/one-theme/
  cp -r "$tmp/one-theme/rome/licenses" "$tmp/one-theme/rome/README.md" /opt/one-theme/
  install -m 755 "$tmp/one-theme/scripts/one-theme" /usr/local/sbin/one-theme
  install -m 755 "$tmp/one-theme/scripts/sub2api-update" /usr/local/sbin/sub2api-update
  install -m 644 "$tmp"/one-theme/nginx/one-theme-*.conf /etc/nginx/snippets/
  install -m 644 "$tmp"/one-theme/systemd/{one-theme-refresh,sub2api-update}.{service,timer} /etc/systemd/system/
  [ -z "$domain" ] || echo "ONE_THEME_SITE=$domain" > /etc/default/one-theme
  one-theme refresh --force >/dev/null
  [ "$(stat -c %s /opt/one-theme/public/palette.css)" -gt 150000 ] || die "界面配色没生成成功"

  say "5/6 配置网站"
  if [ ! -e /etc/nginx/sites-available/sub2api ]; then
    cat > /etc/nginx/sites-available/sub2api <<NGINX
map \$http_upgrade \$sub2api_connection { default upgrade; '' close; }
server {
    listen 80$([ -n "$domain" ] || echo ' default_server');
    listen [::]:80$([ -n "$domain" ] || echo ' default_server');
    server_name ${domain:-_};
    client_max_body_size 256m;
    large_client_header_buffers 4 16k;

    include /etc/nginx/snippets/one-theme-static.conf;

    location / {
        proxy_pass http://127.0.0.1:8080;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$remote_addr;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection \$sub2api_connection;
        proxy_set_header Accept-Encoding "";
        proxy_buffering off;
        proxy_request_buffering off;
        proxy_read_timeout 1800s;
        proxy_send_timeout 1800s;
        include /etc/nginx/snippets/one-theme-inject.conf;
    }
}
NGINX
  fi
  [ -e /proc/net/if_inet6 ] || sed -i '/listen \[::\]/d' /etc/nginx/sites-available/sub2api
  ln -sf /etc/nginx/sites-available/sub2api /etc/nginx/sites-enabled/sub2api
  # 只有这次新装的 nginx 才移掉它的欢迎页，不动别人的站点
  if [ "$fresh_nginx" = 1 ]; then rm -f /etc/nginx/sites-enabled/default; fi
  if ! nginx -t -q; then rm -f /etc/nginx/sites-enabled/sub2api; die "nginx 配置冲突，已撤掉这个站点，其他站点不受影响"; fi
  systemctl reload nginx

  ip=$(curl -4 -fsS -m 8 https://api.ipify.org 2>/dev/null || hostname -I | awk '{print $1}')
  url="http://${domain:-$ip}"
  if [ -n "$domain" ]; then
    if certbot --nginx -d "$domain" --non-interactive --agree-tos --register-unsafely-without-email --redirect; then url="https://$domain"
    else echo "证书没申请下来：确认域名已解析到 $ip，且 80、443 端口已放行，再运行：certbot --nginx -d $domain"; fi
  fi

  say "6/6 开启自动更新"
  systemctl daemon-reload
  systemctl enable --now one-theme-refresh.timer sub2api-update.timer >/dev/null 2>&1
  curl -s -m 10 -H "Host: ${domain:-localhost}" -L --resolve "${domain:-localhost}:443:127.0.0.1" --resolve "${domain:-localhost}:80:127.0.0.1" "http://${domain:-localhost}/home" | grep '/_theme/theme.js' >/dev/null || die "网站起来了，但罗马界面没套上"
  rm -f "$DIR/.installing"

  say "装好了"
  echo "网址：    $url"
  echo "管理员：  $(sed -n 's/^ADMIN_EMAIL=//p' "$DIR/.env")"
  echo "初始密码：$(sed -n 's/^ADMIN_PASSWORD=//p' "$DIR/.env")"
  echo "登录后请马上改密码。初始密码也存在 $DIR/.env（只有 root 能看）。"
  [ -n "$domain" ] || echo "没有域名就没有 HTTPS，密码会明文传输，正式使用建议配域名。"
  echo "每天北京时间凌晨 5 点左右自动更新，失败自动退回。立即更新：systemctl start sub2api-update"
}
main "$@" </dev/null
