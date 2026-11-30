/* =========================================================
   Локальное хранилище для статической версии на GitHub Pages.
   Никаких серверов и API: комнаты живут в localStorage,
   а конверты участников — в self-contained ссылках.
   ========================================================= */

const DB_KEY = 'santaBureau.rooms.v1';
const MAX_PARTICIPANTS = 50;

const SPECIAL_PEOPLE = [
  { key: 'shmaliy', label: 'Яна Шмалий', surnames: ['шмалий'], firstNames: ['яна'] },
  { key: 'esoyan', label: 'Яна Есоян', surnames: ['есоян'], firstNames: ['яна'] },
  { key: 'kiyashkina', label: 'Катя / Екатерина Кияшкина', surnames: ['кияшкина'], firstNames: ['катя', 'екатерина'] },
];

class LocalApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const fail = (status, message) => {
  throw new LocalApiError(status, message);
};

const clean = (value, max) => String(value ?? '').replace(/\u0000/g, '').replace(/\r\n/g, '\n').trim().slice(0, max);
const nowIso = () => new Date().toISOString();
const randomId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`);

function loadDb() {
  try {
    const parsed = JSON.parse(localStorage.getItem(DB_KEY) || '{"rooms":{}}');
    if (!parsed || typeof parsed !== 'object' || !parsed.rooms) return { rooms: {} };
    return parsed;
  } catch {
    return { rooms: {} };
  }
}

function saveDb(db) {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(db));
  } catch {
    throw new LocalApiError(507, 'Не удалось сохранить дело в браузере. Возможно, закончилось место.');
  }
}

function uniqueCode(db) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 40; attempt += 1) {
    let code = '';
    for (let i = 0; i < 6; i += 1) code += alphabet[Math.floor(Math.random() * alphabet.length)];
    if (!Object.values(db.rooms).some((room) => room.code === code)) return code;
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

function normalizePersonName(value) {
  return String(value || '')
    .toLocaleLowerCase('ru')
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я0-9\s-]/gi, ' ')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function matchSpecialPerson(name) {
  const tokens = normalizePersonName(name).split(' ');
  return SPECIAL_PEOPLE.find((person) => (
    person.surnames.some((surname) => tokens.includes(surname))
    && person.firstNames.some((firstName) => tokens.includes(firstName))
  )) || null;
}

function getSpecialGroup(room) {
  const matches = new Map(SPECIAL_PEOPLE.map((person) => [person.key, []]));
  for (const participant of room.participants) {
    const match = matchSpecialPerson(participant.name);
    if (match) matches.get(match.key).push(participant);
  }
  const present = [];
  const missing = [];
  const duplicates = [];
  for (const person of SPECIAL_PEOPLE) {
    const found = matches.get(person.key);
    if (found.length === 1) present.push({ key: person.key, label: person.label, id: found[0].id, name: found[0].name });
    else if (found.length > 1) duplicates.push(person.label);
    else missing.push(person.label);
  }
  return {
    enabled: true,
    active: present.length === 3 && duplicates.length === 0,
    present,
    missing,
    duplicates,
    label: 'Яна Шмалий + Яна Есоян + Катя/Екатерина Кияшкина',
  };
}

function publicSpecial(group) {
  return {
    enabled: group.enabled,
    active: group.active,
    missing: group.missing,
    duplicates: group.duplicates,
    label: group.label || '',
    present: group.present.map((person) => person.name),
  };
}

function publicRoom(room) {
  return {
    id: room.id,
    code: room.code,
    title: room.title,
    budget: room.budget,
    date: room.date,
    place: room.place,
    message: room.message,
    organizerName: room.organizerName,
    state: room.state,
    createdAt: room.createdAt,
    drawnAt: room.drawnAt || null,
    participantCount: room.participants.length,
    drawCount: room.drawCount || 0,
    drawMode: room.drawMode || null,
    specialGroup: publicSpecial(getSpecialGroup(room)),
  };
}

function adminRoom(room) {
  return {
    room: publicRoom(room),
    participants: room.participants.map((participant) => {
      const recipient = participant.recipientId
        ? room.participants.find((candidate) => candidate.id === participant.recipientId)
        : null;
      return {
        id: participant.id,
        name: participant.name,
        wishlist: participant.wishlist,
        isOrganizer: Boolean(participant.isOrganizer),
        joinedAt: participant.joinedAt,
        token: participant.token || null,
        recipient: recipient ? { id: recipient.id, name: recipient.name } : null,
      };
    }),
  };
}

function makeParticipant(name, wishlist, isOrganizer = false) {
  return {
    id: randomId(),
    name,
    wishlist,
    isOrganizer,
    joinedAt: nowIso(),
    token: null,
    recipientId: null,
  };
}

function ensureCanJoin(room) {
  if (room.state !== 'open') fail(409, 'Жеребьёвка уже прошла — новые участники не принимаются.');
  if (room.participants.length >= MAX_PARTICIPANTS) fail(409, 'В деле уже максимум участников.');
}

function addParticipant(room, name, wishlist, isOrganizer = false) {
  ensureCanJoin(room);
  if (!name || name.length < 2) fail(422, 'Укажите имя — хотя бы две буквы.');
  if (name.length > 50) fail(422, 'Имя слишком длинное.');
  if (wishlist.length > 1200) fail(422, 'Пожелания слишком длинные — до 1200 символов.');
  if (room.participants.some((participant) => participant.name.toLocaleLowerCase('ru') === name.toLocaleLowerCase('ru'))) {
    fail(409, 'Такое имя уже есть в деле. Добавьте фамилию или инициал.');
  }
  const participant = makeParticipant(name, wishlist, isOrganizer);
  room.participants.push(participant);
  return participant;
}

function assignCycle(room, participantIds) {
  const order = participantIds.slice();
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const byId = new Map(room.participants.map((participant) => [participant.id, participant]));
  order.forEach((participantId, index) => {
    byId.get(participantId).recipientId = order[(index + 1) % order.length];
  });
}

function bytesToBase64Url(bytes) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function base64UrlToBytes(value) {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - (base64.length % 4 || 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function encodeGift(room, participant) {
  const recipient = room.participants.find((candidate) => candidate.id === participant.recipientId);
  if (!recipient) return null;
  const payload = {
    v: 1,
    room: {
      id: room.id,
      code: room.code,
      title: room.title,
      budget: room.budget,
      date: room.date,
      place: room.place,
      message: room.message,
      organizerName: room.organizerName,
      participantCount: room.participants.length,
      drawnAt: room.drawnAt,
    },
    participant: { name: participant.name },
    recipient: { name: recipient.name, wishlist: recipient.wishlist },
  };
  return `g1.${bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)))}`;
}

function decodeGift(token) {
  if (!String(token || '').startsWith('g1.')) fail(404, 'Конверт не найден. Проверьте личную ссылку.');
  try {
    const bytes = base64UrlToBytes(String(token).slice(3));
    const payload = JSON.parse(new TextDecoder().decode(bytes));
    if (!payload?.recipient || !payload?.room|| !payload?.participant) throw new Error('bad payload');
    return payload;
  } catch {
    fail(404, 'Конверт повреждён. Попросите организатора скопировать ссылку заново.');
  }
}

function generateGiftTokens(room) {
  for (const participant of room.participants) {
    participant.token = encodeGift(room, participant);
  }
}

function drawRoom(room) {
  if (room.participants.length < 3) fail(422, 'Для жеребьёвки нужно как минимум три участника.');
  const special = getSpecialGroup(room);
  if (special.duplicates.length) {
    fail(422, `В деле несколько участников соответствуют спецправилу: ${special.duplicates.join(', ')}. Оставьте по одному человеку каждого имени.`);
  }
  if (special.active) {
    const specialIds = special.present.map((person) => person.id);
    const otherIds = room.participants.filter((participant) => !specialIds.includes(participant.id)).map((participant) => participant.id);
    if (otherIds.length === 1) {
      fail(422, 'Спецправило для Яны Шмалий, Яны Есоян и Кати/Екатерины Кияшкиной оставляет одного участника вне круга — ему некому дарить, кроме себя. Добавьте ещё одного человека.');
    }
    assignCycle(room, specialIds);
    if (otherIds.length >= 2) assignCycle(room, otherIds);
    room.drawMode = 'special';
  } else {
    assignCycle(room, room.participants.map((participant) => participant.id));
    room.drawMode = 'regular';
  }
  room.state = 'drawn';
  room.drawnAt = nowIso();
  room.drawCount = (room.drawCount || 0) + 1;
  generateGiftTokens(room);
}

function findRoomByCode(db, code) {
  const normalized = String(code || '').trim().toUpperCase();
  return Object.values(db.rooms).find((room) => room.code === normalized) || null;
}

function adminStats(db) {
  const rooms = Object.values(db.rooms);
  return {
    rooms: rooms.length,
    participants: rooms.reduce((sum, room) => sum + room.participants.length, 0),
    open: rooms.filter((room) => room.state === 'open').length,
    drawn: rooms.filter((room) => room.state === 'drawn').length,
    demos: rooms.filter((room) => room.isDemo).length,
  };
}

function createRoom(db, body) {
  const title = clean(body.title, 80);
  const organizerName = clean(body.organizerName, 60);
  if (title.length < 2) fail(422, 'Придумайте название делу — хотя бы две буквы.');
  if (organizerName.length < 2) fail(422, 'Укажите имя организатора.');
  const room = {
    id: randomId(),
    code: uniqueCode(db),
    title,
    budget: clean(body.budget, 40) || 'Без ограничений',
    date: clean(body.date, 10),
    place: clean(body.place, 90),
    message: clean(body.message, 600),
    organizerName,
    state: 'open',
    participants: [],
    createdAt: nowIso(),
    drawnAt: null,
    drawCount: 0,
    drawMode: null,
    isDemo: false,
  };
  if (body.joinAsOrganizer !== false) {
    room.participants.push(makeParticipant(organizerName, clean(body.organizerWishlist, 1200), true));
  }
  db.rooms[room.id] = room;
  saveDb(db);
  return room;
}

const demoPeople = [
  ['Анна', 'Тёплый плед, хорошая книга и что-нибудь с цитрусом.'],
  ['Борис', 'Что-нибудь для кофе: редкий сорт зерна или красивая чашка.'],
  ['Вера', 'Билеты в театр или набор для каллиграфии.'],
  ['Григорий', 'Кожаный блокнот или механическая головоломка.'],
  ['Дарья', 'Растение в горшке и красивый ежедневник.'],
  ['Егор', 'Пластинка или книга про архитектуру.'],
];

export async function localApi(path, { method = 'GET', body } = {}) {
  const url = new URL(path, 'https://local.invalid');
  const pathname = url.pathname;
  const db = loadDb();
  const json = (data) => data;
  const idMatch = pathname.match(/^\/api\/rooms\/([0-9a-f-]{36})$/);
  const joinMatch = pathname.match(/^\/api\/rooms\/([0-9a-f-]{36})\/join$/);
  const participantMatch = pathname.match(/^\/api\/rooms\/([0-9a-f-]{36})\/participants$/);
  const removeMatch = pathname.match(/^\/api\/rooms\/([0-9a-f-]{36})\/participants\/([0-9a-f-]{36})$/);
  const drawMatch = pathname.match(/^\/api\/rooms\/([0-9a-f-]{36})\/draw$/);
  const reopenMatch = pathname.match(/^\/api\/rooms\/([0-9a-f-]{36})\/reopen$/);
  const giftMatch = pathname.match(/^\/api\/gift\/(g1\.[A-Za-z0-9_-]+)$/);
  const revealMatch = pathname.match(/^\/api\/gift\/(g1\.[A-Za-z0-9_-]+)\/reveal$/);
  const inviteMatch = pathname.match(/^\/api\/invite\/([A-Z0-9]{4,12})$/i);
  const adminRoomMatch = pathname.match(/^\/api\/admin\/rooms\/([0-9a-f-]{36})$/);

  if (pathname === '/api/health') return json({ ok: true, rooms: Object.keys(db.rooms).length });

  if (pathname === '/api/rooms' && method === 'POST') {
    const room = createRoom(db, body || {});
    return json({
      room: publicRoom(room),
      adminKey: randomId(),
      organizerToken: room.participants.find((participant) => participant.isOrganizer)?.token || null,
    });
  }

  if (pathname === '/api/demo' && method === 'POST') {
    const room = {
      id: randomId(),
      code: uniqueCode(db),
      title: 'Новогодний переполох в бюро',
      budget: 'до 2 500 ₽',
      date: '',
      place: 'Большая комната, 18:00',
      message: 'В этом деле нет подозреваемых — только соучастники. Подарок должен быть куплен, упакован и доставлен без свидетелей.',
      organizerName: 'Бюро тайных дел',
      state: 'open',
      participants: [],
      createdAt: nowIso(),
      drawnAt: null,
      drawCount: 0,
      drawMode: null,
      isDemo: true,
    };
    demoPeople.forEach(([name, wishlist], index) => room.participants.push(makeParticipant(name, wishlist, index === 0)));
    drawRoom(room);
    // Demo не сохраняется в локальный архив: это только предпросмотр механики.
    const token = room.participants[0].token;
    return json({ demo: true, token, room: publicRoom(room) });
  }

  if (joinMatch && method === 'POST') {
    const room = db.rooms[joinMatch[1]];
    if (!room) fail(404, 'Дело не найдено.');
    const participant = addParticipant(room, clean(body?.name, 50), clean(body?.wishlist, 1200));
    saveDb(db);
    return json({ participant: { id: participant.id, name: participant.name, wishlist: participant.wishlist }, token: null, room: publicRoom(room) });
  }

  if (participantMatch && method === 'POST') {
    const room = db.rooms[participantMatch[1]];
    if (!room) fail(404, 'Дело не найдено.');
    const participant = addParticipant(room, clean(body?.name, 50), clean(body?.wishlist, 1200));
    saveDb(db);
    return json({ participant: { id: participant.id, name: participant.name, token: participant.token } });
  }

  if (removeMatch && method === 'DELETE') {
    const room = db.rooms[removeMatch[1]];
    if (!room) fail(404, 'Дело не найдено.');
    if (room.state !== 'open') fail(409, 'После жеребьёвки состав участников зафиксирован.');
    const index = room.participants.findIndex((participant) => participant.id === removeMatch[2]);
    if (index === -1) fail(404, 'Участник не найден.');
    room.participants.splice(index, 1);
    saveDb(db);
    return json({ ok: true });
  }

  if (drawMatch && method === 'POST') {
    const room = db.rooms[drawMatch[1]];
    if (!room) fail(404, 'Дело не найдено.');
    drawRoom(room);
    saveDb(db);
    return json(adminRoom(room));
  }

  if (reopenMatch && method === 'POST') {
    const room = db.rooms[reopenMatch[1]];
    if (!room) fail(404, 'Дело не найдено.');
    room.state = 'open';
    room.drawnAt = null;
    room.drawMode = null;
    room.participants.forEach((participant) => {
      participant.recipientId = null;
      participant.token = null;
    });
    saveDb(db);
    return json(adminRoom(room));
  }

  if (idMatch && method === 'GET') {
    const room = db.rooms[idMatch[1]];
    if (!room) fail(404, 'Дело не найдено.');
    return json(adminRoom(room));
  }

  if (giftMatch && method === 'GET') {
    const payload = decodeGift(giftMatch[1]);
    return json({
      ready: true,
      participant: payload.participant,
      room: { ...payload.room, state: 'drawn', participantCount: payload.room.participantCount || 0 },
    });
  }

  if (revealMatch && method === 'POST') {
    const payload = decodeGift(revealMatch[1]);
    return json({ recipient: payload.recipient });
  }

  if (inviteMatch && method === 'GET') {
    const room = findRoomByCode(db, inviteMatch[1]);
    if (!room) fail(404, 'Приглашение не найдено.');
    return json({ room: publicRoom(room), participants: room.participants.map((p) => ({ name: p.name })) });
  }

  if (pathname === '/api/admin/session') return json({ authenticated: true, login: 'local' });
  if (pathname === '/api/admin/login' || pathname === '/api/admin/logout') return json({ ok: true });
  if (pathname === '/api/admin/rooms' && method === 'GET') {
    return json({
      rooms: Object.values(db.rooms)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .map((room) => ({ ...publicRoom(room), isDemo: Boolean(room.isDemo) })),
      stats: adminStats(db),
    });
  }
  if (adminRoomMatch && method === 'GET') {
    const room = db.rooms[adminRoomMatch[1]];
    if (!room) fail(404, 'Дело не найдено.');
    return json(adminRoom(room));
  }
  if (adminRoomMatch && method === 'DELETE') {
    if (!db.rooms[adminRoomMatch[1]]) fail(404, 'Дело не найдено.');
    delete db.rooms[adminRoomMatch[1]];
    saveDb(db);
    return json({ ok: true });
  }

  fail(404, 'Метод не найден в локальном архиве.');
}

export { DB_KEY };
