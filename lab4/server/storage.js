'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DATA_FILE } = require('./constants');

const EMPTY = { players: {}, allTimeTop: [] };

function normalize(raw) {
  const data = raw && typeof raw === 'object' ? raw : {};
  const players = {};

  if (data.players && typeof data.players === 'object') {
    for (const [id, rec] of Object.entries(data.players)) {
      if (!rec || typeof rec !== 'object') continue;
      players[String(id).slice(0, 64)] = {
        name: String(rec.name || 'Игрок').slice(0, 16),
        bestMass: Math.max(0, Number(rec.bestMass) || 0),
        games: Math.max(0, Number(rec.games) || 0),
        totalScore: Math.max(0, Number(rec.totalScore) || 0)
      };
    }
  }

  const allTimeTop = Array.isArray(data.allTimeTop) && data.allTimeTop.length > 0
    ? data.allTimeTop
        .filter((item) => item && typeof item === 'object')
        .map((item) => ({
          name: String(item.name || 'Игрок').slice(0, 16),
          bestMass: Math.max(0, Number(item.bestMass) || 0)
        }))
    : Object.values(players).map((rec) => ({ name: rec.name, bestMass: rec.bestMass }));

  allTimeTop.sort((a, b) => b.bestMass - a.bestMass);

  return { players, allTimeTop: allTimeTop.slice(0, 10) };
}

function load() {
  try {
    if (!fs.existsSync(DATA_FILE)) return normalize(EMPTY);
    return normalize(JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')));
  } catch (err) {
    console.warn('[storage] Не удалось прочитать state.json, используем пустые данные:', err.message);
    return normalize(EMPTY);
  }
}

function save(data) {
  const payload = JSON.stringify(normalize(data), null, 2);
  const tmp = `${DATA_FILE}.tmp`;

  try {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(tmp, payload, 'utf8');
    fs.renameSync(tmp, DATA_FILE);
  } catch (err) {
    console.error('[storage] Не удалось сохранить state.json:', err.message);
  }
}

module.exports = { load, save };
