'use strict';

const { mulberry32 } = require('../util');
const { fetchJson, makeUser } = require('./common');

const TARGET = 5000;
const PAGES = 5;
const PER_PAGE = 1000;

function mapRaw(raw, index, random) {
  const name = `${raw.name?.first || ''} ${raw.name?.last || ''}`.trim();
  const coordinates = raw.location?.coordinates || {};

  return makeUser(index, random, {
    name: name || undefined,
    email: raw.email,
    age: raw.dob?.age,
    gender: raw.gender,
    phone: raw.phone,
    registeredAt: raw.registered?.date,
    location: raw.location ? {
      country: raw.location.country,
      city: raw.location.city,
      coordinates: {
        lat: Number(coordinates.latitude) || 0,
        lon: Number(coordinates.longitude) || 0
      }
    } : undefined,
    source: 'randomuser.me'
  });
}

module.exports = async function collectUsers() {
  const random = mulberry32(10101);
  const users = [];
  const errors = [];
  let fetched = 0;

  for (let page = 1; page <= PAGES; page += 1) {
    try {
      const data = await fetchJson(
        `https://randomuser.me/api/?results=${PER_PAGE}&page=${page}&seed=lab5&inc=name,email,phone,dob,gender,registered,location`
      );
      for (const raw of data.results || []) {
        users.push(mapRaw(raw, users.length + 1, random));
      }
      fetched += (data.results || []).length;
    } catch (err) {
      errors.push(`page ${page}: ${err.message}`);
    }
  }

  while (users.length < TARGET) {
    users.push(makeUser(users.length + 1, random));
  }

  const status = errors.length === 0 ? 'ok' : (fetched > 0 ? 'partial' : 'fallback');
  return {
    users,
    status,
    fetched,
    count: users.length,
    error: errors.length ? errors.join('; ') : null,
    url: 'https://randomuser.me/api/'
  };
};
