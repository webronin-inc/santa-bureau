/* Публичные события на главной + состояние аккаунта */

const eventsRoot = document.getElementById('cloudEvents');
const accountLink = document.querySelector('[data-account-link]');
const accountLabel = document.querySelector('[data-account-label]');
let currentUser = null;
let events = [];

const escMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => escMap[char]);

function fmtDate(value) {
  if (!value) return 'Дата уточняется';
  const [year, month, day] = String(value).split('-').map(Number);
  const date = new Date(year, (month || 1) - 1, day || 1, 12);
  if (Number.isNaN(date.getTime())) return 'Дата уточняется';
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(date);
}

function plural(n, forms) {
  const abs = Math.abs(n) % 100;
  const last = abs % 10;
  if (abs > 10 && abs < 20) return forms[2];
  if (last > 1 && last < 5) return forms[1];
  if (last === 1) return forms[0];
  return forms[2];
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
        const error = new Error(data.error || 'Не удалось выполнить запрос.');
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

function updateHeader() {
  if (!accountLink || !accountLabel) return;
  if (currentUser) {
    accountLabel.textContent = currentUser.firstName || 'Кабинет';
    accountLink.setAttribute('aria-label', 'Личный кабинет');
  } else {
    accountLabel.textContent = 'Войти';
    accountLink.setAttribute('aria-label', 'Войти в личный кабинет');
  }
}

function renderEvents() {
  if (!eventsRoot) return;
  if (!events.length) {
    eventsRoot.innerHTML = `
      <div class="cloud-empty">
        <span class="seal" aria-hidden="true">S<small>2027</small></span>
        <h3>Пока ни одного дела</h3>
        <p>Администратор ещё не создал событие. Загляните позже — или откройте админ-панель, если вы администратор.</p>
        <a class="btn btn--ghost btn--small" href="admin.html">Админ-панель</a>
      </div>`;
    return;
  }
  eventsRoot.innerHTML = events.map((event) => {
    const isOpen = event.state === 'open';
    const joined = event.joined;
    let action = '';
    if (isOpen) {
      if (joined) action = `<a class="btn btn--ghost btn--small" href="account.html">Вы в деле ${String.fromCharCode(8594)}</a>`;
      else if (currentUser) action = `<button class="btn btn--gold btn--small" type="button" data-join="${event.id}">Присоединиться</button>`;
      else action = `<a class="btn btn--gold btn--small" href="account.html?next=${encodeURIComponent(`/?join=${event.id}`)}">Войти и присоединиться</a>`;
    } else {
      action = joined
        ? `<a class="btn btn--ghost btn--small" href="account.html">Открыть кабинет</a>`
        : '<span class="cloud-badge cloud-badge--closed">Жеребьёвка проведена</span>';
    }
    const initials = event.participants.slice(0, 5).map((p) => {
      const parts = String(p.name).trim().split(/\s+/);
      return `<span class="avatar" title="${esc(p.name)}">${esc(parts.map((part) => part[0]).slice(0, 2).join(''))}</span>`;
    }).join('');
    const extra = Math.max(0, event.participantCount - 5);
    return `
      <article class="cloud-event">
        <span class="cloud-event__spark" aria-hidden="true">✦</span>
        <span class="cloud-event__ribbon" aria-hidden="true"></span>
        <span class="cloud-event__snow" aria-hidden="true"></span>
        <div class="cloud-event__top">
          <span class="cloud-badge ${isOpen ? 'cloud-badge--open' : 'cloud-badge--closed'}">${isOpen ? 'Идёт набор' : 'Жеребьёвка проведена'}</span>
          <span class="cloud-event__code">Дело № ${esc(event.code)}</span>
        </div>
        <h3>${esc(event.title)}</h3>
        <p class="cloud-event__message">${esc(event.message || 'Новогоднее дело бюро. Подарок обязателен, разоблачение — нет.')}</p>
        <div class="cloud-event__facts">
          <div class="cloud-event__fact">
            <span>Дата</span>
            <strong>${fmtDate(event.date)}</strong>
          </div>
          <div class="cloud-event__fact">
            <span>Взнос</span>
            <strong>${esc(event.budget || 'Без ограничений')}</strong>
          </div>
          ${event.place ? `<div class="cloud-event__fact"><span>Место</span><strong>${esc(event.place)}</strong></div>` : ''}
        </div>
        <div class="cloud-event__bottom">
          <div class="cloud-event__people">
            <div class="avatars">${initials}${extra ? `<span class="avatar avatar--more">+${extra}</span>` : ''}</div>
            <span>${event.participantCount} ${plural(event.participantCount, ['участник', 'участника', 'участников'])}</span>
          </div>
          ${action}
        </div>
      </article>`;
  }).join('');
}

function openJoinDialog(eventId) {
  const event = events.find((item) => item.id === eventId);
  if (!event || !currentUser) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'cloud-dialog';
  dialog.innerHTML = `
    <div class="cloud-dialog__panel">
      <button class="cloud-dialog__close" type="button" aria-label="Закрыть">×</button>
      <span class="cloud-dialog__eyebrow">Присоединение к делу</span>
      <h2>${esc(event.title)}</h2>
      <p>Расскажите, что вы любите. Эти пожелания увидит только ваш Тайный Санта.</p>
      <form class="cloud-form" method="dialog">
        <label class="field field--dark">
          <span>Ваши пожелания</span>
          <textarea name="wishlist" maxlength="1200" minlength="2" rows="4" placeholder="Книги, кофе, странные настольные игры…" required></textarea>
        </label>
        <p class="form-error" role="alert"></p>
        <div class="cloud-dialog__actions">
          <button class="btn btn--gold" type="submit">Вступить в дело</button>
          <button class="btn btn--ghost" type="button" data-close>Отмена</button>
        </div>
      </form>
    </div>`;
  document.body.appendChild(dialog);
  dialog.showModal();
  const close = () => { dialog.close(); dialog.remove(); };
  dialog.querySelector('.cloud-dialog__close').addEventListener('click', close);
  dialog.querySelector('[data-close]').addEventListener('click', close);
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) close();
  });
  dialog.querySelector('form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const error = form.querySelector('.form-error');
    const button = form.querySelector('button[type="submit"]');
    const wishlist = form.elements.wishlist.value.trim();
    if (wishlist.length < 2) {
      error.textContent = 'Добавьте хотя бы одно пожелание, чтобы вступить в дело.';
      error.classList.add('is-visible');
      form.elements.wishlist.focus();
      return;
    }
    button.disabled = true;
    error.classList.remove('is-visible');
    try {
      await api(`/api/events/${encodeURIComponent(eventId)}/join`, {
        method: 'POST',
        body: { wishlist },
      });
      const joinedEvent = events.find((item) => item.id === eventId);
      if (joinedEvent) {
        joinedEvent.joined = true;
        joinedEvent.participantCount += 1;
        renderEvents();
      }
      close();
      await refresh();
      window.showToast?.('Вы в деле. Конверт появится после жеребьёвки.');
    } catch (err) {
      error.textContent = err.message;
      error.classList.add('is-visible');
      button.disabled = false;
    }
  });
}

async function refresh() {
  const [session, list] = await Promise.all([
    api('/api/auth/session', { attempts: 8 }),
    api('/api/events', { attempts: 8 }),
  ]);
  currentUser = session.user;
  events = list.events || [];
  updateHeader();
  renderEvents();
}

if (eventsRoot) {
  eventsRoot.addEventListener('click', (event) => {
    const button = event.target.closest('[data-join]');
    if (button) openJoinDialog(button.getAttribute('data-join'));
  });
  refresh().then(() => {
    const params = new URLSearchParams(location.search);
    const joinId = params.get('join');
    if (joinId && currentUser) {
      const exists = events.some((e) => e.id === joinId && e.state === 'open' && !e.joined);
      if (exists) openJoinDialog(joinId);
    }
  }).catch(() => {
    eventsRoot.innerHTML = '<div class="cloud-empty"><p>Не удалось загрузить события. Обновите страницу.</p></div>';
  });
}
