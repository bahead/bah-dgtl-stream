(() => {
  'use strict';
  // Путь по карточкам: фильм → режиссёр → фильм. Крестик и Esc возвращают на шаг назад, а не на главную.
  // Пользуются film-screen.js и person-screen.js. Запись: { type, key, title, shown(), show(), hide() }.
  const stack = [];
  const top = () => stack[stack.length - 1];
  // Все карточки закрыты — список под ними может обновиться
  const idle = () => setTimeout(() => window.dispatchEvent(new Event('stream-nav-idle')), 0);
  const nav = {
    push(entry) {
      const t = top();
      if (t && t.type === entry.type && t.key === entry.key) stack[stack.length - 1] = entry;
      else stack.push(entry);
      if (stack.length > 30) stack.splice(0, stack.length - 30);
    },
    prev: () => stack[stack.length - 2] || null,
    depth: () => stack.length,
    top,
    back() {
      const cur = stack.pop();
      const prev = top();
      if (!prev || prev.type !== cur?.type) cur?.hide();
      if (prev && !prev.shown()) prev.show();
      if (!prev) idle();
    },
    clear() { for (const e of stack.splice(0).reverse()) e.hide(); idle(); }
  };
  window.StreamNav = nav;

  // Общие мелочи для карточек
  const score10 = (x) => {
    const r = x?.userRating;
    if (typeof r !== 'number' || !Number.isFinite(r)) return null;
    return Math.max(1, Math.min(10, Math.round(x.userRatingScale === 10 || r > 5 ? r : r * 2)));
  };
  const NS = 'http://www.w3.org/2000/svg';
  const crown = (cls = '') => {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('class', ('gold-crown ' + cls).trim());
    s.setAttribute('role', 'img');
    s.setAttribute('aria-label', 'Золотой фонд');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', 'M3 7.6l4.6 3.7L12 4.5l4.4 6.8L21 7.6l-1.7 9.2H4.7zM5 18.6h14v1.9H5z');
    p.setAttribute('fill', 'currentColor');
    s.append(p);
    return s;
  };
  // Люди: 0 — никак, 1 — отмечен (звезда), 2 — любимый (корона). Любимый сильнее двигает подборку и приносит новинки.
  const LIST = { actor: 'actors', director: 'directors' };
  const same = (a, b) => { const m = window.BAHTaste?.matchPerson; return m ? m(a, b) : a === b; };
  const people = {
    level(name, role, prof = window.streamCatalog.peek()?.tasteProfile) {
      if ((prof?.topPeople || []).some((v) => same(name, v))) return 2;
      const keys = LIST[role] ? [LIST[role]] : Object.values(LIST);
      return keys.some((k) => (prof?.[k] || []).some((v) => same(name, v))) ? 1 : 0;
    },
    set(name, role, level) {
      const key = LIST[role] || 'actors';
      const drop = (l) => (l || []).filter((v) => !same(name, v));
      let p;
      window.streamCatalog.change((s) => {
        p = window.StreamProfile.normalize(s.tasteProfile || null, window.BAHTaste.data.profile);
        p[key] = level ? [...drop(p[key]), name] : drop(p[key]);
        p.topPeople = level === 2 ? [...drop(p.topPeople), name] : drop(p.topPeople);
        s.tasteProfile = p;
      });
      const who = role === 'director' ? 'режиссёр' : 'актёр';
      window.showAppToast?.(level === 2 ? `Любимый ${who}: ${name}` : level ? `Отмечен: ${name}` : `Отметка снята: ${name}`, 'info', 1800);
      window.dispatchEvent(new CustomEvent('stream-people', { detail: { name, role, level } }));
      window.dispatchEvent(new Event('stream-catalog-refresh'));
      if (level === 2) void window.streamLookup?.discoverPerson?.(name, role).then((r) => { if (r?.addedCount > 0) window.dispatchEvent(new Event('stream-catalog-refresh')); }).catch(() => {});
      return p;
    },
    // Две кнопки рядом: звезда и корона. Одна и та же пара на плитке, в карточке и на экране человека.
    buttons(name, role, { labels = false, prof } = {}) {
      const box = document.createElement('span');
      box.className = 'people-marks' + (labels ? ' has-labels' : '');
      const who = role === 'director' ? 'режиссёр' : 'актёр';
      // Сначала отклик и награда на лице, запись следом: от неё перерисовывается весь список, и корона падала бы на соседа
      let want = null, timer = 0;
      const store = () => { clearTimeout(timer); removeEventListener('pagehide', store); if (want === null) return; const n = want; want = null; people.set(name, role, n); sync(); };
      const choose = (n) => {
        const was = want ?? people.level(name, role);
        want = n; for (const b of bs) b.sync(n);
        dispatchEvent(new CustomEvent('stream-award', { detail: { name, level: n, was } }));
        clearTimeout(timer); timer = setTimeout(store, n > was ? (n === 2 ? 1120 : 860) : 420); addEventListener('pagehide', store);
      };
      const mk = (lv, cls, draw, text) => {
        const b = document.createElement('button');
        b.type = 'button'; b.className = cls;
        b.onclick = (e) => { e.stopPropagation(); const now = want ?? people.level(name, role); choose(now === lv ? (lv === 2 ? 1 : 0) : lv); };
        b.sync = (now) => {
          const on = now >= lv;
          b.setAttribute('aria-pressed', String(on));
          b.title = text(on);
          b.setAttribute('aria-label', b.title + ': ' + name);
          b.replaceChildren(draw(on), ...(labels ? [document.createTextNode(text(on))] : []));
        };
        box.append(b);
        return b;
      };
      const star = (on) => { const v = document.createElementNS(NS, 'svg'); v.setAttribute('viewBox', '0 0 24 24'); v.setAttribute('fill', on ? 'currentColor' : 'none'); v.setAttribute('stroke', 'currentColor'); v.setAttribute('stroke-width', '2'); v.setAttribute('stroke-linejoin', 'round'); const p = document.createElementNS(NS, 'path'); p.setAttribute('d', 'M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.1 6.6 20l1-6.1-4.4-4.3 6.1-.9z'); v.append(p); return v; };
      const bs = [
        mk(1, 'mark-star', star, (on) => (on ? 'Отмечен' : 'Отметить')),
        mk(2, 'mark-crown', () => crown(), (on) => (on ? 'Любимый ' + who : 'В любимые'))
      ];
      const sync = (from) => { const now = people.level(name, role, from); for (const b of bs) b.sync(now); };
      sync(prof);
      return box;
    }
  };

  // Поле поиска с крестиком: видно, только когда есть текст. Esc делает то же.
  const clearable = (input) => {
    const box = document.createElement('span');
    box.className = 'search-box';
    const x = document.createElement('button');
    x.type = 'button'; x.className = 'search-clear'; x.textContent = '×';
    x.title = 'Стереть (Esc)'; x.setAttribute('aria-label', 'Стереть поиск');
    const wipe = () => { input.value = ''; input.dispatchEvent(new Event('input', { bubbles: true })); input.focus(); };
    x.onclick = wipe;
    input.addEventListener('keydown', (e) => { if (e.key === 'Escape' && input.value) { e.preventDefault(); e.stopPropagation(); wipe(); } });
    box.append(input, x);
    return box;
  };
  // Удалённая карточка возвращается целиком: оценка, избранное.
  const restoreCard = (id) => {
    try {
      const it = window.streamCatalog.restore(id);
      window.dispatchEvent(new Event('stream-catalog-refresh'));
      window.showAppToast?.('Вернул: ' + (it.localizedTitle || it.title), 'ok', 3600, { label: 'Открыть', fn: () => window.StreamFilm.open(it.id) });
      return it;
    } catch (e) { window.showAppToast?.(e.message, 'error'); return null; }
  };
  const removed = (x) => window.showAppToast?.('Удалено: ' + (x.localizedTitle || x.title), 'info', 9000, { label: 'Вернуть', fn: () => restoreCard(x.id) });

  // Первая настоящая фотография из списка: нет файла или заглушка — берём следующую.
  // Картинка не пришла за 3 секунды — пробуем следующую, а её адрес минуту держим последним в очереди.
  const slow = new Map(), hostOf = (s) => { try { return new URL(s).host; } catch { return ''; } };
  const isSlow = (s) => (slow.get(hostOf(s)) || 0) > Date.now();
  const missed = new Set(); // картинки, которые не дождались сети: пробуем ещё раз, когда связь вернулась
  window.streamLookup?.onNet?.((s) => { if (!s.tmdbimg && !s.ru) return; slow.clear(); const again = [...missed]; missed.clear(); again.forEach((f) => f()); });
  const firstPhoto = (list, done, none) => {
    if (list.some(Boolean) && missed.size < 400) { const own = none; none = () => { missed.add(() => firstPhoto(list, done, own)); own?.(); }; }
    const rest = [...new Set(list.filter(Boolean))].sort((a, b) => Number(isSlow(a)) - Number(isSlow(b)));
    let found = false;
    const waiting = new Set();
    const step = () => {
      if (found) return;
      const src = rest.shift();
      if (!src) return none?.();
      let moved = false;
      const next = (late) => { if (moved || found) return; moved = true; clearTimeout(timer); if (late) { slow.set(hostOf(src), Date.now() + 60000); setTimeout(() => { if (!found && !im.complete) im.src = ''; }, 9000); } step(); }; // зависший запрос не держим вечно
      const timer = setTimeout(next, isSlow(src) ? 1200 : 3000, true);
      const im = document.createElement('img');
      im.alt = ''; im.referrerPolicy = 'no-referrer';
      im.onload = () => { if (found) return; if (window.StreamKit.isStub(im)) return next(); found = true; clearTimeout(timer); slow.delete(hostOf(src)); waiting.delete(im); for (const o of waiting) o.src = ''; done(im, src); }; // остальные больше не ждём
      im.onerror = () => next(true);
      waiting.add(im);
      im.src = src;
    };
    step();
  };

  window.StreamKit = {
    firstPhoto,
    clearable,
    restoreCard,
    removed,
    people,
    score10,
    isGold: (x) => score10(x) === 10,
    crown,
    // Кинопоиск вместо отсутствующей картинки отдаёт свой логотип 208×304 — считаем, что картинки нет.
    isStub: (im) => im.naturalWidth < 60 || (im.naturalWidth === 208 && im.naturalHeight === 304)
  };
})();
