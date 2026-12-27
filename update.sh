#!/bin/bash
# Обновляет сайт с GitHub без вопросов: sudo bash update.sh. При сбое возвращает прежнюю версию.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"; APP=/opt/syzygy
[ "$(id -u)" = 0 ] || { echo "Запустите через sudo"; exit 1; }
[ -f /etc/syzygy.env ] || { echo "Сначала установите сайт: sudo bash install.sh"; exit 1; }
if [ "${1:-}" != go ]; then git pull --ff-only; exec bash update.sh go; fi
F=/etc/syzygy.env; val(){ sed -n "s/^$1=\"\(.*\)\"$/\1/p" $F; }; SK=$(val STRIPE_SECRET_KEY); M=live; [[ $SK == *_test_* ]] && M=test
if [ -n "$SK" ] && [[ $(val STRIPE_PUBLISHABLE_KEY) != pk_${M}_* ]]; then
  echo "Для Apple Pay и Google Pay нужен Publishable key из Stripe (API keys). Он начинается с pk_${M}_"
  read -rp "Вставьте его (Enter: пропустить): " K; K=$(printf %s "$K" | tr -d '[:space:]')
  if [[ $K =~ ^pk_${M}_[A-Za-z0-9]+$ ]]; then sed -i '/^STRIPE_PUBLISHABLE_KEY=/d' $F; echo "STRIPE_PUBLISHABLE_KEY=\"$K\"" >> $F
  elif [ -n "$K" ]; then echo "ОШИБКА: ключ должен начинаться с pk_${M}_. Ничего не изменено."; exit 1; fi
fi
PORT=$(val PORT); B=$(mktemp -d /root/syzygy-backup.XXXXXX)
cp -r "$APP/server.js" "$APP/package.json" "$APP/site" "$B/"
put(){ cp -r "$1/server.js" "$1/package.json" "$1/site" "$APP/"; chmod -R a+rX "$APP/site" "$APP/server.js" "$APP/package.json"; systemctl restart syzygy; for i in $(seq 12); do sleep 1; curl -fs -m 2 "http://127.0.0.1:$PORT/api/status" >/dev/null && return 0; done; return 1; }
if put .; then echo "ГОТОВО. Сайт обновлён. Копия прежней версии: $B"; sleep 4; journalctl -u syzygy --since "-15s" --no-pager -o cat | grep -E "^(Domain|Stripe|Price|No |Webhook)" || true; else journalctl -u syzygy -n 15 --no-pager || true; put "$B" || true; echo "ОШИБКА: новая версия не запустилась, вернул прежнюю."; exit 1; fi
