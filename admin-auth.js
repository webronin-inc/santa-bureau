/* =========================================================
   Админ-доступ для статической версии.
   Это клиентский guard, а не серверная авторизация:
   он защищает интерфейс от случайного создания дел.
   ========================================================= */

const ADMIN_LOGIN = 'admin';
const ADMIN_SALT = 'santa-bureau-admin-v1';
const ADMIN_ITERATIONS = 150000;
const ADMIN_PASSWORD_HASH = 'e013cd7d2a0ba661bb46289638c21d602a4ad04d04cb69002d5d0f4f352f6d7a';
const SESSION_KEY = 'santaBureau.adminSession.v1';
const SESSION_TTL = 12 * 60 * 60 * 1000;

const encoder = new TextEncoder();

function bytesToHex(buffer) {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function derivePasswordHash(password) {
  if (!globalThis.crypto?.subtle) return null;
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(String(password)),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt: encoder.encode(ADMIN_SALT),
      iterations: ADMIN_ITERATIONS,
      hash: 'SHA-256',
    },
    key,
    256,
  );
  return bytesToHex(bits);
}

export async function loginAdmin(login, password) {
  const normalizedLogin = String(login || '').trim().toLowerCase();
  if (normalizedLogin !== ADMIN_LOGIN) return false;
  const hash = await derivePasswordHash(password);
  if (!hash || hash !== ADMIN_PASSWORD_HASH) return false;
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ expiresAt: Date.now() + SESSION_TTL }));
  } catch {
    return false;
  }
  return true;
}

export function isAdminAuthenticated() {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return false;
    const session = JSON.parse(raw);
    if (!session || typeof session.expiresAt !== 'number' || session.expiresAt <= Date.now()) {
      sessionStorage.removeItem(SESSION_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function logoutAdmin() {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

export { ADMIN_LOGIN, ADMIN_SALT, ADMIN_ITERATIONS, ADMIN_PASSWORD_HASH };
