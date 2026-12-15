import crypto from 'node:crypto';
import { config } from '../config.js';

/**
 * Учёт активных подключений: один JWT = одна сессия (по jti).
 * На пользователя разрешено не более config.maxSessionsPerUser сессий —
 * при превышении самая старая отзывается.
 */
const sessions = new Map(); // jti -> { sub, email, role, exp }
const byUser = new Map(); // userId -> Set<jti> (порядок вставки = возраст)

function revoke(jti) {
  const session = sessions.get(jti);
  if (!session) return;
  sessions.delete(jti);
  const list = byUser.get(session.sub);
  list?.delete(jti);
  if (list?.size === 0) byUser.delete(session.sub);
}

function cleanup() {
  const now = Date.now() / 1000;
  for (const [jti, session] of sessions) {
    if (session.exp <= now) revoke(jti);
  }
}

const cleanupTimer = setInterval(cleanup, 60_000);
cleanupTimer.unref();

export function createSession(user) {
  cleanup();

  const owned = byUser.get(user.id) || new Set();
  while (owned.size >= config.maxSessionsPerUser) {
    revoke(owned.values().next().value);
  }

  const jti = crypto.randomUUID();
  sessions.set(jti, {
    sub: user.id,
    email: user.email,
    role: user.role,
    exp: Date.now() / 1000 + config.tokenTtlSeconds,
  });
  owned.add(jti);
  byUser.set(user.id, owned);
  return jti;
}

export function getSession(jti) {
  cleanup();
  const session = sessions.get(jti);
  return session && session.exp > Date.now() / 1000 ? session : null;
}

export function revokeSession(jti) {
  revoke(jti);
}

export function revokeAllForUser(userId) {
  for (const jti of [...(byUser.get(userId) || [])]) revoke(jti);
}

export function listSessionsForUser(userId) {
  cleanup();
  return [...(byUser.get(userId) || [])].map((jti) => ({
    jti,
    ...sessions.get(jti),
  }));
}

export function listAllSessions() {
  cleanup();
  return [...sessions.entries()].map(([jti, session]) => ({ jti, ...session }));
}
