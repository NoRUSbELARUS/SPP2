import crypto from 'node:crypto';
import { config } from '../config.js';

/**
 * Простая защита от перебора: счётчик неудач по ключу (IP + email)
 * и блокировка на config.loginLockMs после лимита попыток.
 * Хранится в памяти процесса — для учебного приложения этого достаточно.
 */
const attempts = new Map();

function read(key) {
  const record = attempts.get(key);
  if (!record) return { count: 0, lockedUntil: 0 };
  if (record.lockedUntil && record.lockedUntil <= Date.now()) {
    attempts.delete(key);
    return { count: 0, lockedUntil: 0 };
  }
  return record;
}

export const loginGuard = {
  check(key, max = config.loginMaxAttempts, lockMs = config.loginLockMs) {
    const record = read(key);
    const retryAfter = Math.ceil((record.lockedUntil - Date.now()) / 1000);
    return {
      blocked: record.lockedUntil > Date.now(),
      retryAfter: Math.max(0, retryAfter),
      attempts: record.count,
    };
  },

  fail(key, max = config.loginMaxAttempts, lockMs = config.loginLockMs) {
    const record = read(key);
    record.count += 1;
    if (record.count >= max && !record.lockedUntil) {
      record.lockedUntil = Date.now() + lockMs;
    }
    attempts.set(key, record);
    return this.check(key, max, lockMs);
  },

  clear(key) {
    attempts.delete(key);
  },
};

/** Одноразовые токены восстановления доступа с ограниченным сроком жизни. */
const recoveryTokens = new Map();

export const recoveryStore = {
  create(userId, ttlSeconds = config.recoveryTtlSeconds) {
    const token = crypto.randomBytes(32).toString('hex');
    recoveryTokens.set(token, { userId, exp: Date.now() / 1000 + ttlSeconds });
    return token;
  },

  consume(token) {
    const record = recoveryTokens.get(token);
    recoveryTokens.delete(token); // токен одноразовый
    if (!record || record.exp <= Date.now() / 1000) return null;
    return record;
  },
};
