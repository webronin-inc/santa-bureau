#!/usr/bin/env node
/**
 * Тест backend без Netlify: локальный JSON-store + тот же handler.
 */

import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

const dir = await mkdtemp(path.join(os.tmpdir(), 'santa-cloud-test-'));
process.env.SANTA_LOCAL_DATA = dir;
process.env.ADMIN_LOGIN = 'admin';
process.env.ADMIN_PASSWORD = 'test-admin-password';
process.env.SESSION_SECRET = 'test-session-secret';

const { default: handler } = await import('../netlify/functions/api.mjs');

let cookie = '';
let adminCookie = '';

async function call(pathname, { method = 'GET', body, as = 'user' } = {}) {
  const headers = {
    'X-Requested-With': 'santa-bureau',
    ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    ...(as === 'user' && cookie ? { Cookie: cookie } : {}),
    ...(as === 'admin' && adminCookie ? { Cookie: adminCookie } : {}),
  };
  const response = await handler(new Request(`http://localhost${pathname}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  }));
  const data = await response.json();
  const setCookie = response.headers.get('set-cookie');
  return { response, data, setCookie };
}

async function register(surname, firstName) {
  const result = await call('/api/auth/register', {
    method: 'POST',
    body: { surname, firstName, password: 'password123', passwordConfirm: 'password123' },
  });
  assert.equal(result.response.status, 201, JSON.stringify(result.data));
  return result.setCookie?.split(';')[0];
}

try {
  const special = [['Шмалий', 'Яна'], ['Есоян', 'Яна'], ['Кияшкина', 'Екатерина'], ['Иванов', 'Пётр'], ['Сидорова', 'Анна']];
  const cookies = [];
  for (const [surname, firstName] of special) cookies.push(await register(surname, firstName));
  console.log('✓ регистрация и уникальные аккаунты');

  const login = await call('/api/auth/login', {
    method: 'POST',
    body: { surname: 'Шмалий', firstName: 'Яна', password: 'password123' },
  });
  assert.equal(login.response.status, 200);
  cookie = login.setCookie.split(';')[0];

  const adminLogin = await call('/api/admin/login', {
    method: 'POST',
    body: { login: 'admin', password: 'test-admin-password' },
    as: 'none',
  });
  assert.equal(adminLogin.response.status, 200);
  adminCookie = adminLogin.setCookie.split(';')[0];

  const created = await call('/api/admin/events', {
    method: 'POST',
    as: 'admin',
    body: { title: 'Тестовое событие', budget: 'до 2 000 ₽', date: '2026-12-27', place: 'Офис', message: 'Подарки' },
  });
  assert.equal(created.response.status, 201);
  const eventId = created.data.event.id;

  const emptyJoin = await handler(new Request(`http://localhost/api/events/${eventId}/join`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'santa-bureau', Cookie: cookies[0] },
    body: JSON.stringify({ wishlist: '   ' }),
  }));
  assert.equal(emptyJoin.status, 422);
  console.log('✓ пустые пожелания не пропускаются');

  for (let i = 0; i < cookies.length; i += 1) {
    const request = await handler(new Request(`http://localhost/api/events/${eventId}/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'santa-bureau', Cookie: cookies[i] },
      body: JSON.stringify({ wishlist: `Пожелание ${i}` }),
    }));
    assert.equal(request.status, 201);
  }
  console.log('✓ присоединение к событию');

  const beforeRemoval = await call('/api/admin/overview', { as: 'admin' });
  const removable = beforeRemoval.data.events[0].participants.find((p) => p.name === 'Иванов Пётр');
  const removed = await call(`/api/admin/events/${eventId}/participants/${removable.userId}`, { method: 'DELETE', as: 'admin' });
  assert.equal(removed.response.status, 200);
  assert.equal(removed.data.participantCount, 4);
  const rejoinResponse = await handler(new Request(`http://localhost/api/events/${eventId}/join`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'santa-bureau',
      Cookie: cookies[3],
    },
    body: JSON.stringify({ wishlist: 'Пожелание после возврата' }),
  }));
  assert.equal(rejoinResponse.status, 201);
  console.log('✓ удаление участника админом и повторное вступление');

  const publicList = await call('/api/events');
  assert.equal(publicList.data.events[0].participantCount, 5);
  assert.equal(publicList.data.events[0].state, 'open');
  console.log('✓ событие видно в публичном списке');

  const pairOverview = await call('/api/admin/overview', { as: 'admin' });
  const pairParticipants = pairOverview.data.events[0].participants;
  const fixedFirst = pairParticipants.find((p) => p.name === 'Иванов Пётр');
  const fixedSecond = pairParticipants.find((p) => p.name === 'Сидорова Анна');
  assert.ok(fixedFirst?.userId && fixedSecond?.userId);

  const drawn = await call(`/api/admin/events/${eventId}/draw`, {
    method: 'POST',
    as: 'admin',
    body: { fixedPairs: [[fixedFirst.userId, fixedSecond.userId]] },
  });
  assert.equal(drawn.response.status, 200, JSON.stringify(drawn.data));

  const me = await call('/api/me');
  assert.equal(me.data.events[0].envelope.ready, true);
  assert.equal(me.data.events[0].envelope.revealed, false);
  const reveal = await call(`/api/me/events/${eventId}/reveal`, { method: 'POST' });
  assert.equal(reveal.response.status, 200);
  assert.ok(reveal.data.recipient.name);
  console.log('✓ жеребьёвка и конверт в кабинете');

  const overview = await call('/api/admin/overview', { as: 'admin' });
  assert.equal(overview.data.stats.users, 5);
  assert.equal(overview.data.stats.drawn, 1);
  const participant = overview.data.events[0].participants.find((p) => p.name === 'Шмалий Яна');
  assert.ok(['Есоян', 'Кияшкина'].some((surname) => participant.recipient.includes(surname)));
  const fixedFirstAfter = overview.data.events[0].participants.find((p) => p.userId === fixedFirst.userId);
  const fixedSecondAfter = overview.data.events[0].participants.find((p) => p.userId === fixedSecond.userId);
  assert.equal(fixedFirstAfter.recipient, 'Сидорова Анна');
  assert.equal(fixedSecondAfter.recipient, 'Иванов Пётр');
  console.log('✓ спецправило и фиксированная пара');

  console.log('\nAll cloud tests passed.');
} catch (error) {
  console.error('\nCloud test failed:', error);
  process.exitCode = 1;
} finally {
  await rm(dir, { recursive: true, force: true }).catch(() => {});
}
