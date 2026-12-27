#!/bin/bash
# Вход на сайт через Google и по коду из письма: sudo bash login.sh
F=${ENVF:-/etc/syzygy.env}; API=${RESEND_API:-https://api.resend.com}
[ "$(id -u)" = 0 ] || { echo "Запустите через sudo"; exit 1; }
[ -f "$F" ] || { echo "Сначала установите сайт: sudo bash install.sh"; exit 1; }
val(){ sed -n "s/^$1=\"\(.*\)\"$/\1/p" "$F"; }; put(){ sed -i "/^$1=/d" "$F"; echo "$1=\"$2\"" >> "$F"; }; trim(){ printf %s "$1" | tr -d '[:space:]'; }
D=$(val PUBLIC_URL); D=${D#https://}; G=$(val GOOGLE_CLIENT_ID); R=$(val RESEND_API_KEY)
read -rp "Google Client ID (…apps.googleusercontent.com)${G:+ [Enter: оставить прежний]}: " A; A=$(trim "$A")
[ -z "$A" ] || [[ $A =~ ^[A-Za-z0-9_-]+\.apps\.googleusercontent\.com$ ]] || { echo "ОШИБКА: Client ID должен заканчиваться на .apps.googleusercontent.com. Ничего не изменено."; exit 1; }
read -rp "Ключ Resend (re_…) для писем с кодом${R:+ [Enter: оставить прежний]}: " B; B=$(trim "$B"); [ -t 1 ] && clear
if [ -n "$B" ]; then
  [[ $B =~ ^re_[A-Za-z0-9_]{10,}$ ]] || { echo "ОШИБКА: ключ Resend должен начинаться с re_. Ничего не изменено."; exit 1; }
  # Пробное письмо на адрес Resend для проверок: проверяет и ключ, и подтверждение домена
  O=$(curl -sS -m 20 -w '\nHTTP %{http_code}' "$API/emails" -H "Authorization: Bearer $B" -H 'Content-Type: application/json' -H 'User-Agent: syzygy-site' -d "{\"from\":\"Syzygy <login@$D>\",\"to\":[\"delivered@resend.dev\"],\"subject\":\"Test\",\"text\":\"Test\"}" 2>&1)
  grep -q 'HTTP 200' <<<"$O" || { echo "ОШИБКА: Resend не отправил пробное письмо с login@$D. Ничего не изменено. Ответ:"; printf '%s\n' "${O//"$B"/***}" | cut -c1-300; exit 1; }
fi
[ -z "$A" ] || put GOOGLE_CLIENT_ID "$A"; [ -z "$B" ] || put RESEND_API_KEY "$B"; systemctl restart syzygy
[ -n "$(val GOOGLE_CLIENT_ID)" ] && echo "Вход через Google: включён" || echo "Вход через Google: выключен"
[ -n "$(val RESEND_API_KEY)" ] && echo "Вход по почте: включён" || echo "Вход по почте: выключен"
echo "ГОТОВО. Проверьте кнопку Log in: https://$D"
