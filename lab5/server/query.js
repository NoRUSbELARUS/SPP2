'use strict';

const {
  normalize, tokenize, getByPath, compareValues, encodeCursor, clamp
} = require('./util');

function matchFilter(item, filter, evaluator) {
  if (!filter) return true;

  if (Array.isArray(filter.and) && !filter.and.every((child) => matchFilter(item, child, evaluator))) {
    return false;
  }
  if (Array.isArray(filter.or) && filter.or.length && !filter.or.some((child) => matchFilter(item, child, evaluator))) {
    return false;
  }
  if (filter.not && matchFilter(item, filter.not, evaluator)) return false;

  return evaluator(item, filter);
}

function containsAll(haystack, tokens) {
  const value = normalize(haystack);
  return tokens.every((token) => value.includes(token));
}

const evaluators = {
  user(user, filter) {
    if (filter.id && user.id !== filter.id) return false;
    if (filter.country && normalize(user.location.country) !== normalize(filter.country)) return false;
    if (filter.city && normalize(user.location.city) !== normalize(filter.city)) return false;
    if (filter.minAge != null && user.age < filter.minAge) return false;
    if (filter.maxAge != null && user.age > filter.maxAge) return false;
    if (filter.isActive != null && user.isActive !== filter.isActive) return false;
    if (filter.gender && user.gender !== filter.gender) return false;
    if (filter.tag && !user.tags.some((tag) => normalize(tag) === normalize(filter.tag))) return false;
    if (filter.search) {
      const haystack = [
        user.name, user.email, user.location.country, user.location.city,
        user.company?.name, user.company?.industry, user.tags.join(' ')
      ].join(' ');
      if (!containsAll(haystack, tokenize(filter.search))) return false;
    }
    return true;
  },

  post(post, filter) {
    if (filter.id && post.id !== filter.id) return false;
    if (filter.authorId && post.authorId !== filter.authorId) return false;
    if (filter.tag && !post.tags.some((tag) => normalize(tag) === normalize(filter.tag))) return false;
    if (filter.minReactions != null && post.reactions < filter.minReactions) return false;
    if (filter.maxReactions != null && post.reactions > filter.maxReactions) return false;
    if (filter.from && new Date(post.createdAt) < new Date(filter.from)) return false;
    if (filter.to && new Date(post.createdAt) > new Date(filter.to)) return false;
    if (filter.search) {
      const haystack = [post.title, post.body, post.tags.join(' ')].join(' ');
      if (!containsAll(haystack, tokenize(filter.search))) return false;
    }
    return true;
  },

  product(product, filter) {
    if (filter.id && product.id !== filter.id) return false;
    if (filter.category && normalize(product.category) !== normalize(filter.category)) return false;
    if (filter.minPrice != null && product.price < filter.minPrice) return false;
    if (filter.maxPrice != null && product.price > filter.maxPrice) return false;
    if (filter.minRating != null && product.rating < filter.minRating) return false;
    if (filter.inStock != null && (product.stock > 0) !== filter.inStock) return false;
    if (filter.tag && !product.tags.some((tag) => normalize(tag) === normalize(filter.tag))) return false;
    if (filter.search) {
      const haystack = [product.title, product.description, product.category, product.tags.join(' ')].join(' ');
      if (!containsAll(haystack, tokenize(filter.search))) return false;
    }
    return true;
  }
};

const ALLOWED_SORT = {
  user: ['id', 'name', 'email', 'age', 'gender', 'registeredAt', 'isActive', 'score', 'country', 'city', 'postCount'],
  post: ['id', 'title', 'reactions', 'createdAt', 'authorName', 'commentCount'],
  product: ['id', 'title', 'price', 'rating', 'stock', 'category', 'createdAt'],
  comment: ['id', 'createdAt', 'likes'],
  review: ['id', 'createdAt', 'rating']
};

function applySort(items, sort, type, decorators = {}) {
  if (!Array.isArray(sort) || sort.length === 0) return items;

  const specs = sort.map((entry) => {
    const field = String(entry.field || '');
    if (!ALLOWED_SORT[type]?.includes(field)) {
      throw new Error(`Недопустимое поле сортировки "${field}" для ${type}`);
    }
    return { field, direction: entry.direction === 'DESC' ? -1 : 1 };
  });

  return [...items].sort((left, right) => {
    for (const spec of specs) {
      const leftValue = decorators[spec.field]
        ? decorators[spec.field](left)
        : getByPath(left, spec.field);
      const rightValue = decorators[spec.field]
        ? decorators[spec.field](right)
        : getByPath(right, spec.field);
      const comparison = compareValues(leftValue, rightValue);
      if (comparison !== 0) return comparison * spec.direction;
    }
    return 0;
  });
}

function paginate(items, pageInput) {
  const page = clamp(Math.trunc(Number(pageInput?.page) || 1), 1, 1000000);
  const pageSize = clamp(Math.trunc(Number(pageInput?.pageSize) || 20), 1, 100);
  const totalCount = items.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const start = (page - 1) * pageSize;
  const slice = items.slice(start, start + pageSize);

  return {
    items: slice,
    edges: slice.map((node, index) => ({ cursor: encodeCursor(`offset:${start + index}`), node })),
    pageInfo: {
      page,
      pageSize,
      totalCount,
      totalPages,
      hasNextPage: page < totalPages,
      hasPreviousPage: page > 1
    }
  };
}

function buildSearchIndex(collections) {
  const index = new Map();

  for (const [type, items] of Object.entries(collections)) {
    for (const item of items) {
      let text;
      if (type === 'user') {
        text = [item.name, item.email, item.location.country, item.location.city,
          item.company?.name, item.tags.join(' ')].join(' ');
      } else if (type === 'post') {
        text = [item.title, item.body, item.tags.join(' ')].join(' ');
      } else if (type === 'product') {
        text = [item.title, item.description, item.category, item.tags.join(' ')].join(' ');
      } else {
        continue;
      }

      const key = `${type}:${item.id}`;
      for (const token of new Set(tokenize(text))) {
        if (!index.has(token)) index.set(token, new Set());
        index.get(token).add(key);
      }
    }
  }

  return index;
}

function search(index, query, limit = 20) {
  const tokens = [...new Set(tokenize(query))];
  if (!tokens.length) return [];

  const sets = tokens.map((token) => index.get(token));
  if (sets.some((set) => !set)) return [];

  const matched = sets.reduce((intersection, set) => {
    const next = new Set();
    for (const key of intersection) if (set.has(key)) next.add(key);
    return next;
  });

  return [...matched].slice(0, clamp(limit, 1, 50));
}

module.exports = {
  matchFilter,
  evaluators,
  applySort,
  paginate,
  buildSearchIndex,
  search
};
