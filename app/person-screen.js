(() => {
  'use strict';
  // Экран человека: все его фильмы внутри приложения. Открывают film-screen.js (портреты) и другие экраны через window.StreamPerson.open(имя, роль).
  const make = (t, v, c) => { const e = document.createElement(t); if (v !== undefined) e.textContent = v; if (c) e.className = c; return e; };
  const button = (v, fn, c) => { const b = make('button', v, c); b.type = 'button'; b.onclick = fn; return b; };
  const ROLE = { actor: 'Актёр', director: 'Режиссёр', operator: 'Оператор' };
  const LIST = { actor: 'actors', director: 'directors' };
  const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c);
  const posterOf = (f) => (f.kpId ? `https://st.kp.yandex.net/images/film_iphone/iphone360_${Number(f.kpId)}.jpg` : f.poster || null);
  const best = (f) => f.imdb ?? f.kp ?? f.tm ?? 0;
  // Рейтинг с поправкой на число голосов: 9.0 от 300 человек не встаёт выше 8.4 от миллиона.
  const weight = (f) => (f.votes ? (f.votes * (f.imdb || 0) + 8000 * 6.4) / (f.votes + 8000) : f.kp ? f.kp - 0.6 : f.tm ? f.tm - 0.6 : 0);

  const dialog = make('dialog', undefined, 'person-screen');
  dialog.setAttribute('aria-label', 'Фильмография');
  document.body.append(dialog);
  const Nav = window.StreamNav, Kit = window.StreamKit;
  let ticket = 0, shownKey = null;
  const stepBack = () => (Nav.top()?.type === 'person' ? Nav.back() : hide());
  const hide = () => { ticket++; shownKey = null; if (dialog.open) dialog.close(); };
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); stepBack(); });
  dialog.addEventListener('close', () => { if (!dialog.open && shownKey) { shownKey = null; if (Nav.top()?.type === 'person') Nav.back(); } });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) { const b = dialog.getBoundingClientRect(); if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) stepBack(); } });
  const STAR = 'M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.1 6.6 20l1-6.1-4.4-4.3 6.1-.9z';
  const icon = (d, filled) => {
    const v = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    v.setAttribute('viewBox', '0 0 24 24'); v.setAttribute('aria-hidden', 'true');
    v.setAttribute('fill', filled ? 'currentColor' : 'none'); v.setAttribute('stroke', 'currentColor'); v.setAttribute('stroke-width', '2'); v.setAttribute('stroke-linejoin', 'round'); v.setAttribute('stroke-linecap', 'round');
    const p = document.createElementNS(v.namespaceURI, 'path'); p.setAttribute('d', d); v.append(p);
    return v;
  };

  // Быстрый ответ TMDB приходит без номеров IMDb и Кинопоиска — тогда узнаём фильм по названию и году, иначе он встаёт в список дважды.
  const plain = (t) => String(t || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]+/g, '');
  const same = (a, b) => {
    for (const k of ['imdbId', 'kpId', 'tmdbId']) if (a[k] && b[k]) return String(a[k]) === String(b[k]);
    if ((a.kind === 'Сериал') !== (b.kind === 'Сериал') || !a.year || !b.year || Math.abs(a.year - b.year) > 1) return false;
    const names = [plain(a.title), plain(a.original)].filter(Boolean);
    return [plain(b.title), plain(b.original)].some((n) => n && names.includes(n));
  };

  function fromCatalog(name) {
    const m = window.BAHTaste?.matchPerson;
    const has = (s) => String(s || '').split(',').some((v) => v.trim() && (m ? m(v.trim(), name) : v.trim() === name));
    return (window.streamCatalog.load()?.items || []).map((x) => {
      const rl = [has(x.actors) && 'actor', has(x.director) && 'director', has(x.facts?.dop) && 'operator'].filter(Boolean);
      return rl.length ? { imdbId: x.imdbId || null, kpId: x.kpId || null, tmdbId: x.tmdbId || null, title: x.localizedTitle || x.title, original: x.originalTitle || '', year: Number(x.year) || null, kind: x.kind, roles: rl, imdb: x.imdb ?? null, votes: x.imdbVotes || 0, kp: x.kp ?? null } : null;
    }).filter(Boolean);
  }

  async function open(name, role = 'actor', state = {}) {
    const my = ++ticket;
    const key = name + '|' + role;
    const st = { sort: 'year', only: 'all', role, scroll: 0, ...state };
    shownKey = key;
    Nav.push({ type: 'person', key, title: name, shown: () => dialog.open && shownKey === key, show: () => open(name, role, st), hide });
    dialog.onscroll = () => { if (shownKey === key) st.scroll = dialog.scrollTop; };
    dialog.replaceChildren();
    const head = make('header', undefined, 'person-head');
    const photo = make('div', name.split(/\s+/).map((w) => w[0]).slice(0, 2).join(''), 'person-photo');
    photo.dataset.face = name;
    window.StreamPeopleLive?.bind(photo);
    const who = make('div', undefined, 'person-who');
    const kicker = make('p', ROLE[role] || '', 'person-role');
    const sub = make('p', 'Собираю фильмы…', 'person-sub');
    sub.setAttribute('role', 'status');
    who.append(kicker, make('h2', name), sub, make('i', undefined, 'person-progress'));
    const acts = make('div', undefined, 'person-acts');
    if (LIST[role]) acts.append(Kit.people.buttons(name, role, { labels: true }));
    const back = Nav.prev();
    const close = button('', stepBack, 'person-close');
    close.append(icon('M6 6l12 12M18 6L6 18'));
    close.title = back ? 'Назад (Esc)' : 'Закрыть (Esc)';
    close.setAttribute('aria-label', back ? 'Назад: ' + back.title : 'Закрыть');
    acts.append(close);
    if (back) {
      const b = button('', stepBack, 'film-back');
      b.append(icon('M14.5 5.5L8 12l6.5 6.5'), make('span', back.title));
      const crumb = make('div', undefined, 'person-crumb');
      crumb.append(b);
      if (Nav.depth() > 2) crumb.append(button('На главную', () => window.StreamFilm.close(), 'film-home'));
      dialog.append(crumb);
    }
    head.append(photo, who, acts);
    const bar = make('div', undefined, 'person-bar');
    const scale = make('div', undefined, 'person-scale');
    const body = make('div', undefined, 'person-body');
    dialog.append(head, bar, scale, body);
    // Поверх карточки фильма, если она открыта
    if (dialog.open && document.querySelector('.film-screen[open]')) dialog.close();
    if (!dialog.open) dialog.showModal();
    dialog.scrollTop = 0;

    void window.streamLookup.personCard?.(name).then((info) => {
      if (my === ticket) Kit.firstPhoto([info?.photoUrl, info?.altPhoto], (im) => { if (my === ticket) { im.alt = name; photo.replaceChildren(im); } });
    }).catch(() => {});

    // Сразу — что уже есть в каталоге, через секунду — список Кинопоиска, потом годы и рейтинги.
    const own = fromCatalog(name);
    let films = own, roles = [], curRole = st.role, note = 'ищу остальные…';
    const setRoles = () => {
      roles = ['actor', 'director', 'operator'].filter((r) => films.some((f) => f.roles.includes(r)));
      if (!roles.includes(curRole)) curRole = roles.includes(role) ? role : roles[0] || role;
    };
    const merge = (list) => {
      const left = new Set(own);
      const rows = list.map((f) => {
        const o = own.find((x) => left.has(x) && same(x, f));
        if (!o) return f;
        left.delete(o);
        return { ...f, imdbId: f.imdbId || o.imdbId, kpId: f.kpId || o.kpId, tmdbId: f.tmdbId || o.tmdbId };
      });
      return [...rows, ...left];
    };

    let first = true;
    redraw = () => { if (my === ticket) draw(); };
    const draw = () => {
      const snap = window.streamCatalog.load();
      const mine = new Map();
      for (const x of snap.items) { if (x.imdbId) mine.set(x.imdbId, x); if (x.kpId || x.kinopoiskId) mine.set('kp' + (x.kpId || x.kinopoiskId), x); if (x.tmdbId) mine.set('tm' + x.tmdbId, x); }
      const find = (f) => mine.get(f.imdbId) || (f.kpId && mine.get('kp' + f.kpId)) || (f.tmdbId && mine.get('tm' + f.tmdbId)) || null;
      st.role = curRole;
      const all = films.filter((f) => f.roles.includes(curRole));
      const seen = all.filter((f) => find(f)?.watched).length;
      const list = st.only === 'new' ? all.filter((f) => !find(f)?.watched) : all;
      const yearOf = (f) => f.year || Number(find(f)?.year) || 0;
      list.sort(st.sort === 'year' ? (a, b) => yearOf(b) - yearOf(a) || weight(b) - weight(a) : (a, b) => weight(b) - weight(a));
      kicker.textContent = ROLE[curRole];
      sub.textContent = `Видел ${seen} из ${all.length}` + (note ? ' · ' + note : '');
      who.style.setProperty('--done', String(all.length ? seen / all.length : 0));
      bar.replaceChildren();
      const group = (items, cur, pick) => {
        const g = make('div', undefined, 'person-seg');
        for (const [v, l] of items) { const b = button(l, () => { pick(v); draw(); }); b.setAttribute('aria-pressed', String(v === cur)); g.append(b); }
        return g;
      };
      if (roles.length > 1) bar.append(group(roles.map((r) => [r, ROLE[r]]), curRole, (v) => { curRole = v; }));
      bar.append(group([['year', 'По годам'], ['best', 'Лучшие']], st.sort, (v) => { st.sort = v; }));
      bar.append(group([['all', 'Все'], ['new', 'Не смотрел ' + (all.length - seen)]], st.only, (v) => { st.only = v; }));

      const tile = (f, i) => {
        const x = find(f), gold = Kit.isGold(x), my10 = Kit.score10(x);
        const card = make('article', undefined, 'person-film' + (x?.watched ? ' is-seen' : '') + (gold ? ' is-gold' : '') + (first ? ' is-new' : ''));
        card.style.setProperty('--i', String(Math.min(i, 14)));
        const cover = button('', () => {
          if (x) return void window.StreamFilm.open(x.id);
          const id = 'draft:' + (f.imdbId || (f.kpId ? 'kp' + f.kpId : 'tm' + f.tmdbId));
          void window.StreamFilm.open(id, { id, title: f.original || f.title, localizedTitle: f.title, originalTitle: f.original || '', year: f.year, kind: f.kind, imdbId: f.imdbId, kpId: f.kpId, tmdbId: f.tmdbId, posterUrl: f.poster, imdb: f.imdb, imdbVotes: f.votes || null, kp: f.kp, director: curRole === 'director' ? name : '', actors: curRole === 'actor' ? name : '' });
        }, 'person-cover');
        cover.setAttribute('aria-label', 'Открыть: ' + f.title);
        cover.append(make('span', f.title.slice(0, 1), 'person-letter'));
        const src = posterOf(f);
        if (src) {
          const im = make('img');
          im.loading = 'lazy'; im.alt = ''; im.referrerPolicy = 'no-referrer';
          im.onload = () => { if (!Kit.isStub(im)) im.classList.add('is-in'); };
          im.src = src;
          cover.append(im);
        }
        const score = best(f) || x?.kp || x?.imdb;
        if (score) cover.append(make('b', score.toFixed(1), 'person-score' + (score >= 7.5 ? ' is-top' : '')));
        if (gold) cover.append(Kit.crown('is-cover'));
        else if (my10) cover.append(make('i', String(my10), 'person-mine'));
        // Отметить можно прямо здесь: избранное, «смотрел» и оценка. Фильма ещё нет в каталоге — сначала сохраняем.
        const put = async (patch, text) => {
          card.classList.add('is-busy');
          try {
            let id = find(f)?.id;
            if (!id) {
              const r = await window.streamLookup.add({ title: f.original || f.title, localizedTitle: f.title, originalTitle: f.original || f.title, year: f.year, kind: f.kind, imdbId: f.imdbId, kpId: f.kpId, imdb: f.imdb, kp: f.kp });
              id = r?.item?.id;
              if (!id) throw Error('Карточка не сохранилась');
              if (f.tmdbId) patch = { ...patch, tmdbId: f.tmdbId };
            }
            await window.streamCatalog.patchItem(id, patch);
            void window.streamLookup.details?.({ id }).catch(() => {});
            window.showAppToast?.(text + ': ' + f.title, 'info', 1600);
            window.dispatchEvent(new Event('stream-catalog-refresh'));
          } catch (e) { sub.textContent = e.message; card.classList.remove('is-busy'); }
        };
        const star = button('', () => put({ favorite: !x?.favorite }, x?.favorite ? 'Убрано из избранного' : 'В избранном'), 'person-star');
        star.append(icon(STAR, !!x?.favorite));
        star.setAttribute('aria-pressed', String(!!x?.favorite));
        star.title = x?.favorite ? 'Убрать из избранного' : 'В избранное';
        star.setAttribute('aria-label', star.title + ': ' + f.title);
        const seenBtn = button('', () => put(x?.watched ? { watched: false, decision: '' } : { watched: true, decision: x?.decision || 'понравился' }, x?.watched ? 'Снято' : 'Смотрел'), 'person-seen');
        seenBtn.append(icon('M5 12.5l4.8 4.8L19.5 7'), document.createTextNode(x?.watched ? 'Смотрел' : 'Не смотрел'));
        seenBtn.setAttribute('aria-pressed', String(!!x?.watched));
        seenBtn.title = x?.watched ? 'Снять отметку' : 'Отметить: смотрел';
        const rate = make('div', undefined, 'person-rate');
        rate.setAttribute('role', 'group');
        rate.setAttribute('aria-label', 'Оценка: ' + f.title);
        for (let n = 1; n <= 10; n++) {
          const b = button(String(n), () => put({ userRating: n, userRatingScale: 10, watched: true, decision: n <= 4 ? 'не понравился' : n <= 6 ? 'средний' : 'понравился' }, n === 10 ? 'В золотом фонде' : `Оценка ${n}`), my10 && n <= my10 ? 'is-on' : '');
          b.setAttribute('aria-label', n + ' из 10');
          rate.append(b);
        }
        cover.append(rate);
        const cap = [st.sort === 'year' && yearOf(f) ? null : yearOf(f) || null, f.kind === 'Сериал' ? 'сериал' : null].filter(Boolean).join(' · ');
        rate.remove();
        card.append(cover, star, rate, make('strong', f.title));
        if (cap) card.append(make('small', cap));
        card.append(seenBtn);
        return card;
      };
      body.replaceChildren();
      scale.replaceChildren();
      const dated = all.filter((f) => yearOf(f) && !f.show);
      if (st.sort === 'year' && dated.length > 2) {
        const from = Math.min(...dated.map(yearOf)), to = Math.max(...dated.map(yearOf));
        const per = new Map();
        for (const f of dated) { const y = yearOf(f), p = per.get(y) || { n: 0, seen: 0 }; p.n++; if (find(f)?.watched) p.seen++; per.set(y, p); }
        const peak = Math.max(...[...per.values()].map((p) => p.n));
        const track = make('div', undefined, 'person-track');
        track.style.setProperty('--years', String(to - from + 1));
        const every = to - from > 45 ? 10 : to - from > 14 ? 5 : 1;
        for (let y = to; y >= from; y--) {
          const p = per.get(y);
          const col = p ? button('', () => { const t = body.querySelector(`[data-year="${y}"]`); t?.scrollIntoView({ behavior: 'smooth', block: 'center' }); t?.classList.add('is-hit'); setTimeout(() => t?.classList.remove('is-hit'), 1200); }, 'person-bar-year') : make('i', undefined, 'person-bar-gap');
          if (p) {
            col.title = `${y}: ${p.n} ${plural(p.n, 'фильм', 'фильма', 'фильмов')}, видел ${p.seen}`;
            col.setAttribute('aria-label', col.title);
            const bar = make('i');
            bar.style.setProperty('--h', String(p.n / peak));
            bar.style.setProperty('--seen', String(p.seen / p.n));
            col.append(bar);
          }
          if (y % every === 0 || y === to || (y === from && from % every && every - from % every > every * 0.35)) { if (!(y !== to && to - y < every * 0.6 && every > 1)) col.append(make('b', every === 1 ? String(y).slice(2) : String(y))); }
          track.append(col);
        }
        const legend = make('p', undefined, 'person-legend');
        legend.append(make('span', 'видел', 'is-seen'), make('span', 'ещё нет', 'is-new'));
        scale.append(track, legend);
      }
      const section = (title, rows, at) => {
        const sec = make('section', undefined, 'person-year');
        if (/^\d{4}$/.test(title)) sec.dataset.year = title;
        sec.style.setProperty('--n', String(rows.length));
        if (rows.length > 5) sec.style.gridColumn = '1 / -1';
        const done = rows.filter((f) => find(f)?.watched).length;
        const h = make('h3', title);
        h.append(make('small', done === rows.length ? 'видел' : rows.length > 1 ? `${done} из ${rows.length}` : ''));
        if (done === rows.length) h.classList.add('is-done');
        sec.append(h);
        const grid = make('div', undefined, 'person-grid');
        rows.forEach((f, i) => grid.append(tile(f, at + i)));
        sec.append(grid);
        body.append(sec);
      };
      const main = list.filter((f) => !f.show), shows = list.filter((f) => f.show);
      if (st.sort === 'year') {
        const by = new Map();
        for (const f of main) { const y = yearOf(f); if (!by.has(y)) by.set(y, []); by.get(y).push(f); }
        let at = 0;
        for (const [y, rows] of by) { section(y ? String(y) : note ? 'Уточняю…' : 'Без года', rows, at); at += rows.length; }
      } else if (main.length) {
        const grid = make('div', undefined, 'person-grid');
        main.forEach((f, i) => grid.append(tile(f, i)));
        body.append(grid);
      }
      if (shows.length) section('Телешоу и выпуски', shows, 0);
      if (!list.length) body.append(make('p', st.only === 'new' ? 'Всё отсюда ты уже видел.' : 'Пока ничего не нашлось.', 'person-empty'));
      body.classList.toggle('is-years', st.sort === 'year');
      if (list.length) first = false;
      if (st.scroll) dialog.scrollTop = st.scroll;
    };
    setRoles();
    if (films.length) draw();
    else { const grid = make('div', undefined, 'person-grid'); for (let i = 0; i < 12; i++) grid.append(make('i', undefined, 'person-skeleton')); body.append(grid); }

    let settled = false;
    const quick = window.streamLookup.personFilms({ name, quick: true }).then((d) => {
      if (my !== ticket || settled || !d?.films?.length) return;
      films = merge(d.films);
      if (d.done) { note = ''; settled = true; }
      setRoles();
      draw();
    }).catch(() => {});
    await quick;
    if (settled || my !== ticket) return;
    let data = null;
    try { data = await window.streamLookup.personFilms(name); } catch {}
    if (my !== ticket || !dialog.open) return;
    settled = true;
    if (data?.films?.length) { films = merge(data.films); note = ''; }
    else note = films.length > own.length ? 'годы пока не загрузились' : 'остальные не загрузились';
    setRoles();
    draw();
    if (!data?.films?.length) bar.append(button('Повторить', () => open(name, role, st), 'person-retry'));
  }
  // Оценил или отметил фильм — плитки режиссёра под ним сразу знают об этом
  window.addEventListener('stream-catalog-refresh', () => { if (dialog.open) redraw?.(); });
  let redraw = null;
  window.StreamPerson = { open, dialog };
})();
