(() => {
  'use strict';
  // Живые полки советов: «по твоим десяткам и девяткам» и лучшие мультфильмы. Зовут taste-ui-v28.js и cinema-home.js.
  // Открыл фильм, поставил оценку или отметку — плитка уходит сама, на её место встаёт следующий. Своих кнопок у плиток нет.
  const make = (t, v, c) => { const e = document.createElement(t); if (v !== undefined) e.textContent = v; if (c) e.className = c; return e; };
  const plain = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const keys = (f) => [f.id && !String(f.id).startsWith('draft') && 'id' + f.id, f.tmdbId && 'tm' + f.tmdbId, f.imdbId, f.kpId && 'kp' + f.kpId, plain(f.localizedTitle || f.title) + '|' + f.year].filter(Boolean);
  function upsertAction(f, patch) {
    try {
      const snap = window.streamCatalog.load();
      if (!snap || !Array.isArray(snap.items)) return;
      const fKeys = new Set(keys(f));
      let item = snap.items.find((x) => keys(x).some((k) => fKeys.has(k)));
      if (!item) {
        item = {
          id: (crypto.randomUUID ? crypto.randomUUID() : 'gold-' + Date.now() + '-' + Math.random().toString(16).slice(2)),
          title: f.title,
          localizedTitle: f.title,
          originalTitle: f.original || f.title,
          year: f.year || null,
          kind: f.kind || 'Фильм',
          imdbId: f.imdbId || null,
          kpId: f.kpId || null,
          tmdbId: f.tmdbId || null,
          imdb: f.imdb || null,
          genre: f.genre || '',
          watched: false,
          favorite: false,
          source: 'Рекомендации по оценкам',
        };
        snap.items.push(item);
      }
      Object.assign(item, patch);
      window.streamCatalog.save(snap, snap.revision);
      window.dispatchEvent(new Event('stream-catalog-refresh'));
    } catch (e) { console.error('gold action:', e); }
  }
  function tile(f) {
    const box = make('article', undefined, 'family-tile');
    const b = make('button', '', 'family-pick');
    b.type = 'button';
    const open = () => {
      const id = f.id || 'draft:' + (f.imdbId || (f.kpId ? 'kp' + f.kpId : 'tm' + f.tmdbId));
      void window.StreamFilm.open(id, { id, title: f.original || f.title, localizedTitle: f.title, originalTitle: f.original || '', year: f.year, kind: f.kind || 'Фильм', imdbId: f.imdbId, kpId: f.kpId, tmdbId: f.tmdbId, imdb: f.imdb, genre: f.genre || '', posterUrl: f.poster });
    };
    b.onclick = open;
    const pic = make('span', f.title.slice(0, 1), 'family-pic');
    const score = f.imdb || f.tm;
    const set = (...src) => window.StreamKit.firstPhoto(src, (im) => { pic.replaceChildren(im, ...(score ? [make('b', score.toFixed(1))] : []), hover); });
    const kpPic = f.kpId && `https://st.kp.yandex.net/images/film_iphone/iphone360_${Number(f.kpId)}.jpg`;
    const hover = make('div', undefined, 'cover-hover-actions');
    const mk = (cls, label, fn) => {
      const a = make('button', label, cls);
      a.type = 'button';
      a.title = label;
      a.setAttribute('aria-label', label);
      a.onclick = (e) => { e.stopPropagation(); fn(); };
      return a;
    };
    hover.append(
      mk('cover-watch-btn is-lava', 'Смотреть', open),
      mk('cover-mini-btn', 'Уже смотрел', () => upsertAction(f, { watched: true })),
      mk('cover-mini-btn', 'Не моё', () => upsertAction(f, { decision: 'не понравился' })),
      mk('cover-fav-btn', 'В избранное', () => upsertAction(f, { favorite: true }))
    );
    pic.append(hover);
    if (f.posterId) void window.streamCatalog.readPoster(f.posterId).then((s) => s ? set(s) : set(f.poster, kpPic)).catch(() => set(f.poster, kpPic));
    else set(f.poster, kpPic);
    b.append(pic, make('strong', f.title), make('small', [f.year, f.kind === 'Сериал' ? 'сериал' : ''].filter(Boolean).join(' · ')));
    if (f.from?.length) { const w = make('small', 'как «' + f.from[0] + '»', 'family-why'); w.title = 'Похоже на: ' + f.from.join(', '); b.append(w); }
    b.setAttribute('aria-label', 'Открыть: ' + f.title);
    box.append(b);
    return box;
  }
  const settled = () => new Set((window.streamCatalog.peek()?.items || []).filter((x) => x.watched || x.favorite || x.userRating || x.decision === 'не понравился').flatMap(keys));
  const shelves = new Map();
  function mount(box, { title, text, load, rows = 1 }) {
    if (shelves.has(box)) return shelves.get(box).refresh();
    const lane = make('div', undefined, 'family-row');
    const alive = new Map();
    let list = [];
    const fit = () => {
      if (!lane.clientWidth) return;
      // Плитки того же размера, что карточки ниже: берём колонки у соседней сетки
      const near = [...document.querySelectorAll(box.closest('#history') ? '#history .history-poster-grid' : '#taste .taste-list[data-layout="grid"]')].find((e) => e.clientWidth);
      const cs = near && getComputedStyle(near), cols = cs && cs.display === 'grid' ? cs.gridTemplateColumns.split(' ').filter((v) => /px$/.test(v)).length : 0;
      const n = cols > 1 ? cols : Math.max(3, Math.round(lane.clientWidth / 220));
      lane.style.gridTemplateColumns = `repeat(${n}, minmax(0, 1fr))`;
      if (cols > 1) lane.style.columnGap = cs.columnGap;
      [...lane.children].forEach((c, i) => { c.hidden = i >= n * rows; });
    };
    const draw = () => {
      const done = settled();
      const filtered = list.filter((f) => !keys(f).some((k) => done.has(k)));
      const withArt = filtered.filter((f) => f.posterId || f.poster || f.kpId);
      const noArt = filtered.filter((f) => !(f.posterId || f.poster || f.kpId));
      const show = [...withArt, ...noArt].slice(0, 12 * rows);
      box.hidden = !show.length;
      const want = show.map((f) => { const k = keys(f)[0]; if (!alive.has(k)) alive.set(k, tile(f)); return alive.get(k); });
      // Трогаем только изменившиеся места, остальные плитки остаются как были и не мигают
      for (const n of [...lane.children]) if (!want.includes(n)) n.remove();
      const fresh = lane.children.length ? want.filter((n) => !n.isConnected) : [];
      for (const n of fresh) { n.classList.add('is-new'); n.addEventListener('animationend', () => n.classList.remove('is-new'), { once: true }); }
      want.forEach((n, i) => { if (lane.children[i] !== n) lane.insertBefore(n, lane.children[i] || null); });
      fit();
    };
    const refresh = async () => { draw(); try { const got = await load(); list = Array.isArray(got) ? got : []; } catch {} if (box.isConnected) draw(); else shelves.delete(box); };
    const head = make('div', undefined, 'family-head');
    head.append(make('h2', title), make('p', text));
    box.replaceChildren(head, lane);
    box.hidden = true;
    new ResizeObserver(() => requestAnimationFrame(fit)).observe(box);
    shelves.set(box, { refresh, fit });
    return refresh().then(() => setTimeout(fit, 250));
  }
  let timer = null;
  window.addEventListener('stream-catalog-refresh', () => {
    clearTimeout(timer);
    timer = setTimeout(() => { for (const [box, s] of shelves) if (box.isConnected) void s.refresh(); else shelves.delete(box); }, 220);
  });
  window.StreamGold = {
    mountPicks: (box) => mount(box, { title: 'Стоит посмотреть: по твоим десяткам и девяткам', text: 'Поставь оценку — фильм уйдёт отсюда, а подбор станет точнее.', load: () => window.streamLookup.goldPicks() }),
    mountFamily: (box) => mount(box, { title: 'Лучшие мультфильмы мира', text: 'Видел — открой и поставь оценку, на его место встанет следующий.', load: () => window.streamLookup.familyPicks().then((r) => r.map((f) => ({ ...f, genre: 'мультфильм' }))), rows: 2 })
  };
})();
