import assert from 'node:assert/strict';
import test from 'node:test';
import { loginGuard, recoveryStore } from '../src/auth/guards.js';
import { signToken, verifyToken } from '../src/auth/jwt.js';
import { hashPassword, verifyPassword } from '../src/auth/passwords.js';

test('JWT: подпись, срок действия и подмена', () => {
  const token = signToken({ sub: 'u1', role: 'admin' }, 60);
  const claims = verifyToken(token);
  assert.equal(claims.sub, 'u1');
  assert.equal(claims.role, 'admin');
  assert.ok(claims.jti);

  assert.equal(verifyToken(`${token.slice(0, -1)}x`), null);
  assert.equal(verifyToken(signToken({ sub: 'u1' }, -1)), null);
  assert.equal(verifyToken('not-a-token'), null);
});

test('пароль: scrypt-хэш и проверка', async () => {
  const hash = await hashPassword('secret123');
  assert.notEqual(hash, 'secret123');
  assert.equal(await verifyPassword('secret123', hash), true);
  assert.equal(await verifyPassword('wrong', hash), false);
});

test('защита от перебора: блокировка и сброс', () => {
  const key = 'test-ip:unit@example.com';
  loginGuard.clear(key);
  for (let i = 0; i < 4; i += 1) loginGuard.fail(key);
  assert.equal(loginGuard.check(key).blocked, false);
  const blocked = loginGuard.fail(key);
  assert.equal(blocked.blocked, true);
  assert.ok(blocked.retryAfter > 0);
  loginGuard.clear(key);
  assert.equal(loginGuard.check(key).blocked, false);
});

test('токен восстановления одноразовый', () => {
  const token = recoveryStore.create('u1', 60);
  assert.equal(recoveryStore.consume(token).userId, 'u1');
  assert.equal(recoveryStore.consume(token), null);
  assert.equal(recoveryStore.consume(signToken({}, 60)), null);
});
