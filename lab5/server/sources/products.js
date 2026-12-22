'use strict';

const { mulberry32, round } = require('../util');
const { fetchJson, makeProduct, CATEGORIES } = require('./common');

const TARGET = 3000;

module.exports = async function collectProducts() {
  const random = mulberry32(20202);
  const base = [];
  const errors = [];

  try {
    for (let skip = 0; skip < 400; skip += 200) {
      const data = await fetchJson(`https://dummyjson.com/products?limit=200&skip=${skip}`);
      if (Array.isArray(data.products)) base.push(...data.products);
    }
  } catch (err) {
    errors.push(err.message);
  }

  const realBase = base.length > 0;
  if (!realBase) {
    for (let i = 0; i < 60; i += 1) base.push(makeProduct(i + 1, random));
  }

  const products = [];
  for (let index = 1; index <= TARGET; index += 1) {
    const sample = base[index % base.length];
    products.push(makeProduct(index, random, {
      title: `${sample.title || sample.name || 'Товар'} ${index}`,
      description: sample.description,
      category: sample.category || CATEGORIES[index % CATEGORIES.length],
      price: round((Number(sample.price) || 50) * (0.6 + random() * 1.2), 2),
      rating: round(Number(sample.rating) || (1 + random() * 4), 1),
      stock: Number.isFinite(sample.stock) ? sample.stock : Math.floor(random() * 250),
      tags: Array.isArray(sample.tags) && sample.tags.length ? sample.tags : undefined,
      source: realBase ? 'dummyjson.com' : 'synthetic'
    }));
  }

  return {
    products,
    status: errors.length ? (realBase ? 'partial' : 'fallback') : 'ok',
    fetched: realBase ? base.length : 0,
    count: products.length,
    error: errors.length ? errors.join('; ') : null,
    url: 'https://dummyjson.com/products'
  };
};
