/* Личный кабинет: регистрация, вход, события и конверты */

const root = document.getElementById('accountApp');
const toastEl = document.getElementById('toast');
let toastTimer = null;
let cabinetData = null;
let cabinetJson = '';
let autoRefreshTimer = null;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const escMap = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => escMap[char]);

function toast(message) {
  clearTimeout(toastTimer);
  toastEl.textContent = message;
  toastEl.classList.add('is-visible');
  toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 3600);
}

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

function safeNext() {
  const next = new URLSearchParams(location.search).get('next');
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '';
}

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

function stopAutoRefresh() {
  if (autoRefreshTimer) {
    clearInterval(autoRefreshTimer);
    autoRefreshTimer = null;
  }
}

function startAutoRefresh() {
  if (autoRefreshTimer) return;
  autoRefreshTimer = setInterval(async () => {
    if (document.hidden) return;
    if (document.activeElement?.matches('textarea, input, select')) return;
    if (root.querySelector('[data-open-envelope]:disabled, [data-save-wish]:disabled, [data-leave]:disabled')) return;
    try {
      const data = await api('/api/me', { attempts: 4 });
      const next = JSON.stringify(data);
      if (next !== cabinetJson) {
        cabinetJson = next;
        renderCabinet(data);
      }
    } catch {
      // Сеть/сон Layero: не трогаем уже открытый кабинет.
    }
  }, 12000);
}

function renderAuth(active = 'login') {
  stopAutoRefresh();
  root.innerHTML = `
    <section class="account-auth container">
      <div class="account-auth__intro">
        <div class="eyebrow"><span class="eyebrow__dot"></span> Личное дело · 2027</div>
        <h1>Войдите<br><em>в свой кабинет</em></h1>
        <p>Здесь появятся события, ваши пожелания и запечатанные конверты. Регистрация занимает полминуты.</p>
        <div class="account-benefits">
          <span>${'✦'} Один аккаунт для всех событий</span>
          <span>${'✦'} Получатель виден только вам</span>
          <span>${'✦'} Пожелания можно менять до жеребьёвки</span>
        </div>
      </div>
      <div class="paper account-auth__paper">
        <div class="paper__top">
          <span>Форма доступа</span>
          <span class="paper__stamp">${active === 'login' ? 'Вход' : 'Регистрация'}</span>
        </div>
        <div class="account-tabs" role="tablist">
          <button class="account-tab ${active === 'login' ? 'is-active' : ''}" type="button" data-auth-tab="login">Вход</button>
          <button class="account-tab ${active === 'register' ? 'is-active' : ''}" type="button" data-auth-tab="register">Регистрация</button>
        </div>
        <form class="paper__form account-form" id="loginForm" ${active === 'login' ? '' : 'hidden'}>
          <div class="field">
            <label for="loginSurname">Фамилия</label>
            <input id="loginSurname" name="surname" type="text" autocomplete="family-name" placeholder="Шмалий" required>
          </div>
          <div class="field">
            <label for="loginFirstName">Имя</label>
            <input id="loginFirstName" name="firstName" type="text" autocomplete="given-name" placeholder="Яна" required>
          </div>
          <div class="field">
            <label for="loginPassword">Пароль</label>
            <input id="loginPassword" name="password" type="password" autocomplete="current-password" placeholder="••••••••" required>
          </div>
          <p class="form-error" role="alert"></p>
          <button class="paper__submit" type="submit"><span>Войти</span>${'→'}</button>
          <p class="paper__foot">Нет аккаунта? <button class="account-inline-link" type="button" data-auth-tab="register">Зарегистрируйтесь</button></p>
        </form>
        <form class="paper__form account-form" id="registerForm" ${active === 'register' ? '' : 'hidden'}>
          <div class="field-row">
            <div class="field">
              <label for="regSurname">Фамилия</label>
              <input id="regSurname" name="surname" type="text" autocomplete="family-name" placeholder="Шмалий" required>
            </div>
            <div class="field">
              <label for="regFirstName">Имя</label>
              <input id="regFirstName" name="firstName" type="text" autocomplete="given-name" placeholder="Яна" required>
            </div>
          </div>
          <div class="field">
            <label for="regPassword">Пароль <em>минимум 8 символов</em></label>
            <input id="regPassword" name="password" type="password" autocomplete="new-password" placeholder="••••••••" minlength="8" required>
          </div>
          <div class="field">
            <label for="regPasswordConfirm">Повторите пароль</label>
            <input id="regPasswordConfirm" name="passwordConfirm" type="password" autocomplete="new-password" placeholder="••••••••" minlength="8" required>
          </div>
          <p class="form-error" role="alert"></p>
          <button class="paper__submit" type="submit"><span>Создать аккаунт</span>${'→'}</button>
          <p class="paper__foot">Уже есть аккаунт? <button class="account-inline-link" type="button" data-auth-tab="login">Войти</button></p>
        </form>
      </div>
    </section>`;

  root.querySelectorAll('[data-auth-tab]').forEach((button) => {
    button.addEventListener('click', () => renderAuth(button.getAttribute('data-auth-tab')));
  });

  const loginForm = document.getElementById('loginForm');
  const registerForm = document.getElementById('registerForm');
  bindAuthForm(loginForm, '/api/auth/login');
  bindAuthForm(registerForm, '/api/auth/register');
  setTimeout(() => root.querySelector(active === 'login' ? '#loginSurname' : '#regSurname')?.focus(), 80);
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

function bindAuthForm(form, endpoint) {
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearError(form);
    const data = new FormData(form);
    const payload = Object.fromEntries(data.entries());
    if (!payload.surname?.trim() || !payload.firstName?.trim()) {
      formError(form, 'Укажите фамилию и имя.');
      return;
    }
    if (!payload.password || payload.password.length < 8) {
      formError(form, 'Пароль должен быть не короче 8 символов.');
      return;
    }
    if (endpoint.endsWith('register') && payload.password !== payload.passwordConfirm) {
      formError(form, 'Пароли не совпадают.');
      return;
    }
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true;
    try {
      await api(endpoint, { method: 'POST', body: payload });
      const next = safeNext();
      if (next) {
        location.href = next;
      } else {
        await loadCabinet();
      }
    } catch (error) {
      formError(form, error.message);
      button.disabled = false;
    }
  });
}

function envelopeStage(revealed, event) {
  const recipient = revealed ? event.envelope.recipient : null;
  return `
    <div class="envelope-stage ${revealed ? 'is-open' : ''}">
      <span class="envelope__glow" aria-hidden="true"></span>
      <span class="envelope__snow" aria-hidden="true"></span>
      <div class="envelope__back"></div>
      <div class="envelope__letter">
        ${revealed ? `
          <span class="envelope__letter-label">Кому дарить</span>
          <strong class="envelope__letter-name">${esc(recipient.name)}</strong>
          <div class="envelope__wishes">
            <span>Пожелания</span>
            <p>${esc(recipient.wishlist || 'Пожелания не указаны. Доверьтесь интуиции.')}</p>
          </div>
          <span class="envelope__letter-sign">Тайный Санта · 2027</span>
        ` : `
          <span class="envelope__letter-label">Секретное послание</span>
          <strong class="envelope__letter-name">Тайный Санта</strong>
          <span class="envelope__letter-sign">2027</span>
        `}
      </div>
      <div class="envelope__front"></div>
      <div class="envelope__flap"></div>
      <span class="envelope__seal">S<small>2027</small></span>
      <span class="envelope__spark envelope__spark--one" aria-hidden="true">✦</span>
      <span class="envelope__spark envelope__spark--two" aria-hidden="true">✦</span>
    </div>`;
}

function renderEventCard(event) {
  const open = event.state === 'open';
  const ready = event.envelope?.ready;
  const revealed = Boolean(event.envelope?.revealed);
  return `
    <article class="account-event">
      <span class="account-event__spark" aria-hidden="true">✦</span>
      <span class="account-event__snow" aria-hidden="true"></span>
      <div class="account-event__head">
        <span class="cloud-badge ${open ? 'cloud-badge--open' : 'cloud-badge--closed'}">${open ? 'Идёт набор' : 'Жеребьёвка проведена'}</span>
        <span class="account-event__code">№ ${esc(event.code)}</span>
      </div>
      <h3>${esc(event.title)}</h3>
      <div class="account-event__facts">
        <div><span>Дата</span><strong>${fmtDate(event.date)}</strong></div>
        <div><span>Взнос</span><strong>${esc(event.budget || 'Без ограничений')}</strong></div>
        ${event.place ? `<div><span>Место</span><strong>${esc(event.place)}</strong></div>` : ''}
      </div>
      ${event.message ? `<p class="account-event__message">${esc(event.message)}</p>` : ''}
      ${open ? `
        <label class="field field--dark account-wish">
          <span>Мои пожелания</span>
          <textarea data-wishlist="${event.id}" maxlength="1200" rows="3" placeholder="Книги, кофе, странные настольные игры…">${esc(event.wishlist || '')}</textarea>
        </label>
        <div class="account-event__actions">
          <button class="btn btn--gold btn--small" type="button" data-save-wish="${event.id}">Сохранить пожелания</button>
          <button class="btn btn--ghost btn--small" type="button" data-leave="${event.id}">Выйти из дела</button>
        </div>` : ready ? `
        <div class="account-envelope ${revealed ? 'is-open' : ''}" data-envelope="${event.id}">
          ${envelopeStage(revealed, event)}
          <div class="account-envelope__body">
            ${revealed ? `
              <span class="account-envelope__label">Конверт вскрыт</span>
              <strong>Кому дарить: ${esc(event.envelope.recipient.name)}</strong>
              <p>Пожелания — в письме выше. Храните тайну до вручения.</p>
            ` : `
              <span class="account-envelope__label">Конверт запечатан</span>
              <strong>Имя получателя внутри</strong>
              <p>Вскрывайте, когда будете готовы узнать, кому дарить подарок.</p>
              <button class="btn btn--gold btn--small" type="button" data-open-envelope="${event.id}">Вскрыть конверт</button>
            `}
          </div>
        </div>` : event.state === 'drawn' ? `
        <div class="account-envelope account-envelope--empty">
          <div class="account-envelope__body">
            <span class="account-envelope__label">Жеребьёвка проведена</span>
            <strong>Конверт не сформирован</strong>
            <p>Получатель не назначен. Напишите администратору — он перетасует конверты.</p>
            <button class="btn btn--ghost btn--small" type="button" data-refresh-cabinet>Проверить снова</button>
          </div>
        </div>` : `
        <div class="account-envelope account-envelope--waiting">
          <div class="account-envelope__body">
            <span class="account-envelope__label">Конверт пока пуст</span>
            <strong>Ждём жеребьёвку</strong>
            <p>Администратор ещё не провёл жеребьёвку. Кнопка вскрытия появится здесь после неё.</p>
          </div>
        </div>`}
    </article>`;
}

function renderCabinet(data) {
  cabinetData = data;
  cabinetJson = JSON.stringify(data);
  const user = data.user;
  const events = data.events || [];
  root.innerHTML = `
    <section class="account-cabinet container">
      <div class="account-cabinet__head">
        <div>
          <div class="eyebrow"><span class="eyebrow__dot"></span> Личный кабинет</div>
          <h1>${esc(user.surname)}<br><em>${esc(user.firstName)}</em></h1>
          <p>Ваш профиль и новогодние дела. Конверт появляется здесь после жеребьёвки.</p>
        </div>
        <div class="account-cabinet__actions">
          <button class="btn btn--ghost btn--small" type="button" data-refresh-cabinet>Обновить</button>
          <a class="btn btn--ghost btn--small" href="index.html#events">Все события</a>
          <button class="btn btn--ghost btn--small" type="button" data-logout>Выйти</button>
        </div>
      </div>

      <div class="account-grid">
        <div>
          <div class="account-section-head">
            <h2>Мои события <span>${events.length}</span></h2>
            <p>Участвуйте в нескольких делах одновременно.</p>
          </div>
          ${events.length ? `<div class="account-events">${events.map(renderEventCard).join('')}</div>` : `
            <div class="cloud-empty account-empty">
              <span class="seal" aria-hidden="true">S<small>2027</small></span>
              <h3>Вы пока не в деле</h3>
              <p>Выберите открытое событие на главной и добавьте пожелания.</p>
              <a class="btn btn--gold btn--small" href="index.html#events">К событиям</a>
            </div>`}
        </div>
        <aside class="account-side">
          <div class="account-profile">
            <span class="account-profile__label">Профиль</span>
            <strong>${esc(user.fullName)}</strong>
            <span>Логин: ${esc(user.surname)} + ${esc(user.firstName)}</span>
            <span>С нами с ${fmtDate(user.createdAt.slice(0, 10))}</span>
          </div>
          <form class="account-password" id="passwordForm">
            <h3>Сменить пароль</h3>
            <div class="field field--dark">
              <label for="currentPassword">Текущий пароль</label>
              <input id="currentPassword" name="currentPassword" type="password" autocomplete="current-password" required>
            </div>
            <div class="field field--dark">
              <label for="newPassword">Новый пароль</label>
              <input id="newPassword" name="newPassword" type="password" autocomplete="new-password" minlength="8" required>
            </div>
            <div class="field field--dark">
              <label for="newPasswordConfirm">Повторите пароль</label>
              <input id="newPasswordConfirm" name="newPasswordConfirm" type="password" autocomplete="new-password" minlength="8" required>
            </div>
            <p class="form-error" role="alert"></p>
            <button class="btn btn--ghost btn--small" type="submit">Обновить пароль</button>
          </form>
        </aside>
      </div>
    </section>`;

  startAutoRefresh();

  root.querySelectorAll('[data-refresh-cabinet]').forEach((button) => {
    button.addEventListener('click', async () => {
      button.disabled = true;
      button.textContent = 'Обновляем…';
      try {
        await loadCabinet();
        toast('Кабинет обновлён.');
      } catch (error) {
        toast(error.message);
        button.disabled = false;
        button.textContent = 'Обновить';
      }
    });
  });

  root.querySelector('[data-logout]').addEventListener('click', async () => {
    stopAutoRefresh();
    try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* ignore */ }
    renderAuth('login');
    toast('Вы вышли из кабинета.');
  });

  root.querySelectorAll('[data-open-envelope]').forEach((button) => {
    button.addEventListener('click', async () => {
      const eventId = button.getAttribute('data-open-envelope');
      const envelope = button.closest('.account-envelope');
      envelope?.classList.add('is-opening');
      button.disabled = true;
      button.textContent = 'Вскрываем…';
      try {
        const [result] = await Promise.all([
          api(`/api/me/events/${encodeURIComponent(eventId)}/reveal`, { method: 'POST' }),
          sleep(850),
        ]);
        const event = cabinetData?.events?.find((item) => item.id === eventId);
        if (event) {
          event.envelope = { ready: true, revealed: true, recipient: result.recipient };
          renderCabinet(cabinetData);
        } else {
          await loadCabinet();
        }
        toast('Конверт вскрыт. Только никому.');
      } catch (error) {
        envelope?.classList.remove('is-opening');
        toast(error.message);
        button.disabled = false;
        button.textContent = 'Вскрыть конверт';
      }
    });
  });

  root.querySelectorAll('[data-save-wish]').forEach((button) => {
    button.addEventListener('click', async () => {
      const id = button.getAttribute('data-save-wish');
      const field = root.querySelector(`[data-wishlist="${id}"]`);
      button.disabled = true;
      try {
        await api(`/api/events/${encodeURIComponent(id)}/wishlist`, {
          method: 'PATCH',
          body: { wishlist: field.value },
        });
        toast('Пожелания сохранены. Ваш Санта увидит их после жеребьёвки.');
      } catch (error) {
        toast(error.message);
      } finally {
        button.disabled = false;
      }
    });
  });

  root.querySelectorAll('[data-leave]').forEach((button) => {
    button.addEventListener('click', async () => {
      if (!window.confirm('Выйти из этого дела? Пожелания будут удалены.')) return;
      try {
        await api(`/api/events/${encodeURIComponent(button.getAttribute('data-leave'))}/leave`, { method: 'POST' });
        await loadCabinet();
        toast('Вы вышли из дела.');
      } catch (error) {
        toast(error.message);
      }
    });
  });

  document.getElementById('passwordForm').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const error = form.querySelector('.form-error');
    error.classList.remove('is-visible');
    const data = new FormData(form);
    if (data.get('newPassword') !== data.get('newPasswordConfirm')) {
      error.textContent = 'Пароли не совпадают.';
      error.classList.add('is-visible');
      return;
    }
    try {
      await api('/api/me/password', {
        method: 'POST',
        body: { currentPassword: data.get('currentPassword'), newPassword: data.get('newPassword') },
      });
      form.reset();
      toast('Пароль обновлён.');
    } catch (err) {
      error.textContent = err.message;
      error.classList.add('is-visible');
    }
  });
}

async function loadCabinet() {
  const data = await api('/api/me', { attempts: 8 });
  renderCabinet(data);
}

function renderConnectionError(message) {
  stopAutoRefresh();
  root.innerHTML = `
    <section class="account-auth container">
      <div class="account-auth__intro">
        <div class="eyebrow"><span class="eyebrow__dot"></span> Личный кабинет</div>
        <h1>Кабинет<br><em>просыпается</em></h1>
        <p>Сервер отвечает не сразу после простоя. Ваша сессия сохранена — это не выход из аккаунта.</p>
        <div class="account-benefits">
          <span>${'✦'} Не нужно вводить пароль заново</span>
          <span>${'✦'} Подождите пару секунд и повторите</span>
        </div>
      </div>
      <div class="paper account-auth__paper">
        <div class="paper__top"><span>Связь с бюро</span><span class="paper__stamp">Ожидание</span></div>
        <h2 class="account-connection-title">Не удалось загрузить кабинет</h2>
        <p class="account-connection-text">${esc(message || 'Сервер ещё запускается.')}</p>
        <button class="paper__submit" type="button" data-retry>Попробовать снова</button>
      </div>
    </section>`;
  root.querySelector('[data-retry]').addEventListener('click', () => init());
}

async function init() {
  root.innerHTML = '<div class="cloud-loading"><span></span> Проверяем сессию…</div>';
  let session;
  try {
    session = await api('/api/auth/session', { attempts: 10 });
  } catch (error) {
    renderConnectionError(error.message);
    return;
  }
  if (!session.user) {
    renderAuth('login');
    return;
  }
  try {
    await loadCabinet();
  } catch (error) {
    renderConnectionError(error.message);
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden || !cabinetData || !root.querySelector('.account-cabinet')) return;
  loadCabinet().catch(() => {});
});

init();
