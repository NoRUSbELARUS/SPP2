import crypto from 'node:crypto';
import { hashPassword, verifyPassword } from '../auth/passwords.js';

const users = new Map();
let sequence = 0;
let seeding = null;

const defaults = [
  {
    email: process.env.ADMIN_EMAIL || 'admin@example.com',
    password: process.env.ADMIN_PASSWORD || 'admin123',
    name: 'Администратор',
    role: 'admin',
  },
  {
    email: process.env.EDITOR_EMAIL || 'editor@example.com',
    password: process.env.EDITOR_PASSWORD || 'editor123',
    name: 'Редактор',
    role: 'editor',
  },
  {
    email: process.env.VIEWER_EMAIL || 'viewer@example.com',
    password: process.env.VIEWER_PASSWORD || 'viewer123',
    name: 'Наблюдатель',
    role: 'viewer',
  },
];

async function seed() {
  for (const item of defaults) {
    const email = item.email.toLowerCase();
    users.set(email, {
      id: `u${++sequence}`,
      email,
      name: item.name,
      role: item.role,
      passwordHash: await hashPassword(item.password),
    });
  }
}

export function initUsers() {
  if (!seeding) {
    seeding = seed().catch((error) => {
      seeding = null;
      throw error;
    });
  }
  return seeding;
}

export async function findUserByEmail(email) {
  await initUsers();
  return users.get(String(email).toLowerCase()) || null;
}

export async function findUserById(id) {
  await initUsers();
  return [...users.values()].find((user) => user.id === id) || null;
}

export async function verifyCredentials(email, password) {
  const user = await findUserByEmail(email);
  if (!user || !(await verifyPassword(password, user.passwordHash))) return null;
  return user;
}

export async function setUserPassword(userId, password) {
  await initUsers();
  const user = [...users.values()].find((item) => item.id === userId);
  if (!user) return false;
  user.passwordHash = await hashPassword(password);
  return true;
}

export async function listUsers() {
  await initUsers();
  return [...users.values()].map(({ id, email, name, role }) => ({
    id,
    email,
    name,
    role,
  }));
}

export function publicUser(user) {
  return { id: user.id, email: user.email, name: user.name, role: user.role };
}
