import assert from 'node:assert/strict';
import test from 'node:test';
import { call, login, startServer } from '../test-utils/helpers.js';

test('вход выдаёт временный ключ с ролью', async (t) => {
  const base = await startServer(t);
  const viewer = await login(base, 'viewer@example.com', 'viewer123');
  const editor = await login(base, 'editor@example.com', 'editor123');
  const admin = await login(base, 'admin@example.com', 'admin123');

  assert.equal(viewer.user.role, 'viewer');
  assert.equal(editor.user.role, 'editor');
  assert.equal(admin.user.role, 'admin');
  assert.equal(viewer.tokenType, 'Bearer');
  assert.ok(viewer.expiresIn > 0);

  const me = await call(base, '/api/auth/me', { token: viewer.token });
  assert.equal(me.status, 200);
  assert.equal(me.data.user.role, 'viewer');
});

test('неверные учётные данные дают 401', async (t) => {
  const base = await startServer(t);
  const response = await call(base, '/api/auth/login', {
    method: 'POST',
    body: { email: 'editor@example.com', password: 'nope' },
  });
  assert.equal(response.status, 401);
  assert.equal(response.data.error.code, 'INVALID_CREDENTIALS');
});

test('перебор пароля блокируется с кодом 429 и Retry-After', async (t) => {
  const base = await startServer(t);
  for (let i = 0; i < 5; i += 1) {
    const response = await call(base, '/api/auth/login', {
      method: 'POST',
      body: { email: 'brute@example.com', password: 'wrong' },
    });
    if (i < 4) assert.equal(response.status, 401);
    else {
      assert.equal(response.status, 429);
      assert.equal(response.data.error.code, 'TOO_MANY_REQUESTS');
      assert.ok(Number(response.headers.get('retry-after')) > 0);
    }
  }
});

test('контроль активных подключений: старый ключ отзывается', async (t) => {
  const base = await startServer(t);
  const tokens = [];
  for (let i = 0; i < 4; i += 1) {
    tokens.push((await login(base, 'editor@example.com', 'editor123')).token);
  }

  const first = await call(base, '/api/auth/me', { token: tokens[0] });
  assert.equal(first.status, 401); // самый старый вытеснен лимитом сессий
  const last = await call(base, '/api/auth/me', { token: tokens[3] });
  assert.equal(last.status, 200);

  const sessions = await call(base, '/api/auth/sessions', { token: tokens[3] });
  assert.equal(sessions.data.count, 3);
  assert.equal(sessions.data.limit, 3);

  const logout = await call(base, '/api/auth/logout', {
    method: 'POST',
    token: tokens[3],
  });
  assert.equal(logout.status, 204);
  assert.equal(
    (await call(base, '/api/auth/me', { token: tokens[3] })).status,
    401,
  );
});

test('восстановление доступа одноразовым ключом', async (t) => {
  const base = await startServer(t);
  const forgot = await call(base, '/api/auth/forgot', {
    method: 'POST',
    body: { email: 'viewer@example.com' },
  });
  assert.equal(forgot.status, 202);
  const token = forgot.data.recoveryToken;
  assert.ok(token);

  const reset = await call(base, '/api/auth/reset', {
    method: 'POST',
    body: { token, password: 'newpass123' },
  });
  assert.equal(reset.status, 200);

  const reused = await call(base, '/api/auth/reset', {
    method: 'POST',
    body: { token, password: 'otherpass123' },
  });
  assert.equal(reused.status, 400);
  assert.equal(reused.data.error.code, 'INVALID_RECOVERY_TOKEN');

  assert.equal(
    (await call(base, '/api/auth/login', {
      method: 'POST',
      body: { email: 'viewer@example.com', password: 'viewer123' },
    })).status,
    401,
  );
  assert.equal(
    (await login(base, 'viewer@example.com', 'newpass123')).user.role,
    'viewer',
  );
});

test('неизвестный email не раскрывает существование аккаунта', async (t) => {
  const base = await startServer(t);
  const response = await call(base, '/api/auth/forgot', {
    method: 'POST',
    body: { email: 'unknown@example.com' },
  });
  assert.equal(response.status, 202);
  assert.equal(response.data.recoveryToken, undefined);
});

test('лимит forgot считается на пару IP + email, а не на один IP', async (t) => {
  const base = await startServer(t);
  for (let i = 0; i < 5; i += 1) {
    const response = await call(base, '/api/auth/forgot', {
      method: 'POST',
      body: { email: 'flood@example.com' },
    });
    assert.equal(response.status, 202);
  }

  const blocked = await call(base, '/api/auth/forgot', {
    method: 'POST',
    body: { email: 'flood@example.com' },
  });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.data.error.code, 'TOO_MANY_REQUESTS');
  assert.ok(Number(blocked.headers.get('retry-after')) > 0);

  // Другой email с того же IP не заблокирован общим лимитом
  const other = await call(base, '/api/auth/forgot', {
    method: 'POST',
    body: { email: 'other@example.com' },
  });
  assert.equal(other.status, 202);
});
