#!/usr/bin/env node
/**
 * Полный smoke-тест: запускает сервер на свободном порту,
 * проверяет API, спецправило, админ-вход и статику.
 *
 *   npm test
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const port = 4300 + Math.floor(Math.random() * 300);
const base = `http://127.0.0.1:${port}`;
const dataDir = await mkdtemp(path.join(os.tmpdir(), 'santa-bureau-test-'));
const adminLogin = 'tester';
const adminPassword = 'test-password-123';

const child = spawn(process.execPath, ['server.js'], {
  cwd: root,
  env: {
    ...process.env,
    PORT: String(port),
    HOST: '127.0.0.1',
    DATA_DIR: dataDir,
    ADMIN_LOGIN: adminLogin,
    ADMIN_PASSWORD: adminPassword,
    SPECIAL_GROUP: 'on',
  },
  stdio: 'inherit',
});

let exited = false;
child.on('exit', () => {
  exited = true;
});

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (exited) throw new Error('Сервер завершился до старта.');
    try {
      const response = await fetch(`${base}/api/health`);
      if (response.ok) return;
    } catch {
      /* not ready yet */
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  throw new Error('Сервер не запустился за 9 секунд.');
}

async function api(pathname, { method = 'GET', body, cookie, adminHeader = false } = {}) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  if (adminHeader) headers['X-Requested-With'] = 'santa-admin';
  const response = await fetch(`${base}${pathname}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const raw = await response.text();
  let data = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    data = {};
  }
  return { response, data };
}

async function createRoom(title, names) {
  const created = await api('/api/rooms', {
    method: 'POST',
    body: {
      title,
      budget: 'до 2 000 ₽',
      date: '2026-12-25',
      place: 'Тестовая комната',
      message: 'Тестовое дело',
      organizerName: 'Организатор',
      joinAsOrganizer: false,
      organizerWishlist: '',
    },
  });
  assert.equal(created.response.status, 201);
  const { room, adminKey } = created.data;
  const tokens = new Map();
  for (const name of names) {
    const joined = await api(`/api/rooms/${room.id}/join`, {
      method: 'POST',
      body: { name, wishlist: `Пожелание ${name}` },
    });
    assert.equal(joined.response.status, 201, `join ${name}: ${JSON.stringify(joined.data)}`);
    tokens.set(name, joined.data.token);
  }
  return { room, adminKey, tokens };
}

async function draw(room, adminKey) {
  return api(`/api/rooms/${room.id}/draw?key=${encodeURIComponent(adminKey)}`, { method: 'POST' });
}

function assertCycles(participants) {
  const byId = new Map(participants.map((participant) => [participant.id, participant]));
  for (const participant of participants) {
    assert.ok(participant.recipient, `У ${participant.name} нет получателя`);
    assert.notEqual(participant.recipient.id, participant.id, `Самоподарок: ${participant.name}`);
  }
  const recipients = participants.map((participant) => participant.recipient.id);
  assert.equal(new Set(recipients).size, participants.length, 'Получатели не уникальны');
  for (const id of recipients) assert.ok(byId.has(id), 'Неизвестный получатель');
}

let cookie = '';
try {
  await waitForServer();

  const health = await api('/api/health');
  assert.equal(health.response.status, 200);
  console.log('✓ health');

  // Обычная жеребьёвка
  const regular = await createRoom('Обычное дело', ['Организатор', 'Анна', 'Борис', 'Вера']);
  const regularDraw = await draw(regular.room, regular.adminKey);
  assert.equal(regularDraw.response.status, 200, JSON.stringify(regularDraw.data));
  assertCycles(regularDraw.data.participants);
  assert.equal(regularDraw.data.room.drawMode, 'regular');
  console.log('✓ обычная жеребьёвка без самоподарков');

  // Спецправило: трое замыкаются друг на друга, остальные — между собой
  const specialNames = ['Яна Шмалий', 'Яна Есоян', 'Екатерина Кияшкина'];
  const withOthers = await createRoom('Спецвыпуск', [...specialNames, 'Анна', 'Борис', 'Вера']);
  const specialDraw = await draw(withOthers.room, withOthers.adminKey);
  assert.equal(specialDraw.response.status, 200, JSON.stringify(specialDraw.data));
  assert.equal(specialDraw.data.room.drawMode, 'special');
  const specialSet = new Set(specialNames);
  const regularSet = new Set(['Анна', 'Борис', 'Вера']);
  for (const participant of specialDraw.data.participants) {
    const target = participant.recipient?.name;
    if (specialSet.has(participant.name)) {
      assert.ok(specialSet.has(target), `Спецпара вышла за тройку: ${participant.name} → ${target}`);
    } else {
      assert.ok(regularSet.has(target), `Обычная пара попала в спецтройку: ${participant.name} → ${target}`);
    }
  }
  assertCycles(specialDraw.data.participants);
  console.log('✓ спецправило: тройка замкнута, остальные случайны');

  // Три спецучастника без остальных
  const onlySpecial = await createRoom('Только спецтройка', specialNames);
  const onlySpecialDraw = await draw(onlySpecial.room, onlySpecial.adminKey);
  assert.equal(onlySpecialDraw.response.status, 200);
  assert.equal(onlySpecialDraw.data.room.drawMode, 'special');
  assertCycles(onlySpecialDraw.data.participants);
  console.log('✓ спецтройка без остальных');

  // Вариант «Катя Кияшкина»
  const katya = await createRoom('Катя', ['Яна Шмалий', 'Яна Есоян', 'Катя Кияшкина']);
  const katyaDraw = await draw(katya.room, katya.adminKey);
  assert.equal(katyaDraw.response.status, 200);
  assert.equal(katyaDraw.data.room.drawMode, 'special');
  assertCycles(katyaDraw.data.participants);
  console.log('✓ вариант «Катя Кияшкина»');

  // Три спец + один обычный: закрытая тройка оставляет одного без пары
  const impossible = await createRoom('Невозможный состав', [...specialNames, 'Один']);
  const impossibleDraw = await draw(impossible.room, impossible.adminKey);
  assert.equal(impossibleDraw.response.status, 422);
  console.log('✓ состав 3+1 корректно отклонён');

  // Админ-панель: статика, неверный пароль, вход, список, выход
  const adminPage = await fetch(`${base}/admin`);
  assert.equal(adminPage.status, 200);
  assert.match(await adminPage.text(), /Вход/);

  const noAuth = await api('/api/admin/rooms');
  assert.equal(noAuth.response.status, 401);

  const wrong = await api('/api/admin/login', {
    method: 'POST',
    adminHeader: true,
    body: { login: adminLogin, password: 'wrong-password' },
  });
  assert.equal(wrong.response.status, 401);

  const login = await api('/api/admin/login', {
    method: 'POST',
    adminHeader: true,
    body: { login: adminLogin, password: adminPassword },
  });
  assert.equal(login.response.status, 200, JSON.stringify(login.data));
  cookie = String(login.response.headers.get('set-cookie') || '').split(';')[0];
  assert.ok(cookie.startsWith('sb_admin='));

  const list = await api('/api/admin/rooms', { cookie });
  assert.equal(list.response.status, 200);
  assert.ok(list.data.rooms.length >= 4);
  assert.ok(list.data.stats.participants >= 3);

  const logout = await api('/api/admin/logout', { method: 'POST', cookie, adminHeader: true });
  assert.equal(logout.response.status, 200);
  const afterLogout = await api('/api/admin/rooms', { cookie });
  assert.equal(afterLogout.response.status, 401);
  console.log('✓ админ-вход, список дел и выход');

  console.log('\nAll tests passed.');
} catch (error) {
  console.error('\nTest failed:', error);
  process.exitCode = 1;
} finally {
  if (!exited) child.kill('SIGTERM');
  await new Promise((resolve) => setTimeout(resolve, 300));
  if (!exited) child.kill('SIGKILL');
  await rm(dataDir, { recursive: true, force: true }).catch(() => {});
}
