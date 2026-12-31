(() => {
  'use strict';
  // Вкладка «Устройства» в настройках: код для телефона, состояние обмена, разрыв связи. Работу делает sync-desktop.cjs.
  const api = window.streamSync, stage = document.querySelector('.settings-stage'), bar = document.querySelector('.settings-tabs');
  if (!api || !stage || !bar) return;
  const make = (t, v, c) => { const e = document.createElement(t); if (v !== undefined) e.textContent = v; if (c) e.className = c; return e; };
  const button = (v, fn, c) => { const b = make('button', v, c); b.type = 'button'; b.onclick = fn; return b; };
  const sec = make('section', undefined, 'sync-panel hidden');
  sec.setAttribute('aria-label', 'Устройства');
  stage.append(sec);
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'только что' : m < 60 ? `${m} мин назад` : new Date(t).toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }); };
  const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c);
  let offer = null, tick = 0, open = false;

  function qr(url) {
    const q = window.qrcode(0, 'M');
    q.addData(url); q.make();
    const n = q.getModuleCount(), NS = 'http://www.w3.org/2000/svg', v = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x + 3} ${y + 3}h1v1h-1z`;
    v.setAttribute('viewBox', `0 0 ${n + 6} ${n + 6}`); v.setAttribute('role', 'img'); v.setAttribute('aria-label', 'QR-код страницы приложения'); v.setAttribute('shape-rendering', 'crispEdges');
    p.setAttribute('d', d); p.setAttribute('fill', '#111318'); v.append(p);
    return v;
  }
  async function act(b, fn) {
    const was = b.textContent;
    b.disabled = true; b.textContent = 'Секунду…';
    try { await fn(); await paint(); } catch (e) { b.disabled = false; b.textContent = was; say(e.message, true); }
  }
  const say = (t, bad) => { const m = sec.querySelector('.sync-note'); if (m) { m.textContent = t; m.classList.toggle('is-bad', !!bad); } };

  async function paint() {
    clearInterval(tick);
    const s = await api.status();
    const head = make('div', undefined, 'sync-head');
    head.append(make('h2', s.linked ? 'История общая с телефоном' : 'Одна история на всех устройствах'),
      make('p', s.linked ? `${s.films} ${plural(s.films, 'фильм', 'фильма', 'фильмов')} с твоими отметками${s.at ? ' · обмен ' + ago(s.at) : ''}` : 'Просмотренное, избранное, оценки и любимые актёры. Без регистрации, почты и пароля', 'sync-sub'));
    const body = make('div', undefined, 'sync-body');
    if (offer && offer.until > Date.now()) {
      const card = make('div', undefined, 'sync-offer'), pic = make('div', undefined, 'sync-qr'), text = make('div', undefined, 'sync-steps');
      pic.append(qr(offer.url));
      const left = make('span', '', 'sync-left');
      const show = () => { const n = Math.max(0, Math.round((offer.until - Date.now()) / 1000)); left.textContent = n ? `Действует ещё ${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}, срабатывает один раз` : 'Код устарел'; if (!n) { offer = null; void paint(); } };
      const list = make('ol');
      list.append(make('li', 'Наведи камеру телефона на QR и открой страницу'), make('li', 'Поставь STREAM: кнопка на странице подскажет как'), make('li', 'В приложении открой «Ещё» → «Устройства» и введи код'));
      text.append(make('span', 'Код для телефона', 'sync-label'), make('strong', offer.code, 'sync-code'), left, list);
      card.append(pic, text); body.append(card); show();
      tick = setInterval(show, 1000);
    }
    const row = make('div', undefined, 'sync-row');
    const code = button(s.linked ? 'Подключить ещё устройство' : 'Подключить телефон', () => act(code, async () => { offer = await api.code(); }), 'primary');
    if (!offer) row.append(code);
    if (s.linked) {
      const now = button('Обменяться сейчас', () => act(now, () => api.run()));
      const off = button('Разорвать связь', async () => {
        if (await window.StreamConfirm('Отметки останутся и здесь, и на телефоне, но перестанут ходить между ними. Копия на сервере сотрётся.', { title: 'Разорвать связь?', confirmLabel: 'Разорвать' })) act(off, async () => { offer = null; await api.wipe(); });
      });
      row.append(now, off);
    } else if (!offer) {
      const f = make('form', undefined, 'sync-join'), i = make('input'), b = make('button', 'Ввести');
      i.placeholder = 'Код с другого устройства'; i.maxLength = 12; i.autocomplete = 'off'; i.spellcheck = false; i.setAttribute('aria-label', 'Код с другого устройства');
      f.onsubmit = (e) => { e.preventDefault(); act(b, () => api.join(i.value)); };
      f.append(i, b); row.append(f);
    }
    const note = make('p', s.error ? s.error : 'На сервере лежит зашифрованная копия: прочитать её может только твоё устройство', 'sync-note' + (s.error ? ' is-bad' : ''));
    note.setAttribute('role', 'status');
    sec.replaceChildren(head, body, row, note);
  }

  const tab = button('Устройства', () => {
    for (const n of stage.children) n.classList.toggle('hidden', n !== sec);
    for (const b of bar.children) { b.classList.toggle('active', b === tab); b.setAttribute('aria-selected', String(b === tab)); }
    open = true; void paint();
  }, 'settings-tab-btn');
  tab.setAttribute('role', 'tab'); tab.dataset.settingsTab = 'devices';
  bar.addEventListener('click', (e) => { const b = e.target.closest('.settings-tab-btn'); if (b && b !== tab) close(); }, true);
  const close = () => { open = false; clearInterval(tick); sec.classList.add('hidden'); tab.classList.remove('active'); tab.setAttribute('aria-selected', 'false'); };
  const before = go;
  go = function (t) { close(); return before(t); };
  bar.append(tab);
  api.onChange(() => { window.dispatchEvent(new Event('stream-catalog-refresh')); if (open) void paint(); });
})();
