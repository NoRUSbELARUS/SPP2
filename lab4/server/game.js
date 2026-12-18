'use strict';

const C = require('./constants');

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function randomPos() {
  return {
    x: 60 + Math.random() * (C.WORLD.WIDTH - 120),
    y: 60 + Math.random() * (C.WORLD.HEIGHT - 120)
  };
}

class Game {
  constructor(storage) {
    this.storage = storage;
    this.records = this.storage.load();
    this.players = new Map();
    this.foods = [];
    this.nextFoodId = 1;
    this.nextPlayerId = 1;

    for (let i = 0; i < C.FOOD_COUNT; i += 1) this.foods.push(this.makeFood());
  }

  saveRecords() {
    this.records.allTimeTop = this.allTimeTop();
    this.storage.save(this.records);
  }

  makeFood() {
    const pos = randomPos();
    const palette = ['#e05c4f', '#ffd166', '#e2a33c', '#d06aa0', '#f368e0', '#7bed9f'];
    return {
      id: this.nextFoodId++,
      x: pos.x,
      y: pos.y,
      r: C.FOOD_RADIUS,
      color: palette[Math.floor(Math.random() * palette.length)]
    };
  }

  addPlayer(name, clientId) {
    const id = `p${this.nextPlayerId++}`;
    const key = String(clientId || `guest_${id}`).slice(0, 64);
    const record = this.records.players[key] || {
      name: String(name),
      bestMass: 0,
      games: 0,
      totalScore: 0
    };

    record.name = String(name);
    record.games += 1;
    this.records.players[key] = record;

    const pos = randomPos();
    const player = {
      id,
      clientId: key,
      record,
      name: String(name),
      color: C.COLORS[Math.floor(Math.random() * C.COLORS.length)],
      x: pos.x,
      y: pos.y,
      mass: C.START_MASS,
      targetX: pos.x,
      targetY: pos.y,
      totalEarned: 0,
      dead: false,
      respawnAt: 0,
      eatenBy: '',
      finalMass: 0,
      deathNotice: false,
      ws: null
    };

    this.players.set(id, player);
    this.saveRecords();
    return player;
  }

  removePlayer(id) {
    const player = this.players.get(id);
    if (!player) return;
    player.record.bestMass = Math.max(player.record.bestMass, Math.floor(player.mass));
    player.record.totalScore = Math.max(player.record.totalScore, Math.floor(player.totalEarned));
    this.players.delete(id);
    this.saveRecords();
  }

  respawn(player) {
    const pos = randomPos();
    player.x = pos.x;
    player.y = pos.y;
    player.targetX = pos.x;
    player.targetY = pos.y;
    player.mass = C.START_MASS;
    player.totalEarned = 0;
    player.dead = false;
    player.eatenBy = '';
    player.finalMass = 0;
    player.deathNotice = false;
    player.respawnAt = 0;
  }

  radius(player) {
    return C.RADIUS_FACTOR * Math.sqrt(player.mass);
  }

  speed(player) {
    return C.SPEED_BASE * Math.pow(C.START_MASS / player.mass, C.SPEED_EXPONENT);
  }

  update(dt) {
    const now = Date.now();
    const alive = [...this.players.values()].filter((p) => !p.dead);

    for (const player of alive) {
      const dx = player.targetX - player.x;
      const dy = player.targetY - player.y;
      const distance = Math.hypot(dx, dy);

      if (distance > 1) {
        const step = Math.min(distance, this.speed(player) * dt);
        player.x = clamp(player.x + (dx / distance) * step, 0, C.WORLD.WIDTH);
        player.y = clamp(player.y + (dy / distance) * step, 0, C.WORLD.HEIGHT);
      }

      const r = this.radius(player);
      for (let i = 0; i < this.foods.length; i += 1) {
        const food = this.foods[i];
        const fx = player.x - food.x;
        const fy = player.y - food.y;
        const reach = r + food.r;

        if (fx * fx + fy * fy < reach * reach) {
          const gained = C.FOOD_MASS;
          player.mass = Math.min(C.MAX_MASS, player.mass + gained);
          player.totalEarned += gained;
          this.foods[i] = this.makeFood();
        }
      }
    }

    for (const predator of alive) {
      if (predator.dead) continue;
      const pr = this.radius(predator);

      for (const prey of alive) {
        if (prey === predator || prey.dead) continue;
        if (predator.mass < prey.mass * C.EAT_RATIO) continue;

        const dx = predator.x - prey.x;
        const dy = predator.y - prey.y;
        const threshold = pr - this.radius(prey) * C.EAT_OVERLAP;

        if (dx * dx + dy * dy < threshold * threshold) {
          const gained = prey.mass * C.ABSORB_RATE;
          prey.dead = true;
          prey.eatenBy = predator.name;
          prey.finalMass = Math.floor(prey.mass);
          prey.deathNotice = true;
          prey.respawnAt = now + C.RESPAWN_DELAY_MS;
          predator.mass = Math.min(C.MAX_MASS, predator.mass + gained);
          predator.totalEarned += gained;
        }
      }
    }

    for (const player of this.players.values()) {
      if (player.dead && now >= player.respawnAt) this.respawn(player);

      const mass = Math.floor(player.mass);
      if (mass > player.record.bestMass) player.record.bestMass = mass;
      const earned = Math.floor(player.totalEarned);
      if (earned > player.record.totalScore) player.record.totalScore = earned;
    }
  }

  leaderboard() {
    return [...this.players.values()]
      .filter((p) => !p.dead)
      .sort((a, b) => b.mass - a.mass)
      .slice(0, 10)
      .map((p) => ({
        id: p.id,
        name: p.name,
        mass: Math.floor(p.mass),
        color: p.color
      }));
  }

  allTimeTop() {
    return Object.values(this.records.players)
      .map((rec) => ({ name: rec.name, bestMass: rec.bestMass }))
      .sort((a, b) => b.bestMass - a.bestMass)
      .slice(0, 10);
  }

  snapshot() {
    return {
      type: 'snapshot',
      t: Date.now(),
      players: [...this.players.values()]
        .filter((p) => !p.dead)
        .map((p) => ({
          id: p.id,
          name: p.name,
          color: p.color,
          x: Math.round(p.x * 10) / 10,
          y: Math.round(p.y * 10) / 10,
          r: Math.round(this.radius(p) * 10) / 10,
          mass: Math.floor(p.mass)
        })),
      foods: this.foods.map((f) => ({
        id: f.id,
        x: f.x,
        y: f.y,
        r: f.r,
        color: f.color
      })),
      top: this.leaderboard()
    };
  }
}

module.exports = Game;
