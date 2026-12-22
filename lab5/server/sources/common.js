'use strict';

const {
  mulberry32, pick, pickMany, round, makeId
} = require('../util');

const FIRST_NAMES = [
  'Анна', 'Борис', 'Виктория', 'Георгий', 'Дарья', 'Егор', 'Жанна', 'Зинаида',
  'Иван', 'Кирилл', 'Лариса', 'Михаил', 'Наталья', 'Олег', 'Полина', 'Роман',
  'Светлана', 'Тимур', 'Ульяна', 'Фёдор', 'Харитон', 'Цецилия', 'Чеслав', 'Шарлотта',
  'Эдуард', 'Юлия', 'Ярослав', 'Alice', 'Bob', 'Charlie', 'Diana', 'Elena', 'Frank', 'Grace'
];

const LAST_NAMES = [
  'Иванов', 'Петрова', 'Соколов', 'Михайлова', 'Кузнецов', 'Смирнова', 'Попов',
  'Васильева', 'Новиков', 'Морозова', 'Волков', 'Лебедева', 'Козлов', 'Егорова',
  'Павлов', 'Семёнова', 'Голубев', 'Виноградова', 'Богданов', 'Воробьёва',
  'Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis'
];

const COUNTRIES = [
  'Россия', 'Казахстан', 'Беларусь', 'Армения', 'Грузия', 'Узбекистан',
  'Germany', 'France', 'Spain', 'Italy', 'Poland', 'Turkey', 'India', 'Brazil',
  'Japan', 'Canada', 'Australia', 'Egypt', 'Nigeria', 'Mexico'
];

const CITIES = {
  'Россия': ['Москва', 'Санкт-Петербург', 'Казань', 'Екатеринбург', 'Новосибирск'],
  'Казахстан': ['Алматы', 'Астана', 'Шымкент'],
  'Беларусь': ['Минск', 'Гомель', 'Брест'],
  'Germany': ['Berlin', 'Munich', 'Hamburg'],
  'France': ['Paris', 'Lyon', 'Marseille'],
  'Default': ['Springfield', 'Riverton', 'Lakeview', 'Greenfield', 'Fairview']
};

const INDUSTRIES = ['IT', 'Финансы', 'Образование', 'Медицина', 'Логистика', 'Сельское хозяйство', 'Медиа'];
const COMPANY_PREFIX = ['Техно', 'Глобус', 'Вектор', 'Спектр', 'Норд', 'Альфа', 'Дельта', 'Орион', 'Горизонт'];
const COMPANY_SUFFIX = ['Групп', 'Лаб', 'Сервис', 'Системс', 'Трейд', 'Плюс'];

const CATEGORIES = ['Электроника', 'Книги', 'Одежда', 'Дом', 'Спорт', 'Игрушки', 'Красота', 'Авто'];
const ADJECTIVES = ['Компактный', 'Премиум', 'Универсальный', 'Эко', 'Умный', 'Классический', 'Портативный', 'Профессиональный'];
const PRODUCT_NOUNS = ['набор', 'устройство', 'контейнер', 'комплект', 'модуль', 'аксессуар', 'система', 'прибор'];
const TAGS = ['новинка', 'хит', 'скидка', 'limited', 'popular', 'eco', 'premium', 'basis', 'refurbished'];

const POST_TITLES = [
  'Как мы ускорили запросы в 5 раз',
  'Заметки о архитектуре GraphQL',
  'Обзор компонентов: что выбрать в этом году',
  'Почему данные важно нормализовать',
  'Инженерные метрики: с чего начать',
  'Опыт миграции на микросервисы',
  'Простой способ делать резервные копии',
  'Что нового в мире open source',
  'Как построить отказоустойчивый API',
  'Тестирование на реальных данных'
];

const POST_BODIES = [
  'В этой статье разбираем практические подходы и показываем примеры кода. Мы собрали данные из нескольких источников и сравнили результаты.',
  'Команда столкнулась с типичной проблемой: огромный объём данных и медленные ответы. Ниже — шаги, которые помогли нам справиться.',
  'Небольшое исследование: какие-patterns встречаются чаще всего и как они влияют на поддерживаемость проекта.',
  'Мы решили сделать структуру гибкой, чтобы пользователи сами формировали выборку через вложенные запросы.',
  'Делимся наблюдениями за последние месяцы и приводим конкретные цифры по нагрузке и времени отклика.'
];

const COMMENT_BODIES = [
  'Отличный разбор, спасибо!',
  'А как вы решали проблему с памятью?',
  'Мы пробовали похожий подход — работает.',
  'Интересно было бы увидеть бенчмарки.',
  'Не согласен с третьим пунктом, есть нюансы.',
  'Сохранил себе в закладки.',
  'Проверил на своих данных — эффект есть.',
  'Кажется, здесь можно добавить кэширование.'
];

const REVIEW_BODIES = [
  'Качество хорошее, пришло быстро.',
  'Соотношение цены и качества отличное.',
  'Работает как ожидалось, рекомендую.',
  'Есть мелкие замечания к упаковке.',
  'Использую второй месяц, доволен.',
  'Не совсем то, что я ожидал.'
];

const BASE_DATE = Date.UTC(2021, 0, 1);

function isoDate(random, maxDays = 1500) {
  return new Date(BASE_DATE + Math.floor(random() * maxDays) * 86400000).toISOString();
}

async function fetchJson(url, timeoutMs = 8000) {
  const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) throw new Error(`HTTP ${response.status} для ${url}`);
  return response.json();
}

function companyFor(random) {
  return {
    name: `${pick(COMPANY_PREFIX, random)}${pick(COMPANY_SUFFIX, random)}`,
    industry: pick(INDUSTRIES, random)
  };
}

function locationFor(random, country, city) {
  const chosenCountry = country || pick(COUNTRIES, random);
  const cityList = CITIES[chosenCountry] || CITIES.Default;
  return {
    country: chosenCountry,
    city: city || pick(cityList, random),
    coordinates: {
      lat: round(random() * 140 - 70, 4),
      lon: round(random() * 340 - 170, 4)
    }
  };
}

function makeUser(index, random, overrides = {}) {
  const first = pick(FIRST_NAMES, random);
  const last = pick(LAST_NAMES, random);
  return {
    id: overrides.id || makeId('u', index),
    name: overrides.name || `${first} ${last}`,
    email: overrides.email || `${normalizeAscii(first)}.${normalizeAscii(last)}.${index}@example.com`,
    age: overrides.age ?? (18 + Math.floor(random() * 55)),
    gender: overrides.gender || pick(['male', 'female'], random),
    phone: overrides.phone || `+7${String(1000000000 + Math.floor(random() * 8999999999))}`,
    registeredAt: overrides.registeredAt || isoDate(random),
    isActive: overrides.isActive ?? (random() > 0.18),
    location: overrides.location || locationFor(random),
    company: overrides.company || companyFor(random),
    tags: overrides.tags || pickMany(TAGS, 2 + Math.floor(random() * 3), random),
    favoriteProductIds: [],
    source: overrides.source || 'synthetic'
  };
}

function normalizeAscii(value) {
  return String(value).toLowerCase().replace(/[^a-z0-9]/g, '') || 'user';
}

function makePost(index, random, authorIds, overrides = {}) {
  return {
    id: overrides.id || makeId('p', index),
    title: overrides.title || `${pick(POST_TITLES, random)} #${index}`,
    body: overrides.body || pick(POST_BODIES, random),
    tags: overrides.tags || pickMany(['graphql', 'api', 'data', 'performance', 'nodejs', 'architecture', 'testing'], 2 + Math.floor(random() * 2), random),
    reactions: overrides.reactions ?? Math.floor(random() * 500),
    createdAt: overrides.createdAt || isoDate(random),
    authorId: overrides.authorId || pick(authorIds, random),
    source: overrides.source || 'synthetic'
  };
}

function makeComment(index, random, postId, authorIds, overrides = {}) {
  return {
    id: overrides.id || makeId('c', index),
    postId,
    authorId: overrides.authorId || pick(authorIds, random),
    body: overrides.body || pick(COMMENT_BODIES, random),
    createdAt: overrides.createdAt || isoDate(random, 1200),
    likes: overrides.likes ?? Math.floor(random() * 80),
    source: overrides.source || 'synthetic'
  };
}

function makeProduct(index, random, overrides = {}) {
  const category = overrides.category || pick(CATEGORIES, random);
  return {
    id: overrides.id || makeId('g', index),
    title: overrides.title || `${pick(ADJECTIVES, random)} ${pick(PRODUCT_NOUNS, random)} ${index}`,
    description: overrides.description || 'Универсальное решение для повседневных задач. Простое в использовании и обслуживании.',
    category,
    price: overrides.price ?? round(5 + random() * 495, 2),
    rating: overrides.rating ?? round(1 + random() * 4, 1),
    stock: overrides.stock ?? Math.floor(random() * 250),
    tags: overrides.tags || pickMany(TAGS, 2 + Math.floor(random() * 3), random),
    createdAt: overrides.createdAt || isoDate(random, 1200),
    source: overrides.source || 'synthetic'
  };
}

function makeReview(index, random, productId, authorIds, overrides = {}) {
  return {
    id: overrides.id || makeId('r', index),
    productId,
    authorId: overrides.authorId || pick(authorIds, random),
    rating: overrides.rating ?? (1 + Math.floor(random() * 5)),
    body: overrides.body || pick(REVIEW_BODIES, random),
    createdAt: overrides.createdAt || isoDate(random, 1200),
    source: overrides.source || 'synthetic'
  };
}

module.exports = {
  FIRST_NAMES,
  LAST_NAMES,
  COUNTRIES,
  CATEGORIES,
  TAGS,
  POST_BODIES,
  COMMENT_BODIES,
  REVIEW_BODIES,
  fetchJson,
  isoDate,
  companyFor,
  locationFor,
  makeUser,
  makePost,
  makeComment,
  makeProduct,
  makeReview,
  normalizeAscii
};
