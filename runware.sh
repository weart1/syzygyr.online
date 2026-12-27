#!/bin/bash
# Проверяет и сохраняет ключ Runware: sudo bash runware.sh
F=${ENVF:-/etc/syzygy.env}; API=${RUNWARE_API:-https://api.runware.ai}
[ "$(id -u)" = 0 ] || { echo "Запустите через sudo"; exit 1; }
[ -f "$F" ] || { echo "Сначала установите сайт: sudo bash install.sh"; exit 1; }
read -rp "Вставьте ключ Runware (runware.ai, API Keys): " K; K=$(printf %s "$K" | tr -d '[:space:]'); [ -t 1 ] && clear
[[ "$K" =~ ^[A-Za-z0-9_.-]{16,}$ ]] || { echo "ОШИБКА: ключ не вставился или скопирован не полностью (символов: ${#K}). Ничего не изменено."; exit 1; }
echo "Проверяю ключ..."
R=$(curl -sS -m 40 -w '\nHTTP %{http_code}' "$API/v1/chat/completions" -H "Authorization: Bearer $K" -H 'Content-Type: application/json' -d '{"model":"deepseek-v4-1-flash-1214","max_tokens":300,"messages":[{"role":"user","content":"Say hello"}]}' 2>&1)
if ! grep -q '"choices"' <<<"$R"; then echo "ОШИБКА: Runware не ответил с этим ключом. Ничего не изменено. Ответ сервиса:"; printf '%s\n' "${R//"$K"/***}" | cut -c1-300 | head -20; exit 1; fi
sed -i "s|^RUNWARE_API_KEY=.*|RUNWARE_API_KEY=\"$K\"|" "$F"; systemctl restart syzygy
echo; echo "ГОТОВО. Ключ работает, проводники отвечают: https://syzygyr.online/#chat"
