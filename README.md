# Syzygy (syzygyr.online)

Таро, руны, луна и чат с ИИ-проводниками. Сайт в `site/`, сервер в `server.js`.

Нужен хостинг с Node 22.13+ и постоянным диском. Запуск: `npm start`. Настройки задаются переменными окружения на хостинге.

| Переменная | Что это |
|---|---|
| `RUNWARE_API_KEY` | ключ Runware |
| `STRIPE_SECRET_KEY` | секретный ключ Stripe (`sk_test_...` для проверки, `sk_live_...` для работы) |
| `STRIPE_WEBHOOK_SECRET` | секрет вебхука Stripe (`whsec_...`) |
| `PUBLIC_URL` | адрес сайта, например `https://syzygyr.online` |
| `BUSINESS_NAME` | юридическое имя продавца, видно на странице условий |
| `SUPPORT_EMAIL` | почта поддержки, видна на странице условий |
| `DB_FILE` | путь к базе на постоянном диске, иначе оплаченные доступы пропадут при перезапуске |
| `TRUST_PROXY` | `1`, если сайт стоит за прокси хостинга (почти всегда так) |
| `IP_HEADER` | заголовок с адресом посетителя, если его передаёт прокси, например `cf-connecting-ip` у Cloudflare |
| `FREE_TOTAL`, `PAID_PER_DAY`, `TOTAL_PER_DAY` | лимиты: 2 бесплатных сообщения всего, 100 в день после оплаты, 3000 в день на весь сайт |
| `MODELS` | модели Runware через запятую: основная и запасная |

Оплата включается, только когда заданы оба ключа Stripe, `PUBLIC_URL`, `BUSINESS_NAME` и `SUPPORT_EMAIL`.

## Вебхук Stripe

Адрес: `https://syzygyr.online/api/stripe`. Нужные события сервер включает сам при запуске.

Проверить и сохранить ключ Runware: `sudo bash runware.sh`. Подключить или заменить Stripe одной командой: `sudo bash stripe.sh`. Она спросит секретный ключ, сама создаст вебхук и проверит оплату.

Тариф: $3.99 за 3 дня, затем $12.99 каждый месяц до отмены. Цены заданы в начале раздела Stripe в `server.js`, тексты цен в `site/chat.js` и `site/legal.html`. Полный возврат или спор по платежу отменяет подписку и закрывает доступ. Код вручную на 30 дней: `sudo syzygy-code 30`.

| Эндпоинт (POST) | Что делает |
|---|---|
| `/api/subscribe` | оплата на сайте: Apple Pay, Google Pay, карта |
| `/api/checkout` | запасная страница оплаты Stripe, если нет `pk_` ключа |
| `/api/google`, `/api/mailcode`, `/api/maillogin`, `/api/logout` | вход через Google или по коду из письма, выход |
| `/api/profile`, `/api/delete` | имя, удаление профиля |
| `/api/sync` | дневник, разговоры и даты профиля |
| `/api/claim` | включает доступ после возврата со Stripe |
| `/api/cancel`, `/api/resume` | отменяет или возобновляет подписку |
| `/api/portal` | карта и чеки |
| `/api/code` | активирует код на другом устройстве |
| `/api/stripe` | уведомления Stripe |
| `/api/reading` | разбор по квизу (`/quiz`): начало бесплатно, главы после оплаты |
| `/api/rate` | оценка разбора от 1 до 5, только после оплаты; среднее видно на пейволе с 5 оценок |
| `/api/chat` | сообщение проводнику |

## Свой сервер (Ubuntu, DigitalOcean)

Первая установка:

```bash
git clone https://github.com/weart1/syzygyr.online /root/syzygyr.online
bash /root/syzygyr.online/check.sh
sudo bash /root/syzygyr.online/install.sh
```

Обновление: `sudo bash /root/syzygyr.online/update.sh`. Ключи и данные не меняются.

`check.sh` показывает, что уже работает на сервере, и ничего не меняет. `install.sh` ставит сайт рядом с другими проектами: файлы в `/opt/syzygy`, база в `/var/lib/syzygy`, ключи в `/etc/syzygy.env`. Повторный запуск обновляет сайт и позволяет поменять ключи. Журнал: `journalctl -u syzygy -n 50`. Код доступа вручную: `sudo syzygy-code 30`.

Вход: `sudo bash login.sh` спросит Google Client ID и ключ Resend (письма с кодами). Можно указать только что-то одно.
