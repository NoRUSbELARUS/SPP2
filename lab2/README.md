# SPPLab — SPA + REST API (CRUD товаров)

Лабораторная работа: приложение с архитектурой **Single Page Application** на клиенте и
**REST API** на сервере. Реализован полный цикл CRUD-операций над товарами, обмен данными
идёт через HTTP в форматах **JSON** и **multipart/form-data** (загрузка изображений).
Обновление интерфейса происходит без перезагрузки страницы.

## Стек

| Слой | Технологии |
|---|---|
| Клиент | Vanilla JS (ES modules), HTML/CSS, hash-роутер, nginx |
| Сервер | Node.js 20, Express, PostgreSQL (`pg`), Multer, Zod |
| API-документация | OpenAPI 3 + Swagger UI (`/api-docs`) |
| Контейнеры | Docker + Docker Compose (3 сервиса: `db`, `api`, `client`) |

## Структура

```
.
├── docker-compose.yml
├── .env.example
├── server/
│   ├── Dockerfile
│   ├── src/
│   │   ├── index.js              # точка входа
│   │   ├── app.js                # Express-приложение
│   │   ├── config.js
│   │   ├── db.js                 # пул PostgreSQL + CREATE TABLE
│   │   ├── errors.js
│   │   ├── routes/products.js    # CRUD + выдача файлов
│   │   ├── schemas/product.js    # Zod-валидация
│   │   ├── middleware/
│   │   │   ├── upload.js         # Multer, multipart/form-data
│   │   │   ├── validate.js
│   │   │   └── errorHandler.js
│   │   ├── docs/openapi.js
│   │   └── uploads/              # volume с загруженными файлами
└── client/
    ├── Dockerfile
    ├── nginx.conf                # статика + прокси /api и /api-docs
    └── public/
        ├── index.html
        ├── styles.css
        └── js/{api.js, router.js, ui.js, app.js}
```

## Запуск

Требуется Docker с плагином Compose.

```bash
# 1. (необязательно) свои параметры БД
cp .env.example .env

# 2. сборка и запуск
docker compose up --build

# 3. остановка
docker compose down

# с удалением данных БД
docker compose down -v
```

После запуска:

- клиент — <http://localhost:8081> (порт 8080 занят другим процессом, поэтому выбран 8081)
- API — <http://localhost:3000>
- Swagger UI — <http://localhost:3000/api-docs> (или <http://localhost:8081/api-docs> через nginx)

База данных поднимается первой, API ждёт её готовность (`healthcheck`). Таблица `products`
создаётся автоматически при старте API.

## REST API

| Метод | Путь | Описание | Успех |
|---|---|---|---|
| GET | `/api/products` | список товаров | 200 |
| GET | `/api/products/:id` | товар по ID | 200 / 404 |
| POST | `/api/products` | создание (JSON или multipart) | 201 |
| PUT | `/api/products/:id` | обновление (JSON или multipart) | 200 / 404 |
| DELETE | `/api/products/:id` | удаление | 200 / 404 |
| GET | `/api/products/:id/image` | скачать изображение | 200 / 404 |
| GET | `/health` | проверка работоспособности | 200 |

Поля товара: `id`, `name`, `description`, `price`, `category`, `imageUrl`, `createdAt`.

### Примеры запросов

```bash
# Создание через JSON
curl -i -X POST http://localhost:3000/api/products \
  -H "Content-Type: application/json" \
  -d '{"name":"Смартфон","description":"128 ГБ","price":19990,"category":"электроника"}'

# Создание через multipart/form-data с файлом
curl -i -X POST http://localhost:3000/api/products \
  -F "name=Футболка" -F "description=Хлопок" -F "price=1500" \
  -F "category=одежда" -F "image=@./photo.jpg"

# Список, чтение, обновление, удаление
curl -i http://localhost:3000/api/products
curl -i http://localhost:3000/api/products/1
curl -i -X PUT http://localhost:3000/api/products/1 \
  -H "Content-Type: application/json" -d '{"name":"Смартфон 2","description":"256 ГБ","price":24990,"category":"электроника"}'
curl -i -X DELETE http://localhost:3000/api/products/1

# Некорректные данные → 400, несуществующий ресурс → 404
curl -i -X POST http://localhost:3000/api/products \
  -H "Content-Type: application/json" -d '{"name":"","price":-1,"category":"мебель"}'
```

> В Windows PowerShell кавычки в `-d '{...}'` могут обрабатываться неверно.
> Запишите JSON в файл (например, `product.json`) и используйте
> `curl.exe -X POST ... -H "Content-Type: application/json" --data-binary "@product.json"`.

## Валидация и ошибки

Сервер проверяет **все** входящие данные (Zod):

- `name` — строка 1–100 символов, обязательна;
- `description` — строка до 500 символов, опционально;
- `price` — число больше нуля;
- `category` — одно из: `электроника`, `одежда`, `продукты`, `другое`;
- `id` — положительное целое число;
- файл — только JPEG/PNG/WebP, не более 5 МБ.

Все ошибки возвращаются в едином формате:

```json
{
  "error": {
    "message": "Проверьте правильность заполнения полей",
    "details": [
      { "field": "price", "message": "Цена должна быть больше нуля" }
    ]
  }
}
```

Коды ответов: `200` — успешное чтение/изменение, `201` — создано, `400` — ошибка
валидации/JSON, `404` — ресурс не найден, `413` — файл слишком большой, `415` —
неподдерживаемый тип файла, `500` — внутренняя ошибка.

Клиент выводит сообщения сервера в баннере формы, под конкретными полями и в виде
всплывающих уведомлений.

## Особенности реализации

- POST и PUT принимают и JSON, и `multipart/form-data` — тип определяется автоматически.
- При замене файла и при удалении товара старый файл удаляется с диска.
- Изображения отдаются отдельным эндпоинтом, ссылка хранится в поле `imageUrl`.
- Клиент — настоящая SPA: роутинг через `hash`, данные подгружаются через `fetch`,
  страница не перезагружается.
- Вся HTML-разметка интерфейса находится в одном файле `client/public/index.html`
  внутри элементов `<template>`; JS только клонирует шаблоны и подставляет данные.
- Удаление выполняется сразу по нажатию кнопки (без диалога подтверждения): строка
  убирается из DOM и счётчик обновляется без повторной загрузки списка, поэтому
  изменение видно мгновенно и без мигания.
- nginx проксирует `/api` и `/api-docs` на сервис `api`, поэтому клиент работает
  same-origin (без CORS-проблем при работе через 8081).
