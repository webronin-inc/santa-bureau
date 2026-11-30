# Переезд на Layero — пошагово

Layero — российский хостинг. Сайт открывается без VPN, адрес будет:

```text
https://santa-bureau.layero.app
```

Данные пользователей хранятся в **приватном** GitHub-репозитории
`webronin-inc/santa-bureau-data`. Он уже создан.

## 1. Создайте GitHub-токен

Токен нужен только серверу Layero, чтобы читать и записывать базу.

1. Откройте: https://github.com/settings/personal-access-tokens/new
2. Название: `santa-bureau-layero`.
3. Срок: например, 90 дней.
4. **Repository access** → **Only select repositories** → `santa-bureau-data`.
5. **Repository permissions**:
   - **Contents** → **Read and write**
   - **Metadata** → **Read-only** (обычно уже стоит)
6. Нажмите **Generate token** и скопируйте `github_pat_...`.

Не отправляйте токен в чат и не коммитьте в Git. Он нужен только на шаге 3.

## 2. Создайте проект в Layero

1. Откройте https://app.layero.ru и зарегистрируйтесь (можно через GitHub).
2. **Новый проект** → **Из Git**.
3. Подключите GitHub и выберите репозиторий:

```text
webronin-inc/santa-bureau
```

4. Название проекта:

```text
santa-bureau
```

5. Ветка: `main`.
6. Тип приложения должен определиться как **Node.js / node_web**. В репозитории
   уже есть `layero.json`:

```json
{
  "runtime": "node_web",
  "startCommand": "node server.mjs",
  "port": 3000
}
```

7. Если Layero попросит команду запуска вручную:

```text
node server.mjs
```

Порт: `3000`.

## 3. Добавьте переменные окружения

В проекте Layero откройте **Настройки → Переменные окружения** (может
называться **Environment variables** или **Keys and secrets**).

Добавьте:

```text
ADMIN_LOGIN=admin
ADMIN_PASSWORD=SantaBureau-2027-Kx9
SESSION_SECRET=придумайте-длинную-случайную-строку
GITHUB_DB_REPO=webronin-inc/santa-bureau-data
GITHUB_DB_TOKEN=github_pat_ваш_токен
GITHUB_DB_PATH=db.json
GITHUB_DB_BRANCH=main
COOKIE_SECURE=1
```

`ADMIN_PASSWORD` можно заменить на свой.  
`SESSION_SECRET` — любая длинная случайная строка, например 40+ символов.

Сохраните и запустите деплой.

## 4. Проверьте

После сборки откройте:

```text
https://santa-bureau.layero.app/api/health
```

Должно быть:

```json
{"ok":true,"adminConfigured":true,"storage":"github"}
```

Если `storage` равно `"github"` — база подключена.

Первый запрос после простоя может занять до минуты: Free-приложение Layero
засыпает. Просто обновите страницу.

## 5. Админка

```text
https://santa-bureau.layero.app/admin.html
```

Логин:

```text
admin
SantaBureau-2027-Kx9
```

Создайте первое событие. Оно сразу появится на главной.

## 6. Участники

Отправляйте только главную ссылку:

```text
https://santa-bureau.layero.app/
```

Не отправляйте `/admin.html`.

Участники:

1. регистрируются: фамилия, имя, пароль;
2. нажимают «Присоединиться»;
3. пишут пожелания;
4. после жеребьёвки открывают конверт в `/account.html`.

## Если что-то не работает

- `storage:"none"` — не заданы `GITHUB_DB_TOKEN` и `GITHUB_DB_REPO` или не
  сделан редеплой.
- `adminConfigured:false` — не задан `ADMIN_PASSWORD`.
- Ошибка GitHub 401/403 — токен не имеет **Contents: Read and write** для
  `santa-bureau-data` или истёк.
- Ошибка GitHub 409 — одновременное изменение; повторите действие.
- Приложение долго просыпается — это ограничение Free-тарифа Layero.

## Что осталось от Netlify

Код Netlify (`netlify.toml`, `netlify/functions/api.mjs`) сохранён как
резервный вариант. Основной сайт — Layero.
