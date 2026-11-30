#!/usr/bin/env node
/**
 * Печатает PBKDF2-хеш для нового пароля администратора.
 *
 *   node scripts/hash-password.mjs "новый-пароль"
 *
 * Полученный хеш замените в admin-auth.js (ADMIN_PASSWORD_HASH).
 */

import crypto from 'node:crypto';

const password = process.argv[2];
if (!password) {
  console.error('Использование: node scripts/hash-password.mjs "новый-пароль"');
  process.exit(1);
}

const salt = 'santa-bureau-admin-v1';
const iterations = 150000;
const hash = crypto.pbkdf2Sync(password, salt, iterations, 32, 'sha256').toString('hex');

console.log(`ADMIN_PASSWORD_HASH=${hash}`);
console.log('Замените значение ADMIN_PASSWORD_HASH в admin-auth.js и закоммитьте изменение.');
