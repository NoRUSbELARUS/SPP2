import assert from 'node:assert/strict';
import test from 'node:test';
import { call, login, startServer, stubQuery } from '../test-utils/helpers.js';

test('ролевая модель и коды ответов HTTP', async (t) => {
  const base = await startServer(t, stubQuery());
  const viewer = await login(base, 'viewer@example.com', 'viewer123');
  const editor = await login(base, 'editor@example.com', 'editor123');
  const admin = await login(base, 'admin@example.com', 'admin123');

  const unauth = await call(base, '/api/products');
  assert.equal(unauth.status, 401);
  assert.equal(unauth.data.error.code, 'UNAUTHORIZED');
  assert.ok(unauth.headers.get('www-authenticate'));

  const list = await call(base, '/api/products', { token: viewer.token });
  assert.equal(list.status, 200);
  assert.equal(list.data[0].id, 1);

  const forbidden = await call(base, '/api/products', {
    method: 'POST',
    token: viewer.token,
    body: { name: 'Новый', price: 10, category: 'другое' },
  });
  assert.equal(forbidden.status, 403);
  assert.equal(forbidden.data.error.code, 'FORBIDDEN');

  const created = await call(base, '/api/products', {
    method: 'POST',
    token: editor.token,
    body: { name: 'Новый', price: 10, category: 'другое' },
  });
  assert.equal(created.status, 201);

  const invalid = await call(base, '/api/products', {
    method: 'POST',
    token: editor.token,
    body: { name: '', price: -1, category: 'нет' },
  });
  assert.equal(invalid.status, 422);
  assert.equal(invalid.data.error.code, 'VALIDATION_ERROR');
  assert.ok(invalid.data.error.details.length >= 2);

  const badId = await call(base, '/api/products/abc', { token: viewer.token });
  assert.equal(badId.status, 422);

  const malformed = await call(base, '/api/products', {
    method: 'POST',
    token: editor.token,
    raw: '{oops',
  });
  assert.equal(malformed.status, 400);
  assert.equal(malformed.data.error.code, 'MALFORMED_JSON');

  const removed = await call(base, '/api/products/1', {
    method: 'DELETE',
    token: admin.token,
  });
  assert.equal(removed.status, 200);

  const adminUsers = await call(base, '/api/admin/users', { token: admin.token });
  assert.equal(adminUsers.status, 200);
  assert.equal(adminUsers.data.length, 3);

  const adminForbidden = await call(base, '/api/admin/users', {
    token: viewer.token,
  });
  assert.equal(adminForbidden.status, 403);

  const missing = await call(base, '/api/unknown', { token: viewer.token });
  assert.equal(missing.status, 404);
  assert.equal(missing.data.error.code, 'NOT_FOUND');

  // 405 с Allow для известного пути с неверным методом
  const wrongMethod = await call(base, '/health', { method: 'DELETE' });
  assert.equal(wrongMethod.status, 405);
  assert.equal(wrongMethod.data.error.code, 'METHOD_NOT_ALLOWED');
  assert.ok(wrongMethod.headers.get('allow')?.includes('GET'));

  const wrongMethod2 = await call(base, '/api/products', {
    method: 'PUT',
    token: editor.token,
  });
  assert.equal(wrongMethod2.status, 405);
  assert.ok(wrongMethod2.headers.get('allow')?.includes('POST'));

  const wrongMethod3 = await call(base, '/api/auth/login', { method: 'PATCH' });
  assert.equal(wrongMethod3.status, 405);
  assert.ok(wrongMethod3.headers.get('allow')?.includes('POST'));

  // JSON-404 и для путей вне /api
  const unknownPage = await call(base, '/no-such-page');
  assert.equal(unknownPage.status, 404);
  assert.equal(unknownPage.data.error.code, 'NOT_FOUND');
});

test('структурированная ошибка содержит requestId', async (t) => {
  const base = await startServer(t, stubQuery());
  const response = await call(base, '/api/products');
  assert.match(response.data.error.requestId, /^[0-9a-f-]{36}$/);
  assert.equal(typeof response.data.error.message, 'string');
  // X-Request-Id в ответе совпадает с requestId в теле ошибки
  assert.equal(response.headers.get('x-request-id'), response.data.error.requestId);
});
