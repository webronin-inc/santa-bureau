/* =========================================================
   Админ-панель бюро
   ========================================================= */

const loginView = document.getElementById('loginView');
const panelView = document.getElementById('panelView');
const loginForm = document.getElementById('loginForm');
const logoutBtn = document.getElementById('logoutBtn');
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
  return new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

let toastTimer = null;
function toast(message) {
  clearTimeout(toastTimer);
  toastEl.textContent = message;
  toastEl.classList.add('is-visible');
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 3400);
}

class AdminApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function api(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      cache: 'no-store',
      credentials: 'same-origin',
      headers: {
        Accept: 'application/json',
        'X-Requested-With': 'santa-admin',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new AdminApiError('Сервер не отвечает. Проверьте, что он запущен.', 0);
  }
  const raw = await response.text();
  let data = {};
  try {
    data = raw ? JSON.parse(raw) : {};
  } catch {
    data = {};
  }
  if (!response.ok) throw new AdminApiError(data.error || 'Запрос не выполнен.', response.status);
  return data;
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
  document.title = 'Архив бюро — вход';
  setTimeout(() => document.getElementById('adminLogin')?.focus(), 150);
}

function showPanel() {
  loginView.hidden = true;
  panelView.hidden = false;
  logoutBtn.hidden = false;
  document.title = 'Архив бюро — все дела';
}

async function checkSession() {
  try {
    const data = await api('/api/admin/session');
    if (data.authenticated) {
      showPanel();
      await loadRooms();
    } else {
      showLogin();
    }
  } catch (error) {
    showLogin();
    formError(loginForm, error.message);
  }
}

async function loadRooms() {
  if (state.loading) return;
  state.loading = true;
  roomList.innerHTML = '<div class="admin-loading">Бюро поднимает архив…</div>';
  try {
    const data = await api('/api/admin/rooms');
    state.rooms = data.rooms || [];
    state.stats = data.stats || null;
    renderStats();
    renderRooms();
  } catch (error) {
    if (error.status === 401) {
      showLogin();
      formError(loginForm, 'Сессия истекла. Войдите ещё раз.');
    } else {
      roomList.innerHTML = `<div class="admin-loading">${esc(error.message)}</div>`;
      toast(error.message);
    }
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
      panelEmpty.querySelector('p').textContent = 'Как только появится первое дело, оно будет здесь. Или создайте его на основном сайте.';
    } else {
      panelEmpty.querySelector('h2').textContent = 'Ничего не найдено';
      panelEmpty.querySelector('p').textContent = 'Попробуйте изменить запрос или фильтр. В архиве есть другие дела.';
    }
  } else {
    panelEmpty.classList.remove('is-visible');
  }
}

async function openRoom(id) {
  dialogBody.innerHTML = '<div class="admin-loading">Открываем дело…</div>';
  roomDialog.showModal();
  try {
    const data = await api(`/api/admin/rooms/${encodeURIComponent(id)}`);
    renderRoomDetail(data);
  } catch (error) {
    dialogBody.innerHTML = `<div class="admin-loading">${esc(error.message)}</div>`;
    if (error.status === 401) {
      roomDialog.close();
      showLogin();
      formError(loginForm, 'Сессия истекла. Войдите ещё раз.');
    }
  }
}

function renderRoomDetail(data) {
  const room = data.room;
  const participants = data.participants || [];
  const isDrawn = room.state === 'drawn';
  const special = room.specialGroup || {};
  const inviteUrl = `${location.origin}/#/join/${encodeURIComponent(room.code)}`;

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
        <button class="btn btn--ghost" type="button" data-copy-invite="${esc(inviteUrl)}">Скопировать ссылку-приглашение</button>
        <a class="btn btn--ghost" href="/#/join/${esc(room.code)}" target="_blank" rel="noopener">Открыть приглашение</a>
        <button class="btn btn--red" type="button" data-delete-room="${esc(room.id)}">Удалить дело</button>
      </div>
      <p class="admin-detail__note">Админ видит все пары и пожелания. Участнику доступен только его личный конверт.</p>
    </div>`;
}

async function deleteRoom(id) {
  const room = state.rooms.find((item) => item.id === id);
  if (!room) return;
  const confirmed = window.confirm(`Удалить дело № ${room.code} «${room.title}»? Действие необратимо.`);
  if (!confirmed) return;
  try {
    await api(`/api/admin/rooms/${encodeURIComponent(id)}`, { method: 'DELETE' });
    roomDialog.close();
    toast(`Дело № ${room.code} удалено.`);
    await loadRooms();
  } catch (error) {
    toast(error.message);
    if (error.status === 401) {
      roomDialog.close();
      showLogin();
    }
  }
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Скопировано.');
  } catch {
    toast('Не удалось скопировать. Выделите текст вручную.');
  }
}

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
    await api('/api/admin/login', { method: 'POST', body: { login, password } });
    loginForm.reset();
    showPanel();
    await loadRooms();
    toast('Доступ разрешён. Архив открыт.');
  } catch (error) {
    formError(loginForm, error.message);
    setLoading(button, false);
  }
});

logoutBtn.addEventListener('click', async () => {
  try {
    await api('/api/admin/logout', { method: 'POST' });
  } catch {
    /* the session is local; even if the request fails, hide the panel */
  }
  state.rooms = [];
  showLogin();
  toast('Вы вышли из архива.');
});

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
  if (remove) {
    deleteRoom(remove.getAttribute('data-delete-room'));
  }
});

dialogBody.addEventListener('click', (event) => {
  const remove = event.target.closest('[data-delete-room]');
  if (remove) {
    deleteRoom(remove.getAttribute('data-delete-room'));
    return;
  }
  const copy = event.target.closest('[data-copy-invite]');
  if (copy) copyText(copy.getAttribute('data-copy-invite'));
});

dialogClose.addEventListener('click', () => roomDialog.close());

roomDialog.addEventListener('click', (event) => {
  if (event.target === roomDialog) roomDialog.close();
});

document.querySelectorAll('[data-go-create]').forEach((button) => {
  button.addEventListener('click', () => {
    try {
      sessionStorage.setItem('santaBureau.openCreate', '1');
    } catch {
      /* ignore storage errors */
    }
    window.location.href = '/#/';
  });
});

checkSession();
