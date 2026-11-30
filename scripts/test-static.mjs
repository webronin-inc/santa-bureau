#!/usr/bin/env node
/**
 * Тесты бессерверного хранилища: создание, спецправило,
 * ссылки-конверты и локальный архив. Без браузера и без сервера.
 */

import assert from 'node:assert/strict';
import { webcrypto, randomUUID } from 'node:crypto';

if (!globalThis.crypto) globalThis.crypto = webcrypto;
if (!globalThis.crypto.randomUUID) globalThis.crypto.randomUUID = randomUUID;
if (!globalThis.btoa) {
  globalThis.btoa = (value) => Buffer.from(value, 'binary').toString('base64');
}
if (!globalThis.atob) {
  globalThis.atob = (value) => Buffer.from(value, 'base64').toString('binary');
}

const memory = new Map();
globalThis.localStorage = {
  getItem: (key) => (memory.has(key) ? memory.get(key) : null),
  setItem: (key, value) => memory.set(key, String(value)),
  removeItem: (key) => memory.delete(key),
  clear: () => memory.clear(),
};

const { localApi } = await import('../local-store.js');

async function call(path, method = 'GET', body) {
  return localApi(path, { method, body });
}

async function createRoom(title, names) {
  const created = await call('/api/rooms', 'POST', {
    title,
    budget: 'до 2 000 ₽',
    date: '2026-12-25',
    place: 'Тест',
    message: 'Тестовое дело',
    organizerName: 'Организатор',
    joinAsOrganizer: false,
    organizerWishlist: '',
  });
  assert.equal(created.room.participantCount, 0);
  for (const name of names) {
    await call(`/api/rooms/${created.room.id}/join`, 'POST', { name, wishlist: `Пожелание ${name}` });
  }
  return created.room;
}

function assertCycle(participants) {
  for (const participant of participants) {
    assert.ok(participant.recipient, `Нет получателя у ${participant.name}`);
    assert.notEqual(participant.recipient.id, participant.id, `Самоподарок: ${participant.name}`);
  }
  const ids = participants.map((participant) => participant.recipient.id);
  assert.equal(new Set(ids).size, participants.length, 'Получатели не уникальны');
}

const specialNames = ['Яна Шмалий', 'Яна Есоян', 'Екатерина Кияшкина'];
const regularNames = ['Анна', 'Борис', 'Вера'];

try {
  const specialRoom = await createRoom('Спецвыпуск', [...specialNames, ...regularNames]);
  const specialDrawn = await call(`/api/rooms/${specialRoom.id}/draw`, 'POST');
  assert.equal(specialDrawn.room.drawMode, 'special');
  const specialSet = new Set(specialNames);
  const regularSet = new Set(regularNames);
  for (const participant of specialDrawn.participants) {
    assert.ok(participant.recipient, 'Нет пары');
    if (specialSet.has(participant.name)) {
      assert.ok(specialSet.has(participant.recipient.name), `Спецпара вышла из тройки: ${participant.name}`);
    } else {
      assert.ok(regularSet.has(participant.recipient.name), `Обычная пара попала в тройку: ${participant.name}`);
    }
    assert.ok(String(participant.token).startsWith('g1.'), 'Нет ссылки-конверта');
  }
  assertCycle(specialDrawn.participants);
  console.log('✓ спецправило: тройка замкнута, остальные случайны');

  const first = specialDrawn.participants[0];
  const gift = await call(`/api/gift/${encodeURIComponent(first.token)}`);
  assert.equal(gift.participant.name, first.name);
  const revealed = await call(`/api/gift/${encodeURIComponent(first.token)}/reveal`, 'POST');
  assert.equal(revealed.recipient.name, first.recipient.name);
  console.log('✓ ссылка-конверт декодируется без сервера');

  const katya = await createRoom('Катя', ['Яна Шмалий', 'Яна Есоян', 'Катя Кияшкина']);
  const katyaDraw = await call(`/api/rooms/${katya.id}/draw`, 'POST');
  assert.equal(katyaDraw.room.drawMode, 'special');
  assertCycle(katyaDraw.participants);
  console.log('✓ вариант «Катя Кияшкина»');

  const impossible = await createRoom('3+1', [...specialNames, 'Аня']);
  await assert.rejects(
    () => call(`/api/rooms/${impossible.id}/draw`, 'POST'),
    (error) => error.status === 422,
  );
  console.log('✓ состав 3+1 отклонён');

  const normal = await createRoom('Обычное', regularNames);
  const normalDraw = await call(`/api/rooms/${normal.id}/draw`, 'POST');
  assert.equal(normalDraw.room.drawMode, 'regular');
  assertCycle(normalDraw.participants);
  console.log('✓ обычная жеребьёвка');

  const admin = await call('/api/admin/rooms');
  assert.equal(admin.stats.rooms, 4);
  assert.ok(admin.stats.participants >= 12);
  console.log('✓ локальный архив и статистика');

  console.log('\nAll static tests passed.');
} catch (error) {
  console.error('\nStatic test failed:', error);
  process.exitCode = 1;
}
