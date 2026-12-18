'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { WebSocketServer } = require('ws');

const C = require('./constants');
const storage = require('./storage');
const Game = require('./game');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon'
};

const server = http.createServer((req, res) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end('Bad request');
    return;
  }

  if (pathname === '/') pathname = '/index.html';

  const filePath = path.resolve(PUBLIC_DIR, `.${pathname}`);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep) && filePath !== PUBLIC_DIR) {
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
});

const wss = new WebSocketServer({ noServer: true });

server.on('upgrade', (req, socket, head) => {
  let pathname;
  try {
    pathname = new URL(req.url, 'http://localhost').pathname;
  } catch {
    socket.destroy();
    return;
  }

  if (pathname !== '/ws') {
    socket.destroy();
    return;
  }

  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

const game = new Game(storage);

function send(ws, payload) {
  if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(payload));
}

function broadcast(payload) {
  const data = JSON.stringify(payload);
  for (const client of wss.clients) {
    if (client.readyState === client.OPEN) client.send(data);
  }
}

wss.on('connection', (ws) => {
  let player = null;
  let lastInputAt = 0;

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(raw.toString());
    } catch {
      return;
    }

    if (!msg || typeof msg !== 'object') return;

    if (msg.type === 'join') {
      if (player) return;

      const name = String(msg.name || 'Игрок').trim().slice(0, C.MAX_NAME_LENGTH) || 'Игрок';
      const clientId = String(msg.clientId || '').slice(0, 64);

      player = game.addPlayer(name, clientId);
      player.ws = ws;

      send(ws, {
        type: 'welcome',
        id: player.id,
        clientId: player.clientId,
        world: C.WORLD,
        allTimeTop: game.allTimeTop()
      });
      send(ws, game.snapshot());
      broadcast({ type: 'system', text: `${name} присоединился к арене` });
      return;
    }

    if (!player) return;

    switch (msg.type) {
      case 'input': {
        const now = Date.now();
        if (now - lastInputAt < C.INPUT_MIN_INTERVAL_MS) return;
        lastInputAt = now;

        if (Number.isFinite(msg.x) && Number.isFinite(msg.y)) {
          player.targetX = Math.min(C.WORLD.WIDTH, Math.max(0, msg.x));
          player.targetY = Math.min(C.WORLD.HEIGHT, Math.max(0, msg.y));
        }
        break;
      }
      case 'respawn': {
        if (player.dead && Date.now() >= player.respawnAt) {
          game.respawn(player);
          send(ws, game.snapshot());
        }
        break;
      }
      case 'ping': {
        send(ws, { type: 'pong', t: msg.t });
        break;
      }
      default:
        break;
    }
  });

  ws.on('close', () => {
    if (!player) return;
    const name = player.name;
    game.removePlayer(player.id);
    player = null;
    broadcast({ type: 'system', text: `${name} покинул арену` });
  });

  ws.on('error', () => {});
});

let lastTick = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min((now - lastTick) / 1000, 0.1);
  lastTick = now;

  game.update(dt);

  for (const player of game.players.values()) {
    if (!player.deathNotice || !player.ws) continue;
    player.deathNotice = false;
    send(player.ws, {
      type: 'died',
      by: player.eatenBy,
      finalMass: player.finalMass
    });
  }

  broadcast(game.snapshot());
}, 1000 / C.TICK_RATE);

setInterval(() => game.saveRecords(), C.SAVE_INTERVAL_MS);

function shutdown() {
  game.saveRecords();
  console.log('\n[server] Данные сохранены.');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(C.PORT, C.HOST, () => {
  console.log(`[server] Slime Arena: http://localhost:${C.PORT}`);
  console.log(`[server] WebSocket: ws://localhost:${C.PORT}/ws`);
});
