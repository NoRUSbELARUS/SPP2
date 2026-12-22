'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const {
  parse, validate, execute, specifiedRules, GraphQLError, Kind, getOperationAST
} = require('graphql');
const { WebSocketServer } = require('ws');
const { useServer } = require('graphql-ws/use/ws');

const { DataStore } = require('./data');
const { createSchema } = require('./schema');
const { createCache, requestId } = require('./util');

const PORT = Number.parseInt(process.env.PORT || '4000', 10);
const PUBLIC_DIR = path.join(__dirname, '..', 'public');

const MAX_BODY_BYTES = 1024 * 1024;
const MAX_DEPTH = 12;
const RATE_WINDOW_MS = 60000;
const RATE_LIMIT = 120;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const store = new DataStore();
const schema = createSchema();
const responseCache = createCache(150, 20000);
const rateLimits = new Map();

function depthLimitRule(maxDepth) {
  return (context) => ({
    OperationDefinition(node) {
      const visit = (selectionSet, depth) => {
        if (depth > maxDepth) {
          context.reportError(new GraphQLError(
            `Глубина запроса ${depth} превышает допустимую (${maxDepth})`,
            { nodes: [node] }
          ));
          return;
        }

        for (const selection of selectionSet.selections) {
          if (selection.kind === Kind.FIELD && selection.selectionSet) {
            visit(selection.selectionSet, depth + 1);
          } else if (selection.kind === Kind.INLINE_FRAGMENT) {
            visit(selection.selectionSet, depth);
          } else if (selection.kind === Kind.FRAGMENT_SPREAD) {
            const fragment = context.getFragment(selection.name.value);
            if (fragment) visit(fragment.selectionSet, depth);
          }
        }
      };

      visit(node.selectionSet, 1);
    }
  });
}

const validationRules = [...specifiedRules, depthLimitRule(MAX_DEPTH)];

function corsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
}

function sendJson(res, status, payload) {
  corsHeaders(res);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(payload));
}

function isRateLimited(ip) {
  const now = Date.now();
  let entry = rateLimits.get(ip);
  if (!entry || now >= entry.resetAt) {
    entry = { count: 0, resetAt: now + RATE_WINDOW_MS };
    rateLimits.set(ip, entry);
  }
  entry.count += 1;
  return entry.count > RATE_LIMIT;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;

    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('Тело запроса слишком большое'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function handleGraphQL(req, res) {
  const rid = requestId();
  const ip = req.socket.remoteAddress || 'unknown';

  if (isRateLimited(ip)) {
    sendJson(res, 429, { errors: [{ message: 'Слишком много запросов. Повторите позже.' }] });
    return;
  }

  let body;
  try {
    body = JSON.parse(await readBody(req));
  } catch (err) {
    sendJson(res, 400, { errors: [{ message: `Некорректное тело запроса: ${err.message}` }] });
    return;
  }

  const { query, variables, operationName } = body;
  if (typeof query !== 'string' || !query.trim()) {
    sendJson(res, 400, { errors: [{ message: 'Поле query обязательно и должно быть строкой' }] });
    return;
  }

  let document;
  try {
    document = parse(query);
  } catch (err) {
    sendJson(res, 400, { errors: [{ message: err.message }] });
    return;
  }

  const validationErrors = validate(schema, document, validationRules);
  if (validationErrors.length) {
    sendJson(res, 400, { errors: validationErrors.map((error) => ({ message: error.message })) });
    return;
  }

  const operation = getOperationAST(document, operationName);
  if (!operation) {
    sendJson(res, 400, { errors: [{ message: 'Операция не найдена' }] });
    return;
  }
  if (operation.operation === 'subscription') {
    sendJson(res, 400, { errors: [{ message: 'Подписки доступны только через WebSocket /graphql' }] });
    return;
  }

  const cacheKey = crypto.createHash('sha1')
    .update(JSON.stringify({ query, variables: variables || {}, operationName: operationName || '' }))
    .digest('hex');

  if (operation.operation === 'query') {
    const cached = responseCache.get(cacheKey);
    if (cached) {
      corsHeaders(res);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'X-Cache': 'HIT' });
      res.end(cached);
      return;
    }
  }

  const started = Date.now();
  try {
    const result = await execute({
      schema,
      document,
      variableValues: variables,
      operationName,
      contextValue: { store, requestId: rid }
    });

    store.recordQuery(Date.now() - started);

    if (operation.operation === 'mutation') {
      responseCache.clear();
    }

    const payload = JSON.stringify(result);
    if (operation.operation === 'query' && !(result.errors && result.errors.length)) {
      responseCache.set(cacheKey, payload);
    }

    corsHeaders(res);
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Request-Id': rid,
      'X-Cache': 'MISS'
    });
    res.end(payload);
  } catch (err) {
    store.recordQuery(Date.now() - started);
    console.error(`[graphql:${rid}] Ошибка выполнения:`, err.message);
    sendJson(res, 200, { errors: [{ message: err.message }] });
  }
}

function serveStatic(req, res) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end('Bad request');
    return;
  }

  if (pathname === '/') pathname = '/index.html';
  const filePath = path.resolve(PUBLIC_DIR, `.${pathname}`);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403).end('Forbidden');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    corsHeaders(res);
    res.writeHead(204).end();
    return;
  }

  let pathname;
  try {
    pathname = new URL(req.url, 'http://localhost').pathname;
  } catch {
    res.writeHead(400).end('Bad request');
    return;
  }

  if (pathname === '/graphql') {
    if (req.method === 'GET') {
      corsHeaders(res);
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('GraphQL endpoint. Отправляйте POST с { query, variables, operationName }.');
      return;
    }
    if (req.method === 'POST') {
      handleGraphQL(req, res).catch((err) => {
        console.error('[graphql] Необработанная ошибка:', err);
        sendJson(res, 500, { errors: [{ message: 'Внутренняя ошибка сервера' }] });
      });
      return;
    }
  }

  serveStatic(req, res);
});

const wsServer = new WebSocketServer({ server, path: '/graphql' });
useServer({
  schema,
  context: async () => ({ store })
}, wsServer);

setInterval(() => store.saveNow(), 60000).unref();
setInterval(() => {
  const now = Date.now();
  for (const [ip, entry] of rateLimits) {
    if (now >= entry.resetAt) rateLimits.delete(ip);
  }
}, RATE_WINDOW_MS).unref();

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n[server] ${signal}: сохраняем данные...`);
  store.saveNow();
  wsServer.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('unhandledRejection', (reason) => console.error('[process] unhandledRejection:', reason));
process.on('uncaughtException', (err) => console.error('[process] uncaughtException:', err));

store.init().then(() => {
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`[server] DataHub: http://localhost:${PORT}`);
    console.log(`[server] GraphQL: http://localhost:${PORT}/graphql`);
    console.log(`[server] Subscriptions: ws://localhost:${PORT}/graphql`);
    console.log(`[server] Записей в хранилище: ${store.totalRecords()}`);
  });
}).catch((err) => {
  console.error('[server] Не удалось запуститься:', err);
  process.exit(1);
});
