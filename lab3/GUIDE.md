# Гайд по сдаче лабораторной работы №3

Полный сценарий сдачи: как запустить, что показать преподавателю по каждому
пункту ТЗ, как ответить на вопросы и что проверить перед коммитом.

---

## 0. Что сдаём

| № | Пункт ТЗ | Где реализовано (ключевые файлы) |
|---|----------|----------------------------------|
| 1 | Модель доступа ≥ 3 ролей на временных ключах | `server/src/auth/jwt.js`, `auth/sessions.js`, `middleware/auth.js`, `routes/auth.js` |
| 2 | Ошибки и коды возврата по семантике HTTP | `server/src/middleware/errorHandler.js`, `errors.js`, `app.js` |
| 3 | Защита от подбора, контроль подключений, восстановление по email | `server/src/auth/guards.js`, `auth/sessions.js`, `routes/auth.js`, `mailer.js` |
| 4 | Структурированное логирование | `server/src/logger.js` |
| 5 | Автоматизированная проверка кода при изменениях | `.github/workflows/ci.yml`, `server/scripts/lint.js`, `server/test/*` |

Дополнительно: SPA с входом/восстановлением/админ-разделом
(`client/public/`), OpenAPI-документация (`server/src/docs/openapi.js`),
Docker-сборка (`docker-compose.yml`).

---

## 1. Запуск

### Вариант A — Docker (рекомендуется для сдачи)

```bash
cd lab3
docker compose up --build
```

Файл `.env` **не обязателен**: без него compose подставит демо-секрет
(длиннее 32 символов — проверка `JWT_SECRET` в проде пройдёт). При
желании скопируйте `cp .env.example .env` и поменяйте пароли/секрет.

Проверка, что всё поднялось:

```bash
docker compose ps        # все 3 контейнера Status = Up / healthy
curl http://localhost:3000/health        # {"status":"ok"}
```

| Сервис | URL |
|--------|-----|
| SPA | <http://localhost:8081> |
| API | <http://localhost:3000/api> |
| Swagger UI | <http://localhost:8081/api-docs> |

### Вариант B — локально без Docker

Нужен Node 20+ и запущенный PostgreSQL:

```bash
cd lab3/server
npm ci
npm start                # DATABASE_URL по умолчанию postgres://lab:lab@localhost:5432/spplab
```

### Демо-учётные записи

| Email | Пароль | Роль |
|-------|--------|------|
| `admin@example.com` | `admin123` | admin |
| `editor@example.com` | `editor123` | editor |
| `viewer@example.com` | `viewer123` | viewer |

Пароли переопределяются переменными `ADMIN_PASSWORD` / `EDITOR_PASSWORD` /
`VIEWER_PASSWORD`.

> **Windows/PowerShell:** в примерах ниже `curl` — это `curl.exe`.
> Тело запроса в одинарных кавычках PowerShell не подставляется —
> экранируйте двойные: `-d '{\"email\":\"viewer@example.com\"}'`.
> В bash/zsh обычные одинарные кавычки работают как написано.

---

## 2. Пункт 1 — роли и временные ключи

### Как устроено (что говорить)

- **Временный ключ = JWT (HS256)** со сроком жизни 15 минут
  (`TOKEN_TTL_SECONDS`), обязательно с клеймами `sub` (id пользователя),
  `role`, `jti` (id сессии) и `exp`. Подпись — HMAC-SHA256 на секрете
  `JWT_SECRET`, сверяется через `crypto.timingSafeEqual`
  (`auth/jwt.js`). Некорректная структура клеймов (`sub`/`role`/`jti`
  не строки) — токен отклоняется.
- **Пароли** хранятся как `scrypt`-хэши с солью (`auth/passwords.js`).
- **Авторизация** — два middleware (`middleware/auth.js`):
  `authenticate` (проверяет подпись + активную сессию по `jti`) и
  `authorize(...roles)` (проверяет роль).
- **Роли:**

| Роль | Права |
|------|-------|
| `viewer` | читать товары и изображения |
| `editor` | всё то же + создание/изменение/удаление товаров |
| `admin` | всё то же + `GET /api/admin/users` и `/api/admin/sessions` |

### Демо-сценарий (curl)

```bash
# 1) Вход: получаем временный ключ с ролью
curl -s -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"viewer@example.com","password":"viewer123"}'
# → { "token": "...", "tokenType": "Bearer", "expiresIn": 900,
#     "user": { ..., "role": "viewer" } }

# 2) viewer читает — 200
curl -s http://localhost:3000/api/products -H "Authorization: Bearer $TOKEN"

# 3) viewer создаёт товар — 403 FORBIDDEN
curl -s -i -X POST http://localhost:3000/api/products \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"X","price":1,"category":"другое"}'

# 4) вход под editor → POST вернёт 201, под admin →
#    GET /api/admin/users вернёт 200, а у viewer на тот же URL — 403
```

### Демо-сценарий (браузер)

1. Войти как `viewer` → в шапке нет кнопки «Пользователи», создание
   товаров недоступно.
2. Войти как `editor` → есть CRUD товаров, нет кнопки «Пользователи».
3. Войти как `admin` → появляется кнопка **«Пользователи»** →
   страница со списком пользователей и всех активных сессий.

### Про сессии (часть пункта 1 и 3)

Каждый вход создаёт сессию (`auth/sessions.js`), на пользователя —
максимум **3** активных ключа (`MAX_SESSIONS_PER_USER`), самый старый
отзывается. `POST /api/auth/logout` → `204`, `GET /api/auth/sessions` —
список своих подключений, `DELETE /api/auth/sessions` — закрыть все.

```bash
# 4 логина подряд → первый токен уже недействителен (401)
for i in 1 2 3 4; do curl -s -X POST .../api/auth/login -d '{"email":"editor@example.com","password":"editor123"}'; done
curl -s -i .../api/auth/me -H "Authorization: Bearer $FIRST_TOKEN"   # 401 INVALID_TOKEN
curl -s    .../api/auth/sessions -H "Authorization: Bearer $LAST_TOKEN"  # count: 3, limit: 3
```

---

## 3. Пункт 2 — обработка ошибок и коды HTTP

### Как устроено

- Ошибки бросаются как `HttpError(status, message, details, code)`
  (`errors.js`), единый `errorHandler` превращает их в JSON
  (`middleware/errorHandler.js`). Внутренние ошибки → `500` без утечки
  деталей.
- Неизвестный путь → **JSON-404 для всех маршрутов** (не только `/api`).
- Известный путь с неверным методом → **405 + заголовок `Allow`**
  (таблица маршрутов в `errorHandler.js`).
- **`X-Request-Id`** (UUID) ставится на каждый ответ и совпадает с
  `requestId` в теле ошибки и в логе — удобно для корреляции.

Формат ошибки:

```json
{ "error": { "code": "FORBIDDEN", "message": "...", "details": [], "requestId": "uuid" } }
```

### Таблица кодов

| Код | Когда | Код ошибки |
|-----|-------|------------|
| 200/201/202/204 | успех / создано / запрос принят / нет тела | — |
| 400 | битый JSON в теле | `MALFORMED_JSON` |
| 401 | нет ключа, ключ истёк/подделан, неверные учётные данные | `UNAUTHORIZED`, `INVALID_TOKEN`, `INVALID_CREDENTIALS` |
| 403 | роль не даёт права | `FORBIDDEN` |
| 404 | маршрут не найден (всегда JSON) | `NOT_FOUND` |
| 405 | метод не поддерживается (+ `Allow`) | `METHOD_NOT_ALLOWED` |
| 413 | файл > 5 МБ | `PAYLOAD_TOO_LARGE` |
| 415 | неверный MIME-тип изображения | — |
| 422 | ошибка валидации полей (zod), `details[]` по полям | `VALIDATION_ERROR` |
| 429 | слишком много попыток (+ `Retry-After`) | `TOO_MANY_REQUESTS` |
| 500 | непредвиденная ошибка | `INTERNAL_ERROR` |

### Демо-сценарий (curl)

```bash
# 401: без ключа
curl -s -i http://localhost:3000/api/products

# 405 + Allow: известный путь, неверный метод
curl -s -i -X DELETE http://localhost:3000/health
# → 405, "Allow: GET"
curl -s -i -X PATCH http://localhost:3000/api/auth/login
# → 405, "Allow: POST"

# 404 JSON для пути вне /api
curl -s -i http://localhost:3000/no-such-page

# 400: битый JSON
curl -s -i -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' -d '{oops'

# 422: невалидное тело (зайти под editor)
curl -s -i -X POST http://localhost:3000/api/products \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"name":"","price":-1}'

# X-Request-Id: заголовок в ответе равен requestId в теле
curl -s -i http://localhost:3000/no-such-page | findstr -i x-request-id
```

---

## 4. Пункт 3 — подбор, подключения, восстановление по email

### 4.1 Защита от подбора учётных данных

- Счётчик неудач по ключу **`IP + email`** (`auth/guards.js`): после
  `LOGIN_MAX_ATTEMPTS` (5) неудачных попыток вход блокируется на
  `LOGIN_LOCK_MINUTES` (15) → **429 + `Retry-After`** (секунды до
  разблокировки). Успешный вход сбрасывает счётчик.
- Ключ `IP + email` (а не только IP): один атакующий не может
  заблокировать восстановление доступа у всех пользователей за одним
  прокси.
- За `trust proxy` = 1 корректно определяется реальный IP клиента за
  nginx/docker.

**Демо:**

```bash
# 5 раз неверный пароль → 5×401, затем 429 + Retry-After
for i in 1 2 3 4 5; do
  curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:3000/api/auth/login \
    -H 'Content-Type: application/json' \
    -d '{"email":"victim@example.com","password":"wrong"}'
done
curl -s -i -X POST .../api/auth/login -d '{"email":"victim@example.com","password":"wrong"}'
# → 429, "Retry-After: 900"
```

То же самое в браузере: 5 раз введите неверный пароль → сообщение о
блокировке.

### 4.2 Контроль активных подключений

См. «Про сессии» в пункте 2: лимит 3 ключа на пользователя, вытеснение
самого старого, `logout`/`reset` отзывают ключи, список —
`GET /api/auth/sessions` (в UI — те же данные видит админ на странице
«Пользователи»).

### 4.3 Восстановление доступа через электронную почту

Как устроено:

1. `POST /api/auth/forgot` → **всегда 202** и одинаковый текст, будто
   email существует или нет (защита от перебора почт).
2. Одноразовый токен (32 байта hex, TTL 15 минут) создаётся в
   `auth/guards.js → recoveryStore`.
3. «Письмо» отправляет демо-сенд (`mailer.js`): токен пишется в
   **структурированный лог** и в **`server/logs/recovery-emails.log`**.
   В демо-сборке compose (`REVEAL_RECOVERY_TOKEN=true`) токен
   дополнительно возвращается полем `recoveryToken` — сценарий
   проверяется в браузере без SMTP. В реальном проде поля нет.
4. `POST /api/auth/reset` с токеном и новым паролем → 200, **все старые
   ключи пользователя отзываются**, повторное использование токена →
   400 `INVALID_RECOVERY_TOKEN`.

**Демо в браузере:** «Забыли пароль?» → ввести `viewer@example.com` →
ссылка/токен → страница нового пароля → войти с новым паролем → старые
токены больше не работают.

**Демо через curl:**

```bash
curl -s -X POST http://localhost:3000/api/auth/forgot \
  -H 'Content-Type: application/json' -d '{\"email\":\"viewer@example.com\"}'
# → 202 + recoveryToken (демо)

curl -s -X POST http://localhost:3000/api/auth/reset \
  -H 'Content-Type: application/json' \
  -d '{\"token\":\"<recoveryToken>\",\"password\":\"newpass123\"}'

# То же без раскрытия токена — посмотреть «письмо»:
docker compose logs api | findstr email.recovery.sent
docker compose exec api cat /app/logs/recovery-emails.log
```

---

## 5. Пункт 4 — структурированное логирование

### Как устроено

`server/src/logger.js` — свой логгер на built-in модулях: каждая строка —
**один JSON-объект** с полями `time`, `level` (`debug/info/warn/error`),
`message` и контекстом. Уровень задаётся `LOG_LEVEL`. Ошибки уходят в
stderr, остальное в stdout. Один HTTP-запрос = одна запись `http.request`
с `requestId`, `method`, `path`, `status`, `durationMs`, `ip`, `userId`,
`role`. Ошибки — `http.error` (+ `stack` только для 5xx).

Пароли и подписанные JWT в логи не попадают; токен восстановления
попадает только из-за демо-отправителя вместо SMTP.

### Демо

```bash
docker compose logs api --tail 20
```

```json
{"time":"2026-12-11T20:48:41.905Z","level":"info","message":"server.started","port":3000,...}
{"time":"...","level":"info","message":"http.request","requestId":"...","method":"GET","path":"/api/products","status":200,"durationMs":1.83,"userId":"u3","role":"viewer"}
{"time":"...","level":"warn","message":"http.error","requestId":"...","method":"GET","path":"/nope","status":404,"code":"NOT_FOUND","message":"Маршрут GET /nope не найден"}
```

Корреляция: `requestId` в логе = `X-Request-Id` в ответе =
`error.requestId` в теле ошибки — покажите это на примере `curl -i`.

Специальные события: `auth.login.success` / `auth.login.failed` (с
числом попыток), `auth.forgot.requested`, `auth.password.reset`,
`email.recovery.sent`, `db.seeded`.

---

## 6. Пункт 5 — автоматизированная проверка при изменениях

### CI: `.github/workflows/ci.yml`

Запускается на **каждый `push` и `pull_request`**, затрагивающий
`lab3/**`. Два job'а:

1. **lint + tests** (ubuntu-latest, Node 22):
   - сервис PostgreSQL 16 в контейнере (`spplab_test`);
   - `npm ci` → `npm run lint` → `npm test` → `npm audit --omit=dev`;
   - переменные: `NODE_ENV=test`, `JWT_SECRET=ci-only-secret`,
     `BCRYPT_ROUNDS=4` (быстрые хэши в тестах).
2. **docker compose config** — валидация compose-файла.

### Локальная проверка одной командой

```bash
cd lab3/server
npm run check      # = npm run lint && npm test
```

- **lint** (`scripts/lint.js`) — синтаксическая проверка всех **32**
  JS-файлов (сервер + клиент) без внешних зависимостей.
- **тесты** (`node:test`, **14 шт., все зелёные**):

| Файл | Что покрывает |
|------|---------------|
| `test/api.test.js` | ролевая модель и коды (401/403/404/405+`Allow`/422/400/201), JSON-404 вне `/api`, `X-Request-Id` ≡ `requestId` |
| `test/auth.test.js` | вход и роли, 401 на неверные данные, блокировка перебора (429 + `Retry-After`), лимит сессий и отзыв старого ключа, восстановление одноразовым токеном, нераскрытие email, лимит `forgot` на пару IP+email |
| `test/unit.test.js` | JWT (подпись, exp, подмена), scrypt-хэш, блокировка guard'а, одноразовость recovery-токена |
| `test/db.test.js` | сид демо-товаров и синхронизация `SERIAL` |

### Как показать, что CI работает

1. Закоммитьть и запушить репозиторий (`.github/workflows/ci.yml` должен
   оказаться в корне репозитория, а не в `lab3/`).
2. Вкладка **Actions** → workflow **lab3 CI** → зелёные галочки у
   `lint + tests` и `docker compose config`.
3. Либо локально: `npm run check` — то же, что первый job CI.

---

## 7. Структура проекта

```
lab3/
├── docker-compose.yml        # db (Postgres 16) + api + client (nginx)
├── README.md                 # описание работы, эндпоинты, коды
├── GUIDE.md                  # этот гайд
├── client/
│   ├── Dockerfile, nginx.conf
│   └── public/               # SPA: index.html, js/{app,api,router,ui}.js, styles.css
└── server/
    ├── Dockerfile, package.json
    ├── scripts/lint.js       # синтаксический линт без зависимостей
    ├── test/                 # 14 тестов node:test
    ├── test-utils/helpers.js # старт сервера, call(), login(), заглушка БД
    └── src/
        ├── index.js          # старт: проверка JWT_SECRET → БД → listen
        ├── app.js            # express: trust proxy, роуты, 405/404
        ├── config.js         # все настройки из env
        ├── logger.js         # структурированный JSON-лог + X-Request-Id
        ├── errors.js         # HttpError, asyncHandler
        ├── db.js             # пул PostgreSQL + сид демо-товаров
        ├── mailer.js         # демо-отправитель писем (лог + файл)
        ├── auth/             # jwt.js, passwords.js (scrypt), sessions.js, guards.js
        ├── middleware/       # auth.js (authenticate/authorize), validate.js, upload.js, errorHandler.js
        ├── routes/           # auth.js, products.js, admin.js
        ├── schemas/          # zod-схемы
        ├── store/users.js    # демо-пользователи в памяти
        └── docs/openapi.js   # Swagger-описание API
```

Каталог `.github/workflows/ci.yml` — в **корне репозитория**
(`D:\Learning\University\SPP\.github\`), рядом с `lab3/`.

---

## 8. Чек-лист перед сдачей

- [ ] `docker compose up --build` — контейнеры `db`, `api`, `client` Up,
      `db` healthy, `curl localhost:3000/health` → `{"status":"ok"}`
- [ ] `cd lab3/server && npm run check` — линт OK, **14/14 тестов**
- [ ] Пункт 1: вход viewer/editor/admin, разные права, кнопка
      «Пользователи» только у admin, 4-й логин вытесняет первый ключ
- [ ] Пункт 2: `401/403/404/405+Allow/422` показаны через `curl -i`,
      везде JSON и `X-Request-Id`
- [ ] Пункт 3: 5 неверных паролей → `429 + Retry-After`;
      `forgot` → `202` + токен (или `docker compose logs api`), `reset`
      → старые ключи перестают работать
- [ ] Пункт 4: `docker compose logs api` — JSON-записи, виден
      `requestId`, совпадающий с `X-Request-Id`
- [ ] Пункт 5: `.github/workflows/ci.yml` на месте, после пуша зелёный
      workflow **lab3 CI**
- [ ] Закоммичено: `lab3/` и `.github/` (сейчас untracked), в ветке есть
      `README.md` и `GUIDE.md`

---

## 9. Возможные вопросы преподателя и ответы

**Почему JWT, а не cookie-сессии?**  
Требование — временные ключи. JWT self-contained (срок жизни 15 минут,
клеймы `sub/role/jti`), отзыв через `jti`-сессию: ключ перестаёт
действовать сразу после `logout`, `reset` или вытеснения лимитом сессий.

**Почему подписываете сами, а не `jsonwebtoken`?**  
HS256 на HMAC-SHA256 — 30 строк на built-in `crypto`, без уязвимостей
зависимостей; срок действия и подпись проверяются вручную
(`timingSafeEqual` для сравнения подписей).

**Почему пользователи и сессии в памяти, а товары в PostgreSQL?**  
Ограничение объёма работы: товары — требование CRUD из работы №2, БД
уже была. Пользователи/сессии/лимиты — в памяти процесса; для прода
нужен перенос в таблицы `users`/`sessions` и `SELECT ... FOR UPDATE` —
это честно указано в ограничениях `README.md`.

**Почему `forgot` отвечает одинаково для существующего и
несуществующего email?**  
Иначе эндпоинт становится оракулом для перебора почт. Токен и так
одноразовый и живёт 15 минут.

**Чем 405 отличается от 404 и когда что?**  
404 — ресурс/маршрут не существует; 405 — путь существует, но метод не
поддерживается, обязательно с `Allow` (RFC 9110). Проверяется на
`DELETE /health` → 405 + `Allow: GET`.

**Почему изображение отдаётся без ключа, раз весь API под авторизацией?**  
Потому что `<img src="...">` физически не может отправить заголовок
`Authorization` — браузер не кладёт его в запрос картинки. Вариант
«файл только по токену» потребовал бы выкачивать каждую картинку через
`fetch` + `blob:`-URL или подписанные URL. Поэтому маршрут
`GET /api/products/:id/image` зарегистрирован **до** `authenticate` —
изображение публичное, а данные остаются под ключом:
`GET /api/products` без токена → 401.

**Зачем `trust proxy`?**  
Без него `req.ip` — это IP nginx/контейнера, и все лимиты считались бы
по одному адресу. `trust proxy: 1` = доверяем ровно одному прокси
впереди (docker/nginx), берём `X-Forwarded-For`.

**Что реально пишется в лог?**  
Один JSON на запрос/ошибку/событие. Не пишутся пароли и подписанные
JWT; пишется токен восстановления — только потому, что SMTP заменён
демо-отправителем (в проде `REVEAL_RECOVERY_TOKEN=false` и токен уходит
только в письмо).

**Насколько это готово к проду?**  
Честный ответ: нужен перенос пользователей/сессий в PostgreSQL,
настоящий SMTP, секрет из менеджера секретов и rate-limit в общем
слое (сейчас — в памяти). Всё это — типовые следующие шаги, они
описаны в README.

---

## 10. Известные ограничения (скажите о них сами, это плюс)

1. Пользователи, сессии, recovery-токены и счётчики перебора живут в
   памяти процесса → сбрасываются при рестарте API.
2. Отправка почты — демо-запись в лог и `logs/recovery-emails.log`
   вместо SMTP.
3. Демо-секрет `JWT_SECRET` в compose подходит только для учебного
   запуска; в реальном проде задаётся свой (сервер не стартует без
   секрета от 32 символов при `NODE_ENV=production`).
4. Лимиты считаются per-process — при нескольких инстансах нужны
   Redis/БД.
