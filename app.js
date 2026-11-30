/* =========================================================
   БЮРО ТАЙНЫХ ДЕЛ — client
   Vanilla JS, no dependencies. Static GitHub Pages edition.
   ========================================================= */

import { localApi } from './local-store.js';
import { isAdminAuthenticated, loginAdmin } from './admin-auth.js';

const app = document.getElementById('app');
const header = document.getElementById('header');
const boot = document.getElementById('boot');
const toastEl = document.getElementById('toast');
const modalRoot = document.getElementById('modalRoot');
const confettiLayer = document.getElementById('confetti');
const mobileMenu = document.getElementById('mobileMenu');
const menuToggle = document.querySelector('.menu-toggle');
const myCountEl = document.querySelector('[data-my-count]');
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const finePointer = window.matchMedia('(pointer: fine)').matches;

const K_ORG = 'santaBureau.organizer.v1';
const K_MEM = 'santaBureau.member.v1';

let renderSeq = 0;
let pendingScroll = null;
let toastTimer = null;
let copySeq = 0;
const copyStore = new Map();

const state = {
  currentAdmin: null,
  currentRoom: null,
  currentGift: null,
  drawMode: false,
  removeTarget: null,
  lastDrawData: null,
  adminAfterLogin: 'create',
};

const icons = {
  arrow: '<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 8h10M9 4.5 12.5 8 9 11.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  arrowUp: '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M4 12 12 4M6 4h6v6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  folder: '<svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M5 9.5h7l2.4 3H27v13H5v-16Z" stroke="currentColor" stroke-width="1.1"/><path d="M5 13.4h22" stroke="currentColor" stroke-width="1.1"/><circle cx="21.5" cy="21" r="3.2" stroke="currentColor" stroke-width="1.1"/><path d="m20 21 1.2 1.2 2.2-2.5" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  users: '<svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="4.2" stroke="currentColor" stroke-width="1.1"/><path d="M4.5 26c.5-4.7 3.4-7.2 7.5-7.2s7 2.5 7.5 7.2" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><path d="M20.5 9.3a3.8 3.8 0 0 1 0 7.1M23 25.5c-.2-2.9-1-5-2.4-6.3" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><path d="m25.5 8 .7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7.7-1.8Z" fill="currentColor"/></svg>',
  gift: '<svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M5 13h22v14H5V13Z" stroke="currentColor" stroke-width="1.1"/><path d="M3.5 9.5h25V13h-25V9.5ZM16 9.5V27" stroke="currentColor" stroke-width="1.1"/><path d="M16 9.5c-4.7 0-6.2-1.2-6.2-3.2 0-1.5 1.2-2.6 2.8-2.6 2.3 0 3.4 2.1 3.4 5.8Zm0 0c4.7 0 6.2-1.2 6.2-3.2 0-1.5-1.2-2.6-2.8-2.6-2.3 0-3.4 2.1-3.4 5.8Z" stroke="currentColor" stroke-width="1.1"/></svg>',
  copy: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1" stroke="currentColor" stroke-width="1.2"/><path d="M10.5 5.5v-2a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2" stroke="currentColor" stroke-width="1.2"/></svg>',
  link: '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6.7 9.3a2.7 2.7 0 0 0 3.8 0l2.1-2.1a2.7 2.7 0 0 0-3.8-3.8l-1 1" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/><path d="M9.3 6.7a2.7 2.7 0 0 0-3.8 0L3.4 8.8a2.7 2.7 0 0 0 3.8 3.8l1-1" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>',
  trash: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 4.5h10M6 4.5V3h4v1.5M4.5 4.5l.6 9h5.8l.6-9M6.6 7v4M9.4 7v4" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  close: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  plus: '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 3v10M3 8h10" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  calendar: '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="2.5" y="3.5" width="11" height="10" rx="1" stroke="currentColor" stroke-width="1.1"/><path d="M2.5 6.5h11M5.5 2.5v2M10.5 2.5v2" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>',
  wallet: '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M2.5 4.5h10v8h-10z" stroke="currentColor" stroke-width="1.1"/><path d="M2.5 6.5h10M10 9.5h1" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/><path d="M2.5 4.5c0-1 .8-1.5 1.8-1.5h7" stroke="currentColor" stroke-width="1.1"/></svg>',
  pin: '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M13 7c0 3-5 6.5-5 6.5S3 10 3 7a5 5 0 1 1 10 0Z" stroke="currentColor" stroke-width="1.1"/><circle cx="8" cy="7" r="1.5" stroke="currentColor" stroke-width="1.1"/></svg>',
  refresh: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M13 3.5v3h-3M3 12.5v-3h3" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 6.2A4.5 4.5 0 0 1 12.9 5M12 9.8A4.5 4.5 0 0 1 3.1 11" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>',
  lock: '<svg width="10" height="10" viewBox="0 0 16 16" fill="none" aria-hidden="true"><rect x="3.5" y="7" width="9" height="6" rx="1" stroke="currentColor" stroke-width="1.1"/><path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" stroke="currentColor" stroke-width="1.1"/></svg>',
  check: '<svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  spark: '<svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 1.5c.4 3.6 2.9 6.1 6.5 6.5-3.6.4-6.1 2.9-6.5 6.5C7.6 10.9 5.1 8.4 1.5 8 5.1 7.6 7.6 5.1 8 1.5Z" fill="currentColor"/></svg>',
  play: '<svg width="7" height="8" viewBox="0 0 7 8" fill="none" aria-hidden="true"><path d="M1 1.2v5.6L6 4 1 1.2Z" fill="currentColor"/></svg>',
  eye: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M1.8 8S4 4 8 4s6.2 4 6.2 4S12 12 8 12 1.8 8 1.8 8Z" stroke="currentColor" stroke-width="1.1"/><circle cx="8" cy="8" r="1.8" stroke="currentColor" stroke-width="1.1"/></svg>',
  key: '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="5.5" cy="10.5" r="2.8" stroke="currentColor" stroke-width="1.1"/><path d="m7.5 8.5 5.2-5.2M10.5 5.5l1.5 1.5M12 4l1.5 1.5" stroke="currentColor" stroke-width="1.1" stroke-linecap="round"/></svg>',
};

const escMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => escMap[char]);
const icon = (name, cls = '') => `<span class="icon ${cls}">${icons[name] || ''}</span>`;

function plural(n, forms) {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (last > 1 && last < 5) return forms[1];
  if (last === 1) return forms[0];
  return forms[2];
}

function formatDate(value, opts = {}) {
  if (!value) return opts.short ? 'дата уточняется' : 'Дата уточняется';
  const parts = String(value).split('-').map(Number);
  const date = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1, 12);
  if (Number.isNaN(date.getTime())) return 'Дата уточняется';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: opts.short ? 'short' : 'long',
    year: opts.short ? undefined : 'numeric',
  }).format(date);
}

function formatDateTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function initials(name) {
  return String(name || '?')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0] || '')
    .join('')
    .toUpperCase();
}

function appBase() {
  let pathname = location.pathname;
  if (pathname.endsWith('/index.html')) pathname = pathname.slice(0, -10);
  if (!pathname.endsWith('/')) pathname = pathname.slice(0, pathname.lastIndexOf('/') + 1);
  return `${location.origin}${pathname}`;
}

const giftLink = (token) => `${appBase()}#/gift/${encodeURIComponent(token)}`;
const inviteLink = (code) => `${appBase()}#/join/${encodeURIComponent(code)}`;
const dashboardLink = (id, key) => `${appBase()}#/dashboard/${encodeURIComponent(id)}?key=${encodeURIComponent(key)}`;

function copyKey(text) {
  copySeq += 1;
  const key = `copy-${copySeq}`;
  copyStore.set(key, String(text));
  return key;
}

function allGiftLinks(participants) {
  return participants.map((p) => `${p.name} — ${giftLink(p.token)}`).join('\n');
}

function readStore(key) {
  try {
    const raw = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(raw) ? raw.filter((item) => item && typeof item === 'object') : [];
  } catch {
    return [];
  }
}

function writeStore(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage can be unavailable in private mode */
  }
  updateMyCount();
}

function saveOrganizer(entry) {
  const list = readStore(K_ORG);
  const cleanEntry = {
    id: String(entry.id),
    code: String(entry.code || ''),
    title: String(entry.title || 'Дело без названия'),
    adminKey: String(entry.adminKey || ''),
    date: entry.date || '',
    savedAt: new Date().toISOString(),
  };
  const index = list.findIndex((item) => item.id === cleanEntry.id);
  if (index >= 0) list[index] = { ...list[index], ...cleanEntry };
  else list.unshift(cleanEntry);
  writeStore(K_ORG, list);
}

function saveMembership(entry) {
  const list = readStore(K_MEM);
  const cleanEntry = {
    roomId: String(entry.roomId),
    title: String(entry.title || 'Тайный Санта'),
    code: String(entry.code || ''),
    token: String(entry.token || ''),
    name: String(entry.name || ''),
    date: entry.date || '',
    savedAt: new Date().toISOString(),
  };
  if (!cleanEntry.token) return;
  const index = list.findIndex((item) => item.token === cleanEntry.token);
  if (index >= 0) list[index] = { ...list[index], ...cleanEntry };
  else list.unshift(cleanEntry);
  writeStore(K_MEM, list);
}

function findOrganizer(id) {
  return readStore(K_ORG).find((item) => String(item.id) === String(id)) || null;
}

function updateMyCount() {
  if (!myCountEl) return;
  const ids = new Set();
  readStore(K_ORG).forEach((item) => ids.add(`o:${item.id}`));
  readStore(K_MEM).forEach((item) => ids.add(`m:${item.roomId}`));
  const count = ids.size;
  myCountEl.textContent = String(count);
  myCountEl.hidden = count === 0;
}

function setLoading(button, on) {
  if (!button) return;
  button.classList.toggle('is-loading', on);
  button.disabled = on;
  button.setAttribute('aria-busy', String(on));
}

function toast(message) {
  if (!toastEl) return;
  clearTimeout(toastTimer);
  toastEl.textContent = message;
  toastEl.classList.add('is-visible');
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 3200);
}

async function copyText(text) {
  const value = String(text ?? '');
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(value);
    } else {
      const area = document.createElement('textarea');
      area.value = value;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    toast('Скопировано. Тайна сохранена.');
  } catch {
    toast('Не удалось скопировать. Выделите текст вручную.');
  }
}

function registerCopyAndGetKey(text) {
  return copyKey(text);
}

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function api(path, options = {}) {
  try {
    return await localApi(path, options);
  } catch (error) {
    throw new ApiError(error.message || 'Локальный архив не принял запрос.', error.status || 0);
  }
}

function formError(form, message) {
  if (!form) return;
  let error = form.querySelector('.form-error');
  if (!error) {
    error = document.createElement('p');
    error.className = 'form-error';
    error.setAttribute('role', 'alert');
    form.appendChild(error);
  }
  error.textContent = message;
  error.classList.add('is-visible');
}

function clearFormError(form) {
  const error = form?.querySelector('.form-error');
  if (error) {
    error.textContent = '';
    error.classList.remove('is-visible');
  }
}

function defaultEventDate() {
  const today = new Date();
  let year = today.getFullYear();
  let date = new Date(year, 11, 25, 12);
  if (date < today) {
    year += 1;
    date = new Date(year, 11, 25, 12);
  }
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/* =========================================================
   ambient: header, menu, countdown, snow, reveals
   ========================================================= */

function initChrome() {
  if (header) {
    const onScroll = () => header.classList.toggle('is-scrolled', window.scrollY > 18);
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
  }

  if (menuToggle) {
    menuToggle.addEventListener('click', () => {
      const isOpen = menuToggle.getAttribute('aria-expanded') === 'true';
      if (isOpen) closeMobileMenu();
      else openMobileMenu();
    });
  }

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeMobileMenu();
  });

  const year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());

  updateMyCount();
  initSnow();
  initCursor();
  initCountdown();
}

function openMobileMenu() {
  if (!mobileMenu || !menuToggle) return;
  mobileMenu.classList.add('is-open');
  mobileMenu.setAttribute('aria-hidden', 'false');
  menuToggle.setAttribute('aria-expanded', 'true');
  document.body.classList.add('menu-open');
}

function closeMobileMenu() {
  if (!mobileMenu || !menuToggle) return;
  mobileMenu.classList.remove('is-open');
  mobileMenu.setAttribute('aria-hidden', 'true');
  menuToggle.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('menu-open');
}

function initCountdown() {
  const tick = () => {
    const el = document.querySelector('[data-countdown]');
    if (!el) return;
    const now = new Date();
    const target = new Date(now.getFullYear() + 1, 0, 1, 0, 0, 0);
    const diff = target.getTime() - now.getTime();
    if (diff <= 0) {
      el.textContent = 'С Новым годом!';
      return;
    }
    const totalSeconds = Math.floor(diff / 1000);
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const pad = (n) => String(n).padStart(2, '0');
    el.textContent = days > 0
      ? `${days} ${plural(days, ['день', 'дня', 'дней'])} · ${pad(hours)}:${pad(minutes)}:${pad(seconds)}`
      : `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
  };
  tick();
  setInterval(tick, 1000);
}

function initCursor() {
  const glow = document.getElementById('cursorGlow');
  if (!glow || !finePointer || reducedMotion) return;
  window.addEventListener('pointermove', (event) => {
    glow.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0) translate(-50%, -50%)`;
  }, { passive: true });
}

function initSnow() {
  const canvas = document.getElementById('snow');
  if (!canvas || reducedMotion) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  let width = 0;
  let height = 0;
  let dpr = 1;
  let flakes = [];
  let raf = 0;

  const makeFlakes = () => {
    const count = Math.min(120, Math.max(32, Math.floor(width / 14)));
    flakes = Array.from({ length: count }, () => {
      const gold = Math.random() < 0.18;
      const red = Math.random() < 0.05;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        r: 0.6 + Math.random() * 1.7,
        speed: 0.16 + Math.random() * 0.55,
        drift: (Math.random() - 0.5) * 0.24,
        phase: Math.random() * Math.PI * 2,
        wobble: 0.2 + Math.random() * 0.7,
        color: red ? 'rgba(180,67,80,' : gold ? 'rgba(215,181,120,' : 'rgba(244,239,229,',
        alpha: 0.16 + Math.random() * (gold ? 0.48 : 0.36),
      };
    });
  };

  const resize = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    width = window.innerWidth;
    height = window.innerHeight;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    makeFlakes();
  };

  const draw = (time) => {
    ctx.clearRect(0, 0, width, height);
    for (const flake of flakes) {
      flake.y += flake.speed;
      flake.x += flake.drift + Math.sin(time / 2600 + flake.phase) * flake.wobble * 0.07;
      if (flake.y > height + 10) {
        flake.y = -10;
        flake.x = Math.random() * width;
      }
      if (flake.x > width + 10) flake.x = -10;
      if (flake.x < -10) flake.x = width + 10;
      ctx.beginPath();
      ctx.fillStyle = `${flake.color}${flake.alpha})`;
      ctx.arc(flake.x, flake.y, flake.r, 0, Math.PI * 2);
      ctx.fill();
    }
    raf = requestAnimationFrame(draw);
  };

  resize();
  window.addEventListener('resize', resize, { passive: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancelAnimationFrame(raf);
    else raf = requestAnimationFrame(draw);
  });
  raf = requestAnimationFrame(draw);
}

function initReveals() {
  const elements = Array.from(document.querySelectorAll('[data-reveal]'));
  if (!elements.length) return;
  if (reducedMotion || !('IntersectionObserver' in window)) {
    elements.forEach((el) => el.classList.add('is-visible'));
    return;
  }
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.1, rootMargin: '0px 0px -6% 0px' }
  );
  elements.forEach((el) => observer.observe(el));
}

function initTilt() {
  if (!finePointer || reducedMotion) return;
  document.querySelectorAll('[data-tilt]').forEach((element) => {
    const stage = element.querySelector('.hero-art__stage');
    if (!stage) return;
    element.addEventListener('pointermove', (event) => {
      const rect = element.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      stage.style.setProperty('--rx', `${(-y * 5).toFixed(2)}deg`);
      stage.style.setProperty('--ry', `${(x * 6).toFixed(2)}deg`);
    });
    element.addEventListener('pointerleave', () => {
      stage.style.setProperty('--rx', '0deg');
      stage.style.setProperty('--ry', '0deg');
    });
  });
}

function confetti(count = 80) {
  if (!confettiLayer || reducedMotion) return;
  confettiLayer.innerHTML = '';
  const colors = ['#d7b578', '#f1d9a8', '#f4efe5', '#8d2334', '#b44350', '#8da892'];
  for (let i = 0; i < count; i += 1) {
    const piece = document.createElement('span');
    piece.className = `confetti${i % 7 === 0 ? ' is-star' : ''}`;
    piece.style.setProperty('--x', `${Math.random() * 100}%`);
    piece.style.setProperty('--w', `${4 + Math.random() * 7}px`);
    piece.style.setProperty('--h', `${7 + Math.random() * 9}px`);
    piece.style.setProperty('--c', colors[Math.floor(Math.random() * colors.length)]);
    piece.style.setProperty('--dur', `${2.3 + Math.random() * 2}s`);
    piece.style.setProperty('--delay', `${Math.random() * 0.5}s`);
    piece.style.setProperty('--drift', `${(Math.random() - 0.5) * 260}px`);
    piece.style.setProperty('--spin', `${Math.random() * 900 - 200}deg`);
    confettiLayer.appendChild(piece);
  }
  setTimeout(() => {
    confettiLayer.innerHTML = '';
  }, 4800);
}

/* =========================================================
   router
   ========================================================= */

function parseRoute() {
  const raw = (location.hash || '#/').replace(/^#/, '');
  const [pathPart, queryPart] = raw.split('?');
  return {
    parts: pathPart.split('/').filter(Boolean),
    query: new URLSearchParams(queryPart || ''),
  };
}

async function renderRoute() {
  const seq = ++renderSeq;
  closeMobileMenu();
  closeModal();
  const route = parseRoute();
  const [section] = route.parts;

  if (!section) {
    renderHome();
    return;
  }
  if (section === 'dashboard') {
    await renderDashboardRoute(route.parts[1], route.query.get('key'), seq);
    return;
  }
  if (section === 'join') {
    await renderJoinRoute(route.parts[1], seq);
    return;
  }
  if (section === 'gift') {
    await renderGiftRoute(route.parts[1], seq);
    return;
  }
  renderErrorPage(404, 'Страница не найдена', 'По этому адресу в архиве бюро пусто. Возможно, ссылка потеряла пару символов.', [
    { label: 'На главную', href: '#/', primary: true },
  ]);
}

function goHome() {
  if ((location.hash || '#/') === '#/' || location.hash === '') {
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
  } else {
    location.hash = '#/';
  }
}

function goToSection(id) {
  if (id === 'create' && !isAdminAuthenticated()) {
    openAdminLogin('create');
    return;
  }
  const route = parseRoute();
  if (route.parts.length) {
    pendingScroll = id;
    location.hash = '#/';
    return;
  }
  scrollToSection(id);
}

function scrollToSection(id) {
  const element = document.getElementById(id);
  if (!element) return;
  const top = element.getBoundingClientRect().top + window.scrollY - 82;
  window.scrollTo({ top, behavior: reducedMotion ? 'auto' : 'smooth' });
}

function renderLoading(text = 'Бюро поднимает архивы…') {
  app.innerHTML = `
    <div class="page-loading" role="status" aria-live="polite">
      <div class="spinner"></div>
      <p>${esc(text)}</p>
    </div>`;
}

function renderErrorPage(code, title, text, actions = []) {
  document.title = `${title} — Бюро тайных дел`;
  const actionsHtml = actions
    .map((action) => `<a class="btn ${action.primary ? 'btn--gold' : 'btn--ghost'}" href="${esc(action.href || '#/')}">${esc(action.label)}</a>`)
    .join('');
  app.innerHTML = `
    <section class="error-page">
      <div class="eyebrow">Бюро тайных дел · отчёт</div>
      <div class="error-page__code">${esc(code)}</div>
      <h1>${esc(title)}</h1>
      <p>${esc(text)}</p>
      <div class="error-page__actions">${actionsHtml}</div>
    </section>`;
  window.scrollTo({ top: 0, behavior: 'auto' });
}

/* =========================================================
   home
   ========================================================= */

function tickerGroup() {
  const items = [
    'Тайный Санта 2027',
    'Бюро судебной экспертизы и оценки',
    'Новогодний спецпроект',
    'Совершенно секретно',
    'Подарки без разоблачений',
  ];
  return `<div class="ticker__group">${items.map((item) => `<span>${item}</span><i>✦</i>`).join('')}</div>`;
}

function renderHome() {
  document.title = 'Тайный Санта — Бюро судебной экспертизы и оценки';
  app.innerHTML = `
    <section class="hero">
      <div class="container hero__grid">
        <div class="hero__copy">
          <div class="eyebrow"><span class="eyebrow__dot"></span> Новогодний спецпроект · 2027</div>

          <h1 class="hero__title">
            <span class="hero__title-script">Тайный</span>
            <span class="hero__title-main">Санта</span>
          </h1>

          <p class="hero__lede">
            Бюро расследует главное новогоднее чудо: <em>кто кому дарит подарок.</em>
            Соберите соучастников, проведите жеребьёвку и сохраните интригу до самого праздника.
          </p>

          <div class="hero__actions">
            <button class="btn btn--gold" type="button" data-scroll="create">
              <span>Завести дело</span>${icons.arrow}
            </button>
            <button class="btn btn--ghost" type="button" data-demo>
              <span class="btn__play">${icons.play}</span>
              <span>Демо за 20 секунд</span>
            </button>
          </div>

          <div class="hero__meta">
            <div class="hero__fact"><strong>3–50</strong><span>соучастников</span></div>
            <div class="hero__fact"><strong>1</strong><span>минута на дело</span></div>
            <div class="hero__fact"><strong>0</strong><span>разоблачённых Сант</span></div>
            <div class="countdown">
              <span class="countdown__label">До Нового года</span>
              <span class="countdown__time" data-countdown>считаем…</span>
            </div>
          </div>
        </div>

        <div class="hero-art" data-tilt>
          <div class="hero-art__stage">
            <span class="hero-art__year" aria-hidden="true">2027</span>

            <div class="arch">
              <div class="arch__inner">
                <div class="moon" aria-hidden="true"></div>

                <div class="knight-wrap">
                  <div class="knight-halo" aria-hidden="true"></div>
                  <img class="knight" src="assets/emblem-cream.png" alt="Конь — символ бюро в новогодней шапке" width="269" height="368">
                  <svg class="santa-hat" viewBox="0 0 180 150" fill="none" aria-hidden="true">
                    <path d="M18 105C18 66 44 31 81 20c28-8 50 4 55 24 4 17 19 26 32 20 8-4 9-13 1-19 13 3 15 21 1 30-18 12-43 5-49-16-5-19-25-27-44-19-24 9-34 37-25 65Z" fill="#8D2334"/>
                    <path d="M18 105C18 66 44 31 81 20c28-8 50 4 55 24 4 17 19 26 32 20" stroke="#D7B578" stroke-opacity=".32" stroke-width="1.2" stroke-linecap="round"/>
                    <path d="M10 98c28 17 91 19 150-2l7 24c-60 22-126 18-165-2Z" fill="#F4EFE5" fill-opacity=".94"/>
                    <path d="M10 98c28 17 91 19 150-2" stroke="#C9B99D" stroke-width="1" stroke-opacity=".5"/>
                    <circle cx="172" cy="61" r="14" fill="#F4EFE5" fill-opacity=".96"/>
                    <circle cx="167" cy="56" r="5" fill="#E3D8C6" fill-opacity=".45"/>
                  </svg>
                </div>

                <div class="gift-stack" aria-hidden="true">
                  <span class="gift gift--c"></span>
                  <span class="gift"></span>
                  <span class="gift gift--b"></span>
                </div>

                <div class="seal seal--art" aria-hidden="true">S<small>2027</small></div>
              </div>
            </div>

            <div class="evidence evidence--a" aria-hidden="true">
              <span class="evidence__pin"></span>
              <b>Улика № 1</b>
              <span>Мандарины</span>
            </div>
            <div class="evidence evidence--b" aria-hidden="true">
              <span class="evidence__pin"></span>
              <b>Улика № 2</b>
              <span>Тёплый плед</span>
            </div>
            <div class="evidence evidence--c" aria-hidden="true">
              <span class="evidence__pin"></span>
              <b>Улика № 3</b>
              <span>Записка</span>
            </div>

            <p class="art-caption"><span class="line"></span>«Санта не значится в штате.<br>Но следы ведут в бюро.»</p>
          </div>
        </div>
      </div>

      <div class="hero__scroll" aria-hidden="true">Листайте вниз <span></span></div>
    </section>

    <div class="ticker" aria-hidden="true">
      <div class="ticker__track">
        ${tickerGroup()}
        ${tickerGroup()}
      </div>
    </div>

    <section class="section how" id="how">
      <div class="container">
        <div class="section-head">
          <div class="section-head__left">
            <div class="eyebrow"><span class="eyebrow__dot"></span> 01 / Механика</div>
            <h2>Три улики —<br><em>и чудо раскрыто</em></h2>
          </div>
          <p class="section-head__aside">
            Никаких чатов «кто кому». Только ссылки, конверты и здоровая доля азарта.
            Бюро всё предусмотрело.
          </p>
        </div>

        <div class="steps">
          <article class="step-card" data-reveal style="--i: 0">
            <div class="step-card__top">
              <span class="step-card__num">01</span>
              <span class="step-card__icon">${icons.folder}</span>
            </div>
            <h3>Заведите дело</h3>
            <p>Название, бюджет, дата и послание соучастникам. Одна минута — и дело открыто.</p>
            <span class="step-card__tag">Организатор</span>
          </article>

          <article class="step-card" data-reveal style="--i: 1">
            <div class="step-card__top">
              <span class="step-card__num">02</span>
              <span class="step-card__icon">${icons.users}</span>
            </div>
            <h3>Соберите соучастников</h3>
            <p>Добавьте имена и пожелания вручную. В статической версии данные остаются в браузере организатора.</p>
            <span class="step-card__tag">Коллеги и близкие</span>
          </article>

          <article class="step-card" data-reveal style="--i: 2">
            <div class="step-card__top">
              <span class="step-card__num">03</span>
              <span class="step-card__icon">${icons.gift}</span>
            </div>
            <h3>Вскройте конверт</h3>
            <p>Бюро проводит жеребьёвку. Каждый видит только своё имя — и хранит тайну до вручения.</p>
            <span class="step-card__tag">Совершенно секретно</span>
          </article>
        </div>

        <div class="how-note">
          ${icons.lock}
          <p>Бюро не раскрывает пары участников. Личная ссылка — единственный ключ к конверту. Организатор видит только технические ссылки, а не вашу интригу.</p>
          <span class="stamp-mini">Проверено</span>
        </div>
      </div>
    </section>

    <section class="section story" id="story">
      <div class="container story__grid">
        <div class="story__copy" data-reveal>
          <div class="eyebrow"><span class="eyebrow__dot"></span> 02 / Экспертиза</div>
          <blockquote>«Чудеса не подлежат экспертизе. <em>Но мы всё равно их расследуем.</em>»</blockquote>
          <p>Бюро судебной экспертизы и оценки привыкло иметь дело с фактами. Но раз в году даже у экспертов появляется дело, которое невозможно закрыть без мандаринов, мишуры и одного очень секретного подарка.</p>
          <p>Мы сделали этот сервис, чтобы вам не пришлось вручную тянуть имена из шапки, вести таблицы и случайно раскрыть всю интригу в общем чате.</p>
          <div class="story__stats">
            <div class="story__stat"><strong>3–50</strong><span>человек в деле</span></div>
            <div class="story__stat"><strong>1</strong><span>конверт каждому</span></div>
            <div class="story__stat"><strong>100%</strong><span>анонимно</span></div>
          </div>
        </div>

        <div class="story__card" data-reveal style="--i: 1">
          <span class="case-stamp">Спецпроект<b>2027</b></span>
          <div class="story__logo">
            <img src="assets/logo-lockup-white.png" alt="Бюро судебной экспертизы и оценки" width="970" height="580">
          </div>
          <div class="story__card-foot">
            <span>Бюро судебной экспертизы<br>и оценки</span>
            <span>Дело о тайном подарке<br>№ 2027 / С</span>
          </div>
        </div>
      </div>
    </section>

    <section class="section create" id="create">
      <div class="container create__grid">
        <div class="create__intro" data-reveal>
          <div class="eyebrow"><span class="eyebrow__dot"></span> 03 / Регистрация дела</div>
          <h2>Завести<br><em>новогоднее дело</em></h2>
          <p>Заполните форму — бюро заведёт дело и сохранит его в этом браузере. Участников добавите сразу после создания, а жеребьёвка соберёт конверты.</p>
          <ul class="create__list">
            <li>Участники добавляются вручную — без аккаунтов и внешних сервисов.</li>
            <li>Каждый получает личный конверт с именем получателя.</li>
            <li>Пары не публикуются: даже организатор видит их только по желанию.</li>
          </ul>
          <p class="create__note">
            <svg width="30" height="24" viewBox="0 0 30 24" fill="none" aria-hidden="true"><path d="M2 18c6-2 13-8 17-14M19 4l1 8M19 4l-8 1" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/></svg>
            Секретность — наше всё.
          </p>
        </div>

        <div class="paper" data-reveal style="--i: 1">
          <div class="paper__holes" aria-hidden="true"><i></i><i></i><i></i></div>
          <div class="paper__top">
            <span>Форма № 2027-С</span>
            <span class="paper__stamp">К созданию</span>
          </div>
          <h3>Дело о тайном подарке</h3>

          <div class="admin-form-lock" id="adminFormLock" hidden>
            <span class="admin-form-lock__eyebrow">Служебный доступ</span>
            <p>Создавать новые дела может только администратор. Это защищает праздник от спама и случайных ошибок.</p>
            <button class="btn btn--dark btn--small" type="button" data-admin-login>Войти в админ-панель</button>
          </div>

          <form class="paper__form" id="createForm" novalidate autocomplete="off">
            <div class="field">
              <label for="caseTitle">Название дела <em>обязательно</em></label>
              <input id="caseTitle" name="title" type="text" maxlength="80" placeholder="Новогодний переполох в бюро" required>
            </div>

            <div class="field-row">
              <div class="field">
                <label for="caseBudget">Бюджет <em>необязательно</em></label>
                <input id="caseBudget" name="budget" type="text" maxlength="40" placeholder="до 3 000 ₽">
              </div>
              <div class="field">
                <label for="eventDate">Дата вручения</label>
                <input id="eventDate" name="date" type="date">
              </div>
            </div>

            <div class="field">
              <label for="organizerName">Организатор <em>обязательно</em></label>
              <input id="organizerName" name="organizerName" type="text" maxlength="60" placeholder="Ваше имя" required>
            </div>

            <div class="field">
              <label for="casePlace">Место и время <em>необязательно</em></label>
              <input id="casePlace" name="place" type="text" maxlength="90" placeholder="Офис, 18:00">
            </div>

            <div class="field">
              <label for="caseMessage">Послание соучастникам <em>необязательно</em></label>
              <textarea id="caseMessage" name="message" maxlength="600" rows="2" placeholder="Например: подарок должен быть полезным, смешным или очень странным."></textarea>
            </div>

            <label class="check" for="joinAsOrganizer">
              <input id="joinAsOrganizer" name="joinAsOrganizer" type="checkbox" checked>
              <span class="check__box" aria-hidden="true"></span>
              <span><strong>Я тоже участвую.</strong> Получу конверт наравне со всеми.</span>
            </label>

            <div class="field field--hidden" id="organizerWishField">
              <label for="organizerWishlist">Ваши пожелания <em>необязательно</em></label>
              <textarea id="organizerWishlist" name="organizerWishlist" maxlength="1200" rows="2" placeholder="Что вы любите? Чего точно не стоит дарить?"></textarea>
            </div>

            <p class="form-error" role="alert"></p>

            <button class="paper__submit" type="submit">
              <span>Создать дело</span>
              <svg width="18" height="16" viewBox="0 0 18 16" fill="none" aria-hidden="true"><path d="M2 8h13M10 3l5 5-5 5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>
            </button>

            <p class="paper__foot">${icons.lock} Дело сохранится в этом браузере. Ссылки на конверты появятся после жеребьёвки.</p>
          </form>
        </div>
      </div>
    </section>

    <section class="section faq" id="faq">
      <div class="container faq__grid">
        <div class="faq__intro">
          <div class="eyebrow"><span class="eyebrow__dot"></span> 04 / Вопросы</div>
          <h2>Что ещё<br><em>следует знать</em></h2>
          <p>Коротко о том, как бюро хранит тайны и что делать, если конверт потерялся.</p>
        </div>
        <div class="faq__list">
          <details class="faq__item" open>
            <summary><span class="faq__num">01</span> Участники увидят, кто кому дарит?<span class="faq__plus"></span></summary>
            <div class="faq__answer">Нет. После жеребьёвки каждый получает личную ссылку и видит только имя своего получателя. Пары не публикуются в общем доступе и не отправляются в чат.</div>
          </details>
          <details class="faq__item">
            <summary><span class="faq__num">02</span> Можно ли провести жеребьёвку заново?<span class="faq__plus"></span></summary>
            <div class="faq__answer">Да. Пока подарки не вручены, организатор может перетасовать конверты или вернуть дело в режим набора. Старые назначения будут аннулированы.</div>
          </details>
          <details class="faq__item">
            <summary><span class="faq__num">03</span> Что делать, если участник потерял ссылку?<span class="faq__plus"></span></summary>
            <div class="faq__answer">Организатор открывает «Мои дела» и копирует нужную ссылку из списка. Ссылка на конверт содержит назначение внутри себя — сервер для неё не нужен.</div>
          </details>
          <details class="faq__item">
            <summary><span class="faq__num">04</span> Нужна ли регистрация?<span class="faq__plus"></span></summary>
            <div class="faq__answer">Нет. Организатор вводит имена и пожелания в своём браузере. Участнику достаточно открыть личную ссылку на конверт. Внешние сервисы и аккаунты не нужны.</div>
          </details>
        </div>
      </div>
    </section>

    <section class="final">
      <div class="container">
        <div class="final__panel" data-reveal>
          <div class="eyebrow"><span class="eyebrow__dot"></span> Дело почти закрыто</div>
          <h2>Осталось только<br><em>завести дело</em></h2>
          <p>Один клик — и у вашей команды появится новогодняя интрига. Без таблиц, чатов и разоблачений.</p>
          <button class="btn btn--gold" type="button" data-scroll="create"><span>Создать дело</span>${icons.arrow}</button>
        </div>
      </div>
    </section>
  `;

  window.scrollTo({ top: 0, behavior: 'auto' });
  initHome();
}

function initHome() {
  const dateInput = document.getElementById('eventDate');
  if (dateInput && !dateInput.value) dateInput.value = defaultEventDate();

  const joinCheckbox = document.getElementById('joinAsOrganizer');
  const wishField = document.getElementById('organizerWishField');
  if (joinCheckbox && wishField) {
    const sync = () => wishField.classList.toggle('field--hidden', !joinCheckbox.checked);
    joinCheckbox.addEventListener('change', sync);
    sync();
  }

  applyAdminGateUI();
  initReveals();
  initTilt();

  if (pendingScroll) {
    const target = pendingScroll;
    pendingScroll = null;
    requestAnimationFrame(() => setTimeout(() => scrollToSection(target), 60));
    return;
  }

  try {
    if (sessionStorage.getItem('santaBureau.openCreate') === '1') {
      sessionStorage.removeItem('santaBureau.openCreate');
      setTimeout(() => scrollToSection('create'), 220);
    }
  } catch {
    /* storage can be unavailable */
  }
}

/* =========================================================
   modals
   ========================================================= */

function closeModal() {
  const dialog = modalRoot?.querySelector('dialog');
  if (dialog) {
    if (dialog.open) dialog.close();
    dialog.remove();
  }
  document.body.classList.remove('modal-open');
}

function openModal(innerHtml, options = {}) {
  if (!modalRoot) return null;
  closeModal();
  const { className = '', dismissible = true } = options;
  const dialog = document.createElement('dialog');
  dialog.className = `modal ${className}`.trim();
  dialog.innerHTML = `
    <div class="modal__panel">
      ${dismissible ? `<button class="modal__close" type="button" data-close-modal aria-label="Закрыть">${icons.close}</button>` : ''}
      ${innerHtml}
    </div>`;
  modalRoot.appendChild(dialog);
  document.body.classList.add('modal-open');
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog && dismissible) closeModal();
  });
  dialog.addEventListener('cancel', (event) => {
    if (!dismissible) event.preventDefault();
  });
  dialog.addEventListener('close', () => {
    dialog.remove();
    if (!modalRoot.querySelector('dialog[open]')) document.body.classList.remove('modal-open');
  });
  dialog.showModal();
  const focusable = dialog.querySelector('input, textarea, button:not(.modal__close)');
  if (focusable) requestAnimationFrame(() => focusable.focus());
  return dialog;
}

function openMyCases(activeTab = 'org') {
  const orgs = readStore(K_ORG);
  const members = readStore(K_MEM);
  if (!orgs.length && !members.length) {
    openModal(`
      <span class="modal__eyebrow">Архив бюро</span>
      <h2 class="modal__title">Пока <em>пусто</em></h2>
      <p class="modal__text">Здесь появятся дела, которые вы создали или в которых участвуете. Начните с одного новогоднего расследования.</p>
      <div class="modal__actions">
        <button class="btn btn--gold" type="button" data-close-modal data-my-create>Создать дело ${icons.arrow}</button>
      </div>
    `);
    return;
  }

  const showTabs = orgs.length && members.length;
  const tab = activeTab === 'mem' && members.length ? 'mem' : 'org';
  const list = tab === 'mem' ? members : orgs;
  const rows = list.length
    ? list
        .map((item) => {
          const isMember = tab === 'mem';
          const href = isMember ? giftLink(item.token) : dashboardLink(item.id, item.adminKey);
          const title = item.title || 'Дело без названия';
          const meta = [
            item.code ? `Дело № ${item.code}` : '',
            item.date ? formatDate(item.date, { short: true }) : '',
            isMember ? 'участник' : 'организатор',
          ].filter(Boolean).join(' · ');
          return `
            <a class="case-list__item" href="${esc(href)}" data-close-modal>
              <span class="case-list__mark">${isMember ? 'S' : '№'}</span>
              <span class="case-list__body">
                <strong>${esc(title)}</strong>
                <span>${esc(meta)}</span>
              </span>
              <span class="case-list__go">${icons.arrowUp}</span>
            </a>`;
        })
        .join('')
    : `<p class="modal__empty">${tab === 'mem' ? 'Вы пока не участвуете ни в одном деле.' : 'Вы пока не создали ни одного дела.'}</p>`;

  const tabs = showTabs
    ? `<div class="case-list__tabs">
        <button class="case-list__tab ${tab === 'org' ? 'is-active' : ''}" type="button" data-my-tab="org">Организую <span>${orgs.length}</span></button>
        <button class="case-list__tab ${tab === 'mem' ? 'is-active' : ''}" type="button" data-my-tab="mem">Участвую <span>${members.length}</span></button>
      </div>`
    : '';

  openModal(`
    <span class="modal__eyebrow">Архив бюро</span>
    <h2 class="modal__title">Мои <em>дела</em></h2>
    ${tabs}
    <div class="modal__tabs-body">
      <div class="case-list">${rows}</div>
    </div>
    <div class="modal__note">Все дела и ссылки хранятся только в этом браузере. Скачайте JSON дела, если хотите сохранить резервную копию.</div>
    <div class="modal__actions">
      <button class="btn btn--gold" type="button" data-close-modal data-my-create>Новое дело ${icons.arrow}</button>
      <button class="btn btn--ghost" type="button" data-close-modal>Закрыть</button>
    </div>
  `);
}

function applyAdminGateUI() {
  const locked = !isAdminAuthenticated();
  const lock = document.getElementById('adminFormLock');
  const form = document.getElementById('createForm');
  if (lock) lock.hidden = !locked;
  if (form) {
    form.classList.toggle('is-admin-locked', locked);
    form.querySelectorAll('input, textarea, button').forEach((element) => {
      element.disabled = locked;
    });
  }
}

function openAdminLogin(after = 'create') {
  state.adminAfterLogin = after;
  openModal(`
    <span class="modal__eyebrow">Служебный доступ</span>
    <h2 class="modal__title">Вход в <em>админ-панель</em></h2>
    <p class="modal__text">Создание дел доступно только администратору. Введите служебные данные, чтобы продолжить.</p>
    <form class="modal__form" id="adminLoginForm" novalidate autocomplete="off">
      <div class="field field--dark">
        <label for="appAdminLogin">Логин</label>
        <input id="appAdminLogin" name="login" type="text" autocomplete="username" placeholder="admin" required>
      </div>
      <div class="field field--dark">
        <label for="appAdminPassword">Пароль</label>
        <input id="appAdminPassword" name="password" type="password" autocomplete="current-password" placeholder="••••••••••••" required>
      </div>
      <p class="form-error" role="alert"></p>
      <div class="modal__actions">
        <button class="btn btn--gold" type="submit">Войти ${icons.arrow}</button>
        <button class="btn btn--ghost" type="button" data-close-modal>Отмена</button>
      </div>
    </form>
    <p class="modal__note">Доступ действует 12 часов в этой вкладке. Пароль не хранится в открытом виде.</p>
  `, { className: 'modal--admin' });
}

function openWishModal(participant) {
  if (!participant) return;
  const wishlist = participant.wishlist || 'Пожелания не указаны. Организатор может уточнить их лично, но лучше — сохранить интригу.';
  openModal(`
    <span class="modal__eyebrow">Пожелания соучастника</span>
    <h2 class="modal__title">${esc(participant.name)}</h2>
    <p class="modal__text">${esc(wishlist)}</p>
    <div class="modal__actions">
      <button class="btn btn--ghost" type="button" data-copy-key="${registerCopyAndGetKey(wishlist)}">${icons.copy} Скопировать</button>
      <button class="btn btn--gold" type="button" data-close-modal>Закрыть</button>
    </div>
  `);
}

function openAddParticipantModal() {
  if (!state.currentAdmin || !state.currentRoom || state.currentRoom.state !== 'open') return;
  openModal(`
    <span class="modal__eyebrow">Новый соучастник</span>
    <h2 class="modal__title">Добавить <em>в дело</em></h2>
    <p class="modal__text">После жеребьёвки у участника появится личная ссылка на конверт. До этого имя и пожелания хранятся только в вашем браузере.</p>
    <form class="modal__form" id="addForm" novalidate>
      <div class="field field--dark">
        <label for="addName">Имя <em>обязательно</em></label>
        <input id="addName" name="name" type="text" maxlength="50" placeholder="Имя и фамилия" required>
      </div>
      <div class="field field--dark">
        <label for="addWishlist">Пожелания <em>необязательно</em></label>
        <textarea id="addWishlist" name="wishlist" maxlength="1200" rows="3" placeholder="Что человек любит? Что дарить не стоит?"></textarea>
      </div>
      <p class="form-error" role="alert"></p>
      <div class="modal__actions">
        <button class="btn btn--gold" type="submit">Добавить ${icons.arrow}</button>
        <button class="btn btn--ghost" type="button" data-close-modal>Отмена</button>
      </div>
    </form>
  `);
}

function confirmDraw(redraw) {
  const room = state.currentRoom;
  const participants = state.currentDashboard?.participants || [];
  if (!room || participants.length < 3) {
    toast('Для жеребьёвки нужно как минимум три участника.');
    return;
  }
  openModal(`
    <span class="modal__eyebrow">${redraw ? 'Повторная экспертиза' : 'Жеребьёвка'}</span>
    <h2 class="modal__title">${redraw ? 'Перетасовать <em>конверты?</em>' : 'Запустить <em>жеребьёвку?</em>'}</h2>
    <p class="modal__text">В деле ${participants.length} ${plural(participants.length, ['соучастник', 'соучастника', 'соучастников'])}. Бюро перемешает конверты и назначит каждому получателя. Никто не увидит чужую пару.</p>
    ${redraw ? '<p class="modal__note">Старые назначения и ссылки будут аннулированы. После перетасовки появятся новые ссылки.</p>' : '<p class="modal__note">После жеребьёвки добавлять новых участников нельзя. Передумать и начать заново можно в любой момент.</p>'}
    <div class="modal__actions">
      <button class="btn btn--gold" type="button" data-do-draw>${redraw ? 'Перетасовать' : 'Провести жеребьёвку'} ${icons.spark}</button>
      <button class="btn btn--ghost" type="button" data-close-modal>Пока нет</button>
    </div>
  `);
}

function confirmRemove(participant) {
  if (!participant) return;
  openModal(`
    <span class="modal__eyebrow">Изменение состава</span>
    <h2 class="modal__title">Убрать <em>${esc(participant.name)}?</em></h2>
    <p class="modal__text">Участник исчезнет из дела, а его личная ссылка перестанет работать. Если человек просто потерял ссылку, лучше скопировать её заново.</p>
    <div class="modal__actions">
      <button class="btn btn--red" type="button" data-do-remove>Убрать из дела</button>
      <button class="btn btn--ghost" type="button" data-close-modal>Оставить</button>
    </div>
  `);
}

function confirmReopen() {
  openModal(`
    <span class="modal__eyebrow">Новый круг</span>
    <h2 class="modal__title">Вернуться <em>к набору?</em></h2>
    <p class="modal__text">Все назначения будут аннулированы, а дело снова откроется для новых участников. Старые ссылки на конверты перестанут работать — новые появятся после следующей жеребьёвки.</p>
    <div class="modal__actions">
      <button class="btn btn--red" type="button" data-do-reopen>Аннулировать жеребьёвку</button>
      <button class="btn btn--ghost" type="button" data-close-modal>Оставить как есть</button>
    </div>
  `);
}

function openDrawSuccess(data) {
  const links = allGiftLinks(data.participants);
  openModal(`
    <div class="seal modal__seal" aria-hidden="true">S<small>2027</small></div>
    <span class="modal__eyebrow">Дело закрыто</span>
    <h2 class="modal__title">Конверты <em>запечатаны</em></h2>
    <p class="modal__text">Жеребьёвка проведена. Теперь осталось раздать участникам их личные ссылки и не проговориться раньше времени.</p>
    <div class="modal__actions">
      <button class="btn btn--gold" type="button" data-copy-key="${registerCopyAndGetKey(links)}">${icons.copy} Скопировать все ссылки</button>
      <button class="btn btn--ghost" type="button" data-close-modal>К делу</button>
    </div>
    <p class="fine" style="margin-top: 16px">Ссылки также доступны в карточке каждого участника.</p>
  `, { className: 'modal--success' });
}

/* =========================================================
   dashboard
   ========================================================= */

async function renderDashboardRoute(id, key, seq) {
  if (!id) {
    renderErrorPage(404, 'Дело не найдено', 'В адресе нет номера дела. Проверьте ссылку из архива.', [
      { label: 'На главную', href: '#/', primary: true },
    ]);
    return;
  }

  const stored = findOrganizer(id);
  const candidates = [];
  if (key) candidates.push(key);
  if (stored?.adminKey && stored.adminKey !== key) candidates.push(stored.adminKey);
  if (!candidates.length) candidates.push('');

  renderLoading('Бюро открывает дело…');
  let data = null;
  let usedKey = key || stored?.adminKey || '';
  let lastError = null;

  for (const candidate of candidates) {
    try {
      data = await api(`/api/rooms/${encodeURIComponent(id)}?key=${encodeURIComponent(candidate)}`);
      usedKey = candidate;
      break;
    } catch (error) {
      lastError = error;
      if (error.status === 404) {
        if (seq !== renderSeq) return;
        renderErrorPage(404, 'Дело не найдено в этом браузере', 'Локальный архив хранится только здесь. Если дело создавали на другом устройстве, откройте его там или используйте ссылки на конверты.', [
          { label: 'Мои дела', href: '#/', primary: true },
        ]);
        return;
      }
      if (error.status !== 401 && error.status !== 403) {
        if (seq !== renderSeq) return;
        renderErrorPage(500, 'Не удалось открыть дело', error.message || 'Попробуйте ещё раз.', [
          { label: 'На главную', href: '#/', primary: true },
        ]);
        return;
      }
    }
  }

  if (seq !== renderSeq) return;
  if (!data) {
    renderErrorPage(404, 'Дело не найдено в этом браузере', lastError?.message || 'Локальный архив пуст или ссылка устарела.', [
      { label: 'Мои дела', href: '#/', primary: true },
    ]);
    return;
  }

  state.currentAdmin = { roomId: id, key: usedKey };
  state.currentDashboard = data;
  state.currentRoom = data.room;
  saveOrganizer({
    id: data.room.id,
    code: data.room.code,
    title: data.room.title,
    adminKey: usedKey,
    date: data.room.date,
  });

  if (usedKey && key !== usedKey) {
    try {
      history.replaceState(null, '', `#/dashboard/${encodeURIComponent(id)}?key=${encodeURIComponent(usedKey)}`);
    } catch {
      /* ignore */
    }
  }

  renderDashboardView(data, usedKey);
}

function renderAdminGate(id, message = '') {
  state.currentAdmin = null;
  state.currentRoom = null;
  state.currentDashboard = null;
  document.title = 'Ключ организатора — Бюро тайных дел';
  app.innerHTML = `
    <section class="page">
      <div class="container">
        <div class="admin-gate">
          <div class="eyebrow"><span class="eyebrow__dot"></span> Закрытый архив</div>
          <h1>Нужен <em>ключ</em></h1>
          <p>${message ? esc(message) : 'Дело существует, но для управления нужен ключ организатора. Он был сохранён в браузере при создании дела.'}</p>
          <form id="adminKeyForm" data-room-id="${esc(id)}" novalidate>
            <div class="field field--dark">
              <label for="adminKey">Ключ организатора</label>
              <input id="adminKey" name="key" type="text" autocomplete="off" spellcheck="false" placeholder="Вставьте ключ из архива" required>
            </div>
            <p class="form-error" role="alert"></p>
            <button class="btn btn--gold" type="submit">Открыть дело ${icons.arrow}</button>
          </form>
          <p class="fine" style="margin-top: 18px">Ключ не восстанавливается через почту — он хранится только у организатора.</p>
          <p class="fine" style="margin-top: 10px"><a href="#/" style="color: var(--gold)">Вернуться на главную</a></p>
        </div>
      </div>
    </section>`;
  window.scrollTo({ top: 0, behavior: 'auto' });
  const input = document.getElementById('adminKey');
  if (input) setTimeout(() => input.focus(), 120);
}

function renderDashboardView(data, key) {
  const room = data.room;
  const participants = data.participants || [];
  state.currentAdmin = { roomId: room.id, key };
  state.currentRoom = room;
  state.currentDashboard = data;

  document.title = `${room.title} — дело № ${room.code}`;
  const isDrawn = room.state === 'drawn';
  const allLinksKey = isDrawn ? copyKey(allGiftLinks(participants)) : '';
  const progress = isDrawn ? 100 : Math.min(100, Math.round((participants.length / 3) * 100));
  const special = room.specialGroup || {};
  const specialBlocked = Boolean(special.active && participants.length === 4);
  let specialNote = '';
  if (special.enabled) {
    if (special.duplicates?.length) {
      specialNote = `<p class="draw-card__hint draw-card__hint--special"><strong>Спецправило не сработает.</strong> В деле несколько участников с именем ${esc(special.duplicates.join(', '))}. Оставьте по одному человеку.</p>`;
    } else if (special.active) {
      specialNote = `<p class="draw-card__hint draw-card__hint--special"><strong>Спецправило активно.</strong> Яна Шмалий, Яна Есоян и Катя/Екатерина Кияшкина дарят только внутри своей тройки. Остальные пары случайны.</p>`;
    } else if (special.present?.length) {
      specialNote = `<p class="draw-card__hint draw-card__hint--special"><strong>Спецгруппа не собрана полностью.</strong> Не хватает: ${esc(special.missing.join(', '))}. Жеребьёвка пройдёт по общим правилам.</p>`;
    }
  }

  const peopleHtml = participants.length
    ? participants
        .map((participant, index) => {
          const recipient = participant.recipient;
          const wishlist = participant.wishlist || 'Пожелания не указаны';
          return `
            <li class="person">
              <span class="person__num">${String(index + 1).padStart(2, '0')}</span>
              <div class="person__main">
                <span class="person__name">${esc(participant.name)}${participant.isOrganizer ? '<small>организатор</small>' : ''}</span>
                <span class="person__wish" title="${esc(wishlist)}">${esc(participant.wishlist || 'Пожелания не указаны')}</span>
              </div>
              <div class="person__recipient ${isDrawn ? '' : 'person__recipient--waiting'}">
                ${isDrawn
                  ? `<span>Получатель</span><b class="pair-name">${esc(recipient?.name || '—')}</b><b class="pair-mask" aria-hidden="true">•••••</b>`
                  : `<span>Конверт</span><em>ждёт жеребьёвки</em>`}
              </div>
              <div class="person__actions">
                ${participant.wishlist ? `<button class="icon-btn" type="button" data-view-wish="${participant.id}" aria-label="Показать пожелания ${esc(participant.name)}" title="Пожелания">${icons.eye}</button>` : ''}
                ${isDrawn && participant.token ? `<button class="icon-btn" type="button" data-copy-key="${copyKey(giftLink(participant.token))}" aria-label="Скопировать ссылку ${esc(participant.name)}" title="Скопировать личную ссылку">${icons.copy}</button>` : ''}
                ${room.state === 'open'
                  ? `<button class="icon-btn icon-btn--danger" type="button" data-remove-participant="${participant.id}" aria-label="Убрать ${esc(participant.name)}" title="Убрать из дела">${icons.trash}</button>`
                  : ''}
              </div>
            </li>`;
        })
        .join('')
    : `<li class="people-empty">
        <div class="people-empty__mark">${icons.users}</div>
        <p>В деле пока никого. Добавьте первого соучастника<br>с именем и пожеланиями.</p>
        <button class="copy-btn" type="button" data-add-participant>${icons.plus} Добавить участника</button>
      </li>`;

  const drawSteps = `
    <div class="case-steps" aria-label="Этапы дела">
      <span class="case-step is-done">Дело открыто</span>
      <span class="case-step ${participants.length ? 'is-done' : ''}">Участники</span>
      <span class="case-step ${isDrawn ? 'is-done' : ''}">Жеребьёвка</span>
    </div>`;

  const drawCard = isDrawn
    ? `
      <div class="panel draw-card">
        <div class="draw-card__head">
          <div>
            <h2>Конверты <em>запечатаны</em></h2>
            <p class="draw-card__text">Жеребьёвка проведена${room.drawnAt ? ` ${formatDateTime(room.drawnAt)}` : ''}. Раздайте участникам их личные ссылки.</p>
          </div>
          <div class="seal" aria-hidden="true">S<small>2027</small></div>
        </div>
        ${drawSteps}
        ${specialNote}
        <button class="btn btn--gold" type="button" data-copy-key="${allLinksKey}">${icons.copy} Скопировать все ссылки</button>
        <div class="draw-card__redraw">
          <button type="button" data-toggle-pairs aria-pressed="false">Показать пары</button>
          <button type="button" data-draw>Перетасовать</button>
          <button type="button" data-reopen>Сбросить</button>
        </div>
        <p class="draw-card__hint">Пары скрыты по умолчанию. Даже организатору не обязательно знать, кто кому дарит.</p>
      </div>`
    : `
      <div class="panel draw-card">
        <div class="draw-card__head">
          <div>
            <h2>Жеребьёвка</h2>
            <p class="draw-card__text">Бюро перемешает конверты и назначит каждому получателя. Это займёт один клик.</p>
          </div>
          <div class="progress-ring" style="--p: ${progress}" aria-label="Участников: ${participants.length}, минимум 3">
            <span class="progress-ring__value">${participants.length}</span>
            <span class="progress-ring__label">в деле</span>
          </div>
        </div>
        ${drawSteps}
        ${specialNote}
        ${participants.length < 3
          ? `<p class="draw-card__hint">До жеребьёвки не хватает <strong>${3 - participants.length}</strong> ${plural(3 - participants.length, ['соучастника', 'соучастников', 'соучастников'])}. Добавьте участников вручную.</p>`
          : specialBlocked
            ? `<p class="draw-card__hint"><strong>Нужен ещё один участник.</strong> Тройка спецправила закрыта, а оставшемуся человеку нельзя дарить самому себе. Добавьте пятого участника.</p>`
            : `<p class="draw-card__hint"><strong>Всё готово.</strong> После жеребьёвки состав фиксируется, а для каждого участника появится личная ссылка.</p>`}
        <button class="btn btn--gold" type="button" data-draw ${participants.length < 3 || specialBlocked ? 'disabled' : ''}>Провести жеребьёвку ${icons.spark}</button>
        <p class="draw-card__hint" style="margin-bottom: 0">Это действие не отправляет уведомлений. Участники узнают свои пары только по личным ссылкам.</p>
      </div>`;

  app.innerHTML = `
    <section class="page">
      <div class="page__glow" aria-hidden="true"></div>
      <div class="container">
        <div class="crumbs">
          <a href="#/">Главная</a><span>/</span><span>Мои дела</span><span>/</span><span>Дело № ${esc(room.code)}</span>
        </div>

        <header class="case-head">
          <div>
            <span class="status ${isDrawn ? 'status--drawn' : 'status--open'}"><i></i>${isDrawn ? 'Жеребьёвка проведена' : 'Идёт набор участников'}</span>
            <h1>${esc(room.title)}</h1>
            <div class="case-meta">
              <span>${icons.calendar}<b>${esc(formatDate(room.date))}</b></span>
              <span>${icons.wallet}<b>${esc(room.budget || 'Без ограничений')}</b></span>
              ${room.place ? `<span>${icons.pin}<b>${esc(room.place)}</b></span>` : ''}
              <span>${icons.users}<b>${participants.length} ${plural(participants.length, ['участник', 'участника', 'участников'])}</b></span>
            </div>
          </div>
          <div class="case-head__actions">
            <span class="local-mode-pill">${icons.lock} Локальный режим</span>
          </div>
        </header>

        <div class="dash-grid">
          <div class="panel participants-panel">
            <div class="panel__head">
              <div>
                <h2>Соучастники <span>${participants.length}</span></h2>
                <p class="panel__sub">Данные дела хранятся только в этом браузере.</p>
              </div>
              <div class="panel__actions">
                ${room.state === 'open' ? `<button class="panel__link panel__link--add" type="button" data-add-participant>${icons.plus} Добавить</button>` : ''}
                ${isDrawn ? `<button class="panel__link" type="button" data-copy-key="${allLinksKey}">Скопировать все</button>` : ''}
              </div>
            </div>

            <div class="local-mode-note">
              <span class="local-mode-note__mark">${icons.lock}</span>
              <p><strong>Добавьте всех участников вручную.</strong> В статической версии нет общей базы: имена и пожелания вводит организатор.</p>
            </div>

            <ol class="people">${peopleHtml}</ol>
          </div>

          <aside class="dash-side">
            ${drawCard}
            <div class="panel details-card">
              <h2>Детали дела</h2>
              <div class="detail-row"><span>Организатор</span><b>${esc(room.organizerName)}</b></div>
              <div class="detail-row"><span>Дата вручения</span><b>${esc(formatDate(room.date))}</b></div>
              <div class="detail-row"><span>Бюджет</span><b>${esc(room.budget || 'Без ограничений')}</b></div>
              <div class="detail-row"><span>Код дела</span><b>${esc(room.code)}</b></div>
              <div class="detail-row"><span>Хранение</span><b>Этот браузер</b></div>
              <p class="details-note" style="margin-top: 15px">Ссылки на конверты содержат назначение внутри себя — сервер не нужен. Не отправляйте чужую ссылку.</p>
              <button class="btn btn--ghost btn--small" type="button" data-export-room style="width:100%; margin-top: 12px">Скачать JSON дела</button>
              <p class="details-note">Сохраните резервную копию, если браузер может быть очищен.</p>
            </div>
          </aside>
        </div>
      </div>
    </section>`;

  window.scrollTo({ top: 0, behavior: 'auto' });
  initReveals();
}

function exportCurrentRoom() {
  const data = state.currentDashboard;
  if (!data?.room) return;
  const payload = {
    exportedAt: new Date().toISOString(),
    app: 'santa-bureau',
    version: 1,
    room: data.room,
    participants: data.participants,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `santa-bureau-${data.room.code}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Резервная копия дела скачана.');
}

async function refreshDashboard() {
  if (!state.currentAdmin) return null;
  const { roomId, key } = state.currentAdmin;
  const data = await api(`/api/rooms/${encodeURIComponent(roomId)}?key=${encodeURIComponent(key)}`);
  state.currentDashboard = data;
  state.currentRoom = data.room;
  renderDashboardView(data, key);
  return data;
}

async function performDraw() {
  if (!state.currentAdmin || state.drawMode) return;
  const { roomId, key } = state.currentAdmin;
  const participants = state.currentDashboard?.participants || [];
  if (participants.length < 3) {
    toast('Для жеребьёвки нужно минимум три участника.');
    return;
  }
  state.drawMode = true;
  closeModal();
  openModal(`
    <div class="draw-pending">
      <div class="draw-pending__cards" aria-hidden="true">
        <span class="draw-pending__card"></span>
        <span class="draw-pending__card"></span>
        <span class="draw-pending__card"></span>
      </div>
      <p>Бюро перемешивает конверты…</p>
      <small>Никто не подсматривает</small>
    </div>
  `, { dismissible: false });
  const started = Date.now();
  try {
    const data = await api(`/api/rooms/${encodeURIComponent(roomId)}/draw?key=${encodeURIComponent(key)}`, { method: 'POST' });
    const remaining = 1250 - (Date.now() - started);
    if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
    state.drawMode = false;
    closeModal();
    renderDashboardView(data, key);
    openDrawSuccess(data);
    confetti(90);
  } catch (error) {
    state.drawMode = false;
    closeModal();
    toast(error.message);
  }
}

async function performRemove() {
  if (!state.currentAdmin || !state.removeTarget) return;
  const { roomId, key } = state.currentAdmin;
  const target = state.removeTarget;
  try {
    await api(`/api/rooms/${encodeURIComponent(roomId)}/participants/${encodeURIComponent(target.id)}?key=${encodeURIComponent(key)}`, { method: 'DELETE' });
    state.removeTarget = null;
    closeModal();
    await refreshDashboard();
    toast(`${target.name} убран(а) из дела.`);
  } catch (error) {
    toast(error.message);
  }
}

async function performReopen() {
  if (!state.currentAdmin) return;
  const { roomId, key } = state.currentAdmin;
  try {
    const data = await api(`/api/rooms/${encodeURIComponent(roomId)}/reopen?key=${encodeURIComponent(key)}`, { method: 'POST' });
    closeModal();
    renderDashboardView(data, key);
    toast('Дело снова открыто для участников.');
    confetti(24);
  } catch (error) {
    toast(error.message);
  }
}

/* =========================================================
   join
   ========================================================= */

function renderJoinRoute() {
  document.title = 'Приглашения отключены — Бюро тайных дел';
  app.innerHTML = `
    <section class="page">
      <div class="page__glow" aria-hidden="true"></div>
      <div class="container">
        <div class="crumbs"><a href="#/">Главная</a><span>/</span><span>Приглашение</span></div>
        <div class="join__closed">
          <span class="seal" aria-hidden="true">S<small>2027</small></span>
          <span class="eyebrow">Статическая версия · GitHub Pages</span>
          <h1>Онлайн-приглашения<br>отключены</h1>
          <p>В этой версии нет общей базы и сервера. Организатор добавляет всех участников вручную в своём браузере, а после жеребьёвки выдаёт каждому персональную ссылку на конверт.</p>
          <p class="fine" style="max-width: 430px; margin: 14px auto 0">Если вы участник — попросите организатора прислать личную ссылку на конверт. Если вы организатор — откройте «Мои дела».</p>
          <div class="join__closed-actions">
            <a class="btn btn--gold" href="#/">На главную ${icons.arrow}</a>
            <button class="btn btn--ghost" type="button" data-open-my>Мои дела</button>
          </div>
        </div>
      </div>
    </section>`;
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function renderJoinView(room, participants) {
  document.title = `${room.title} — приглашение в дело`;
  const existing = readStore(K_MEM).find((item) => String(item.roomId) === String(room.id));
  const visible = participants.slice(0, 6);
  const extra = Math.max(0, participants.length - visible.length);
  const avatars = visible
    .map((p) => `<span class="avatar" title="${esc(p.name)}">${esc(initials(p.name))}</span>`)
    .join('') + (extra ? `<span class="avatar avatar--more">+${extra}</span>` : '');
  const defaultMessage = 'Бюро приглашает вас в новогоднее дело. Подарок обязателен, разоблачение — нет.';

  app.innerHTML = `
    <section class="page">
      <div class="page__glow" aria-hidden="true"></div>
      <div class="container">
        <div class="crumbs">
          <a href="#/">Главная</a><span>/</span><span>Приглашение</span><span>/</span><span>Дело № ${esc(room.code)}</span>
        </div>

        <div class="join__grid">
          <div class="join__preview">
            <div class="eyebrow">
              <span class="eyebrow__dot"></span>
              Личное приглашение
              <span class="join__case-no">Дело № <b>${esc(room.code)}</b></span>
            </div>
            <h1>${esc(room.title)}</h1>
            <p>${esc(room.message || defaultMessage)}</p>

            <div class="join__meta">
              <div><span>Организатор</span><b>${esc(room.organizerName)}</b></div>
              <div><span>Дата вручения</span><b>${esc(formatDate(room.date))}</b></div>
              <div><span>Бюджет</span><b>${esc(room.budget || 'Без ограничений')}</b></div>
              <div><span>Место</span><b>${esc(room.place || 'Уточнит организатор')}</b></div>
            </div>

            <div class="join__people">
              <div class="avatars">${avatars || `<span class="avatar">?</span>`}</div>
              <p class="join__people-text">
                ${participants.length
                  ? `Уже в деле: <b>${participants.length} ${plural(participants.length, ['соучастник', 'соучастника', 'соучастников'])}</b>.<br>Вы можете стать следующим.`
                  : 'Вы можете стать первым соучастником этого дела.'}
              </p>
            </div>

            <div class="join__ticket">
              <span class="seal" aria-hidden="true">S<small>2027</small></span>
              <div>
                <p>Внутри — только одно имя.<br>И немного новогодней интриги.</p>
                <small>Совершенно секретно · Бюро тайных дел</small>
              </div>
            </div>

            ${existing ? `<p class="join__existing">Похоже, вы уже в этом деле. <a href="#/gift/${esc(existing.token)}">Открыть моё задание ${icons.arrow}</a></p>` : ''}
          </div>

          <div class="paper paper--join join__paper">
            <div class="paper__holes" aria-hidden="true"><i></i><i></i><i></i></div>
            <div class="paper__top">
              <span>Форма участника</span>
              <span class="paper__stamp">Я в деле</span>
            </div>
            <h2>Добавить себя<br>в список соучастников</h2>
            <p>Имя увидят другие участники. Пожелания — только ваш Тайный Санта. Без регистрации и паролей.</p>

            <form class="paper__form" id="joinForm" data-room-id="${esc(room.id)}" novalidate autocomplete="off">
              <div class="field">
                <label for="joinName">Ваше имя <em>обязательно</em></label>
                <input id="joinName" name="name" type="text" maxlength="50" placeholder="Имя и фамилия" required>
              </div>
              <div class="field">
                <label for="joinWishlist">Пожелания <em>необязательно</em></label>
                <textarea id="joinWishlist" name="wishlist" maxlength="1200" rows="4" placeholder="Что вы любите? Чего точно не стоит дарить? Например: книги, кофе, странные настольные игры."></textarea>
              </div>
              <p class="form-error" role="alert"></p>
              <button class="paper__submit" type="submit">
                <span>Вступить в дело</span>
                <svg width="18" height="16" viewBox="0 0 18 16" fill="none" aria-hidden="true"><path d="M2 8h13M10 3l5 5-5 5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>
              </button>
              <p class="paper__foot">${icons.lock} После вступления вы получите личную ссылку с конвертом. Сохраните её.</p>
            </form>
          </div>
        </div>
      </div>
    </section>`;
  window.scrollTo({ top: 0, behavior: 'auto' });
  initReveals();
  const nameInput = document.getElementById('joinName');
  if (nameInput && finePointer && window.innerWidth > 900) {
    setTimeout(() => nameInput.focus({ preventScroll: true }), 300);
  }
}

function renderJoinClosed(room, title) {
  document.title = `${room.title} — ${title}`;
  app.innerHTML = `
    <section class="page">
      <div class="container">
        <div class="crumbs"><a href="#/">Главная</a><span>/</span><span>Приглашение</span><span>/</span><span>Дело № ${esc(room.code)}</span></div>
        <div class="join__closed">
          <span class="seal" aria-hidden="true">S<small>2027</small></span>
          <span class="eyebrow">${title}</span>
          <h1>${esc(room.title)}</h1>
          <p>Конверты уже запечатаны, и новый соучастник в это дело не поместится. Если вы потеряли личную ссылку, попросите организатора скопировать её из архива.</p>
          <div class="join__meta" style="text-align:left; max-width: 460px; margin: 24px auto 0">
            <div><span>Организатор</span><b>${esc(room.organizerName)}</b></div>
            <div><span>Участников</span><b>${room.participantCount}</b></div>
            <div><span>Дата вручения</span><b>${esc(formatDate(room.date))}</b></div>
            <div><span>Код дела</span><b>${esc(room.code)}</b></div>
          </div>
          <a class="btn btn--gold" href="#/">На главную ${icons.arrow}</a>
        </div>
      </div>
    </section>`;
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function renderJoinSuccess(participant, token, room) {
  const link = giftLink(token);
  document.title = `Вы в деле — ${room.title}`;
  app.innerHTML = `
    <section class="page">
      <div class="page__glow" aria-hidden="true"></div>
      <div class="container">
        <div class="success-card">
          <span class="seal" aria-hidden="true">S<small>2027</small></span>
          <span class="eyebrow">Дело № ${esc(room.code)} · вы в деле</span>
          <h1>Добро пожаловать,<br><em>${esc(participant.name)}</em></h1>
          <p>Ваше имя внесено в список соучастников. Личная ссылка ниже — единственный ключ к конверту с именем получателя. Не пересылайте её никому.</p>
          <div class="secret-link">
            <code>${esc(link)}</code>
            <button class="copy-btn" type="button" data-copy-key="${registerCopyAndGetKey(link)}">${icons.copy} Скопировать</button>
          </div>
          <div class="success-card__actions">
            <button class="btn btn--gold" type="button" data-go-gift data-token="${esc(token)}">Открыть моё задание ${icons.arrow}</button>
            <button class="btn btn--ghost" type="button" data-open-my>Мои дела</button>
          </div>
          <p class="fine">Ссылка сохранена в этом браузере. Если вы откроете её позже, конверт всё равно останется запечатанным до жеребьёвки.</p>
        </div>
      </div>
    </section>`;
  window.scrollTo({ top: 0, behavior: 'auto' });
  confetti(45);
}

/* =========================================================
   gift / reveal
   ========================================================= */

async function renderGiftRoute(token, seq) {
  if (!token) {
    renderErrorPage(404, 'Конверт не найден', 'В ссылке нет ключа к конверту. Попросите организатора прислать личную ссылку заново.', [
      { label: 'На главную', href: '#/', primary: true },
    ]);
    return;
  }
  renderLoading('Бюро ищет ваш конверт…');
  try {
    const data = await api(`/api/gift/${encodeURIComponent(token)}`);
    if (seq !== renderSeq) return;
    state.currentGift = { ...data, token, recipient: null };
    saveMembership({
      roomId: data.room.id,
      title: data.room.title,
      code: data.room.code,
      token,
      name: data.participant.name,
      date: data.room.date,
    });
    if (!data.ready) {
      renderGiftWaiting(data);
      return;
    }
    renderGiftIntro(data);
  } catch (error) {
    if (seq !== renderSeq) return;
    if (error.status === 404) {
      renderErrorPage(404, 'Конверт не найден', 'Личная ссылка не подошла. Проверьте, что скопировали её целиком, или попросите организатора прислать ссылку заново.', [
        { label: 'На главную', href: '#/', primary: true },
      ]);
    } else {
      renderErrorPage(500, 'Бюро не отвечает', error.message, [
        { label: 'Попробовать снова', href: location.hash, primary: true },
      ]);
    }
  }
}

function renderGiftWaiting(data) {
  const room = data.room;
  document.title = `Конверт пока закрыт — ${room.title}`;
  app.innerHTML = `
    <section class="gift-page">
      <div class="container">
        <div class="gift-head">
          <div class="eyebrow"><span class="eyebrow__dot"></span> Совершенно секретно</div>
          <span class="gift-head__no">Дело № <b>${esc(room.code)}</b></span>
        </div>
        <div class="gift-stage">
          <div class="gift-waiting">
            <span class="seal" aria-hidden="true">S<small>2027</small></span>
            <span class="eyebrow">${esc(data.participant.name)} · конверт не готов</span>
            <h1>Жеребьёвка ещё<br><em style="color: var(--gold); font-style: italic">не проведена</em></h1>
            <p>Ваш конверт уже в бюро, но пока пуст. Как только организатор проведёт жеребьёвку, здесь появится имя получателя. Загляните позже — или обновите страницу.</p>
            <div class="case-meta" style="justify-content: center">
              <span>${icons.calendar}<b>${esc(formatDate(room.date))}</b></span>
              <span>${icons.wallet}<b>${esc(room.budget || 'Без ограничений')}</b></span>
              <span>${icons.users}<b>${room.participantCount} ${plural(room.participantCount, ['участник', 'участника', 'участников'])}</b></span>
            </div>
            <button class="btn btn--gold" type="button" data-refresh-gift>${icons.refresh} Проверить снова</button>
            <p class="fine" style="margin-top: 18px">Ссылка сохранена. Не пересылайте её — это ваш личный ключ.</p>
          </div>
        </div>
      </div>
    </section>`;
  window.scrollTo({ top: 0, behavior: 'auto' });
}

function renderGiftIntro(data) {
  const room = data.room;
  state.currentGift = { ...data, token: state.currentGift?.token || data.token };
  document.title = `Ваш конверт — ${room.title}`;
  app.innerHTML = `
    <section class="gift-page">
      <div class="container">
        <div class="gift-head">
          <div class="eyebrow"><span class="eyebrow__dot"></span> Совершенно секретно</div>
          <span class="gift-head__no">Дело № <b>${esc(room.code)}</b> · ${esc(data.participant.name)}</span>
        </div>

        <div class="container gift-stage">
          <div class="gift-intro" id="giftIntro">
            <p class="gift-intro__hand">лично в руки</p>
            <h1>Ваше задание<br><em>запечатано</em></h1>
            <p>Внутри — имя человека, которому вы дарите. Бюро просит соблюдать два правила: не подглядывать раньше времени и не выдавать себя после.</p>

            <button class="envelope" id="revealBtn" type="button" aria-label="Вскрыть конверт с именем получателя" aria-expanded="false" aria-controls="assignmentMount">
              <span class="envelope__back"></span>
              <span class="envelope__letter">
                <span class="envelope__letter-lines"></span>
              </span>
              <span class="envelope__front"></span>
              <span class="envelope__flap"></span>
              <span class="wax-seal" aria-hidden="true">S<small>2027</small></span>
            </button>

            <p class="fine">${icons.lock} Ссылка содержит имя получателя внутри себя — не пересылайте её никому.</p>
          </div>

          <div id="assignmentMount" aria-live="polite"></div>
        </div>
      </div>
    </section>`;
  window.scrollTo({ top: 0, behavior: 'auto' });
  const button = document.getElementById('revealBtn');
  if (button) button.addEventListener('click', () => revealGift(button));
}

async function revealGift(button) {
  if (!state.currentGift || state.giftRevealing) return;
  const token = state.currentGift.token;
  state.giftRevealing = true;
  button.classList.add('is-open');
  button.setAttribute('aria-expanded', 'true');
  button.setAttribute('aria-busy', 'true');
  const started = Date.now();
  try {
    const data = await api(`/api/gift/${encodeURIComponent(token)}/reveal`, { method: 'POST' });
    const remaining = 1050 - (Date.now() - started);
    if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
    state.currentGift.recipient = data.recipient;
    renderAssignment(data.recipient);
    confetti(110);
  } catch (error) {
    button.classList.remove('is-open');
    button.setAttribute('aria-expanded', 'false');
    button.removeAttribute('aria-busy');
    state.giftRevealing = false;
    toast(error.message);
  }
}

function renderAssignment(recipient) {
  const gift = state.currentGift;
  if (!gift) return;
  const room = gift.room;
  const wishlist = recipient.wishlist || 'Пожелания не указаны. Доверьтесь интуиции и духу праздника.';
  const intro = document.getElementById('giftIntro');
  const mount = document.getElementById('assignmentMount');
  if (!mount) return;
  mount.innerHTML = `
    <div class="assignment">
      <article class="assignment__paper">
        <div class="assignment__top">
          <span>Дело № ${esc(room.code)}</span>
          <span>Вскрыть · прочитать · забыть</span>
        </div>
        <p class="assignment__label">Ваш получатель</p>
        <h2 class="assignment__name" tabindex="-1">${esc(recipient.name)}</h2>
        <div class="assignment__wish">
          <h3>Что он(а) любит</h3>
          <p>${esc(wishlist)}</p>
        </div>
        <div class="assignment__meta">
          <div><span>Бюджет</span><b>${esc(room.budget || 'Без ограничений')}</b></div>
          <div><span>Дата</span><b>${esc(formatDate(room.date))}</b></div>
          <div><span>Место</span><b>${esc(room.place || 'Уточнит организатор')}</b></div>
        </div>
        <div class="assignment__sign">Тайный Санта<span>подпись неразборчива</span></div>
        <span class="seal" aria-hidden="true">S<small>2027</small></span>
      </article>

      <aside class="assignment__side">
        <span class="eyebrow">Инструкция</span>
        <h2 style="margin-top: 10px">Как не раскрыть<br><em style="color: var(--gold); font-style: italic">свою роль</em></h2>
        <ol class="instruction-list">
          <li><b>1</b><span><strong>Купите подарок.</strong> Ориентируйтесь на бюджет и пожелания. Импровизация тоже допустима.</span></li>
          <li><b>2</b><span><strong>Упакуйте и подпишите.</strong> «Тайному Санте» — достаточно. Без обратного адреса.</span></li>
          <li><b>3</b><span><strong>Сохраните лицо.</strong> Не признавайтесь раньше времени. Бюро рекомендует загадочную улыбку.</span></li>
        </ol>
        ${room.message ? `<div class="assignment__message"><span>Послание организатора</span><p>${esc(room.message)}</p></div>` : ''}
        <button class="btn btn--ghost btn--small" type="button" data-copy-key="${registerCopyAndGetKey(wishlist)}">${icons.copy} Скопировать пожелания</button>
        <a class="btn btn--ghost btn--small" href="#/">На главную</a>
      </aside>
    </div>`;

  if (intro) {
    intro.classList.add('is-hidden');
    setTimeout(() => { intro.style.display = 'none'; }, 700);
  }
  const stage = mount.querySelector('.assignment');
  requestAnimationFrame(() => {
    stage.classList.add('is-visible');
    const nameEl = stage.querySelector('.assignment__name');
    if (nameEl) nameEl.focus({ preventScroll: true });
    setTimeout(() => {
      const top = stage.getBoundingClientRect().top + window.scrollY - 100;
      window.scrollTo({ top, behavior: reducedMotion ? 'auto' : 'smooth' });
    }, 260);
  });
}

/* =========================================================
   form submissions
   ========================================================= */

async function handleCreateSubmit(form) {
  if (!isAdminAuthenticated()) {
    openAdminLogin('create');
    return;
  }
  clearFormError(form);
  const fd = new FormData(form);
  const payload = {
    title: String(fd.get('title') || '').trim(),
    budget: String(fd.get('budget') || '').trim(),
    date: String(fd.get('date') || '').trim(),
    organizerName: String(fd.get('organizerName') || '').trim(),
    place: String(fd.get('place') || '').trim(),
    message: String(fd.get('message') || '').trim(),
    joinAsOrganizer: fd.get('joinAsOrganizer') === 'on',
    organizerWishlist: String(fd.get('organizerWishlist') || '').trim(),
  };

  if (payload.title.length < 2) {
    formError(form, 'Придумайте название делу — хотя бы две буквы.');
    form.querySelector('#caseTitle')?.focus();
    return;
  }
  if (payload.organizerName.length < 2) {
    formError(form, 'Бюро должно знать, кто ведёт дело. Укажите имя организатора.');
    form.querySelector('#organizerName')?.focus();
    return;
  }

  const button = form.querySelector('.paper__submit');
  setLoading(button, true);
  try {
    const data = await api('/api/rooms', { method: 'POST', body: payload });
    saveOrganizer({
      id: data.room.id,
      code: data.room.code,
      title: data.room.title,
      adminKey: data.adminKey,
      date: data.room.date,
    });
    toast('Дело открыто. Теперь соберите соучастников.');
    location.hash = `#/dashboard/${encodeURIComponent(data.room.id)}?key=${encodeURIComponent(data.adminKey)}`;
  } catch (error) {
    formError(form, error.message);
    setLoading(button, false);
  }
}

async function handleJoinSubmit(form) {
  if (!state.currentJoin?.room) {
    toast('Приглашение устарело. Откройте ссылку заново.');
    return;
  }
  clearFormError(form);
  const fd = new FormData(form);
  const name = String(fd.get('name') || '').trim();
  const wishlist = String(fd.get('wishlist') || '').trim();
  if (name.length < 2) {
    formError(form, 'Укажите имя — хотя бы две буквы.');
    form.querySelector('#joinName')?.focus();
    return;
  }

  const button = form.querySelector('.paper__submit');
  setLoading(button, true);
  try {
    const data = await api(`/api/rooms/${encodeURIComponent(state.currentJoin.room.id)}/join`, {
      method: 'POST',
      body: { name, wishlist },
    });
    saveMembership({
      roomId: data.room.id,
      title: data.room.title,
      code: data.room.code,
      token: data.token,
      name: data.participant.name,
      date: data.room.date,
    });
    state.currentJoin = null;
    renderJoinSuccess(data.participant, data.token, data.room);
  } catch (error) {
    formError(form, error.message);
    setLoading(button, false);
  }
}

async function handleAdminLoginSubmit(form) {
  clearFormError(form);
  const data = new FormData(form);
  const login = String(data.get('login') || '').trim();
  const password = String(data.get('password') || '');
  if (!login || !password) {
    formError(form, 'Введите логин и пароль.');
    return;
  }
  const button = form.querySelector('button[type="submit"]');
  setLoading(button, true);
  try {
    const ok = await loginAdmin(login, password);
    if (!ok) {
      formError(form, 'Неверный логин или пароль администратора.');
      setLoading(button, false);
      return;
    }
    const after = state.adminAfterLogin;
    closeModal();
    applyAdminGateUI();
    toast('Доступ администратора подтверждён.');
    if (after === 'admin') {
      window.location.href = 'admin.html';
      return;
    }
    if (parseRoute().parts.length) {
      pendingScroll = 'create';
      location.hash = '#/';
    } else {
      setTimeout(() => scrollToSection('create'), 80);
    }
  } catch {
    formError(form, 'Не удалось проверить пароль. Попробуйте ещё раз.');
    setLoading(button, false);
  }
}

async function handleAdminKeySubmit(form) {
  clearFormError(form);
  const id = form.dataset.roomId;
  const fd = new FormData(form);
  const key = String(fd.get('key') || '').trim();
  if (key.length < 10) {
    formError(form, 'Ключ выглядит слишком коротким. Скопируйте его целиком из архива.');
    return;
  }
  const nextHash = `#/dashboard/${encodeURIComponent(id)}?key=${encodeURIComponent(key)}`;
  if (location.hash === nextHash) {
    renderRoute();
  } else {
    location.hash = nextHash;
  }
}

async function handleAddSubmit(form) {
  if (!state.currentAdmin || !state.currentRoom) return;
  clearFormError(form);
  const fd = new FormData(form);
  const name = String(fd.get('name') || '').trim();
  const wishlist = String(fd.get('wishlist') || '').trim();
  if (name.length < 2) {
    formError(form, 'Укажите имя — хотя бы две буквы.');
    form.querySelector('#addName')?.focus();
    return;
  }
  const button = form.querySelector('button[type="submit"]');
  setLoading(button, true);
  try {
    await api(`/api/rooms/${encodeURIComponent(state.currentAdmin.roomId)}/participants?key=${encodeURIComponent(state.currentAdmin.key)}`, {
      method: 'POST',
      body: { name, wishlist },
    });
    closeModal();
    await refreshDashboard();
    toast(`${name} добавлен(а) в дело. Ссылка появится после жеребьёвки.`);
  } catch (error) {
    formError(form, error.message);
    setLoading(button, false);
  }
}

function handleSubmit(event) {
  const form = event.target;
  if (!(form instanceof HTMLFormElement)) return;
  if (form.id === 'createForm') {
    event.preventDefault();
    handleCreateSubmit(form);
  } else if (form.id === 'joinForm') {
    event.preventDefault();
    handleJoinSubmit(form);
  } else if (form.id === 'adminLoginForm') {
    event.preventDefault();
    handleAdminLoginSubmit(form);
  } else if (form.id === 'adminKeyForm') {
    event.preventDefault();
    handleAdminKeySubmit(form);
  } else if (form.id === 'addForm') {
    event.preventDefault();
    handleAddSubmit(form);
  }
}

/* =========================================================
   global interactions
   ========================================================= */

async function startDemo(button) {
  if (button.classList.contains('is-loading')) return;
  setLoading(button, true);
  try {
    const data = await api('/api/demo', { method: 'POST' });
    if (!data.token) throw new ApiError('Демо не удалось. Попробуйте ещё раз.', 0);
    location.hash = `#/gift/${encodeURIComponent(data.token)}`;
    setTimeout(() => toast('Это демо-дело. Вскройте конверт — и посмотрите, как всё устроено.'), 500);
  } catch (error) {
    toast(error.message);
  } finally {
    setLoading(button, false);
  }
}

function togglePairs(button) {
  const list = document.querySelector('.people');
  if (!list) return;
  const visible = list.classList.toggle('pairs-visible');
  button.setAttribute('aria-pressed', String(visible));
  button.textContent = visible ? 'Скрыть пары' : 'Показать пары';
}

function handleGlobalClick(event) {
  const copyTrigger = event.target.closest('[data-copy-key]');
  if (copyTrigger) {
    event.preventDefault();
    const text = copyStore.get(copyTrigger.getAttribute('data-copy-key'));
    if (text !== undefined) copyText(text);
    return;
  }

  const myCreate = event.target.closest('[data-my-create]');
  if (myCreate) {
    event.preventDefault();
    closeModal();
    setTimeout(() => goToSection('create'), 80);
    return;
  }

  const closeTrigger = event.target.closest('[data-close-modal]');
  if (closeTrigger) {
    closeModal();
    // Links with data-close-modal should still navigate.
    if (!(closeTrigger instanceof HTMLAnchorElement)) event.preventDefault();
    return;
  }

  const myTab = event.target.closest('[data-my-tab]');
  if (myTab) {
    event.preventDefault();
    openMyCases(myTab.getAttribute('data-my-tab') || 'org');
    return;
  }

  const openAdmin = event.target.closest('[data-open-admin]');
  if (openAdmin) {
    event.preventDefault();
    closeMobileMenu();
    if (isAdminAuthenticated()) {
      window.location.href = 'admin.html';
    } else {
      openAdminLogin('admin');
    }
    return;
  }

  const adminLogin = event.target.closest('[data-admin-login]');
  if (adminLogin) {
    event.preventDefault();
    openAdminLogin('create');
    return;
  }

  const my = event.target.closest('[data-open-my]');
  if (my) {
    event.preventDefault();
    closeMobileMenu();
    openMyCases();
    return;
  }

  const scrollTrigger = event.target.closest('[data-scroll]');
  if (scrollTrigger) {
    event.preventDefault();
    closeMobileMenu();
    goToSection(scrollTrigger.getAttribute('data-scroll'));
    return;
  }

  const demoTrigger = event.target.closest('[data-demo]');
  if (demoTrigger) {
    event.preventDefault();
    startDemo(demoTrigger);
    return;
  }

  const goGift = event.target.closest('[data-go-gift]');
  if (goGift) {
    event.preventDefault();
    const token = goGift.getAttribute('data-token');
    if (token) location.hash = `#/gift/${encodeURIComponent(token)}`;
    return;
  }

  const refreshGift = event.target.closest('[data-refresh-gift]');
  if (refreshGift) {
    event.preventDefault();
    renderRoute();
    return;
  }

  const exportRoom = event.target.closest('[data-export-room]');
  if (exportRoom) {
    event.preventDefault();
    exportCurrentRoom();
    return;
  }

  const scrollTop = event.target.closest('[data-scroll-top]');
  if (scrollTop) {
    event.preventDefault();
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
    return;
  }

  const addParticipant = event.target.closest('[data-add-participant]');
  if (addParticipant) {
    event.preventDefault();
    openAddParticipantModal();
    return;
  }

  const viewWish = event.target.closest('[data-view-wish]');
  if (viewWish) {
    event.preventDefault();
    const id = viewWish.getAttribute('data-view-wish');
    const participant = state.currentDashboard?.participants?.find((p) => String(p.id) === String(id));
    openWishModal(participant);
    return;
  }

  const removeTrigger = event.target.closest('[data-remove-participant]');
  if (removeTrigger) {
    event.preventDefault();
    const id = removeTrigger.getAttribute('data-remove-participant');
    const participant = state.currentDashboard?.participants?.find((p) => String(p.id) === String(id));
    if (participant) {
      state.removeTarget = participant;
      confirmRemove(participant);
    }
    return;
  }

  const drawTrigger = event.target.closest('[data-draw]');
  if (drawTrigger) {
    event.preventDefault();
    confirmDraw(state.currentRoom?.state === 'drawn');
    return;
  }

  const doDraw = event.target.closest('[data-do-draw]');
  if (doDraw) {
    event.preventDefault();
    performDraw();
    return;
  }

  const doRemove = event.target.closest('[data-do-remove]');
  if (doRemove) {
    event.preventDefault();
    performRemove();
    return;
  }

  const reopenTrigger = event.target.closest('[data-reopen]');
  if (reopenTrigger) {
    event.preventDefault();
    confirmReopen();
    return;
  }

  const doReopen = event.target.closest('[data-do-reopen]');
  if (doReopen) {
    event.preventDefault();
    performReopen();
    return;
  }

  const pairsTrigger = event.target.closest('[data-toggle-pairs]');
  if (pairsTrigger) {
    event.preventDefault();
    togglePairs(pairsTrigger);
  }
}

/* =========================================================
   boot
   ========================================================= */

function finishBoot() {
  document.documentElement.classList.add('is-ready');
  if (boot) {
    boot.classList.add('is-done');
    setTimeout(() => boot.remove(), 800);
  }
}

function init() {
  initChrome();
  document.addEventListener('click', handleGlobalClick);
  document.addEventListener('submit', handleSubmit);
  window.addEventListener('hashchange', () => renderRoute());
  window.addEventListener('pageshow', () => updateMyCount());

  renderRoute();

  let bootFinished = false;
  const finish = () => {
    if (bootFinished) return;
    bootFinished = true;
    finishBoot();
  };
  if (document.readyState === 'complete') {
    setTimeout(finish, 520);
  } else {
    window.addEventListener('load', () => setTimeout(finish, 520), { once: true });
  }
  setTimeout(finish, 2100);
}

init();
