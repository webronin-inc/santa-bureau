/* =========================================================
   Локальный архив бюро — статическая версия
   ========================================================= */

import { localApi } from './local-store.js';
import { isAdminAuthenticated, loginAdmin, logoutAdmin } from './admin-auth.js';

const loginView = document.getElementById('loginView');
const panelView = document.getElementById('panelView');
const logoutBtn = document.getElementById('logoutBtn');
const loginForm = document.getElementById('adminPageLoginForm');
const refreshBtn = document.getElementById('refreshBtn');
const searchInput = document.getElementById('searchInput');
const stateFilter = document.getElementById('stateFilter');
const roomList = document.getElementById('roomList');
const panelEmpty = document.getElementById('panelEmpty');
const roomCount = document.getElementById('roomCount');
const roomDialog = document.getElementById('roomDialog');
const dialogBody = document.getElementById('dialogBody');
const dialogClose = document.getElementById('dialogClose');
const toastEl = document.getElementById('adminToast');

const state = {
  rooms: [],
  stats: null,
  query: '',
  filter: 'all',
  loading: false,
};

const escMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => escMap[char]);

function plural(n, forms) {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (last > 1 && last < 5) return forms[1];
  if (last === 1) return forms[0];
  return forms[2];
}

function formatDate(value) {
  if (!value) return 'Дата уточняется';
  const [year, month, day] = String(value).split('-').map(Number);
  const date = new Date(year, (month || 1) - 1, day || 1, 12);
  if (Number.isNaN(date.getTime())) return 'Дата уточняется';
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

function formatDateTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date);
}

let toastTimer = null;
function toast(message) {
  clearTimeout(toastTimer);
  toastEl.textContent = message;
  toastEl.classList.add('is-visible');
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 3400);
}

function setLoading(button, loading) {
  if (!button) return;
  button.classList.toggle('is-loading', loading);
  button.disabled = loading;
  button.setAttribute('aria-busy', String(loading));
}

function formError(form, message) {
  const error = form.querySelector('.form-error');
  if (!error) return;
  error.textContent = message;
  error.classList.add('is-visible');
}

function clearFormError(form) {
  const error = form?.querySelector('.form-error');
  if (!error) return;
  error.textContent = '';
  error.classList.remove('is-visible');
}

function showLogin() {
  loginView.hidden = false;
  panelView.hidden = true;
  logoutBtn.hidden = true;
  document.title = 'Вход в архив — Бюро тайных дел';
  setTimeout(() => document.getElementById('adminPageLogin')?.focus(), 120);
}

function showPanel() {
  loginView.hidden = true;
  panelView.hidden = false;
  logoutBtn.hidden = false;
  document.title = 'Локальный архив — Бюро тайных дел';
}

async function api(path, { method = 'GET', body } = {}) {
  return localApi(path, { method, body });
}

async function loadRooms() {
  if (state.loading) return;
  state.loading = true;
  roomList.innerHTML = '<div class="admin-loading">Бюро поднимает локальный архив…</div>';
  try {
    const data = await api('/api/admin/rooms');
    state.rooms = data.rooms || [];
    state.stats = data.stats || null;
    renderStats();
    renderRooms();
  } catch (error) {
    roomList.innerHTML = `<div class="admin-loading">${esc(error.message)}</div>`;
    toast(error.message);
  } finally {
    state.loading = false;
  }
}

function renderStats() {
  const stats = state.stats || { rooms: 0, participants: 0, open: 0, drawn: 0 };
  document.getElementById('statRooms').textContent = String(stats.rooms);
  document.getElementById('statParticipants').textContent = String(stats.participants);
  document.getElementById('statOpen').textContent = String(stats.open);
  document.getElementById('statDrawn').textContent = String(stats.drawn);
}

function getFilteredRooms() {
  const query = state.query.trim().toLocaleLowerCase('ru');
  return state.rooms.filter((room) => {
    if (state.filter === 'demo' && !room.isDemo) return false;
    if ((state.filter === 'open' || state.filter === 'drawn') && room.state !== state.filter) return false;
    if (!query) return true;
    return [room.title, room.code, room.organizerName, room.place]
      .some((value) => String(value || '').toLocaleLowerCase('ru').includes(query));
  });
}

function renderRooms() {
  const rooms = getFilteredRooms();
  roomCount.textContent = `${rooms.length} ${plural(rooms.length, ['дело', 'дела', 'дел'])}`;
  roomList.innerHTML = rooms.map((room) => {
    const isDrawn = room.state === 'drawn';
    const participantsText = `${room.participantCount} ${plural(room.participantCount, ['участник', 'участника', 'участников'])}`;
    return `
      <article class="admin-room" data-room-id="${esc(room.id)}">
        <div class="admin-room__code">
          <span class="admin-status ${isDrawn ? 'admin-status--drawn' : 'admin-status--open'}"><i></i>${isDrawn ? 'Закрыто' : 'Набор'}</span>
          <b>${esc(room.code)}</b>
        </div>
        <div class="admin-room__main">
          <strong>${esc(room.title)}</strong>
          <span>${esc(room.organizerName)}${room.isDemo ? '<b class="admin-demo">демо</b>' : ''}${room.specialGroup?.active ? '<b class="admin-special">спец</b>' : ''}</span>
        </div>
        <div class="admin-room__cell admin-room__cell--date">
          <span>Дата</span>
          <b>${esc(formatDate(room.date))}</b>
        </div>
        <div class="admin-room__cell admin-room__cell--participants">
          <span>Участники</span>
          <b>${participantsText}</b>
        </div>
        <div class="admin-room__cell">
          <span>Создано</span>
          <b>${esc(formatDateTime(room.createdAt))}</b>
        </div>
        <div class="admin-room__actions">
          <button type="button" data-open-room="${esc(room.id)}">Открыть</button>
          <button type="button" class="admin-delete" data-delete-room="${esc(room.id)}" aria-label="Удалить дело ${esc(room.code)}">Удалить</button>
        </div>
      </article>`;
  }).join('');

  if (rooms.length === 0) {
    panelEmpty.classList.add('is-visible');
    if (state.rooms.length === 0) {
      panelEmpty.querySelector('h2').textContent = 'Архив пока пуст';
      panelEmpty.querySelector('p').textContent = 'Как только появится первое дело, оно будет здесь. Создайте его на основном сайте.';
    } else {
      panelEmpty.querySelector('h2').textContent = 'Ничего не найдено';
      panelEmpty.querySelector('p').textContent = 'Попробуйте изменить запрос или фильтр. В архиве есть другие дела.';
    }
  } else {
    panelEmpty.classList.remove('is-visible');
  }
}

async function openRoom(id) {
  roomDialog.dataset.roomId = id;
  dialogBody.innerHTML = '<div class="admin-loading">Открываем дело…</div>';
  roomDialog.showModal();
  try {
    const data = await api(`/api/admin/rooms/${encodeURIComponent(id)}`);
    renderRoomDetail(data);
  } catch (error) {
    dialogBody.innerHTML = `<div class="admin-loading">${esc(error.message)}</div>`;
  }
}

function renderRoomDetail(data) {
  const room = data.room;
  const participants = data.participants || [];
  const isDrawn = room.state === 'drawn';
  const special = room.specialGroup || {};

  const specialNote = special.enabled
    ? special.active
      ? `<div class="admin-detail__special"><b>Спецправило активно.</b> ${esc(special.label)} дарят только внутри своей тройки. Остальные пары случайны.</div>`
      : special.duplicates?.length
        ? `<div class="admin-detail__special"><b>Спецправило не сработает:</b> дубли имён — ${esc(special.duplicates.join(', '))}.</div>`
        : special.present?.length
          ? `<div class="admin-detail__special"><b>Спецгруппа не собрана полностью.</b> ${special.missing?.length ? `Не хватает: ${esc(special.missing.join(', '))}.` : ''} Жеребьёвка пройдёт по общим правилам.</div>`
          : ''
    : '';

  const rows = participants.map((participant, index) => `
    <div class="admin-detail__row">
      <span class="admin-detail__num">${String(index + 1).padStart(2, '0')}</span>
      <div class="admin-detail__person">
        <strong>${esc(participant.name)}</strong>
        <small>${participant.isOrganizer ? 'организатор' : 'участник'}</small>
      </div>
      <div class="admin-detail__wish">${esc(participant.wishlist || 'Пожелания не указаны')}</div>
      <div class="admin-detail__recipient"><span>Получатель</span>${esc(participant.recipient?.name || '—')}</div>
    </div>`).join('');

  dialogBody.innerHTML = `
    <div class="admin-detail">
      <span class="admin-detail__eyebrow">Дело № ${esc(room.code)}${room.isDemo ? ' · демо' : ''}</span>
      <h2>${esc(room.title)}</h2>
      <div class="admin-detail__meta">
        <span>${isDrawn ? 'Жеребьёвка проведена' : 'Идёт набор'} · <b>${room.participantCount} ${plural(room.participantCount, ['участник', 'участника', 'участников'])}</b></span>
        <span>Дата: <b>${esc(formatDate(room.date))}</b></span>
        <span>Бюджет: <b>${esc(room.budget || 'Без ограничений')}</b></span>
        <span>Создано: <b>${esc(formatDateTime(room.createdAt))}</b></span>
      </div>
      ${specialNote}
      <div class="admin-detail__participants">${rows || '<div class="admin-loading">В деле пока нет участников.</div>'}</div>
      <div class="admin-detail__actions">
        <button class="btn btn--ghost" type="button" data-export-room>Скачать JSON дела</button>
        <button class="btn btn--red" type="button" data-delete-room="${esc(room.id)}">Удалить дело</button>
      </div>
      <p class="admin-detail__note">Это локальный архив браузера. Ссылки на конверты работают на любом устройстве и не требуют сервера.</p>
    </div>`;
}

function deleteRoom(id) {
  const room = state.rooms.find((item) => item.id === id);
  if (!room) return;
  if (!window.confirm(`Удалить дело № ${room.code} «${room.title}»? Действие необратимо.`)) return;
  api(`/api/admin/rooms/${encodeURIComponent(id)}`, { method: 'DELETE' })
    .then(async () => {
      roomDialog.close();
      toast(`Дело № ${room.code} удалено.`);
      await loadRooms();
    })
    .catch((error) => toast(error.message));
}

function exportRoom() {
  const room = state.rooms.find((item) => item.id === roomDialog.dataset.roomId);
  if (!room) return;
  api(`/api/admin/rooms/${encodeURIComponent(room.id)}`).then((data) => {
    const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), ...data }, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `santa-bureau-${room.code}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Резервная копия скачана.');
  }).catch((error) => toast(error.message));
}

refreshBtn.addEventListener('click', () => loadRooms());

searchInput.addEventListener('input', () => {
  state.query = searchInput.value;
  renderRooms();
});

stateFilter.addEventListener('change', () => {
  state.filter = stateFilter.value;
  renderRooms();
});

roomList.addEventListener('click', (event) => {
  const open = event.target.closest('[data-open-room]');
  if (open) {
    openRoom(open.getAttribute('data-open-room'));
    return;
  }
  const remove = event.target.closest('[data-delete-room]');
  if (remove) deleteRoom(remove.getAttribute('data-delete-room'));
});

dialogBody.addEventListener('click', (event) => {
  const remove = event.target.closest('[data-delete-room]');
  if (remove) {
    deleteRoom(remove.getAttribute('data-delete-room'));
    return;
  }
  if (event.target.closest('[data-export-room]')) exportRoom();
});

dialogClose.addEventListener('click', () => roomDialog.close());
roomDialog.addEventListener('click', (event) => {
  if (event.target === roomDialog) roomDialog.close();
});
roomDialog.addEventListener('close', () => {
  roomDialog.dataset.roomId = '';
});

document.querySelectorAll('[data-go-create]').forEach((button) => {
  button.addEventListener('click', () => {
    try {
      sessionStorage.setItem('santaBureau.openCreate', '1');
    } catch {
      /* ignore */
    }
    window.location.href = `${new URL('./', location.href).href}#/`;
  });
});

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearFormError(loginForm);
  const data = new FormData(loginForm);
  const login = String(data.get('login') || '').trim();
  const password = String(data.get('password') || '');
  if (!login || !password) {
    formError(loginForm, 'Введите логин и пароль.');
    return;
  }
  const button = loginForm.querySelector('.paper__submit');
  setLoading(button, true);
  try {
    const ok = await loginAdmin(login, password);
    if (!ok) {
      formError(loginForm, 'Неверный логин или пароль администратора.');
      setLoading(button, false);
      return;
    }
    loginForm.reset();
    showPanel();
    await loadRooms();
    toast('Доступ разрешён. Локальный архив открыт.');
  } catch {
    formError(loginForm, 'Не удалось проверить пароль. Попробуйте ещё раз.');
    setLoading(button, false);
  }
});

logoutBtn.addEventListener('click', () => {
  logoutAdmin();
  showLogin();
  state.rooms = [];
  roomList.innerHTML = '';
  toast('Вы вышли из архива.');
});

if (isAdminAuthenticated()) {
  showPanel();
  loadRooms();
} else {
  showLogin();
}
