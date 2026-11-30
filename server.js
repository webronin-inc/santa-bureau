import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function loadDotEnv() {
  try {
    const raw = readFileSync(path.join(__dirname, '.env'), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const separator = trimmed.indexOf('=');
      if (separator === -1) continue;
      const key = trimmed.slice(0, separator).trim();
      let value = trimmed.slice(separator + 1).trim();
      if (!key) continue;
      if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
        value = value.slice(1, -1);
      }
      if (process.env[key] === undefined) process.env[key] = value;
    }
  } catch {
    // .env is optional
  }
}

loadDotEnv();

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, 'data'));
const DB_FILE = path.join(DATA_DIR, 'rooms.json');
const ADMIN_FILE = path.join(DATA_DIR, 'admin.json');
const ADMIN_INITIAL_PASSWORD_FILE = path.join(DATA_DIR, 'admin-initial-password.txt');
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';
const MAX_BODY = 100 * 1024;
const ADMIN_LOGIN = process.env.ADMIN_LOGIN || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const ADMIN_SESSION_COOKIE = 'sb_admin';
const ADMIN_SESSION_TTL = 12 * 60 * 60 * 1000;
const LOGIN_WINDOW = 15 * 60 * 1000;
const LOGIN_MAX_ATTEMPTS = 8;
const SPECIAL_GROUP_ENABLED = String(process.env.SPECIAL_GROUP || 'on').toLowerCase() !== 'off';

const JSON_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'Cache-Control': 'no-store, max-age=0',
};

let db = { rooms: {} };
let writeChain = Promise.resolve();
let adminAuth = null;
const adminSessions = new Map();
const loginAttempts = new Map();

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const nowIso = () => new Date().toISOString();
const sha256 = (value) => crypto.createHash('sha256').update(String(value)).digest('hex');
const newToken = () => crypto.randomBytes(24).toString('base64url');
const newAdminKey = () => crypto.randomBytes(24).toString('base64url');
const clean = (value, max) => String(value ?? '').replace(/\u0000/g, '').replace(/\r\n/g, '\n').trim().slice(0, max);

const SPECIAL_PEOPLE = [
  {
    key: 'shmaliy',
    label: 'Яна Шмалий',
    surnames: ['шмалий'],
    firstNames: ['яна'],
  },
  {
    key: 'esoyan',
    label: 'Яна Есоян',
    surnames: ['есоян'],
    firstNames: ['яна'],
  },
  {
    key: 'kiyashkina',
    label: 'Катя / Екатерина Кияшкина',
    surnames: ['кияшкина'],
    firstNames: ['катя', 'екатерина'],
  },
];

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
  const normalized = normalizePersonName(name);
  if (!normalized) return null;
  const tokens = normalized.split(' ');
  return SPECIAL_PEOPLE.find((person) => {
    const hasSurname = person.surnames.some((surname) => tokens.includes(surname));
    const hasFirstName = person.firstNames.some((firstName) => tokens.includes(firstName));
    return hasSurname && hasFirstName;
  }) || null;
}

function getSpecialGroup(room) {
  if (!SPECIAL_GROUP_ENABLED) {
    return { enabled: false, active: false, present: [], missing: [], duplicates: [] };
  }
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
    if (found.length === 1) {
      present.push({ key: person.key, label: person.label, id: found[0].id, name: found[0].name });
    } else if (found.length > 1) {
      duplicates.push(person.label);
    } else {
      missing.push(person.label);
    }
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
    specialGroup: publicSpecialGroup(getSpecialGroup(room)),
  };
}

function publicSpecialGroup(group) {
  return {
    enabled: group.enabled,
    active: group.active,
    missing: group.missing,
    duplicates: group.duplicates,
    label: group.label || '',
    present: group.present.map((person) => person.name),
  };
}

function adminRoom(room) {
  return {
    room: publicRoom(room),
    participants: room.participants.map((p) => {
      const recipient = p.recipientId
        ? room.participants.find((candidate) => candidate.id === p.recipientId)
        : null;
      return {
        id: p.id,
        name: p.name,
        wishlist: p.wishlist,
        isOrganizer: Boolean(p.isOrganizer),
        joinedAt: p.joinedAt,
        token: p.token,
        recipient: recipient ? { id: recipient.id, name: recipient.name } : null,
      };
    }),
  };
}

function makeParticipant(name, wishlist, isOrganizer = false) {
  return {
    id: crypto.randomUUID(),
    name,
    wishlist,
    isOrganizer,
    joinedAt: nowIso(),
    token: newToken(),
    recipientId: null,
  };
}

function assertAdmin(room, providedKey) {
  if (!providedKey) throw new HttpError(401, 'Нужен ключ организатора.');
  const a = Buffer.from(sha256(providedKey), 'hex');
  const b = Buffer.from(room.adminHash || '', 'hex');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    throw new HttpError(403, 'Ключ организатора не подошёл.');
  }
}

function findRoomByCode(code) {
  const normalized = String(code || '').trim().toUpperCase();
  return Object.values(db.rooms).find((room) => room.code === normalized) || null;
}

/* ---------- admin authentication ---------- */

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const passwordHash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return { salt, passwordHash };
}

function verifyPassword(password, auth) {
  const expected = Buffer.from(auth.passwordHash, 'hex');
  let candidate;
  try {
    candidate = Buffer.from(crypto.scryptSync(String(password), auth.salt, 64));
  } catch {
    return false;
  }
  return expected.length === candidate.length && crypto.timingSafeEqual(expected, candidate);
}

async function initAdminAuth() {
  if (ADMIN_PASSWORD) {
    const { salt, passwordHash } = hashPassword(ADMIN_PASSWORD);
    adminAuth = {
      login: ADMIN_LOGIN,
      salt,
      passwordHash,
      source: 'env',
      createdAt: nowIso(),
    };
    return;
  }

  try {
    const parsed = JSON.parse(await fs.readFile(ADMIN_FILE, 'utf8'));
    if (parsed?.login && parsed?.salt && parsed?.passwordHash) {
      adminAuth = parsed;
      return;
    }
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('[admin] Could not read admin.json:', error.message);
  }

  const password = crypto.randomBytes(10).toString('base64url');
  const { salt, passwordHash } = hashPassword(password);
  adminAuth = {
    login: ADMIN_LOGIN,
    salt,
    passwordHash,
    source: 'generated',
    createdAt: nowIso(),
  };
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(ADMIN_FILE, JSON.stringify(adminAuth, null, 2), 'utf8');
  await fs.writeFile(
    ADMIN_INITIAL_PASSWORD_FILE,
    `Логин: ${ADMIN_LOGIN}\nПароль: ${password}\n\nСмените пароль через переменную окружения ADMIN_PASSWORD.\n`,
    'utf8',
  );
  console.log(`[admin] Initial credentials written to ${ADMIN_INITIAL_PASSWORD_FILE}`);
  console.log(`[admin] Login: ${ADMIN_LOGIN} / ${password}`);
}

function parseCookies(header) {
  const cookies = {};
  for (const chunk of String(header || '').split(';')) {
    const separator = chunk.indexOf('=');
    if (separator === -1) continue;
    const key = chunk.slice(0, separator).trim();
    const value = chunk.slice(separator + 1).trim();
    if (key) cookies[key] = decodeURIComponent(value);
  }
  return cookies;
}

function getAdminSession(req) {
  const token = parseCookies(req.headers.cookie)[ADMIN_SESSION_COOKIE];
  if (!token) return null;
  const session = adminSessions.get(token);
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    adminSessions.delete(token);
    return null;
  }
  return { token, ...session };
}

function requireAdmin(req) {
  const session = getAdminSession(req);
  if (!session) throw new HttpError(401, 'Нужен вход в админ-панель.');
  return session;
}

function setAdminCookie(req, res, token, maxAgeSeconds = ADMIN_SESSION_TTL / 1000) {
  const secure = req.socket.encrypted || req.headers['x-forwarded-proto'] === 'https';
  res.setHeader(
    'Set-Cookie',
    `${ADMIN_SESSION_COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSeconds}${secure ? '; Secure' : ''}`,
  );
}

function clearAdminCookie(req, res) {
  setAdminCookie(req, res, '', 0);
}

function createAdminSession() {
  const token = crypto.randomBytes(32).toString('base64url');
  const now = Date.now();
  for (const [key, session] of adminSessions) {
    if (session.expiresAt <= now) adminSessions.delete(key);
  }
  adminSessions.set(token, { login: adminAuth.login, expiresAt: now + ADMIN_SESSION_TTL });
  return token;
}

function loginRateState(req) {
  const key = req.socket.remoteAddress || 'local';
  const now = Date.now();
  const current = loginAttempts.get(key);
  if (!current || current.resetAt <= now) {
    const fresh = { count: 0, resetAt: now + LOGIN_WINDOW };
    loginAttempts.set(key, fresh);
    return { key, state: fresh };
  }
  return { key, state: current };
}

function assertLoginAllowed(req) {
  const { state } = loginRateState(req);
  if (state.count >= LOGIN_MAX_ATTEMPTS) {
    throw new HttpError(429, 'Слишком много попыток. Попробуйте через 15 минут.');
  }
}

function recordLoginFailure(req) {
  const { state } = loginRateState(req);
  state.count += 1;
}

function assertAdminMutation(req) {
  if (req.headers['x-requested-with'] !== 'santa-admin') {
    throw new HttpError(400, 'Некорректный запрос к админ-панели.');
  }
}

function adminRoomSummary(room) {
  return {
    ...publicRoom(room),
    isDemo: Boolean(room.isDemo),
  };
}

function adminRoomDetail(room) {
  return {
    room: adminRoomSummary(room),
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
        recipient: recipient ? { id: recipient.id, name: recipient.name } : null,
      };
    }),
    specialGroup: publicSpecialGroup(getSpecialGroup(room)),
  };
}

function adminStats() {
  const rooms = Object.values(db.rooms);
  return {
    rooms: rooms.length,
    participants: rooms.reduce((sum, room) => sum + room.participants.length, 0),
    open: rooms.filter((room) => room.state === 'open').length,
    drawn: rooms.filter((room) => room.state === 'drawn').length,
    demos: rooms.filter((room) => room.isDemo).length,
  };
}

function findParticipantByToken(token) {
  const value = String(token || '');
  if (value.length < 16 || value.length > 128) return null;
  for (const room of Object.values(db.rooms)) {
    const participant = room.participants.find((p) => p.token === value);
    if (participant) return { room, participant };
  }
  return null;
}

function getRoomOrThrow(id) {
  const room = db.rooms[id];
  if (!room) throw new HttpError(404, 'Дело не найдено.');
  return room;
}

async function loadDb() {
  try {
    const raw = await fs.readFile(DB_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.rooms && typeof parsed.rooms === 'object') {
      db = parsed;
    }
  } catch (error) {
    if (error.code !== 'ENOENT') {
      console.error('[db] Could not read rooms.json, starting with an empty archive:', error.message);
    }
    db = { rooms: {} };
    await persist();
  }
}

function persist() {
  const payload = JSON.stringify(db, null, 2);
  writeChain = writeChain
    .then(async () => {
      await fs.mkdir(DATA_DIR, { recursive: true });
      const tmp = `${DB_FILE}.${process.pid}.tmp`;
      await fs.writeFile(tmp, payload, 'utf8');
      await fs.rename(tmp, DB_FILE);
    })
    .catch((error) => {
      console.error('[db] Write failed:', error);
    });
  return writeChain;
}

function purgeDemoRooms() {
  const cutoff = Date.now() - 2 * 24 * 60 * 60 * 1000;
  let removed = 0;
  for (const [id, room] of Object.entries(db.rooms)) {
    if (room.isDemo && new Date(room.createdAt).getTime() < cutoff) {
      delete db.rooms[id];
      removed += 1;
    }
  }
  return removed;
}

async function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) {
        reject(new HttpError(413, 'Слишком большой запрос.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!chunks.length) return resolve({});
      try {
        const parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(parsed && typeof parsed === 'object' ? parsed : {});
      } catch {
        reject(new HttpError(400, 'Не удалось прочитать данные запроса.'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, data) {
  res.writeHead(status, JSON_HEADERS);
  res.end(JSON.stringify(data));
}

function sendError(res, error) {
  const status = error instanceof HttpError ? error.status : 500;
  if (status >= 500) console.error('[api]', error);
  sendJson(res, status, {
    error: status >= 500 ? 'Внутренняя ошибка бюро. Попробуйте ещё раз.' : error.message,
  });
}

function validateDate(value) {
  if (!value) return '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new HttpError(422, 'Дата указана в неверном формате.');
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) throw new HttpError(422, 'Такой даты не существует.');
  return value;
}

function uniqueCode() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  for (let attempt = 0; attempt < 40; attempt += 1) {
    let code = '';
    for (let i = 0; i < 6; i += 1) code += alphabet[crypto.randomInt(alphabet.length)];
    if (!Object.values(db.rooms).some((room) => room.code === code)) return code;
  }
  throw new HttpError(500, 'Не удалось создать код дела.');
}

function ensureCanJoin(room) {
  if (room.state !== 'open') throw new HttpError(409, 'Жеребьёвка уже прошла — новые участники не принимаются.');
  if (room.participants.length >= 50) throw new HttpError(409, 'В деле уже максимум участников.');
}

function addParticipant(room, name, wishlist, isOrganizer = false) {
  ensureCanJoin(room);
  if (!name || name.length < 2) throw new HttpError(422, 'Укажите имя — хотя бы две буквы.');
  if (name.length > 50) throw new HttpError(422, 'Имя слишком длинное.');
  if (wishlist.length > 1200) throw new HttpError(422, 'Пожелания слишком длинные — до 1200 символов.');
  const duplicate = room.participants.some((p) => p.name.toLocaleLowerCase('ru') === name.toLocaleLowerCase('ru'));
  if (duplicate) throw new HttpError(409, 'Такое имя уже есть в деле. Добавьте фамилию или инициал.');
  const participant = makeParticipant(name, wishlist, isOrganizer);
  room.participants.push(participant);
  return participant;
}

function assignCycle(room, participantIds) {
  const order = participantIds.slice();
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  const byId = new Map(room.participants.map((participant) => [participant.id, participant]));
  // A single shuffled cycle guarantees that nobody draws their own name.
  order.forEach((participantId, index) => {
    byId.get(participantId).recipientId = order[(index + 1) % order.length];
  });
}

function drawRoom(room) {
  if (room.participants.length < 3) {
    throw new HttpError(422, 'Для жеребьёвки нужно как минимум три участника.');
  }

  const special = getSpecialGroup(room);
  if (special.enabled && special.duplicates.length) {
    throw new HttpError(
      422,
      `В деле несколько участников соответствуют спецправилу: ${special.duplicates.join(', ')}. Оставьте по одному человеку каждого имени.`,
    );
  }

  if (special.active) {
    const specialIds = special.present.map((person) => person.id);
    const otherIds = room.participants
      .filter((participant) => !specialIds.includes(participant.id))
      .map((participant) => participant.id);

    if (otherIds.length === 1) {
      throw new HttpError(
        422,
        'Спецправило для Яны Шмалий, Яны Есоян и Кати/Екатерины Кияшкиной оставляет одного участника вне круга — ему некому дарить, кроме себя. Добавьте ещё одного человека или отключите спецправило.',
      );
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
}

const demoPeople = [
  ['Анна', 'Тёплый плед, хорошая книга и что-нибудь с цитрусом. Не люблю ароматические свечи.'],
  ['Борис', 'Что-нибудь для кофе: редкий сорт зерна, воронка или красивая чашка.'],
  ['Вера', 'Билеты в театр, настольная игра или набор для каллиграфии.'],
  ['Григорий', 'Кожаный блокнот, механическая головоломка или смешной галстук.'],
  ['Дарья', 'Растение в горшке, красивый ежедневник и, конечно, мандарины.'],
  ['Егор', 'Пластинка, книга про архитектуру или сертификат на что-нибудь неожиданное.'],
];

async function handleApi(req, res, url) {
  const pathname = url.pathname;

  if (pathname === '/api/health' && req.method === 'GET') {
    return sendJson(res, 200, { ok: true, rooms: Object.keys(db.rooms).length });
  }

  /* ---------- admin API ---------- */

  if (pathname === '/api/admin/login' && req.method === 'POST') {
    assertAdminMutation(req);
    assertLoginAllowed(req);
    const body = await readJson(req);
    const login = clean(body.login, 80).toLowerCase();
    const password = String(body.password ?? '');
    const expectedLogin = String(adminAuth?.login || ADMIN_LOGIN).toLowerCase();
    if (!adminAuth || login !== expectedLogin || !verifyPassword(password, adminAuth)) {
      recordLoginFailure(req);
      throw new HttpError(401, 'Неверный логин или пароль.');
    }
    loginAttempts.delete(req.socket.remoteAddress || 'local');
    const token = createAdminSession();
    setAdminCookie(req, res, token);
    return sendJson(res, 200, { ok: true, login: adminAuth.login });
  }

  if (pathname === '/api/admin/session' && req.method === 'GET') {
    const session = getAdminSession(req);
    return sendJson(res, 200, {
      authenticated: Boolean(session),
      login: session ? session.login : null,
    });
  }

  if (pathname === '/api/admin/logout' && req.method === 'POST') {
    assertAdminMutation(req);
    const session = getAdminSession(req);
    if (session) adminSessions.delete(session.token);
    clearAdminCookie(req, res);
    return sendJson(res, 200, { ok: true });
  }

  if (pathname === '/api/admin/rooms' && req.method === 'GET') {
    requireAdmin(req);
    const rooms = Object.values(db.rooms)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .map(adminRoomSummary);
    return sendJson(res, 200, { rooms, stats: adminStats() });
  }

  const adminRoomMatch = pathname.match(/^\/api\/admin\/rooms\/([0-9a-f-]{36})$/);
  if (adminRoomMatch && req.method === 'GET') {
    requireAdmin(req);
    const room = getRoomOrThrow(adminRoomMatch[1]);
    return sendJson(res, 200, adminRoomDetail(room));
  }

  if (adminRoomMatch && req.method === 'DELETE') {
    requireAdmin(req);
    assertAdminMutation(req);
    const room = getRoomOrThrow(adminRoomMatch[1]);
    delete db.rooms[room.id];
    await persist();
    return sendJson(res, 200, { ok: true, deleted: room.code });
  }

  /* ---------- public API ---------- */

  if (pathname === '/api/rooms' && req.method === 'POST') {
    const body = await readJson(req);
    const title = clean(body.title, 80);
    const organizerName = clean(body.organizerName, 60);
    const budget = clean(body.budget, 40) || 'Без ограничений';
    const date = validateDate(clean(body.date, 10));
    const place = clean(body.place, 90);
    const message = clean(body.message, 600);
    const organizerWishlist = clean(body.organizerWishlist, 1200);
    const joinAsOrganizer = body.joinAsOrganizer !== false;

    if (title.length < 2) throw new HttpError(422, 'Придумайте название делу — хотя бы две буквы.');
    if (title.length > 80) throw new HttpError(422, 'Название дела слишком длинное.');
    if (organizerName.length < 2) throw new HttpError(422, 'Укажите имя организатора.');

    const adminKey = newAdminKey();
    const room = {
      id: crypto.randomUUID(),
      code: uniqueCode(),
      title,
      budget,
      date,
      place,
      message,
      organizerName,
      adminHash: sha256(adminKey),
      state: 'open',
      participants: [],
      createdAt: nowIso(),
      drawnAt: null,
      drawCount: 0,
      isDemo: false,
    };

    let organizerParticipant = null;
    if (joinAsOrganizer) {
      organizerParticipant = makeParticipant(organizerName, organizerWishlist, true);
      room.participants.push(organizerParticipant);
    }

    db.rooms[room.id] = room;
    await persist();
    return sendJson(res, 201, {
      room: publicRoom(room),
      adminKey,
      organizerToken: organizerParticipant ? organizerParticipant.token : null,
    });
  }

  if (pathname === '/api/demo' && req.method === 'POST') {
    const room = {
      id: crypto.randomUUID(),
      code: uniqueCode(),
      title: 'Новогодний переполох в бюро',
      budget: 'до 2 500 ₽',
      date: '',
      place: 'Большая комната, 18:00',
      message: 'В этом деле нет подозреваемых — только соучастники. Подарок должен быть куплен, упакован и доставлен без свидетелей.',
      organizerName: 'Бюро тайных дел',
      adminHash: sha256(newAdminKey()),
      state: 'open',
      participants: [],
      createdAt: nowIso(),
      drawnAt: null,
      drawCount: 0,
      isDemo: true,
    };
    demoPeople.forEach(([name, wishlist], index) => {
      const participant = makeParticipant(name, wishlist, index === 0);
      room.participants.push(participant);
      if (index === 0) room.demoToken = participant.token;
    });
    drawRoom(room);
    db.rooms[room.id] = room;
    await persist();
    if (purgeDemoRooms() > 0) await persist();
    return sendJson(res, 201, {
      demo: true,
      token: room.demoToken,
      room: publicRoom(room),
    });
  }

  const inviteMatch = pathname.match(/^\/api\/invite\/([A-Z0-9]{4,12})$/i);
  if (inviteMatch && req.method === 'GET') {
    const room = findRoomByCode(inviteMatch[1]);
    if (!room) throw new HttpError(404, 'Приглашение не найдено. Возможно, в ссылке потерялась улика.');
    return sendJson(res, 200, {
      room: publicRoom(room),
      participants: room.participants.map((p) => ({ name: p.name })),
    });
  }

  const giftMatch = pathname.match(/^\/api\/gift\/([A-Za-z0-9_-]{16,128})$/);
  if (giftMatch && req.method === 'GET') {
    const found = findParticipantByToken(giftMatch[1]);
    if (!found) throw new HttpError(404, 'Конверт не найден. Проверьте личную ссылку.');
    const { room, participant } = found;
    return sendJson(res, 200, {
      ready: room.state === 'drawn' && Boolean(participant.recipientId),
      participant: { name: participant.name },
      room: publicRoom(room),
    });
  }

  const revealMatch = pathname.match(/^\/api\/gift\/([A-Za-z0-9_-]{16,128})\/reveal$/);
  if (revealMatch && req.method === 'POST') {
    const found = findParticipantByToken(revealMatch[1]);
    if (!found) throw new HttpError(404, 'Конверт не найден. Проверьте личную ссылку.');
    const { room, participant } = found;
    if (room.state !== 'drawn') throw new HttpError(409, 'Жеребьёвка ещё не проведена.');
    const recipient = room.participants.find((candidate) => candidate.id === participant.recipientId);
    if (!recipient) throw new HttpError(409, 'Назначение не найдено. Обратитесь к организатору.');
    return sendJson(res, 200, {
      recipient: {
        name: recipient.name,
        wishlist: recipient.wishlist,
      },
    });
  }

  const joinMatch = pathname.match(/^\/api\/rooms\/([0-9a-f-]{36})\/join$/);
  if (joinMatch && req.method === 'POST') {
    const room = getRoomOrThrow(joinMatch[1]);
    const body = await readJson(req);
    const name = clean(body.name, 50);
    const wishlist = clean(body.wishlist, 1200);
    const participant = addParticipant(room, name, wishlist);
    await persist();
    return sendJson(res, 201, {
      participant: { id: participant.id, name: participant.name, wishlist: participant.wishlist },
      token: participant.token,
      room: publicRoom(room),
    });
  }

  const participantMatch = pathname.match(/^\/api\/rooms\/([0-9a-f-]{36})\/participants$/);
  if (participantMatch && req.method === 'POST') {
    const room = getRoomOrThrow(participantMatch[1]);
    assertAdmin(room, url.searchParams.get('key'));
    const body = await readJson(req);
    const name = clean(body.name, 50);
    const wishlist = clean(body.wishlist, 1200);
    const participant = addParticipant(room, name, wishlist, false);
    await persist();
    return sendJson(res, 201, {
      participant: { id: participant.id, name: participant.name, token: participant.token },
    });
  }

  const removeMatch = pathname.match(/^\/api\/rooms\/([0-9a-f-]{36})\/participants\/([0-9a-f-]{36})$/);
  if (removeMatch && req.method === 'DELETE') {
    const room = getRoomOrThrow(removeMatch[1]);
    assertAdmin(room, url.searchParams.get('key'));
    if (room.state !== 'open') throw new HttpError(409, 'После жеребьёвки состав участников зафиксирован.');
    const index = room.participants.findIndex((p) => p.id === removeMatch[2]);
    if (index === -1) throw new HttpError(404, 'Участник не найден.');
    room.participants.splice(index, 1);
    await persist();
    return sendJson(res, 200, { ok: true });
  }

  const drawMatch = pathname.match(/^\/api\/rooms\/([0-9a-f-]{36})\/draw$/);
  if (drawMatch && req.method === 'POST') {
    const room = getRoomOrThrow(drawMatch[1]);
    assertAdmin(room, url.searchParams.get('key'));
    drawRoom(room);
    await persist();
    return sendJson(res, 200, adminRoom(room));
  }

  const reopenMatch = pathname.match(/^\/api\/rooms\/([0-9a-f-]{36})\/reopen$/);
  if (reopenMatch && req.method === 'POST') {
    const room = getRoomOrThrow(reopenMatch[1]);
    assertAdmin(room, url.searchParams.get('key'));
    room.state = 'open';
    room.drawnAt = null;
    room.drawMode = null;
    room.participants.forEach((p) => {
      p.recipientId = null;
    });
    await persist();
    return sendJson(res, 200, adminRoom(room));
  }

  const roomMatch = pathname.match(/^\/api\/rooms\/([0-9a-f-]{36})$/);
  if (roomMatch && req.method === 'GET') {
    const room = getRoomOrThrow(roomMatch[1]);
    assertAdmin(room, url.searchParams.get('key'));
    return sendJson(res, 200, adminRoom(room));
  }

  throw new HttpError(404, 'Такого метода в архиве бюро нет.');
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const ROOT_FILES = new Set([
  '/',
  '/index.html',
  '/styles.css',
  '/app.js',
  '/manifest.webmanifest',
  '/admin',
  '/admin.html',
  '/admin.css',
  '/admin.js',
]);

async function serveStatic(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    throw new HttpError(405, 'Метод не поддерживается.');
  }
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    throw new HttpError(400, 'Некорректный адрес.');
  }
  if (pathname === '/') pathname = '/index.html';
  if (pathname === '/admin') pathname = '/admin.html';

  const allowed = ROOT_FILES.has(pathname) || /^\/(assets|vendor)\/[A-Za-z0-9._/-]+$/.test(pathname);
  if (!allowed || pathname.includes('..')) throw new HttpError(404, 'Страница не найдена.');

  const filePath = path.join(__dirname, pathname.replace(/^\//, ''));
  const relative = path.relative(__dirname, filePath);
  if (relative.startsWith('..') || path.isAbsolute(relative)) throw new HttpError(403, 'Доступ закрыт.');

  let stat;
  try {
    stat = await fs.stat(filePath);
  } catch {
    throw new HttpError(404, 'Файл не найден.');
  }
  if (!stat.isFile()) throw new HttpError(404, 'Файл не найден.');

  const ext = path.extname(filePath).toLowerCase();
  const type = MIME[ext] || 'application/octet-stream';
  const headers = {
    'Content-Type': type,
    'Content-Length': stat.size,
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'X-Frame-Options': 'SAMEORIGIN',
    'Content-Security-Policy':
      "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; script-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'self'",
  };
  if (pathname === '/admin.html' || pathname === '/admin.css' || pathname === '/admin.js') {
    headers['X-Robots-Tag'] = 'noindex, nofollow';
  }
  if (req.method === 'HEAD') {
    res.writeHead(200, headers);
    res.end();
    return;
  }
  const content = await fs.readFile(filePath);
  res.writeHead(200, headers);
  res.end(content);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  try {
    if (url.pathname.startsWith('/api/')) {
      await handleApi(req, res, url);
      return;
    }
    await serveStatic(req, res, url);
  } catch (error) {
    if (res.headersSent) {
      res.destroy();
      return;
    }
    if (error instanceof HttpError && !url.pathname.startsWith('/api/')) {
      res.writeHead(error.status, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(
        `<!doctype html><html lang="ru"><meta charset="utf-8"><title>${error.status} — Бюро тайных дел</title>` +
          `<body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#0a0c11;color:#f3ede1;font-family:Georgia,serif;text-align:center">` +
          `<div><p style="letter-spacing:.3em;font:12px system-ui;color:#d9b878">БЮРО ТАЙНЫХ ДЕЛ</p>` +
          `<h1 style="font-size:72px;margin:16px 0 8px">${error.status}</h1><p>${error.message}</p>` +
          `<p style="margin-top:32px"><a href="/" style="color:#d9b878">Вернуться на главную</a></p></div></body></html>`,
      );
      return;
    }
    sendError(res, error);
  }
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${PORT} is already in use. Start with a different port: $env:PORT=4174; node server.js`);
    process.exit(1);
  }
  console.error(error);
  process.exit(1);
});

await loadDb();
if (purgeDemoRooms() > 0) await persist();
await initAdminAuth();

const displayHost = HOST === '0.0.0.0' ? '127.0.0.1' : HOST;
server.listen(PORT, HOST, () => {
  console.log(`\n  Бюро тайных дел открыто: http://${displayHost}:${PORT}`);
  console.log(`  Админ-панель: http://${displayHost}:${PORT}/admin\n`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
