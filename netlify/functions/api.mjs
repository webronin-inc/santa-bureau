/* =========================================================
   Netlify Function API: пользователи, события, кабинет, админ.
   Storage: Netlify Blobs (production) или локальный JSON (dev).
   ========================================================= */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';

const DB_KEY = 'database.v1';
const STORE_NAME = 'santa-bureau';
const SESSION_COOKIE = 'sb_session';
const SESSION_TTL = 7 * 24 * 60 * 60;
const ADMIN_LOGIN = process.env.ADMIN_LOGIN || 'admin';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const SESSION_SECRET = process.env.SESSION_SECRET || process.env.ADMIN_PASSWORD || 'local-development-secret-change-me';
const LOCAL_DATA = process.env.SANTA_LOCAL_DATA || '';
const GITHUB_DB_TOKEN = process.env.GITHUB_DB_TOKEN || '';
const GITHUB_DB_REPO = process.env.GITHUB_DB_REPO || '';
const GITHUB_DB_PATH = process.env.GITHUB_DB_PATH || 'db.json';
const GITHUB_DB_BRANCH = process.env.GITHUB_DB_BRANCH || 'main';

const SPECIAL_PEOPLE = [
  { key: 'shmaliy', surname: 'шмалий', names: ['яна'] },
  { key: 'esoyan', surname: 'есоян', names: ['яна'] },
  { key: 'kiyashkina', surname: 'кияшкина', names: ['катя', 'екатерина'] },
];

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const json = (body, status = 200, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers,
    },
  });

const clean = (value, max) =>
  String(value ?? '').replace(/\u0000/g, '').replace(/\r\n/g, '\n').trim().slice(0, max);

const normalizePart = (value) =>
  String(value || '')
    .toLocaleLowerCase('ru')
    .replace(/ё/g, 'е')
    .replace(/[^a-zа-я\s-]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

const fullName = (surname, firstName) => `${surname} ${firstName}`.trim();

function loginKey(surname, firstName) {
  return `${normalizePart(surname)}|${normalizePart(firstName)}`;
}

function code6() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i += 1) out += alphabet[crypto.randomInt(alphabet.length)];
  return out;
}

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: crypto.scryptSync(String(password), salt, 64).toString('hex') };
}

function verifyPassword(password, user) {
  try {
    const candidate = crypto.scryptSync(String(password), user.salt, 64);
    const expected = Buffer.from(user.passwordHash, 'hex');
    return expected.length === candidate.length && crypto.timingSafeEqual(expected, candidate);
  } catch {
    return false;
  }
}

function signToken(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const mac = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  return `${body}.${mac}`;
}

function verifyToken(token) {
  if (!token || !token.includes('.')) return null;
  const [body, mac] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(body).digest('base64url');
  if (mac.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload || typeof payload.exp !== 'number' || payload.exp <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(header) {
  const cookies = {};
  for (const part of String(header || '').split(';')) {
    const index = part.indexOf('=');
    if (index === -1) continue;
    cookies[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim());
  }
  return cookies;
}

function getSession(req) {
  const token = parseCookies(req.headers.get('cookie'))[SESSION_COOKIE];
  return verifyToken(token);
}

function cookieHeader(token, maxAge = SESSION_TTL) {
  const secure = process.env.NETLIFY || process.env.COOKIE_SECURE === '1' || process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function setSession(payload) {
  return signToken({ ...payload, exp: Date.now() + SESSION_TTL * 1000 });
}

async function readBody(req) {
  const text = await req.text();
  if (!text) return {};
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    throw new ApiError(400, 'Некорректный JSON.');
  }
}

function githubApiUrl() {
  return `https://api.github.com/repos/${GITHUB_DB_REPO}/contents/${GITHUB_DB_PATH.split('/').map(encodeURIComponent).join('/')}`;
}

async function githubRequest(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${GITHUB_DB_TOKEN}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'santa-bureau',
      ...(options.headers || {}),
    },
  });
  return response;
}

function attachGithubSha(db, sha) {
  Object.defineProperty(db, '__githubSha', { value: sha, enumerable: false, configurable: true });
  return db;
}

async function loadGithubDb() {
  const response = await githubRequest(`${githubApiUrl()}?ref=${encodeURIComponent(GITHUB_DB_BRANCH)}`);
  if (response.status === 404) return { users: {}, events: {} };
  if (!response.ok) throw new ApiError(500, `GitHub storage error: ${response.status}`);
  const payload = await response.json();
  const json = Buffer.from(payload.content || '', 'base64').toString('utf8');
  const db = JSON.parse(json);
  return attachGithubSha(db, payload.sha);
}

async function saveGithubDb(db) {
  const content = Buffer.from(JSON.stringify(db, null, 2)).toString('base64');
  const body = {
    message: 'Update Santa Bureau database',
    content,
    branch: GITHUB_DB_BRANCH,
  };
  if (db.__githubSha) body.sha = db.__githubSha;
  const response = await githubRequest(githubApiUrl(), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (response.status === 409) {
    throw new ApiError(409, 'Данные только что обновились. Повторите действие.');
  }
  if (!response.ok) throw new ApiError(500, `GitHub storage error: ${response.status}`);
  const payload = await response.json();
  attachGithubSha(db, payload.content?.sha || '');
}

let blobStore = null;
async function getBlobStore() {
  if (!blobStore) {
    const { getStore } = await import('@netlify/blobs');
    blobStore = getStore({ name: STORE_NAME, consistency: 'strong' });
  }
  return blobStore;
}

function storageMode() {
  if (LOCAL_DATA) return 'local';
  if (GITHUB_DB_TOKEN && GITHUB_DB_REPO) return 'github';
  if (process.env.NETLIFY) return 'blobs';
  return 'none';
}

async function loadDb() {
  const mode = storageMode();
  if (mode === 'local') {
    try {
      return JSON.parse(await fs.readFile(path.join(LOCAL_DATA, 'db.json'), 'utf8'));
    } catch {
      return { users: {}, events: {} };
    }
  }
  if (mode === 'github') return loadGithubDb();
  if (mode === 'blobs') {
    const store = await getBlobStore();
    const data = await store.get(DB_KEY, { type: 'json' });
    return data || { users: {}, events: {} };
  }
  throw new ApiError(503, 'Хранилище не настроено: задайте GITHUB_DB_TOKEN и GITHUB_DB_REPO.');
}

async function saveDb(db) {
  const mode = storageMode();
  if (mode === 'local') {
    await fs.mkdir(LOCAL_DATA, { recursive: true });
    const target = path.join(LOCAL_DATA, 'db.json');
    const tmp = `${target}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(db, null, 2), 'utf8');
    await fs.rename(tmp, target);
    return;
  }
  if (mode === 'github') {
    await saveGithubDb(db);
    return;
  }
  if (mode === 'blobs') {
    const store = await getBlobStore();
    await store.setJSON(DB_KEY, db);
    return;
  }
  throw new ApiError(503, 'Хранилище не настроено: задайте GITHUB_DB_TOKEN и GITHUB_DB_REPO.');
}

function publicUser(user) {
  return { id: user.id, surname: user.surname, firstName: user.firstName, fullName: user.fullName, createdAt: user.createdAt };
}

function publicParticipant(participant) {
  return { name: participant.name, surname: participant.surname, firstName: participant.firstName };
}

function publicEvent(event, userId = null) {
  const joined = Boolean(userId && event.participants.some((p) => p.userId === userId));
  return {
    id: event.id,
    code: event.code,
    title: event.title,
    budget: event.budget,
    date: event.date,
    place: event.place,
    message: event.message,
    state: event.state,
    createdAt: event.createdAt,
    drawnAt: event.drawnAt || null,
    participantCount: event.participants.length,
    participants: event.participants.map(publicParticipant),
    joined,
  };
}

function myEvent(event, userId) {
  const participant = event.participants.find((p) => p.userId === userId);
  if (!participant) return null;
  const recipient = participant.recipientUserId
    ? event.participants.find((p) => p.userId === participant.recipientUserId)
    : null;
  const revealed = Boolean(participant.revealedAt && recipient);
  return {
    ...publicEvent(event, userId),
    wishlist: participant.wishlist,
    joinedAt: participant.joinedAt,
    envelope: {
      ready: event.state === 'drawn' && Boolean(recipient),
      revealed,
      recipient: revealed ? { name: recipient.name, wishlist: recipient.wishlist } : null,
    },
  };
}

function getSpecial(event) {
  const found = new Map(SPECIAL_PEOPLE.map((p) => [p.key, []]));
  for (const participant of event.participants) {
    const tokens = normalizePart(participant.name).split(' ');
    const match = SPECIAL_PEOPLE.find((p) => p.surname && tokens.includes(p.surname) && p.names.some((n) => tokens.includes(n)));
    if (match) found.get(match.key).push(participant);
  }
  const present = [];
  const missing = [];
  const duplicates = [];
  for (const person of SPECIAL_PEOPLE) {
    const hits = found.get(person.key);
    if (hits.length === 1) present.push(hits[0]);
    else if (hits.length > 1) duplicates.push(person.surname);
    else missing.push(person.surname);
  }
  return { active: present.length === 3 && duplicates.length === 0, present, missing, duplicates };
}

function assignCycle(event, participants) {
  const order = participants.slice();
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    [order[i], order[j]] = [order[j], order[i]];
  }
  order.forEach((participant, index) => {
    participant.recipientUserId = order[(index + 1) % order.length].userId;
  });
}

function prepareFixedPairs(event, rawPairs) {
  if (rawPairs === undefined || rawPairs === null) return [];
  if (!Array.isArray(rawPairs)) throw new ApiError(422, 'Некорректный список фиксированных пар.');
  const byId = new Map(event.participants.map((p) => [p.userId, p]));
  const used = new Set();
  const pairs = [];
  for (const raw of rawPairs) {
    if (!Array.isArray(raw) || raw.length !== 2) {
      throw new ApiError(422, 'Фиксированная пара должна состоять из двух участников.');
    }
    const [firstId, secondId] = raw.map(String);
    if (firstId === secondId) throw new ApiError(422, 'Нельзя скрепить участника с самим собой.');
    const first = byId.get(firstId);
    const second = byId.get(secondId);
    if (!first || !second) throw new ApiError(422, 'Один из участников фиксированной пары не найден.');
    if (used.has(firstId) || used.has(secondId)) {
      throw new ApiError(422, 'Участник не может быть в нескольких фиксированных парах.');
    }
    used.add(firstId);
    used.add(secondId);
    pairs.push([first, second]);
  }
  return pairs;
}

function drawEvent(event, rawFixedPairs) {
  if (event.participants.length < 3) throw new ApiError(422, 'Для жеребьёвки нужно минимум три участника.');
  const special = getSpecial(event);
  if (special.duplicates.length) throw new ApiError(422, 'В деле есть дубли спецгруппы. Нужно по одному человеку каждого имени.');
  const fixedPairs = prepareFixedPairs(event, rawFixedPairs);
  const fixedIds = new Set(fixedPairs.flatMap(([first, second]) => [first.userId, second.userId]));

  if (special.active && special.present.some((p) => fixedIds.has(p.userId))) {
    throw new ApiError(422, 'Нельзя скрепить участника из спецгруппы: для трёх имён действует отдельное правило.');
  }

  for (const [first, second] of fixedPairs) {
    first.recipientUserId = second.userId;
    second.recipientUserId = first.userId;
  }

  if (special.active) {
    const specialIds = new Set(special.present.map((p) => p.userId));
    const others = event.participants.filter((p) => !specialIds.has(p.userId) && !fixedIds.has(p.userId));
    if (others.length === 1) {
      throw new ApiError(422, 'Фиксированная пара оставляет одного участника вне круга. Добавьте ещё одного человека.');
    }
    assignCycle(event, special.present);
    if (others.length >= 2) assignCycle(event, others);
    event.drawMode = fixedPairs.length ? 'special-fixed' : 'special';
  } else {
    const remaining = event.participants.filter((p) => !fixedIds.has(p.userId));
    if (remaining.length === 1) {
      throw new ApiError(422, 'Фиксированная пара оставляет одного участника без пары. Добавьте ещё одного человека.');
    }
    if (remaining.length >= 2) assignCycle(event, remaining);
    event.drawMode = fixedPairs.length ? 'fixed' : 'regular';
  }
  event.state = 'drawn';
  event.drawnAt = new Date().toISOString();
  event.participants.forEach((p) => { p.revealedAt = null; });
}

function requireUser(req, db) {
  const session = getSession(req);
  if (!session || session.role !== 'user') throw new ApiError(401, 'Сначала войдите в личный кабинет.');
  const user = db.users[session.key];
  if (!user) throw new ApiError(401, 'Пользователь не найден.');
  return user;
}

function requireAdmin(req) {
  const session = getSession(req);
  if (!session || session.role !== 'admin') throw new ApiError(403, 'Нужен вход администратора.');
  return session;
}

function assertMutation(req) {
  if (req.method === 'GET') return;
  if (req.headers.get('x-requested-with') !== 'santa-bureau') {
    throw new ApiError(400, 'Некорректный запрос.');
  }
}

function validateName(value, field) {
  const text = clean(value, 40).replace(/\s+/g, ' ');
  if (text.length < 2) throw new ApiError(422, `${field}: минимум две буквы.`);
  if (!/^[A-Za-zА-Яа-яЁё -]+$/.test(text)) throw new ApiError(422, `${field}: только буквы, пробел и дефис.`);
  return text;
}

function makeUser(db, body) {
  const surname = validateName(body.surname, 'Фамилия');
  const firstName = validateName(body.firstName, 'Имя');
  const password = String(body.password || '');
  const confirm = String(body.passwordConfirm || '');
  if (password.length < 8) throw new ApiError(422, 'Пароль должен быть не короче 8 символов.');
  if (password !== confirm) throw new ApiError(422, 'Пароли не совпадают.');
  const key = loginKey(surname, firstName);
  if (db.users[key]) throw new ApiError(409, 'Пользователь с таким именем уже зарегистрирован. Добавьте отчество или инициал.');
  const { salt, hash } = hashPassword(password);
  return {
    key,
    user: {
      id: crypto.randomUUID(),
      surname,
      firstName,
      fullName: fullName(surname, firstName),
      loginKey: key,
      salt,
      passwordHash: hash,
      createdAt: new Date().toISOString(),
    },
  };
}

async function handle(req) {
  assertMutation(req);
  const url = new URL(req.url);
  const route = url.pathname.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
  const method = req.method;

  if (route === '/health' && method === 'GET') {
    return json({
      ok: true,
      adminConfigured: Boolean(ADMIN_PASSWORD),
      storage: storageMode(),
    });
  }

  const db = await loadDb();

  if (route === '/auth/register' && method === 'POST') {
    const body = await readBody(req);
    const { key, user } = makeUser(db, body);
    db.users[key] = user;
    await saveDb(db);
    const token = setSession({ role: 'user', key });
    return json({ user: publicUser(user) }, 201, { 'Set-Cookie': cookieHeader(token) });
  }

  if (route === '/auth/login' && method === 'POST') {
    const body = await readBody(req);
    const key = loginKey(body.surname, body.firstName);
    const user = db.users[key];
    if (!user || !verifyPassword(body.password, user)) throw new ApiError(401, 'Неверная фамилия, имя или пароль.');
    const token = setSession({ role: 'user', key });
    return json({ user: publicUser(user) }, 200, { 'Set-Cookie': cookieHeader(token) });
  }

  if (route === '/auth/logout' && method === 'POST') {
    return json({ ok: true }, 200, { 'Set-Cookie': cookieHeader('', 0) });
  }

  if (route === '/auth/session' && method === 'GET') {
    const session = getSession(req);
    if (!session || session.role !== 'user' || !db.users[session.key]) {
      return json({ user: null, admin: Boolean(session && session.role === 'admin') });
    }
    return json({ user: publicUser(db.users[session.key]), admin: false });
  }

  if (route === '/me' && method === 'GET') {
    const user = requireUser(req, db);
    const events = Object.values(db.events)
      .filter((event) => event.participants.some((p) => p.userId === user.id))
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map((event) => myEvent(event, user.id))
      .filter(Boolean);
    return json({ user: publicUser(user), events });
  }

  if (route === '/me' && method === 'DELETE') {
    const user = requireUser(req, db);
    const drawnEvents = Object.values(db.events)
      .filter((event) => event.state === 'drawn' && event.participants.some((p) => p.userId === user.id));
    if (drawnEvents.length) {
      throw new ApiError(409, 'Нельзя удалить аккаунт после жеребьёвки: вы участвуете в закрытом событии.');
    }
    for (const event of Object.values(db.events)) {
      event.participants = event.participants.filter((p) => p.userId !== user.id);
    }
    delete db.users[user.loginKey];
    await saveDb(db);
    return json({ ok: true }, 200, { 'Set-Cookie': cookieHeader('', 0) });
  }

  if (route === '/me/password' && method === 'POST') {
    const user = requireUser(req, db);
    const body = await readBody(req);
    if (!verifyPassword(body.currentPassword, user)) throw new ApiError(401, 'Текущий пароль неверный.');
    const next = String(body.newPassword || '');
    if (next.length < 8) throw new ApiError(422, 'Новый пароль должен быть не короче 8 символов.');
    const { salt, hash } = hashPassword(next);
    user.salt = salt;
    user.passwordHash = hash;
    await saveDb(db);
    return json({ ok: true });
  }

  if (route === '/events' && method === 'GET') {
    const session = getSession(req);
    const userId = session?.role === 'user' ? db.users[session.key]?.id : null;
    const events = Object.values(db.events)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map((event) => publicEvent(event, userId));
    return json({ events });
  }

  const joinMatch = route.match(/^\/events\/([0-9a-f-]{36})\/join$/);
  if (joinMatch && method === 'POST') {
    const user = requireUser(req, db);
    const event = db.events[joinMatch[1]];
    if (!event) throw new ApiError(404, 'Событие не найдено.');
    if (event.state !== 'open') throw new ApiError(409, 'Жеребьёвка уже прошла.');
    if (event.participants.length >= 50) throw new ApiError(409, 'В событии уже максимум участников.');
    if (event.participants.some((p) => p.userId === user.id)) throw new ApiError(409, 'Вы уже участвуете в этом событии.');
    const body = await readBody(req);
    const wishlist = clean(body.wishlist, 1200);
    if (wishlist.length < 2) {
      throw new ApiError(422, 'Добавьте хотя бы одно пожелание, чтобы вступить в дело.');
    }
    event.participants.push({
      userId: user.id,
      surname: user.surname,
      firstName: user.firstName,
      name: user.fullName,
      wishlist,
      joinedAt: new Date().toISOString(),
      recipientUserId: null,
      revealedAt: null,
    });
    await saveDb(db);
    return json({ event: myEvent(event, user.id) }, 201);
  }

  const leaveMatch = route.match(/^\/events\/([0-9a-f-]{36})\/leave$/);
  if (leaveMatch && method === 'POST') {
    const user = requireUser(req, db);
    const event = db.events[leaveMatch[1]];
    if (!event) throw new ApiError(404, 'Событие не найдено.');
    if (event.state !== 'open') throw new ApiError(409, 'После жеребьёвки выйти нельзя.');
    event.participants = event.participants.filter((p) => p.userId !== user.id);
    await saveDb(db);
    return json({ ok: true });
  }

  const wishMatch = route.match(/^\/events\/([0-9a-f-]{36})\/wishlist$/);
  if (wishMatch && method === 'PATCH') {
    const user = requireUser(req, db);
    const event = db.events[wishMatch[1]];
    if (!event) throw new ApiError(404, 'Событие не найдено.');
    const participant = event.participants.find((p) => p.userId === user.id);
    if (!participant) throw new ApiError(403, 'Вы не участвуете в событии.');
    if (event.state !== 'open') throw new ApiError(409, 'После жеребьёвки пожелания менять нельзя.');
    const body = await readBody(req);
    const wishlist = clean(body.wishlist, 1200);
    if (wishlist.length < 2) throw new ApiError(422, 'Пожелания не могут быть пустыми.');
    participant.wishlist = wishlist;
    await saveDb(db);
    return json({ ok: true });
  }

  const revealMatch = route.match(/^\/me\/events\/([0-9a-f-]{36})\/reveal$/);
  if (revealMatch && method === 'POST') {
    const user = requireUser(req, db);
    const event = db.events[revealMatch[1]];
    if (!event) throw new ApiError(404, 'Событие не найдено.');
    if (event.state !== 'drawn') throw new ApiError(409, 'Жеребьёвка ещё не проведена.');
    const participant = event.participants.find((p) => p.userId === user.id);
    if (!participant) throw new ApiError(403, 'Вы не участвуете в событии.');
    const recipient = event.participants.find((p) => p.userId === participant.recipientUserId);
    if (!recipient) throw new ApiError(409, 'Получатель не назначен. Обратитесь к администратору.');
    if (!participant.revealedAt) {
      participant.revealedAt = new Date().toISOString();
      // Не заставляем пользователя ждать коммит в GitHub: показываем конверт сразу.
      saveDb(db).catch((error) => console.error('Failed to persist reveal', error));
    }
    return json({ recipient: { name: recipient.name, wishlist: recipient.wishlist } });
  }

  if (route === '/admin/login' && method === 'POST') {
    const body = await readBody(req);
    if (!ADMIN_PASSWORD) throw new ApiError(503, 'ADMIN_PASSWORD не настроен на Netlify.');
    const login = String(body.login || '').trim().toLowerCase();
    if (login !== ADMIN_LOGIN.toLowerCase() || String(body.password || '') !== ADMIN_PASSWORD) {
      throw new ApiError(401, 'Неверный логин или пароль администратора.');
    }
    const token = setSession({ role: 'admin', login: ADMIN_LOGIN });
    return json({ admin: { login: ADMIN_LOGIN } }, 200, { 'Set-Cookie': cookieHeader(token) });
  }

  if (route === '/admin/session' && method === 'GET') {
    const session = getSession(req);
    return json({ admin: Boolean(session && session.role === 'admin') });
  }

  if (route === '/admin/logout' && method === 'POST') {
    return json({ ok: true }, 200, { 'Set-Cookie': cookieHeader('', 0) });
  }

  if (route === '/admin/overview' && method === 'GET') {
    requireAdmin(req);
    const events = Object.values(db.events)
      .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
      .map((event) => ({
        ...publicEvent(event),
        participants: event.participants.map((p) => ({
          userId: p.userId,
          name: p.name,
          wishlist: p.wishlist,
          recipient: event.participants.find((r) => r.userId === p.recipientUserId)?.name || null,
        })),
      }));
    return json({
      users: Object.values(db.users).map(publicUser).sort((a, b) => a.fullName.localeCompare(b.fullName, 'ru')),
      events,
      stats: {
        users: Object.keys(db.users).length,
        events: events.length,
        participants: events.reduce((sum, event) => sum + event.participantCount, 0),
        drawn: events.filter((event) => event.state === 'drawn').length,
      },
    });
  }

  if (route === '/admin/events' && method === 'POST') {
    requireAdmin(req);
    const body = await readBody(req);
    const title = clean(body.title, 80);
    if (title.length < 2) throw new ApiError(422, 'Название события — минимум две буквы.');
    const event = {
      id: crypto.randomUUID(),
      code: code6(),
      title,
      budget: clean(body.budget, 40) || 'Без ограничений',
      date: clean(body.date, 10),
      place: clean(body.place, 90),
      message: clean(body.message, 600),
      createdAt: new Date().toISOString(),
      state: 'open',
      drawnAt: null,
      drawMode: null,
      participants: [],
    };
    db.events[event.id] = event;
    await saveDb(db);
    return json({ event: publicEvent(event) }, 201);
  }

  const drawMatch = route.match(/^\/admin\/events\/([0-9a-f-]{36})\/draw$/);
  if (drawMatch && method === 'POST') {
    requireAdmin(req);
    const event = db.events[drawMatch[1]];
    if (!event) throw new ApiError(404, 'Событие не найдено.');
    const body = await readBody(req);
    drawEvent(event, body.fixedPairs);
    await saveDb(db);
    return json({ event: publicEvent(event) });
  }

  const removeParticipantMatch = route.match(/^\/admin\/events\/([0-9a-f-]{36})\/participants\/([0-9a-f-]{36})$/);
  if (removeParticipantMatch && method === 'DELETE') {
    requireAdmin(req);
    const event = db.events[removeParticipantMatch[1]];
    if (!event) throw new ApiError(404, 'Событие не найдено.');
    const participant = event.participants.find((p) => p.userId === removeParticipantMatch[2]);
    if (!participant) throw new ApiError(404, 'Участник не найден в этом событии.');
    const resetDraw = event.state === 'drawn';
    if (resetDraw) {
      event.state = 'open';
      event.drawnAt = null;
      event.drawMode = null;
      event.participants.forEach((p) => {
        p.recipientUserId = null;
        p.revealedAt = null;
      });
    }
    event.participants = event.participants.filter((p) => p.userId !== participant.userId);
    await saveDb(db);
    return json({ ok: true, resetDraw, participantCount: event.participants.length, name: participant.name });
  }

  const reopenMatch = route.match(/^\/admin\/events\/([0-9a-f-]{36})\/reopen$/);
  if (reopenMatch && method === 'POST') {
    requireAdmin(req);
    const event = db.events[reopenMatch[1]];
    if (!event) throw new ApiError(404, 'Событие не найдено.');
    event.state = 'open';
    event.drawnAt = null;
    event.drawMode = null;
    event.participants.forEach((p) => { p.recipientUserId = null; p.revealedAt = null; });
    await saveDb(db);
    return json({ event: publicEvent(event) });
  }

  const deleteEventMatch = route.match(/^\/admin\/events\/([0-9a-f-]{36})$/);
  if (deleteEventMatch && method === 'DELETE') {
    requireAdmin(req);
    if (!db.events[deleteEventMatch[1]]) throw new ApiError(404, 'Событие не найдено.');
    delete db.events[deleteEventMatch[1]];
    await saveDb(db);
    return json({ ok: true });
  }

  const resetMatch = route.match(/^\/admin\/users\/([0-9a-f-]{36})\/reset-password$/);
  if (resetMatch && method === 'POST') {
    requireAdmin(req);
    const user = Object.values(db.users).find((u) => u.id === resetMatch[1]);
    if (!user) throw new ApiError(404, 'Пользователь не найден.');
    const body = await readBody(req);
    const password = String(body.password || '');
    if (password.length < 8) throw new ApiError(422, 'Пароль должен быть не короче 8 символов.');
    const { salt, hash } = hashPassword(password);
    user.salt = salt;
    user.passwordHash = hash;
    await saveDb(db);
    return json({ ok: true });
  }

  throw new ApiError(404, 'Маршрут не найден.');
}

let mutationQueue = Promise.resolve();

export default async function handler(req) {
  const run = async () => {
    try {
      return await handle(req);
    } catch (error) {
      const status = error instanceof ApiError
        ? error.status
        : (Number.isInteger(error?.status) ? error.status : 500);
      if (status >= 500) console.error(error);
      const message = status === 503
        ? error.message
        : (status >= 500 ? 'Внутренняя ошибка сервера.' : error.message);
      return json({ error: message }, status);
    }
  };
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') return run();
  const task = mutationQueue.then(run, run);
  mutationQueue = task.catch(() => {});
  return task;
}

export const config = {
  path: '/api/*',
  method: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
};
