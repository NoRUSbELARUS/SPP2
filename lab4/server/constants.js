'use strict';

const path = require('node:path');

module.exports = {
  PORT: Number.parseInt(process.env.PORT || '3000', 10),
  HOST: '0.0.0.0',

  WORLD: { WIDTH: 2400, HEIGHT: 1800 },

  TICK_RATE: 20,

  FOOD_COUNT: 260,
  FOOD_MASS: 1,
  FOOD_RADIUS: 5,

  START_MASS: 20,
  MAX_MASS: 12000,
  RADIUS_FACTOR: 4.2,

  SPEED_BASE: 260,
  SPEED_EXPONENT: 0.15,

  EAT_RATIO: 1.12,
  EAT_OVERLAP: 0.35,
  ABSORB_RATE: 0.85,

  RESPAWN_DELAY_MS: 1500,
  INPUT_MIN_INTERVAL_MS: 35,
  SAVE_INTERVAL_MS: 10000,
  MAX_NAME_LENGTH: 16,

  DATA_FILE: path.join(__dirname, '..', 'data', 'state.json'),

  COLORS: [
    '#e05c4f', '#e2a33c', '#ffd166', '#d06aa0', '#6fa83b',
    '#ff9f43', '#8cae3f', '#f368e0', '#c8763c', '#ffa502'
  ]
};
