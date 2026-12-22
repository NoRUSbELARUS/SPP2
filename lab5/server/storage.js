'use strict';

const fs = require('node:fs');
const path = require('node:path');

const FILE = path.join(__dirname, '..', 'data', 'snapshot.json');
const TMP = `${FILE}.tmp`;

function load() {
  try {
    if (!fs.existsSync(FILE)) return null;
    const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    if (!data || !Array.isArray(data.users) || !Array.isArray(data.products) ||
        !Array.isArray(data.posts) || !Array.isArray(data.comments) ||
        !Array.isArray(data.reviews)) {
      return null;
    }
    return data;
  } catch (err) {
    console.warn('[storage] Снимок повреждён, будет создан заново:', err.message);
    return null;
  }
}

function save(data) {
  try {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(TMP, JSON.stringify(data), 'utf8');
    fs.renameSync(TMP, FILE);
    return true;
  } catch (err) {
    console.error('[storage] Не удалось сохранить снимок:', err.message);
    return false;
  }
}

module.exports = { load, save, FILE };
