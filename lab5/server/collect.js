'use strict';

const { mulberry32 } = require('./util');
const { makeReview } = require('./sources/common');
const collectUsers = require('./sources/users');
const collectProducts = require('./sources/products');
const collectPosts = require('./sources/posts');
const storage = require('./storage');

function sourceInfo(name, result) {
  return {
    name,
    url: result.url,
    status: result.status,
    records: result.count,
    fetched: result.fetched,
    error: result.error,
    lastUpdated: new Date().toISOString()
  };
}

async function collectAll() {
  const startedAt = Date.now();

  const userResult = await collectUsers();
  const authorIds = userResult.users.map((user) => user.id);

  const [productResult, postResult] = await Promise.all([
    collectProducts(),
    collectPosts(authorIds)
  ]);

  const random = mulberry32(40404);
  const reviews = [];
  for (const product of productResult.products) {
    const count = 1 + Math.floor(random() * 3);
    for (let i = 0; i < count; i += 1) {
      reviews.push(makeReview(reviews.length + 1, random, product.id, authorIds, {
        rating: Math.max(1, Math.min(5, Math.round(product.rating + (random() - 0.5) * 2)))
      }));
    }
  }

  for (const user of userResult.users) {
    if (random() > 0.35) {
      const favorites = new Set();
      const count = 1 + Math.floor(random() * 5);
      while (favorites.size < count) {
        favorites.add(productResult.products[Math.floor(random() * productResult.products.length)].id);
      }
      user.favoriteProductIds = [...favorites];
    }
  }

  const sources = [
    sourceInfo('RandomUser API', userResult),
    sourceInfo('DummyJSON Products', productResult),
    sourceInfo('JSONPlaceholder', postResult)
  ];

  const data = {
    meta: {
      version: 1,
      generatedAt: new Date().toISOString(),
      generator: 'lab5 collector',
      sources
    },
    users: userResult.users,
    products: productResult.products,
    posts: postResult.posts,
    comments: postResult.comments,
    reviews
  };

  return {
    data,
    sources,
    startedAt: new Date(startedAt).toISOString(),
    finishedAt: new Date().toISOString(),
    totalRecords: data.users.length + data.products.length + data.posts.length +
      data.comments.length + data.reviews.length
  };
}

if (require.main === module) {
  (async () => {
    console.log('[collect] Начинаем сбор данных из 3 источников...');
    const result = await collectAll();
    storage.save(result.data);
    console.log(`[collect] Всего записей: ${result.totalRecords}`);
    for (const source of result.sources) {
      console.log(`[collect] ${source.name}: ${source.status}, ${source.records} записей`);
      if (source.error) console.log(`[collect]   ошибка: ${source.error}`);
    }
    console.log(`[collect] Снимок сохранён: ${storage.FILE}`);
  })().catch((err) => {
    console.error('[collect] Критическая ошибка:', err);
    process.exitCode = 1;
  });
}

module.exports = { collectAll };
