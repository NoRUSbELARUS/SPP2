import assert from 'node:assert/strict';
import test from 'node:test';
import { initDb, pool } from '../src/db.js';

test('initDb заполняет пустую таблицу демо-товарами и двигает SERIAL', async (t) => {
  const originalQuery = pool.query;
  const calls = [];
  pool.query = async (sql, params) => {
    calls.push({ sql, params });
    if (/COUNT\(\*\)/.test(sql)) return { rows: [{ count: 0 }] };
    return { rows: [] };
  };
  t.after(() => {
    pool.query = originalQuery;
  });

  await initDb();

  const inserts = calls.filter((call) => /INSERT INTO products/.test(call.sql));
  assert.equal(inserts.length, 1);
  assert.ok(/ON CONFLICT/.test(inserts[0].sql));
  assert.equal(inserts[0].params.length, 15); // 5 колонок × 3 демо-позиции
  assert.ok(calls.some((call) => /setval/.test(call.sql)));
});
