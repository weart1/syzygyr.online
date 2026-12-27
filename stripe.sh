#!/bin/bash
# Подключает Stripe с нуля: sudo bash stripe.sh. Старые данные Stripe на сервере заменяются.
[ "$(id -u)" = 0 ] || { echo "Запустите через sudo"; exit 1; }
[ -f "${ENVF:-/etc/syzygy.env}" ] || { echo "Сначала установите сайт: sudo bash install.sh"; exit 1; }
exec "${NODE:-/opt/syzygy/node/bin/node}" "$(dirname "$(readlink -f "$0")")/stripe-setup.js"
