#!/usr/bin/env node
/**
 * Создаёт дело с тремя участниками спецправила и, при желании,
 * с дополнительными именами. Затем сразу проводит жеребьёвку
 * и печатает личные ссылки.
 *
 * Пример:
 *   node scripts/create-special-event.mjs
 *   node scripts/create-special-event.mjs "Яна Шмалий" "Яна Есоян" "Екатерина Кияшкина" "Анна" "Борис"
 *
 * Сервер должен быть запущен. Базовый адрес можно задать через BASE_URL.
 */

const BASE_URL = (process.env.BASE_URL || 'http://127.0.0.1:4173').replace(/\/$/, '');
const DEFAULT_NAMES = ['Яна Шмалий', 'Яна Есоян', 'Екатерина Кияшкина'];
const args = process.argv.slice(2);

if (args.includes('--help') || args.includes('-h')) {
  console.log(`
Создание спецвыпуска тайного Санты.

  node scripts/create-special-event.mjs [имена...]

Без аргументов берутся три имени спецправила:
  ${DEFAULT_NAMES.join(', ')}

Добавьте остальных участников после них:
  node scripts/create-special-event.mjs "Яна Шмалий" "Яна Есоян" "Екатерина Кияшкина" "Анна" "Борис" "Вера"

Переменные окружения:
  BASE_URL   адрес сервера (по умолчанию http://127.0.0.1:4173)
  TITLE      название дела
  BUDGET     бюджет (по умолчанию «до 3 000 ₽»)
  PLACE      место вручения
`);
  process.exit(0);
}

const names = args.length ? args : DEFAULT_NAMES;

function nextEventDate() {
  const today = new Date();
  let year = today.getFullYear();
  let date = new Date(year, 11, 25, 12);
  if (date < today) {
    year += 1;
    date = new Date(year, 11, 25, 12);
  }
  return `${year}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

async function api(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error(`Сервер не отвечает по адресу ${BASE_URL}. Запустите node server.js.`);
  }
  const raw = await response.text();
  let data = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    data = {};
  }
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}

function printLink(label, url) {
  console.log(`${label.padEnd(28)} ${url}`);
}

try {
  const title = process.env.TITLE || 'Тайный Санта: новогодний спецвыпуск';
  const roomResponse = await api('/api/rooms', {
    method: 'POST',
    body: {
      title,
      budget: process.env.BUDGET || 'до 3 000 ₽',
      date: nextEventDate(),
      place: process.env.PLACE || '',
      message: 'Подарок обязателен. Разоблачение — нет. Спецправило действует для трёх участников.',
      organizerName: 'Бюро тайных дел',
      joinAsOrganizer: false,
      organizerWishlist: '',
    },
  });

  const room = roomResponse.room;
  const adminKey = roomResponse.adminKey;
  const joined = [];

  for (const name of names) {
    try {
      const result = await api(`/api/rooms/${room.id}/join`, {
        method: 'POST',
        body: { name, wishlist: '' },
      });
      joined.push({ name: result.participant.name, token: result.token });
      console.log(`+ ${name}`);
    } catch (error) {
      throw new Error(`Не удалось добавить «${name}»: ${error.message}`);
    }
  }

  console.log('\nЖеребьёвка…');
  const drawn = await api(`/api/rooms/${room.id}/draw?key=${encodeURIComponent(adminKey)}`, { method: 'POST' });
  const byName = new Map(joined.map((person) => [person.name, person]));
  const pairs = drawn.participants.map((participant) => ({
    name: participant.name,
    recipient: participant.recipient?.name || '—',
    token: byName.get(participant.name)?.token,
  }));

  console.log(`\nДело № ${room.code} — ${room.title}`);
  console.log(`Режим жеребьёвки: ${drawn.room.drawMode === 'special' ? 'спецправило для трёх имён' : 'общий'}`);
  console.log(`Пары: ${pairs.map((pair) => `${pair.name} → ${pair.recipient}`).join('; ')}`);
  console.log('\nЛичные ссылки:');
  pairs.forEach((pair) => {
    if (pair.token) printLink(pair.name, `${BASE_URL}/#/gift/${encodeURIComponent(pair.token)}`);
  });
  printLink('Кабинет организатора', `${BASE_URL}/#/dashboard/${encodeURIComponent(room.id)}?key=${encodeURIComponent(adminKey)}`);
  printLink('Приглашение для новых', `${BASE_URL}/#/join/${encodeURIComponent(room.code)}`);
  console.log('\nГотово. Архив доступен в /admin.');
} catch (error) {
  console.error(`\nОшибка: ${error.message}`);
  process.exitCode = 1;
}
