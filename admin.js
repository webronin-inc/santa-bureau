/* Админ-панель: серверная авторизация, события, пользователи */

const loginView = document.getElementById('loginView');
const panelView = document.getElementById('panelView');
const loginForm = document.getElementById('adminPageLoginForm');
const logoutBtn = document.getElementById('logoutBtn');
const refreshBtn = document.getElementById('refreshBtn');
const createEventBtn = document.getElementById('createEventBtn');
const eventDialog = document.getElementById('eventDialog');
const createEventForm = document.getElementById('createEventForm');
const pairDialog = document.getElementById('pairDialog');
const pairForm = document.getElementById('pairForm');
const pairFirst = document.getElementById('pairFirst');
const pairSecond = document.getElementById('pairSecond');
const passwordDialog = document.getElementById('passwordDialog');
const resetPasswordForm = document.getElementById('resetPasswordForm');
const eventsRoot = document.getElementById('adminEvents');
const usersRoot = document.getElementById('adminUsers');
const toastEl = document.getElementById('adminToast');

let overview = null;
let passwordUser = null;
let pairEventId = null;
let toastTimer = null;

const escMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => escMap[char]);

function toast(message) {
  clearTimeout(toastTimer);
  toastEl.textContent = message;
  toastEl.classList.add('is-visible');
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 3600);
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
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function isTransient(error) {
  return !error.status || [404, 408, 429, 502, 503, 504].includes(error.status);
}

async function api(path, { method = 'GET', body, attempts = 3 } = {}) {
  let lastError = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetch(path, {
        method,
        credentials: 'same-origin',
        headers: {
          Accept: 'application/json',
          'X-Requested-With': 'santa-bureau',
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const error = new Error(data.error || 'Запрос не выполнен.');
        error.status = response.status;
        throw error;
      }
      return data;
    } catch (error) {
      lastError = error;
      if (attempt < attempts - 1 && isTransient(error)) {
        await sleep(700 * (attempt + 1));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

function showLogin() {
  loginView.hidden = false;
  panelView.hidden = true;
  logoutBtn.hidden = true;
  loginForm.querySelector('.paper__submit').disabled = false;
  document.title = 'Вход в админ-панель — Бюро тайных дел';
  setTimeout(() => document.getElementById('adminPageLogin')?.focus(), 100);
}

function showPanel() {
  loginView.hidden = true;
  panelView.hidden = false;
  logoutBtn.hidden = false;
  document.title = 'Админ-панель — Бюро тайных дел';
}

function formError(form, message) {
  const error = form.querySelector('.form-error');
  error.textContent = message;
  error.classList.add('is-visible');
}

function clearError(form) {
  const error = form.querySelector('.form-error');
  error.textContent = '';
  error.classList.remove('is-visible');
}

async function loadOverview() {
  eventsRoot.innerHTML = '<div class="cloud-loading"><span></span> Загружаем события…</div>';
  usersRoot.innerHTML = '<div class="cloud-loading"><span></span> Загружаем пользователей…</div>';
  try {
    overview = await api('/api/admin/overview');
    renderStats();
    renderEvents();
    renderUsers();
  } catch (error) {
    if (error.status === 403) {
      showLogin();
      formError(loginForm, 'Сессия истекла. Войдите заново.');
    } else {
      eventsRoot.innerHTML = `<div class="cloud-loading">${esc(error.message)}</div>`;
      usersRoot.innerHTML = '';
      toast(error.message);
    }
  }
}

function renderStats() {
  const stats = overview?.stats || {};
  document.getElementById('statUsers').textContent = String(stats.users || 0);
  document.getElementById('statEvents').textContent = String(stats.events || 0);
  document.getElementById('statParticipants').textContent = String(stats.participants || 0);
  document.getElementById('statDrawn').textContent = String(stats.drawn || 0);
  document.getElementById('eventsCount').textContent = String(stats.events || 0);
  document.getElementById('usersCount').textContent = String(stats.users || 0);
}

function renderEvents() {
  const events = overview?.events || [];
  if (!events.length) {
    eventsRoot.innerHTML = '<div class="cloud-empty"><p>Пока нет событий. Создайте первое.</p></div>';
    return;
  }
  eventsRoot.innerHTML = events.map((event) => `
    <article class="admin-event">
      <div class="admin-event__head">
        <span class="admin-status ${event.state === 'drawn' ? 'admin-status--drawn' : 'admin-status--open'}"><i></i>${event.state === 'drawn' ? 'Проведена' : 'Набор'}</span>
        <span class="admin-event__code">№ ${esc(event.code)}</span>
      </div>
      <h3>${esc(event.title)}</h3>
      <div class="admin-event__meta">
        <span>${formatDate(event.date)}</span>
        <span>${esc(event.budget)}</span>
        <span>${event.participantCount} ${event.participantCount === 1 ? 'участник' : 'участников'}</span>
      </div>
      ${event.participants.length ? `
        <details class="admin-event__details">
          <summary>Участники и пары</summary>
          <div class="admin-event__people">
            ${event.participants.map((p) => `<div>
              <strong>${esc(p.name)}</strong>
              <span>${esc(p.wishlist || 'Без пожеланий')}</span>
              <em>${p.recipient ? `→ ${esc(p.recipient)}` : 'конверт не назначен'}</em>
              <button class="admin-event__remove" type="button"
                data-remove-participant="${p.userId}"
                data-event-id="${event.id}"
                data-participant-name="${esc(p.name)}">Удалить из события</button>
            </div>`).join('')}
          </div>
        </details>` : '<p class="admin-event__empty">Пока никто не присоединился.</p>'}
      <div class="admin-event__actions">
        ${event.state === 'open'
          ? `<button class="btn btn--gold btn--small" type="button" data-draw="${event.id}">Провести жеребьёвку</button>
             <button class="btn btn--ghost btn--small" type="button" data-draw-pair="${event.id}">Скрепить пару</button>`
          : `<button class="btn btn--ghost btn--small" type="button" data-redraw="${event.id}">Перетасовать</button>
             <button class="btn btn--ghost btn--small" type="button" data-reopen="${event.id}">Сбросить</button>`}
        <button class="btn btn--red btn--small" type="button" data-delete="${event.id}">Удалить</button>
      </div>
    </article>`).join('');
}

function renderUsers() {
  const users = overview?.users || [];
  if (!users.length) {
    usersRoot.innerHTML = '<div class="cloud-empty"><p>Пока нет зарегистрированных пользователей.</p></div>';
    return;
  }
  usersRoot.innerHTML = users.map((user) => `
    <div class="admin-user">
      <span class="admin-user__avatar">${esc(user.firstName?.[0] || '?')}${esc(user.surname?.[0] || '')}</span>
      <div class="admin-user__body">
        <strong>${esc(user.fullName)}</strong>
        <span>с ${esc(formatDateTime(user.createdAt))}</span>
      </div>
      <button class="admin-user__reset" type="button" data-reset="${user.id}" data-name="${esc(user.fullName)}">Сбросить пароль</button>
    </div>`).join('');
}

async function drawEvent(id, redraw = false) {
  const message = redraw
    ? 'Перетасовать конверты? Старые назначения будут аннулированы.'
    : 'Провести жеребьёвку? После неё новые участники не смогут присоединиться.';
  if (!window.confirm(message)) return;
  try {
    await api(`/api/admin/events/${encodeURIComponent(id)}/draw`, { method: 'POST' });
    await loadOverview();
    toast(redraw ? 'Конверты перетасованы.' : 'Жеребьёвка проведена. Конверты в кабинетах.');
  } catch (error) {
    toast(error.message);
  }
}

async function reopenEvent(id) {
  if (!window.confirm('Сбросить жеребьёвку? Назначения и вскрытые конверты сбросятся. Участники и все пожелания сохранятся.')) return;
  try {
    await api(`/api/admin/events/${encodeURIComponent(id)}/reopen`, { method: 'POST' });
    await loadOverview();
    toast('Событие снова открыто.');
  } catch (error) {
    toast(error.message);
  }
}

async function deleteEvent(id) {
  if (!window.confirm('Удалить событие? Это действие необратимо.')) return;
  try {
    await api(`/api/admin/events/${encodeURIComponent(id)}`, { method: 'DELETE' });
    await loadOverview();
    toast('Событие удалено.');
  } catch (error) {
    toast(error.message);
  }
}

function openPairDialog(eventId) {
  const event = overview?.events?.find((item) => item.id === eventId);
  if (!event) return;
  if (event.state !== 'open') {
    toast('Сначала сбросьте жеребьёвку.');
    return;
  }
  if (event.participants.length < 2) {
    toast('Для фиксированной пары нужно минимум два участника.');
    return;
  }
  pairEventId = eventId;
  const options = event.participants
    .map((participant) => `<option value="${esc(participant.userId)}">${esc(participant.name)}</option>`)
    .join('');
  pairFirst.innerHTML = options;
  pairSecond.innerHTML = options;
  pairSecond.selectedIndex = 1;
  clearError(pairForm);
  pairForm.querySelector('button[type="submit"]').disabled = false;
  pairDialog.showModal();
}

async function removeParticipant(eventId, userId, name, button) {
  const event = overview?.events?.find((item) => item.id === eventId);
  const message = event?.state === 'drawn'
    ? `Удалить ${name} из события? Жеребьёвка будет сброшена, конверты нужно будет разыграть заново. Пожелания остальных участников сохранятся.`
    : `Удалить ${name} из события? Пожелания этого участника будут удалены.`;
  if (!window.confirm(message)) return;
  const previousText = button.textContent;
  button.disabled = true;
  button.textContent = 'Удаляем…';
  try {
    const result = await api(`/api/admin/events/${encodeURIComponent(eventId)}/participants/${encodeURIComponent(userId)}`, {
      method: 'DELETE',
    });
    toast(result.resetDraw
      ? `${name} удалён. Жеребьёвка сброшена — проведите её заново.`
      : `${name} удалён из события.`);
    await loadOverview();
  } catch (error) {
    toast(error.message);
    button.disabled = false;
    button.textContent = previousText;
  }
}

loginForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearError(loginForm);
  const data = new FormData(loginForm);
  const button = loginForm.querySelector('.paper__submit');
  button.disabled = true;
  try {
    await api('/api/admin/login', {
      method: 'POST',
      body: { login: data.get('login'), password: data.get('password') },
    });
    loginForm.reset();
    showPanel();
    await loadOverview();
    toast('Доступ администратора подтверждён.');
  } catch (error) {
    formError(loginForm, error.message);
    button.disabled = false;
  }
});

logoutBtn.addEventListener('click', async () => {
  try { await api('/api/admin/logout', { method: 'POST' }); } catch { /* ignore */ }
  showLogin();
  toast('Вы вышли из админ-панели.');
});

refreshBtn.addEventListener('click', () => loadOverview());

createEventBtn.addEventListener('click', () => {
  clearError(createEventForm);
  createEventForm.reset();
  createEventForm.querySelector('button[type="submit"]').disabled = false;
  eventDialog.showModal();
  setTimeout(() => document.getElementById('eventTitle')?.focus(), 80);
});

createEventForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearError(createEventForm);
  const data = new FormData(createEventForm);
  const payload = Object.fromEntries(data.entries());
  if (String(payload.title || '').trim().length < 2) {
    formError(createEventForm, 'Название — минимум две буквы.');
    return;
  }
  const button = createEventForm.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    await api('/api/admin/events', { method: 'POST', body: payload });
    eventDialog.close();
    await loadOverview();
    toast('Событие создано и опубликовано на главной.');
  } catch (error) {
    formError(createEventForm, error.message);
    button.disabled = false;
  }
});

eventsRoot.addEventListener('click', (event) => {
  const pair = event.target.closest('[data-draw-pair]');
  if (pair) return openPairDialog(pair.getAttribute('data-draw-pair'));
  const removeParticipantButton = event.target.closest('[data-remove-participant]');
  if (removeParticipantButton) {
    return removeParticipant(
      removeParticipantButton.getAttribute('data-event-id'),
      removeParticipantButton.getAttribute('data-remove-participant'),
      removeParticipantButton.getAttribute('data-participant-name'),
      removeParticipantButton,
    );
  }
  const draw = event.target.closest('[data-draw]');
  if (draw) return drawEvent(draw.getAttribute('data-draw'), false);
  const redraw = event.target.closest('[data-redraw]');
  if (redraw) return drawEvent(redraw.getAttribute('data-redraw'), true);
  const reopen = event.target.closest('[data-reopen]');
  if (reopen) return reopenEvent(reopen.getAttribute('data-reopen'));
  const remove = event.target.closest('[data-delete]');
  if (remove) return deleteEvent(remove.getAttribute('data-delete'));
});

usersRoot.addEventListener('click', (event) => {
  const button = event.target.closest('[data-reset]');
  if (!button) return;
  passwordUser = button.getAttribute('data-reset');
  document.getElementById('passwordUserName').textContent = button.getAttribute('data-name');
  resetPasswordForm.reset();
  clearError(resetPasswordForm);
  resetPasswordForm.querySelector('button[type="submit"]').disabled = false;
  passwordDialog.showModal();
});

resetPasswordForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearError(resetPasswordForm);
  const data = new FormData(resetPasswordForm);
  if (!passwordUser) return;
  const button = resetPasswordForm.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    await api(`/api/admin/users/${encodeURIComponent(passwordUser)}/reset-password`, {
      method: 'POST',
      body: { password: data.get('password') },
    });
    passwordDialog.close();
    toast('Пароль пользователя обновлён.');
  } catch (error) {
    formError(resetPasswordForm, error.message);
    button.disabled = false;
  }
});

pairForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  clearError(pairForm);
  if (!pairEventId) return;
  if (pairFirst.value === pairSecond.value) {
    formError(pairForm, 'Выберите двух разных участников.');
    return;
  }
  const button = pairForm.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    await api(`/api/admin/events/${encodeURIComponent(pairEventId)}/draw`, {
      method: 'POST',
      body: { fixedPairs: [[pairFirst.value, pairSecond.value]] },
    });
    pairDialog.close();
    await loadOverview();
    toast('Пара скреплена. Остальные участники разыграны.');
  } catch (error) {
    formError(pairForm, error.message);
    button.disabled = false;
  }
});

document.querySelectorAll('[data-close-dialog]').forEach((button) => {
  button.addEventListener('click', () => eventDialog.close());
});
document.querySelectorAll('[data-close-pair]').forEach((button) => {
  button.addEventListener('click', () => pairDialog.close());
});
document.querySelectorAll('[data-close-password]').forEach((button) => {
  button.addEventListener('click', () => passwordDialog.close());
});
[eventDialog, pairDialog, passwordDialog].forEach((dialog) => {
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
});

(async () => {
  try {
    const session = await api('/api/admin/session', { attempts: 10 });
    if (session.admin) {
      showPanel();
      await loadOverview();
    } else {
      showLogin();
    }
  } catch {
    showLogin();
  }
})();
