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
| `FREE_PER_DAY`, `PAID_PER_DAY`, `TOTAL_PER_DAY` | лимиты: 5, 100 и 3000 сообщений в день |
| `MODELS` | модели Runware через запятую: основная и запасная |

Оплата включается, только когда заданы оба ключа Stripe, `PUBLIC_URL`, `BUSINESS_NAME` и `SUPPORT_EMAIL`.

## Вебхук Stripe

Адрес: `https://syzygyr.online/api/stripe`. События: `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`, `charge.dispute.created`.

Проверить и сохранить ключ Runware: `sudo bash runware.sh`. Подключить или заменить Stripe одной командой: `sudo bash stripe.sh`. Она спросит секретный ключ, сама создаст вебхук и проверит оплату.

После оплаты доступ включается сам. При полном возврате или споре отключается. Код вручную на 30 дней: `node server.js code 30`.

## Свой сервер (Ubuntu, DigitalOcean)

Первая установка:

```bash
git clone https://github.com/weart1/syzygyr.online /root/syzygyr.online
bash /root/syzygyr.online/check.sh
sudo bash /root/syzygyr.online/install.sh
```

Обновление: `git -C /root/syzygyr.online pull`, затем снова `install.sh`.

`check.sh` показывает, что уже работает на сервере, и ничего не меняет. `install.sh` ставит сайт рядом с другими проектами: файлы в `/opt/syzygy`, база в `/var/lib/syzygy`, ключи в `/etc/syzygy.env`. Повторный запуск обновляет сайт и позволяет поменять ключи. Журнал: `journalctl -u syzygy -n 50`. Код доступа вручную: `sudo syzygy-code 30`.
