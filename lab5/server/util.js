'use strict';

const crypto = require('node:crypto');

function mulberry32(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashString(value) {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function normalize(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function tokenize(value) {
  return normalize(value).split(/[^a-z0-9а-яё]+/i).filter(Boolean);
}

function getByPath(object, path) {
  return String(path).split('.').reduce((acc, key) => (acc == null ? acc : acc[key]), object);
}

function compareValues(left, right) {
  if (left == null && right == null) return 0;
  if (left == null) return -1;
  if (right == null) return 1;

  if (typeof left === 'number' && typeof right === 'number') return left - right;
  if (left instanceof Date || right instanceof Date) {
    return new Date(left).getTime() - new Date(right).getTime();
  }
  if (typeof left === 'boolean' && typeof right === 'boolean') return Number(left) - Number(right);

  return normalize(left).localeCompare(normalize(right), 'ru');
}

function encodeCursor(value) {
  return Buffer.from(String(value), 'utf8').toString('base64url');
}

function decodeCursor(cursor) {
  try {
    return Buffer.from(String(cursor), 'base64url').toString('utf8');
  } catch {
    return null;
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function round(value, digits = 2) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function pick(list, random) {
  return list[Math.floor(random() * list.length)];
}

function pickMany(list, count, random) {
  const result = new Set();
  while (result.size < count && result.size < list.length) {
    result.add(list[Math.floor(random() * list.length)]);
  }
  return [...result];
}

function makeId(prefix, index) {
  return `${prefix}_${String(index).padStart(6, '0')}`;
}

function createCache(limit = 200, ttlMs = 30000) {
  const cache = new Map();

  return {
    get(key) {
      const entry = cache.get(key);
      if (!entry) return undefined;
      if (Date.now() > entry.expires) {
        cache.delete(key);
        return undefined;
      }
      cache.delete(key);
      cache.set(key, entry);
      return entry.value;
    },
    set(key, value) {
      if (cache.has(key)) cache.delete(key);
      cache.set(key, { value, expires: Date.now() + ttlMs });
      while (cache.size > limit) cache.delete(cache.keys().next().value);
    },
    clear() {
      cache.clear();
    },
    get size() {
      return cache.size;
    }
  };
}

function requestId() {
  return crypto.randomBytes(6).toString('hex');
}

module.exports = {
  mulberry32,
  hashString,
  normalize,
  tokenize,
  getByPath,
  compareValues,
  encodeCursor,
  decodeCursor,
  clamp,
  round,
  pick,
  pickMany,
  makeId,
  createCache,
  requestId
};
