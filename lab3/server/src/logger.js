import { randomUUID } from 'node:crypto';
import { config } from './config.js';

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const minLevel = LEVELS[config.logLevel] ?? LEVELS.info;

function emit(level, message, fields = {}) {
  if (LEVELS[level] < minLevel) return;

  const entry = {
    time: new Date().toISOString(),
    level,
    message,
    ...Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined)),
  };

  const stream = level === 'error' ? process.stderr : process.stdout;
  stream.write(`${JSON.stringify(entry)}\n`);
}

function makeLogger(base = {}) {
  return {
    info: (message, fields = {}) => emit('info', message, { ...base, ...fields }),
    warn: (message, fields = {}) => emit('warn', message, { ...base, ...fields }),
    error: (message, fields = {}) => emit('error', message, { ...base, ...fields }),
  };
}

export const logger = makeLogger();

/** Один JSON-лог на каждый HTTP-запрос. */
export function requestLogger(req, res, next) {
  req.id = randomUUID();
  res.setHeader('X-Request-Id', req.id);
  const startedAt = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    logger.info('http.request', {
      requestId: req.id,
      method: req.method,
      path: req.originalUrl.split('?')[0],
      status: res.statusCode,
      durationMs: Math.round(durationMs * 100) / 100,
      ip: req.ip,
      userId: req.user?.id,
      role: req.user?.role,
    });
  });

  next();
}
