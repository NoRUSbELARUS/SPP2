import { createApp } from '../src/app.js';
import { pool } from '../src/db.js';
import { initUsers } from '../src/store/users.js';

export const productRow = {
  id: 1,
  name: 'Товар',
  description: '',
  price: '100.00',
  category: 'другое',
  image_file: null,
  created_at: new Date().toISOString(),
};

/** Поднимает приложение на случайном порту; DB подменяется заглушкой. */
export async function startServer(t, query = async () => ({ rows: [] })) {
  await initUsers();
  const originalQuery = pool.query;
  pool.query = query;

  const app = createApp();
  const server = app.listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(async () => {
    await new Promise((resolve) => server.close(resolve));
    pool.query = originalQuery;
  });

  return `http://127.0.0.1:${server.address().port}`;
}

export function stubQuery() {
  return async (sql) => {
    if (/^\s*INSERT|^\s*UPDATE|^\s*SELECT/.test(sql)) return { rows: [productRow] };
    return { rows: [] };
  };
}

export async function call(base, path, options = {}) {
  const { method = 'GET', token, body, raw, headers = {} } = options;
  const init = { method, headers: { ...headers } };

  if (token) init.headers.Authorization = `Bearer ${token}`;
  if (raw !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = raw;
  } else if (body !== undefined) {
    init.headers['Content-Type'] = 'application/json';
    init.body = JSON.stringify(body);
  }

  const response = await fetch(`${base}${path}`, init);
  const text = await response.text();
  let data = null;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  return { status: response.status, data, headers: response.headers };
}

export async function login(base, email, password) {
  const response = await call(base, '/api/auth/login', {
    method: 'POST',
    body: { email, password },
  });
  if (response.status !== 200) {
    throw new Error(`Не удалось войти: ${JSON.stringify(response.data)}`);
  }
  return response.data;
}
