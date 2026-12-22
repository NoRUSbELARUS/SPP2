# DataHub — клиент-серверное приложение на GraphQL

Агрегатор данных из трёх публичных источников с единым GraphQL-API, фильтрацией,
сортировкой, поиском, пагинацией, вложенными запросами и подписками в реальном времени.

## Запуск

```bash
cd lab5
npm install
npm start
```

Откройте `http://localhost:4000`.

Дополнительные команды:

```bash
npm run collect   # принудительный повторный сбор данных из 3 источников
npm run dev       # автоперезапуск сервера при изменении файлов
```

## Источники данных

| Источник | Что берём | Целевой объём |
|---|---|---|
| `randomuser.me` | пользователи, контактные данные, геолокация | 5 000 |
| `dummyjson.com/products` | товары, категории, цены, рейтинги | 3 000 |
| `jsonplaceholder.typicode.com` | посты и комментарии | ~13 500 |

Плюс сгенерированные отзывы и избранное. Итого **более 27 000 записей**.
Каждый адаптер имеет fallback на детерминированный генератор: если сеть недоступна,
приложение всё равно собирает полный объём данных. Статус каждого источника видно
в разделе «Обзор» и через `query { sources { ... } }`.

## Выполнение требований

1. **Только GraphQL между frontend и backend.** Все данные клиент получает POST-запросами
   на `/graphql` (queries и mutations) и GraphQL-subscriptions по WebSocket на том же пути.
   Сервер отдаёт только статические HTML/CSS/JS-файлы.
2. **Автоматический сбор из 3 источников, >10 000 записей.** Модули `server/sources/*`
   при старте (или по `npm run collect`) обращаются к трём API, нормализуют данные
   и сохраняют снимок в `data/snapshot.json`.
3. **Различные типы операций и вложенность.** Реализованы `Query`, `Mutation` и
   `Subscription`. Схема содержит связи User → Post → Comment → Author,
   Product → Review → Author, `union SearchResult`, динамические `SortInput`
   и рекурсивные фильтры `and/or/not`.
4. **Фильтрация, сортировка, поиск, пагинация.** Фильтры по полям и диапазонам,
   динамическая сортировка по whitelist полей, инвертированный поисковый индекс
   по users/posts/products, `page/pageSize` с `pageInfo` и курсорами в `edges`.
5. **Производительность и отказоустойчивость.**
   - индексы по `id`, автор→посты, пост→комментарии, товар→отзывы;
   - поисковый индекс и кэш ответов (LRU, 150 записей, TTL 20 с);
   - ограничение глубины запроса (12), лимит размера тела, rate limit (120 req/мин/IP);
   - таймауты и fallback у каждого источника, валидация и восстановление снимка;
   - периодическое и аварийное сохранение, атомарная запись через temp + rename;
   - обработка `unhandledRejection`/`uncaughtException`, health-метрики через GraphQL.

## Примеры запросов

```graphql
query {
  users(
    filter: { minAge: 30, or: [{ country: "Россия" }, { country: "Germany" }] }
    sort: [{ field: "score", direction: DESC }]
    page: { page: 1, pageSize: 10 }
  ) {
    items { id name score location { country city } posts(page: { pageSize: 2 }) { items { title } } }
    pageInfo { totalCount totalPages hasNextPage }
  }
}
```

```graphql
mutation { createPost(input: { title: "Новый пост", body: "Текст", tags: ["graphql"] }) { id title } }
```

```graphql
subscription { postCreated { id title author { name } } }
```

## Структура

```
server/
  index.js      HTTP + GraphQL endpoint + WebSocket-подписки + защита
  schema.js     SDL, скаляры, резолверы, подписки
  data.js       DataStore: индексы, мутации, pub/sub, сохранение
  query.js      фильтры, сортировка, пагинация, поисковый индекс
  collect.js    оркестратор сбора данных
  sources/      адаптеры трёх источников + генераторы
  storage.js    атомарное сохранение снимка
  util.js       PRNG, нормализация, кэш, курсоры
public/
  index.html, style.css
  js/graphql.js  GraphQL-клиент + подписки
  js/views.js    рендеринг интерфейса
  js/app.js      состояние и логика приложения
```
