import crypto from 'node:crypto';
import { config } from '../config.js';

const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const sign = (data) =>
  crypto.createHmac('sha256', config.jwtSecret).update(data).digest('base64url');

/** Подписывает временный ключ доступа: exp и jti обязательны. */
export function signToken(payload, ttlSeconds = config.tokenTtlSeconds) {
  const now = Math.floor(Date.now() / 1000);
  const claims = {
    ...payload,
    iat: now,
    exp: now + ttlSeconds,
    jti: payload.jti || crypto.randomUUID(),
  };
  const data = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode(claims)}`;
  return `${data}.${sign(data)}`;
}

/** Возвращает полезную нагрузку или null, если подпись/срок действия неверны. */
export function verifyToken(token) {
  if (typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  const [headerPart, payloadPart, signature] = parts;
  const expected = sign(`${headerPart}.${payloadPart}`);
  const actualBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expected);
  if (
    actualBuffer.length !== expectedBuffer.length ||
    !crypto.timingSafeEqual(actualBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const header = JSON.parse(Buffer.from(headerPart, 'base64url').toString());
    if (header.alg !== 'HS256') return null;

    const claims = JSON.parse(Buffer.from(payloadPart, 'base64url').toString());
    if (typeof claims.exp !== 'number' || claims.exp <= Math.floor(Date.now() / 1000)) {
      return null;
    }
    // Обязательные типизированные клеймы: защита от подделки структуры ключа.
    if (
      typeof claims.sub !== 'string' ||
      typeof claims.role !== 'string' ||
      typeof claims.jti !== 'string'
    ) {
      return null;
    }
    return claims;
  } catch {
    return null;
  }
}
