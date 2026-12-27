#!/bin/bash
# Ставит Syzygy рядом с другими проектами. Можно запускать повторно: обновит файлы, базу и ключи сохранит.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
[ "$(id -u)" = 0 ] || { echo "Запустите через sudo: sudo bash install.sh"; exit 1; }
APP=/opt/syzygy; ENVF=/etc/syzygy.env; SITE=/etc/nginx/sites-available/syzygy; NODE_V=22
say(){ echo; echo ">> $*"; }
# 1. Порты 80 и 443: только nginx или свободны
OTHER=$(ss -ltnpH '( sport = :80 or sport = :443 )' | grep -v nginx || true)
if [ -n "$OTHER" ]; then echo "Порты 80 или 443 занял другой сервер, не nginx:"; echo "$OTHER"; echo "Ничего не изменено. Пришлите этот вывод Claude."; exit 1; fi
# 2. Настройки
old(){ [ -f "$ENVF" ] && sed -n "s/^$1=\"\(.*\)\"$/\1/p" "$ENVF" || true; }
ask(){ local v cur; cur=$(old "$1"); if [ "${3:-}" = secret ]; then read -rsp "$2${cur:+ [Enter: оставить прежний]}: " v; echo; else cur=${cur:-${3:-}}; read -rp "$2${cur:+ [$cur]}: " v; fi
  v=${v:-$cur}; case "$v" in *\"*|*\\*) echo "Кавычки и обратная косая черта не подходят."; exit 1;; esac; printf -v "$1" '%s' "$v"; }
IP=$(curl -fs -m 3 http://169.254.169.254/metadata/v1/interfaces/public/0/ipv4/address || true)
DOMAIN_OLD=$(old PUBLIC_URL); DOMAIN_OLD=${DOMAIN_OLD#https://}; DEF=${DOMAIN_OLD:-syzygyr.online}
say "Настройки. Поля Stripe можно пропустить клавишей Enter и заполнить позже."
[ -n "$DOMAIN_OLD" ] || [ -z "$IP" ] || echo "Домен ещё не направлен на сервер? Введите временный адрес: ${IP//./-}.sslip.io"
read -rp "Домен сайта${DEF:+ [$DEF]}: " DOMAIN; DOMAIN=${DOMAIN:-$DEF}
[[ "$DOMAIN" =~ ^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$ ]] || { echo "Неверный домен. Пример: site.com"; exit 1; }
ask BUSINESS_NAME "Имя продавца (видно на странице условий)"; ask SUPPORT_EMAIL "Почта поддержки (видна посетителям)"
ask RUNWARE_API_KEY "Ключ Runware" secret; ask STRIPE_SECRET_KEY "Ключ Stripe sk_..." secret; ask STRIPE_WEBHOOK_SECRET "Секрет вебхука Stripe whsec_..." secret
if [ -e /etc/nginx ] && grep -RlE "server_name[^;]*[[:space:]]${DOMAIN//./\\.}[[:space:];]" /etc/nginx/sites-enabled /etc/nginx/conf.d 2>/dev/null | grep -v '/syzygy$'; then echo "Этот домен уже занят другим сайтом на сервере. Ничего не изменено."; exit 1; fi
PUBK=$(old STRIPE_PUBLISHABLE_KEY); GID=$(old GOOGLE_CLIENT_ID); RSK=$(old RESEND_API_KEY); PORT=$(old PORT); if [ -z "$PORT" ]; then PORT=3111; while ss -ltnH "sport = :$PORT" | grep -q .; do PORT=$((PORT+1)); done; fi
# 3. Файлы и отдельный Node, системный не меняем
say "Устанавливаю сайт"
id syzygy >/dev/null 2>&1 || useradd --system --home-dir /var/lib/syzygy --shell /usr/sbin/nologin syzygy
install -d -m 755 "$APP" "$APP/node"; install -d -m 700 -o syzygy -g syzygy /var/lib/syzygy
cp -r server.js package.json site "$APP/"; chmod -R a+rX "$APP/site" "$APP/server.js" "$APP/package.json"
if ! "$APP/node/bin/node" -v 2>/dev/null | grep -q "^v$NODE_V\."; then
  case $(uname -m) in x86_64) A=x64;; aarch64) A=arm64;; *) echo "Неизвестный процессор"; exit 1;; esac
  T=$(mktemp -d); U=https://nodejs.org/dist/latest-v$NODE_V.x; curl -fsS "$U/SHASUMS256.txt" -o "$T/sums"; F=$(awk '{print $2}' "$T/sums" | grep -m1 "linux-$A.tar.gz$")
  curl -fS --progress-bar "$U/$F" -o "$T/$F"; (cd "$T" && grep " $F$" sums | sha256sum -c -); tar -xzf "$T/$F" -C "$APP/node" --strip-components=1 --no-same-owner
fi
( umask 077; cat > "$ENVF" <<X
PORT="$PORT"
HOST="127.0.0.1"
TRUST_PROXY="1"
DB_FILE="/var/lib/syzygy/data.sqlite"
PUBLIC_URL="https://$DOMAIN"
BUSINESS_NAME="$BUSINESS_NAME"
SUPPORT_EMAIL="$SUPPORT_EMAIL"
RUNWARE_API_KEY="$RUNWARE_API_KEY"
STRIPE_SECRET_KEY="$STRIPE_SECRET_KEY"
STRIPE_WEBHOOK_SECRET="$STRIPE_WEBHOOK_SECRET"
STRIPE_PUBLISHABLE_KEY="$PUBK"
GOOGLE_CLIENT_ID="$GID"
RESEND_API_KEY="$RSK"
X
); chmod 600 "$ENVF"
cat > /etc/systemd/system/syzygy.service <<X
[Unit]
Description=Syzygy website
After=network-online.target
Wants=network-online.target
[Service]
User=syzygy
EnvironmentFile=$ENVF
WorkingDirectory=$APP
ExecStart=$APP/node/bin/node server.js
Restart=always
RestartSec=3
MemoryMax=400M
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=/var/lib/syzygy
[Install]
WantedBy=multi-user.target
X
cat > /usr/local/bin/syzygy-code <<X
#!/bin/sh
# Выдать код доступа: sudo syzygy-code 30
exec runuser -u syzygy -- env DB_FILE=/var/lib/syzygy/data.sqlite $APP/node/bin/node --no-warnings $APP/server.js code "\${1:-30}"
X
chmod 755 /usr/local/bin/syzygy-code
systemctl daemon-reload; systemctl enable syzygy >/dev/null 2>&1; systemctl restart syzygy
for i in $(seq 15); do curl -fs -m 2 "http://127.0.0.1:$PORT/api/status" >/dev/null && break; [ "$i" = 15 ] && { echo "Сайт не запустился. Журнал:"; journalctl -u syzygy -n 20 --no-pager; exit 1; }; sleep 1; done
# 4. nginx: только свой файл, с проверкой и откатом
say "Настраиваю адрес $DOMAIN"
if ! command -v nginx >/dev/null || ! command -v certbot >/dev/null; then apt-get update -qq; DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-upgrade nginx certbot python3-certbot-nginx >/dev/null; fi
if [ ! -f "$SITE" ] || [ "$DOMAIN" != "$DOMAIN_OLD" ] || ! grep -q "127.0.0.1:$PORT;" "$SITE"; then
  [ -f "$SITE" ] && cp "$SITE" /root/syzygy-nginx.bak
  V6=; [ -s /proc/net/if_inet6 ] && V6='    listen [::]:80;'
  cat > "$SITE" <<X
server {
    listen 80;
$V6
    server_name $DOMAIN;
    client_max_body_size 1m;
    location / {
        proxy_pass http://127.0.0.1:$PORT;
        proxy_set_header Host \$host;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_read_timeout 90s;
    }
}
X
fi
ln -sfn "$SITE" /etc/nginx/sites-enabled/syzygy
if ! nginx -t 2>/tmp/syzygy-nginx.log; then cat /tmp/syzygy-nginx.log; rm -f /etc/nginx/sites-enabled/syzygy; echo "nginx отклонил настройки. Мой файл отключён, другие сайты не затронуты."; exit 1; fi
systemctl enable nginx >/dev/null 2>&1 || true; systemctl reload-or-restart nginx
if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; fi
if certbot --nginx -d "$DOMAIN" --non-interactive --agree-tos --redirect --keep-until-expiring $( [ -n "$SUPPORT_EMAIL" ] && echo "-m $SUPPORT_EMAIL" || echo --register-unsafely-without-email ); then
  say "Готово: https://$DOMAIN"; [ -n "$STRIPE_SECRET_KEY" ] && [ -n "$STRIPE_WEBHOOK_SECRET" ] || echo "Оплата пока выключена. Адрес вебхука для Stripe: https://$DOMAIN/api/stripe. Получив ключи, запустите install.sh ещё раз."
else echo; echo "Сайт работает, но HTTPS получить не удалось. Проверьте, что домен $DOMAIN указывает на этот сервер, а порты 80 и 443 открыты в DigitalOcean (Networking, Firewalls). Затем запустите install.sh ещё раз."; exit 1; fi
