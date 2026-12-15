import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { config } from '../config.js';

const scrypt = promisify(crypto.scrypt);
const KEY_LENGTH = 32;
const options = (cost) => ({ N: 2 ** cost, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = await scrypt(password, salt, KEY_LENGTH, options(config.passwordCost));
  return `scrypt$${config.passwordCost}$${salt}$${key.toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  try {
    const [scheme, cost, salt, hash] = stored.split('$');
    if (scheme !== 'scrypt' || !salt || !hash) return false;

    const expected = Buffer.from(hash, 'hex');
    const actual = await scrypt(
      password,
      salt,
      expected.length,
      options(Number(cost)),
    );
    return (
      actual.length === expected.length && crypto.timingSafeEqual(actual, expected)
    );
  } catch {
    return false;
  }
}
