(function () {
  const T = globalThis.BAHTaste, Kit = window.StreamKit;
  // Моя оценка на обложке: десятка — корона, остальное — число.
  const myMark = (x) => { const n = Kit.score10(x); if (!n) return null; if (n === 10) { const c = document.createElement('span'); c.className = 'cover-crown'; c.title = 'Золотой фонд'; c.append(Kit.crown()); return c; } const m = document.createElement('span'); m.className = 'cover-mine'; m.title = 'Моя оценка'; m.textContent = String(n); return m; };
  const honorOf = (x) => { if (x.top250) return ['Топ-250', '№ ' + x.top250]; const w = x.honors?.find((h) => h.wins > 0 && !String(h.id).startsWith('kp-')); if (w) return [w.title, w.wins > 1 ? '×' + w.wins : '']; const a = !x.honors && (x.facts?.awards || []).find((h) => h.id !== 'other'); if (a) return [a.title, a.count > 1 ? '×' + a.count : '']; const n = x.honors?.find((h) => ['oscar', 'cannes', 'venice', 'berlin', 'sundance'].includes(h.id)); return n ? [n.title, 'номинация'] : null; };
  const normalizeId = (v) => {
    const s = String(v || '').trim();
    const m =
      s.match(/^(tt\d{7,12})$/) ||
      s.match(/^https:\/\/(?:www\.)?imdb\.com\/title\/(tt\d{7,12})\/?(?:[?#].*)?$/);
    return m ? m[1] : null;
  };

  let snap, data, seriesMin, tasteProfile;
  try {
    if (!window.streamCatalog) throw Error('Открой BAH.DGTL STREAM через ярлык Windows.');
    const raw = {
      taste: localStorage.getItem('bah-stream-taste-v1'),
      legacy: localStorage.getItem('bah-stream-alpha0')
    };
    const parse = (value, name) => {
      if (value === null) return null;
      const x = JSON.parse(value);
      if (!x || typeof x !== 'object' || Array.isArray(x) || !Array.isArray(name === 'Подборка' ? x.data : x.items)) {
        throw Error('Повреждён старый каталог: ' + name);
      }
      return x;
    };
    snap = window.streamCatalog.load();
    if (!snap) {
      snap = window.streamCatalog.initialize({
        taste: parse(raw.taste, 'Подборка'),
        legacy: parse(raw.legacy, 'Новинки'),
        seeds: T.data.items,
        raw
      });
    }
    data = snap.items;
    seriesMin = snap.seriesMin;
    tasteProfile = snap.tasteProfile;
    state.threshold = snap.threshold;
    state.queue = snap.queue;
    if (tasteProfile?.rules) {
      const ex = Array.isArray(tasteProfile.rules.excludeCountries) ? tasteProfile.rules.excludeCountries : [];
      const low = Array.isArray(tasteProfile.rules.lowPriorityCountries) ? tasteProfile.rules.lowPriorityCountries : [];
      if (low.includes('Индия') && !ex.includes('Индия')) {
        tasteProfile.rules.excludeCountries = [...ex, 'Индия'];
        tasteProfile.rules.lowPriorityCountries = low.filter((c) => c !== 'Индия');
        try {
          snap = window.streamCatalog.save(
            { items: data, threshold: state.threshold, seriesMin, queue: state.queue, tasteProfile },
            snap.revision
          );
          data = snap.items;
          tasteProfile = snap.tasteProfile;
        } catch {}
      }
    }
  } catch (e) {
    document.getElementById('intro').textContent = 'Ошибка каталога: ' + e.message;
    document.querySelector('nav').replaceChildren();
    document.getElementById('catalog').classList.add('hidden');
    document.getElementById('add').classList.add('hidden');
    return;
  }

  function showAppToast(msg, tone = 'info', durationMs = 3200, action = null) {
    let stack = document.querySelector('.app-toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.className = 'app-toast-stack';
      stack.setAttribute('aria-live', 'polite');
    }
    // Поверх открытой карточки: снаружи модального окна кнопку не нажать
    const host = [...document.querySelectorAll('dialog[open]')].pop() || document.body;
    if (stack.parentElement !== host) host.append(stack);
    const toast = document.createElement('div');
    toast.className = 'app-toast' + (tone === 'error' ? ' is-error' : tone === 'ok' ? ' is-ok' : '');
    toast.textContent = String(msg || '');
    if (action) {
      const b = document.createElement('button');
      b.type = 'button';
      b.textContent = action.label;
      b.onclick = () => { toast.remove(); action.fn(); };
      toast.append(b);
    }
    stack.append(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 180ms ease-out';
      setTimeout(() => toast.remove(), 200);
    }, durationMs);
  }
  window.showAppToast = showAppToast;

  function scoreTag(label, value, cls) {
    const t = make('span', '', 'cover-score-badge ' + cls);
    t.append(make('i', label), document.createTextNode(value.toFixed(1)));
    return t;
  }

  function mutateItem(itemId, mutator) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const latest = window.streamCatalog.load();
      if (!latest) return false;
      const target = latest.items.find((i) => i.id === itemId);
      if (!target) return false;
      mutator(target, latest);
      try {
        snap = window.streamCatalog.save(latest, latest.revision);
        data = snap.items;
        remember();
        tasteProfile = snap.tasteProfile;
        state.queue = snap.queue;
        document.getElementById('storage').textContent = 'SQLite: сохранено, версия ' + snap.revision;
        return true;
      } catch (e) {
        if (attempt === 1) {
          showAppToast('Не сохранено: ' + e.message, 'error');
          return false;
        }
      }
    }
    return false;
  }

  // Каким каталог пришёл с диска: по нему видно, что поменял человек, а что дописал фон.
  let base = new Map(), baseProfile = '';
  function remember() {
    base = new Map(snap.items.map((i) => [i.id, JSON.stringify(i)]));
    baseProfile = JSON.stringify(snap.tasteProfile);
  }
  remember();

  function save() {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        snap = window.streamCatalog.save(
          { items: data, threshold: state.threshold, seriesMin, queue: state.queue, tasteProfile },
          snap.revision
        );
        data = snap.items;
        remember();
        tasteProfile = snap.tasteProfile;
        state.queue = snap.queue;
        document.getElementById('storage').textContent = 'SQLite: сохранено, версия ' + snap.revision;
        return true;
      } catch (e) {
        const old = window.streamCatalog.load();
        if (old) {
          snap = old;
          // Свежая версия с диска плюс только то, что человек поменял здесь.
          const mine = new Map(data.map((i) => [i.id, i])), fresh = new Set(old.items.map((i) => i.id));
          data = [
            ...old.items.filter((i) => mine.has(i.id) || !base.has(i.id)).map((i) => (mine.has(i.id) && JSON.stringify(mine.get(i.id)) !== base.get(i.id) ? mine.get(i.id) : i)),
            ...data.filter((i) => !fresh.has(i.id) && !base.has(i.id))
          ];
          if (JSON.stringify(tasteProfile) === baseProfile) tasteProfile = old.tasteProfile;
          if (attempt === 1) {
            data = old.items;
            remember();
            state.queue = old.queue;
            state.threshold = old.threshold;
            seriesMin = old.seriesMin;
            tasteProfile = old.tasteProfile;
            showAppToast('Не сохранено: ' + e.message, 'error');
            return false;
          }
        } else {
          showAppToast('Не сохранено: ' + e.message, 'error');
          return false;
        }
      }
    }
    return false;
  }

  window.save = save;
  window.render = () => {};

  document.getElementById('export').onclick = () => {
    const u = URL.createObjectURL(new Blob([JSON.stringify(snap, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = u;
    a.download = 'bah-stream-catalog-backup.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(u), 1000);
  };

  document.getElementById('settings').querySelector('.panel p').textContent =
    'Карточки, оценки и очередь лежат на этом компьютере. Копия в файле пригодится при переезде.';
  document.getElementById('storage').textContent = data.length + ' карточек';

  const make = (tag, t, cls) => {
    const n = document.createElement(tag);
    if (t !== undefined) n.textContent = t;
    if (cls) n.className = cls;
    return n;
  };
  const button = (t, fn, cls) => {
    const n = make('button', t, cls);
    n.type = 'button';
    n.onclick = fn;
    return n;
  };
  const opt = (s, v, t) => {
    const n = make('option', t);
    n.value = v;
    s.append(n);
  };

  const section = make('section', undefined, 'hidden');
  section.id = 'taste';
  document.querySelector('main').append(section);
  views['Подборка'] = 'taste';
  views['Новинки'] = 'taste';
  views['Сериалы'] = 'taste';
  views['Избранное'] = 'taste';
  views['Мультики'] = 'taste';
  views['История'] = 'history';
  views['Мой вкус'] = 'profile';
  document.getElementById('catalog').classList.add('hidden');
  info['Подборка'] = 'Фильмы и сериалы, отобранные по твоим предпочтениям.';

  const metadataPanel = make('div', undefined, 'panel');
  metadataPanel.append(
    make('h2', 'Рейтинги IMDb'),
    make(
      'p',
      'Обновить оценки IMDb из официального файла. Скачай его по кнопке и выбери здесь. Только для личного использования.'
    )
  );
  const dataset = make('a', 'Скачать файл оценок');
  dataset.href = 'https://datasets.imdbws.com/title.ratings.tsv.gz';
  dataset.className = 'film-tool-pill'; dataset.target = '_blank';
  dataset.rel = 'noopener noreferrer';
  const datasetRow = make('p');
  datasetRow.append(dataset);
  metadataPanel.append(datasetRow);

  const help = make('a', 'Условия IMDb');
  help.href = 'https://developer.imdb.com/non-commercial-datasets/';
  help.className = 'film-tool-pill'; help.target = '_blank';
  help.rel = 'noopener noreferrer';
  const helpRow = make('p');
  helpRow.append(help);
  metadataPanel.append(helpRow);

  const status = make('p', 'Файл рейтингов не выбран.');
  status.setAttribute('aria-live', 'polite');

  const imp = button(
    'Импорт рейтингов IMDb',
    async () => {
      const ids = [...new Set(data.map((x) => normalizeId(x.imdbId)).filter(Boolean))];
      if (!ids.length) {
        status.textContent = 'Сначала привяжи IMDb ID хотя бы одной карточки.';
        return;
      }
      imp.disabled = true;
      try {
        const result = await window.streamCatalog.importRatings(ids);
        if (!result) {
          status.textContent = 'Импорт отменён.';
          return;
        }
        const found = data.filter((x) => result.matches[normalizeId(x.imdbId)]);
        if (!found.length) {
          status.textContent = 'Совпадений по IMDb ID нет.';
          return;
        }
        if (!(await window.StreamConfirm('Обновить IMDb для ' + found.length + ' карточек? Кинопоиск и личные оценки останутся без изменений.', { title: 'Импорт рейтингов IMDb', okLabel: 'Обновить' }))) {
          status.textContent = 'Импорт отменён.';
          return;
        }
        for (const x of found) {
          const v = result.matches[normalizeId(x.imdbId)];
          x.imdb = v.rating;
          x.imdbVotes = v.votes;
          x.imdbProvenance = {
            provider: result.provider,
            importedAt: result.importedAt,
            fileModifiedAt: result.fileModifiedAt
          };
        }
        const ok = save();
        status.textContent = ok
          ? 'Обновлено карточек: ' + found.length + '; без совпадений: ' + (ids.length - Object.keys(result.matches).length)
          : 'Не удалось сохранить.';
        renderTaste();
      } catch (e) {
        status.textContent = e.message;
      } finally {
        imp.disabled = false;
      }
    },
    'primary'
  );
  metadataPanel.append(make('p', ''), imp, status);
  document.getElementById('settings').append(metadataPanel);

  const nav = document.getElementById('nav');
  const profileSection = make('section', undefined, 'hidden');
  profileSection.id = 'profile';
  document.querySelector('main').append(profileSection);
  info['Мой вкус'] = 'Персональные правила, прозрачные веса и наблюдения из оценок.';
  nav.append(button('Мой вкус', () => go('Мой вкус')));

  function renderProfile() {
    window.StreamProfileEditor.render(profileSection, {
      profile: tasteProfile,
      base: T.data.profile,
      items: data,
      filmMinimum: state.threshold,
      seriesMinimum: seriesMin,
      onSave: (p) => {
        tasteProfile = p;
        if (save()) {
          renderProfile();
          return true;
        }
        renderProfile();
        return false;
      }
    });
  }

  nav.prepend(button('Подборка', () => go('Подборка')));
  const favoriteNav = button('Избранное', () => go('Избранное'));
  const historyNav = button('История', () => go('История'));
  nav.insertBefore(favoriteNav, nav.children[3]);
  nav.insertBefore(historyNav, nav.children[4]);
  info['Избранное'] = 'Сохранённые фильмы и сериалы.';
  nav.append(button('Мультики', () => go('Мультики')));
  views['ТВ'] = 'tv';
  info['ТВ'] = 'Включил канал, и он идёт.';
  nav.append(button('ТВ', () => go('ТВ')));
  info['Мультики'] = 'Можно смотреть вместе с ребёнком. Взрослая анимация — в «Фильмах» и «Сериалах».';
  info['История'] = 'Личные решения и изменения в каталоге.';

  const history = make('section', undefined, 'hidden');
  history.id = 'history';
  document.querySelector('main').append(history);

  let historyFilter = 'watched';
  let historySort = 'myRating', historyDir = 'up';
  let historyShown = 120;

  function renderHistory() {
    history.replaceChildren();
    const events = snap.history || [];
    const normMy10 = (it) => {
      if (typeof it?.userRating !== 'number' || !Number.isFinite(it.userRating)) return -1;
      return it.userRatingScale === 10 || it.userRating > 5 ? it.userRating : it.userRating * 2;
    };
    const allWatched = data.filter((x) => x.watched || x.decision === 'понравился' || x.decision === 'не понравился' || typeof x.userRating === 'number');
    const cleanWatched = allWatched.filter((x) => x.decision !== 'не понравился');
    const dislikedItems = allWatched.filter((x) => x.decision === 'не понравился');
    const hFilters = [
      ['watched', 'Просмотрено', cleanWatched.length],
      ['liked', 'Понравились', cleanWatched.filter((x) => x.decision === 'понравился' || normMy10(x) >= 7).length],
      ['films', 'Фильмы', cleanWatched.filter((x) => x.kind !== 'Сериал').length],
      ['series', 'Сериалы', cleanWatched.filter((x) => x.kind === 'Сериал').length],
      ['disliked', 'Не моё', dislikedItems.length],
      ['trash', 'Удалённые', (snap.trash || []).length]
    ];
    const watchedItems = allWatched
      .filter((x) => {
        if (historyFilter === 'watched') return x.decision !== 'не понравился';
        if (historyFilter === 'liked') return x.decision !== 'не понравился' && (x.decision === 'понравился' || normMy10(x) >= 7);
        if (historyFilter === 'disliked') return x.decision === 'не понравился';
        if (historyFilter === 'films') return x.decision !== 'не понравился' && x.kind !== 'Сериал';
        if (historyFilter === 'series') return x.decision !== 'не понравился' && x.kind === 'Сериал';
        return true;
      })
      .sort((a, b) => {
        const s = historyDir === 'down' ? -1 : 1;
        if (historySort === 'year') {
          return s * ((Number(b.year) || 0) - (Number(a.year) || 0)) || normMy10(b) - normMy10(a);
        }
        if (historySort === 'rating') {
          return s * (Math.max(b.kp || -1, b.imdb || -1) - Math.max(a.kp || -1, a.imdb || -1)) || (Number(b.year) || 0) - (Number(a.year) || 0);
        }
        return s * (normMy10(b) - normMy10(a)) || (Number(b.year) || 0) - (Number(a.year) || 0) || Math.max(b.kp || -1, b.imdb || -1) - Math.max(a.kp || -1, a.imdb || -1);
      });

    // Сверху — что ещё не смотрел и стоит, ниже свои фильмы ступенями от десяток
    if (historyFilter !== 'trash') {
      const picks = make('section', undefined, 'gold-picks');
      history.append(picks);
      void window.StreamGold.mountPicks(picks);
    }
    const gridPanel = make('div', undefined, 'panel history-watched-panel');
    gridPanel.append(
      make('h2', historyFilter === 'trash' ? 'Удалённые (' + (snap.trash || []).length + ')' : historyFilter === 'disliked' ? 'Не моё (' + dislikedItems.length + ')' : 'Просмотрено (' + cleanWatched.length + ')'),
      make('p', historyFilter === 'trash' ? 'Карточка возвращается целиком: оценка и избранное на месте. Само «Обновить библиотеку» удалённое не возвращает.' : historyFilter === 'disliked' ? 'Скрытые фильмы — не влияют на твои любимые рекомендации. «Вернуть» вернёт в подборку.' : 'Отделено от «Не моё». Высокие оценки (8–10/10) усиливают рекомендации похожего кино.')
    );

    const filterRow = make('div', undefined, 'history-controls-row');
    const filterBar = make('div', undefined, 'history-filter-bar');
    for (const [fk, flabel, fcnt] of hFilters) {
      const fb = button(flabel + ' ', () => {
        historyFilter = fk;
        renderHistory();
      }, 'history-filter-pill');
      fb.append(make('b', String(fcnt)));
      fb.setAttribute('aria-pressed', String(historyFilter === fk));
      filterBar.append(fb);
    }
    const hSortSel = make('select', undefined, 'history-sort-select');
    hSortSel.setAttribute('aria-label', 'Сортировка просмотренного');
    for (const [sv, sl, up, down] of [['myRating', 'По моей оценке', 'высокие ↑', 'низкие ↓'], ['year', 'По годам', 'новые ↑', 'старые ↓'], ['rating', 'По рейтингу', 'высокие ↑', 'низкие ↓']]) {
      opt(hSortSel, sv, sl);
      Object.assign(hSortSel.lastElementChild.dataset, { up, down });
    }
    hSortSel.dataset.dir = historyDir;
    hSortSel.value = historySort;
    hSortSel.onchange = () => {
      historySort = hSortSel.value;
      historyDir = hSortSel.dataset.dir || 'up';
      renderHistory();
    };
    filterRow.append(filterBar, hSortSel);
    gridPanel.append(filterRow);

    if (historyFilter === 'trash') {
      hSortSel.hidden = true;
      const tGrid = make('div', undefined, 'family-row trash-row');
      for (const t of snap.trash || []) {
        const name = t.localizedTitle || t.title;
        const b = button('', () => { Kit.restoreCard(t.id); }, 'family-pick trash-card');
        b.dataset.trashId = t.id;
        const pic = make('span', name.slice(0, 1), 'family-pic');
        if (t.poster?.id) window.streamCatalog.readPoster(t.poster.id).then((src) => {
          if (!src) return;
          const im = make('img'); im.alt = ''; im.src = src; pic.replaceChildren(im);
        }).catch(() => {});
        const wrap = make('span', undefined, 'trash-pic');
        wrap.append(pic, make('span', 'Вернуть', 'trash-back'));
        b.append(wrap, make('strong', name), make('small', [t.year, t.favorite ? 'было в избранном' : '', new Date(t.at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' })].filter(Boolean).join(' · ')));
        b.setAttribute('aria-label', 'Вернуть: ' + name);
        tGrid.append(b);
      }
      gridPanel.append(tGrid.childNodes.length ? tGrid : make('p', 'Пусто. Всё, что удалишь, будет ждать здесь.'));
    } else if (watchedItems.length) {
      // По моей оценке — ступенями: золотой фонд сверху, ниже девятки, восьмёрки…
      const steps = historySort === 'myRating' && historyFilter !== 'disliked';
      const STEP = { 10: 'Золотой фонд', 9: 'Девятки', 8: 'Восьмёрки', 7: 'Семёрки' };
      let hGrid = make('div', undefined, 'history-poster-grid'), stepNow = null;
      const stepOf = (x) => { const n = Kit.score10(x); return !n ? 0 : n < 7 ? 6 : n; };
      const stepCount = steps ? watchedItems.reduce((m, x) => m.set(stepOf(x), (m.get(stepOf(x)) || 0) + 1), new Map()) : null;
      for (const x of watchedItems.slice(0, historyShown)) {
        if (steps && stepOf(x) !== stepNow) {
          stepNow = stepOf(x);
          if (hGrid.childNodes.length) gridPanel.append(hGrid);
          const h = make('h3', undefined, 'history-step' + (stepNow === 10 ? ' is-gold' : ''));
          if (stepNow === 10) h.append(Kit.crown());
          h.append(make('span', STEP[stepNow] || (stepNow ? 'Шесть и ниже' : 'Без оценки')), make('b', String(stepCount.get(stepNow))));
          gridPanel.append(h);
          hGrid = make('div', undefined, 'history-poster-grid' + (stepNow === 10 ? ' is-gold' : ''));
        }
        const displayTitle = x.localizedTitle || x.title;
        const card = make('article', undefined, 'history-poster-card');
        card.dataset.itemId = x.id;

        const cover = make('div', undefined, 'media-cover history-cover');
        cover.dataset.variant = String([...String(x.title || '')].reduce((n, c) => n + c.codePointAt(0), 0) % 3);
        cover.setAttribute('role', 'button');
        cover.tabIndex = 0;
        cover.onclick = () => window.StreamFilm.open(x.id);
        cover.onkeydown = (ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); window.StreamFilm.open(x.id); }
        };

        const badges = make('div', undefined, 'cover-badges');
        const leftB = make('div', undefined, 'cover-badge-stack');
        const hm = myMark(x);
        if (hm) cover.append(hm);
        else if (x.decision === 'не понравился') {
          leftB.append(make('span', 'Не моё', 'cover-quality-badge is-warn'));
        } else if (x.decision === 'понравился') {
          leftB.append(make('span', 'Понравился', 'cover-audio-ru-badge'));
        }
        badges.append(leftB);

        const rightB = make('div', undefined, 'cover-rating-stack');
        if (typeof x.kp === 'number') rightB.append(scoreTag('КП', x.kp, 'is-kp'));
        if (typeof x.imdb === 'number') rightB.append(scoreTag('IMDb', x.imdb, 'is-imdb'));
        if (rightB.childNodes.length) badges.append(rightB);

        const monogram = make('span', displayTitle.trim().slice(0, 1).toUpperCase() || 'Б', 'cover-monogram');
        monogram.setAttribute('aria-hidden', 'true');
        cover.append(badges, monogram);

        if (x.poster?.id) {
          window.streamCatalog.readPoster(x.poster.id).then((src) => {
            if (!src || !cover.isConnected) return;
            const im = make('img', undefined, 'real-poster');
            im.alt = 'Обложка ' + displayTitle;
            im.onload = () => { if (cover.isConnected) cover.classList.add('has-poster'); };
            im.src = src;
            cover.append(im);
          }).catch(() => {});
        }

        const metaWrap = make('div', undefined, 'history-card-meta');
        const yrText = x.kind === 'Сериал' && x.seriesMeta?.yearRange ? x.seriesMeta.yearRange : x.year ? String(x.year) : '';
        metaWrap.append(
          make('strong', displayTitle, 'history-card-title'),
          make('small', [yrText, x.kind === 'Сериал' ? 'Сериал' : 'Фильм'].filter(Boolean).join(' · '), 'history-card-sub')
        );

        const acts = make('div', undefined, 'history-card-actions');
        const restoreBtn = button('Вернуть', () => {
          const done = window.streamCatalog.change((s) => {
            const t = s.items.find((i) => i.id === x.id);
            if (!t) return false;
            t.watched = false;
            if (['понравился', 'не понравился'].includes(t.decision)) t.decision = '';
          });
          if (!done) return;
          snap = done;
          data = snap.items;
          remember();
          if (window.showAppToast) window.showAppToast('Возвращено в подборку: ' + displayTitle, 'info', 2000);
          window.dispatchEvent(new Event('stream-catalog-refresh'));
          renderHistory();
        }, 'history-btn-restore');

        let armDel = false;
        let delTimer = null;
        const delBtn = button('Удалить', () => {
          if (!armDel) {
            armDel = true;
            delBtn.textContent = 'Точно?';
            delBtn.classList.add('is-armed');
            clearTimeout(delTimer);
            delTimer = setTimeout(() => {
              armDel = false;
              if (delBtn.isConnected) {
                delBtn.textContent = 'Удалить';
                delBtn.classList.remove('is-armed');
              }
            }, 3200);
            return;
          }
          clearTimeout(delTimer);
          snap = window.streamCatalog.change((s) => { s.items = s.items.filter((i) => i.id !== x.id); });
          data = snap.items;
          remember();
          Kit.removed(x);
          window.dispatchEvent(new Event('stream-catalog-refresh'));
          renderHistory();
        }, 'history-btn-delete');

        acts.append(restoreBtn, delBtn);
        card.append(cover, metaWrap, acts);
        hGrid.append(card);
      }
      gridPanel.append(hGrid);
      if (watchedItems.length > historyShown) gridPanel.append(button(`Показать ещё ${Math.min(120, watchedItems.length - historyShown)}`, () => { historyShown += 120; renderHistory(); }, 'history-more'));
    } else {
      gridPanel.append(make('p', 'В этой категории пока нет карточек.'));
    }
    history.append(gridPanel);

    const logFold = make('details', undefined, 'settings-fold history-log-fold');
    logFold.append(make('summary', 'Журнал действий (' + events.length + ')'));
    const h = make('div', undefined, 'panel');
    const names = {
      favorite_add: 'В избранное',
      favorite_remove: 'Убрано из избранного',
      decision: 'Личное решение',
      removed: 'Карточка убрана',
      removed_undone: 'Карточка убрана',
      restored: 'Карточка возвращена',
      merged: 'Две карточки слиты в одну'
    };
    for (const e of events.slice(0, 120)) {
      const line = make('div', undefined, 'history-line');
      let detail = '';
      if (e.action === 'decision') {
        try {
          const x = JSON.parse(e.detail);
          detail = x.decision || (x.watched ? 'Просмотрено' : 'Сброшено');
        } catch {}
      }
      line.append(
        make('strong', e.title),
        make('span', names[e.action] || e.action),
        make('span', detail),
        make('time', new Date(e.at).toLocaleString('ru-RU'))
      );
      h.append(line);
    }
    if (!events.length) {
      h.append(make('p', 'Новые действия появятся здесь.'));
    }
    logFold.append(h);
    history.append(logFold);
  }

  const labels = {
    ready: 'К просмотру',
    active: 'Все',
    waitru: 'Ждём озвучку',
    upcoming: 'Скоро',
    local: 'На диске',
    review: 'Без проверки',
    watched: 'Просмотрено',
    priority: 'Приоритет',
    wait: 'Ждать качества',
    reject: 'Скрытые',
    all: 'Весь каталог'
  };
  let cachedLocalIds = new Set();
  if (window.streamMedia?.list) {
    window.streamMedia.list().then((rows) => {
      cachedLocalIds = new Set((rows || []).filter((r) => r.available).map((r) => r.item_id));
      if (lane === 'local') renderTaste();
    }).catch(() => {});
  }
  const extraLanes = new Set(['priority', 'wait', 'reject', 'all']);
  let showExtraFilters = false;

  let layout = 'grid';
  try {
    layout = localStorage.getItem('bah-stream-layout') === 'list' ? 'list' : 'grid';
  } catch {}
  let lane = 'auto';
  let seriesMood = 'all';
  const MOOD_FILTERS = [
    ['all', 'Все'],
    ['running', 'Идут сейчас'],
    ['ended', 'Завершённые'],
    ['crime', 'Криминал и триллер'],
    ['scifi', 'Фантастика и тайны'],
    ['drama', 'Драма и история'],
    ['tracked', 'Слежу за сезонами']
  ];
  const moodBar = make('div', undefined, 'series-mood-bar');
  moodBar.hidden = true;

  const bar = make('div', undefined, 'tools');
  const search = make('input', undefined, 'taste-search');
  const threshold = make('select');
  const filmThreshold = make('select');
  search.placeholder = 'Фильм, актёр, режиссёр';
  search.setAttribute('aria-label', search.placeholder);
  search.oninput = renderTaste;

  for (const n of [6.5, 7, 7.5, 8]) opt(threshold, String(n), 'Сериалы ≥ ' + n.toFixed(1));
  threshold.value = String(seriesMin);
  threshold.onchange = () => {
    seriesMin = Number(threshold.value);
    save();
    renderTaste();
  };

  for (const n of [5, 5.5, 6, 6.5, 7, 8]) opt(filmThreshold, String(n), 'Фильмы ≥ ' + n.toFixed(1));
  filmThreshold.value = String(state.threshold);
  filmThreshold.onchange = () => {
    state.threshold = Number(filmThreshold.value);
    document.getElementById('threshold').value = String(state.threshold);
    save();
    renderTaste();
  };

  let sortMode = 'year';
  const makeIconSvg = (pathD) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', '15');
    svg.setAttribute('height', '15');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const p = document.createElementNS(svg.namespaceURI, 'path');
    p.setAttribute('d', pathD);
    svg.append(p);
    return svg;
  };
  const viewSwitch = make('div', undefined, 'view-mode-switch');
  const gridViewBtn = button('', () => {
    layout = 'grid';
    try { localStorage.setItem('bah-stream-layout', layout); } catch {}
    syncViewBtns();
    renderTaste();
  }, 'view-mode-btn');
  gridViewBtn.title = 'Сетка постеров';
  gridViewBtn.setAttribute('aria-label', 'Сетка постеров');
  gridViewBtn.append(makeIconSvg('M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z'));
  const listViewBtn = button('', () => {
    layout = 'list';
    try { localStorage.setItem('bah-stream-layout', layout); } catch {}
    syncViewBtns();
    renderTaste();
  }, 'view-mode-btn');
  listViewBtn.title = 'Компактный список';
  listViewBtn.setAttribute('aria-label', 'Компактный список');
  listViewBtn.append(makeIconSvg('M4 6h16M4 12h16M4 18h16'));
  const syncViewBtns = () => {
    gridViewBtn.setAttribute('aria-pressed', String(layout === 'grid'));
    listViewBtn.setAttribute('aria-pressed', String(layout === 'list'));
  };
  syncViewBtns();
  viewSwitch.append(gridViewBtn, listViewBtn);

  const sortSelect = make('select', undefined, 'taste-sort-select');
  sortSelect.setAttribute('aria-label', 'Сортировка каталога');
  for (const [sv, sl, up, down] of [['year', 'По годам', 'новые ↑', 'старые ↓'], ['taste', 'По вкусу'], ['rating', 'По рейтингу', 'высокие ↑', 'низкие ↓'], ['mine', 'По моей оценке', 'высокие ↑', 'низкие ↓'], ['added', 'Недавно добавленные']]) {
    opt(sortSelect, sv, sl);
    if (up) Object.assign(sortSelect.lastElementChild.dataset, { up, down });
  }
  sortSelect.value = sortMode;
  sortSelect.onchange = () => {
    sortMode = sortSelect.value;
    renderTaste();
  };

  const layoutBtn = gridViewBtn;
  const filters = make('details', undefined, 'filter-options');
  const pop = make('div', undefined, 'filter-pop');
  filters.append(make('summary', 'Рейтинги'), pop);
  pop.append(filmThreshold, threshold);

  bar.append(Kit.clearable(search), sortSelect, viewSwitch);

  const overview = make('div', undefined, 'stream-overview');
  const summary = make('div', undefined, 'taste-summary');
  const controlsBar = make('div', undefined, 'cinema-controls-bar');
  controlsBar.append(summary, bar);
  const lookupBar = make('div', undefined, 'lookup-bar hidden');
  const list = make('div', undefined, 'taste-list');
  const familyShelf = make('section', undefined, 'family-shelf');
  familyShelf.hidden = true;
  section.append(overview, familyShelf, controlsBar, moodBar, lookupBar, list);

  let lookupTimer = null;
  let lastLookupQuery = '';

  async function runOnlineLookup(q) {
    if (!window.streamLookup || q.length < 2) return;
    lastLookupQuery = q;
    lookupBar.classList.remove('hidden');
    lookupBar.replaceChildren(make('p', 'Ищу «' + q + '» на Кинопоиске и IMDb…', 'lookup-status'));
    try {
      const itemsFound = await window.streamLookup.search(q);
      if (search.value.trim() !== q) return;
      lookupBar.replaceChildren();
      if (!itemsFound?.length) {
        lookupBar.append(make('p', 'По запросу «' + q + '» ничего не найдено в базе.', 'lookup-status'));
        return;
      }
      const head = make('div', undefined, 'lookup-head');
      head.append(
        make('strong', 'Найдено в базе кино («' + q + '»)'),
        button('Скрыть', () => lookupBar.classList.add('hidden'))
      );
      lookupBar.append(head);
      const grid = make('div', undefined, 'lookup-grid');
      for (const cand of itemsFound) {
        const card = make('div', undefined, 'lookup-item');
        const artWrap = make('div', undefined, 'lookup-poster-wrap');
        const candTitle = cand.localizedTitle || cand.title || '?';
        artWrap.append(make('span', candTitle.trim().slice(0, 1).toUpperCase(), 'lookup-poster-mono'));
        const posterSrc = cand.kpId
          ? `https://st.kp.yandex.net/images/film_iphone/iphone360_${cand.kpId}.jpg`
          : cand.imageUrl && String(cand.imageUrl).startsWith('https://')
            ? cand.imageUrl
            : '';
        if (posterSrc) {
          const pim = make('img', undefined, 'lookup-poster');
          pim.src = posterSrc;
          pim.alt = 'Обложка ' + candTitle;
          pim.loading = 'lazy';
          pim.setAttribute('referrerpolicy', 'no-referrer');
          pim.onerror = () => pim.remove();
          artWrap.append(pim);
        }
        const info = make('div', undefined, 'lookup-info');
        const ratingsTxt = [
          typeof cand.kp === 'number' ? 'КП ' + cand.kp.toFixed(1) : null,
          typeof cand.imdb === 'number' ? 'IMDb ' + cand.imdb.toFixed(1) : null
        ]
          .filter(Boolean)
          .join(' · ');
        info.append(
          make('strong', candTitle),
          make('small', [cand.kind, cand.year, cand.country, ratingsTxt].filter(Boolean).join(' · '))
        );
        if (cand.synopsis) info.append(make('p', cand.synopsis, 'lookup-desc'));
        const addBtn = button(
          'Открыть',
          async () => {
            try {
              const id = 'draft:' + (cand.imdbId || 'kp' + cand.kpId);
              await window.StreamFilm.open(id, { ...cand, id, title: cand.originalTitle || cand.title });
            } catch (err) {
              addBtn.disabled = false;
              addBtn.textContent = 'Ошибка: ' + err.message;
            }
          },
          'primary'
        );
        const bodyWrap = make('div', undefined, 'lookup-item-body');
        bodyWrap.append(info, addBtn);
        card.append(artWrap, bodyWrap);
        grid.append(card);
      }
      lookupBar.append(grid);
    } catch (err) {
      lookupBar.replaceChildren(make('p', 'Поиск недоступен: ' + err.message, 'lookup-status'));
    }
  }

  function renderLookupPrompt() {
    const q = search.value.trim();
    if (!window.streamLookup || q.length < 2) {
      lookupBar.classList.add('hidden');
      lookupBar.replaceChildren();
      return;
    }
    if (lastLookupQuery === q && lookupBar.querySelector('.lookup-grid')) return;
    lookupBar.classList.remove('hidden');
    lookupBar.replaceChildren(
      make('span', 'Не нашёл нужный фильм или сериал в своей подборке?'),
      button('Найти «' + q + '» в базе кино', () => runOnlineLookup(q), 'primary')
    );
  }

  search.oninput = () => {
    renderTaste();
    clearTimeout(lookupTimer);
    renderLookupPrompt();
  };

  const PAGE = 40;
  let shownCount = PAGE, shownKey = '', moreObserver = null, renderedRevision = null, renderedTab = null;

  function renderTaste(openItem) {
    summary.replaceChildren();
    list.replaceChildren();
    list.dataset.layout = layout;

    const learnedProfile = T.buildLearnedProfile ? T.buildLearnedProfile(data, tasteProfile) : null;
    const result = data
      .filter((x) =>
        tab === 'Сериалы'
          ? x.kind === 'Сериал' && !T.isFamily(x)
          : tab === 'Новинки'
            ? x.kind === 'Фильм' && !T.isFamily(x)
            : tab === 'Избранное'
              ? x.favorite === true
              : tab === 'Мультики'
                ? T.isFamily(x)
                : !T.isFamily(x)
      )
      .map((x) => ({
        x,
        e: T.evaluate(x, tasteProfile, { seriesMinimum: seriesMin, filmMinimum: state.threshold, learned: learnedProfile })
      }));

    const todayIso = new Date().toISOString().slice(0, 10);
    const isUpcoming = (x) => Boolean(x.waitRuAudio === true || (x.releaseDate && x.releaseDate > todayIso));
    const counts = {
      all: result.length,
      ready: result.filter(({ e }) => ['priority', 'normal', 'wait'].includes(e.lane)).length,
      active: result.filter(({ e }) => ['priority', 'normal', 'wait', 'review'].includes(e.lane)).length,
      waitru: result.filter(({ x }) => x.waitRuAudio === true && !x.watched).length,
      upcoming: result.filter(({ x }) => isUpcoming(x) && !x.watched).length,
      local: result.filter(({ x }) => cachedLocalIds.has(x.id)).length
    };
    result.forEach(({ e }) => (counts[e.lane] = (counts[e.lane] || 0) + 1));

    if (lane === 'auto') {
      lane =
        tab === 'Избранное' || tab === 'Мультики'
          ? 'all'
          : tab === 'Подборка'
            ? counts.ready
              ? 'ready'
              : 'active'
            : 'active';
    }

    overview.replaceChildren();
    const headline = make('div', undefined, 'overview-title');
    headline.append(
      make('small', 'ЛИЧНЫЙ КАТАЛОГ'),
      make('b', tab === 'Избранное' ? 'Избранное' : tab === 'Сериалы' ? 'Сериалы' : tab === 'Новинки' ? 'Фильмы' : tab === 'Мультики' ? 'Мультфильмы' : 'Подборка'),
      make('span', 'Фильмы ≥ ' + Number(state.threshold).toFixed(1) + ' · Сериалы ≥ ' + seriesMin.toFixed(1))
    );
    overview.append(headline);
    for (const [label, count, desc] of [
      ['К ПРОСМОТРУ', counts.ready, 'Проверены оба рейтинга'],
      ['НА ПРОВЕРКУ', counts.review || 0, 'Недостаточно данных']
    ]) {
      const m = make('div', undefined, 'overview-metric');
      m.append(make('small', label), make('strong', String(count)), make('span', desc));
      overview.append(m);
    }

    summary.classList.toggle('is-expanded', showExtraFilters);
    const labelEntries = Object.entries(labels);
    if (tab === 'Избранное' || tab === 'Мультики') {
      const allIdx = labelEntries.findIndex(([k]) => k === 'all');
      if (allIdx > 0) labelEntries.unshift(labelEntries.splice(allIdx, 1)[0]);
    }
    for (const [k, t] of labelEntries) {
      if (!counts[k] && k !== lane && !['ready', 'active', 'all'].includes(k)) continue; // пустой фильтр только занимает место
      const dispLabel = tab === 'Избранное' && k === 'all' ? 'Все избранные' : t;
      const b = button(dispLabel, () => {
        lane = k;
        renderTaste();
      });
      b.dataset.lane = k;
      if (extraLanes.has(k) && !(tab === 'Избранное' && k === 'all')) b.classList.add('taste-lane-extra');
      b.append(make('b', String(counts[k] || 0)));
      b.setAttribute('aria-pressed', String(lane === k));
      summary.append(b);
    }

    const moreFiltersBtn = button(
      showExtraFilters ? 'Скрыть фильтры' : 'Ещё фильтры',
      () => {
        showExtraFilters = !showExtraFilters;
        summary.classList.toggle('is-expanded', showExtraFilters);
        moreFiltersBtn.textContent = showExtraFilters ? 'Скрыть фильтры' : 'Ещё фильтры';
        moreFiltersBtn.setAttribute('aria-expanded', String(showExtraFilters));
      },
      'taste-more-filters'
    );
    moreFiltersBtn.setAttribute('aria-expanded', String(showExtraFilters));
    summary.append(moreFiltersBtn);

    if (tab === 'Сериалы') {
      moodBar.replaceChildren();
      moodBar.hidden = false;
      for (const [mk, ml] of MOOD_FILTERS) {
        const mb = button(ml, () => {
          seriesMood = mk;
          renderTaste();
        }, 'series-mood-chip');
        mb.setAttribute('aria-pressed', String(seriesMood === mk));
        moodBar.append(mb);
      }
    } else {
      seriesMood = 'all';
      moodBar.hidden = true;
      moodBar.replaceChildren();
    }

    const matchMood = (x) => {
      if (tab !== 'Сериалы' || seriesMood === 'all') return true;
      if (seriesMood === 'running') return x.seriesMeta?.status === 'Running';
      if (seriesMood === 'ended') return x.seriesMeta?.status === 'Ended';
      if (seriesMood === 'tracked') return Boolean(x.trackNewSeasons || x.favorite);
      const g = String(x.genre || '').toLowerCase();
      if (seriesMood === 'crime') return /криминал|триллер|детектив|боевик|неонуар|шпион/.test(g);
      if (seriesMood === 'scifi') return /фантаст|фэнтез|постапок|выживан|ужас/.test(g);
      if (seriesMood === 'drama') return /драма|историч|биграф/.test(g);
      return true;
    };

    const order = { priority: 0, normal: 1, review: 2, wait: 3, watched: 4, reject: 5 };
    const freshness = (y) => (Number(y) >= 2026 ? 3 : Number(y) === 2025 ? 2 : Number(y) === 2024 ? 1 : 0);
    const linkedIds = new Set();
    const nowMsRank = Date.now();
    const todayIsoRank = new Date(nowMsRank).toISOString().slice(0, 10);
    const isFreshArrival = (x) => {
      for (const ts of [Number(x.year) >= Number(todayIsoRank.slice(0, 4)) - 1 || x.favorite ? x.newReleaseAt : null, x.ruDubReadyAt, x.newSeasonAt]) {
        if (ts) {
          const d = nowMsRank - Date.parse(ts);
          if (d >= 0 && d < 7 * 86400000) return true;
        }
      }
      for (const iso of [x.digitalReleaseDate, x.releaseDate]) {
        if (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) && iso <= todayIsoRank) {
          const d = nowMsRank - Date.parse(iso + 'T12:00:00Z');
          if (d >= 0 && d < 21 * 86400000) return true;
        }
      }
      return false;
    };
    const boostRank = (x, e) => {
      const y = Number(x.year) || 0;
      const hasRu = Boolean(x.audioLabel && /ру|рус|дубл|2×ru|mvo|dragon|red head|rhs/i.test(x.audioLabel));
      const isHit = /avengers|doomsday|мстител|dune.*(three|третья)|дюна.*третья|cliff booth|клифф|odyssey|одиссея/i.test((x.title || '') + ' ' + (x.localizedTitle || ''));
      let b = 0;
      if (isFreshArrival(x) && !x.watched) b += 35;
      if (y >= 2026 && x.favorite) b += 20;
      if (y >= 2026 && isHit) b += 25;
      if (linkedIds.has(x.id) && hasRu) b += 15;
      if (hasRu && e.lane !== 'wait') b += 8;
      return b;
    };
    const isFutureItem = (x) => Boolean((x.releaseDate && x.releaseDate > todayIsoRank) || Number(x.year) > Number(todayIsoRank.slice(0, 4)));
    const addedAt = new Map(data.map((x, i) => [x.id, i])); // новые карточки встают в начало каталога
    const q = search.value.trim().toLowerCase();
    const filtered = result
      .filter(
        ({ x, e }) =>
          (lane === 'all' ||
            lane === e.lane ||
            (lane === 'waitru' && x.waitRuAudio === true && !x.watched) ||
            (lane === 'upcoming' && isUpcoming(x) && !x.watched) ||
            (lane === 'local' && cachedLocalIds.has(x.id)) ||
            (lane === 'ready' && ['priority', 'normal', 'wait'].includes(e.lane)) ||
            (lane === 'active' && ['priority', 'normal', 'wait', 'review'].includes(e.lane))) &&
          matchMood(x) &&
          [x.title, x.localizedTitle, x.originalTitle, x.actors, x.director, x.country, x.genre]
            .join(' ')
            .toLowerCase()
            .includes(q)
      )
      .sort(
        (a, b) => {
          // Перевёрнутый порядок: пустые значения всё равно остаются в конце
          const back = sortSelect.dataset.dir === 'down', by = (va, vb) => (back ? (va > 0 ? va : 1e9) - (vb > 0 ? vb : 1e9) : vb - va);
          const ga = order[a.e.lane] <= 1 || (a.e.lane === 'wait' && Number(a.x.year) >= 2026) ? 0 : order[a.e.lane];
          const gb = order[b.e.lane] <= 1 || (b.e.lane === 'wait' && Number(b.x.year) >= 2026) ? 0 : order[b.e.lane];
          if (lane === 'upcoming') {
            const ya = Number(a.x.year) || 9999;
            const yb = Number(b.x.year) || 9999;
            const bucket = (y) => (y <= 2027 ? 0 : 1);
            return (
              bucket(ya) - bucket(yb) ||
              ya - yb ||
              Math.max(b.x.kp ?? -1, b.x.imdb ?? -1) - Math.max(a.x.kp ?? -1, a.x.imdb ?? -1) ||
              boostRank(b.x, b.e) - boostRank(a.x, a.e)
            );
          }
          if (sortMode === 'mine') return by(Kit.score10(a.x) || 0, Kit.score10(b.x) || 0) || ga - gb || (Number(b.x.year) || 0) - (Number(a.x.year) || 0);
          if (sortMode === 'added') return (addedAt.get(a.x.id) ?? 1e9) - (addedAt.get(b.x.id) ?? 1e9);
          if (sortMode === 'rating') {
            return (
              ga - gb ||
              by(Math.max(a.x.kp ?? -1, a.x.imdb ?? -1), Math.max(b.x.kp ?? -1, b.x.imdb ?? -1)) ||
              (Number(b.x.year) || 0) - (Number(a.x.year) || 0)
            );
          }
          if (sortMode === 'taste') {
            return (
              ga - gb ||
              boostRank(b.x, b.e) - boostRank(a.x, a.e) ||
              b.e.score - a.e.score ||
              (Number(b.x.year) || 0) - (Number(a.x.year) || 0) ||
              Math.max(b.x.kp ?? -1, b.x.imdb ?? -1) - Math.max(a.x.kp ?? -1, a.x.imdb ?? -1)
            );
          }
          // Default: strict year hierarchy (released 2026 -> 2025 -> ... -> future 2027)
          return (
            ga - gb ||
            Number(isFutureItem(a.x)) - Number(isFutureItem(b.x)) ||
            by(Number(a.x.year) || 0, Number(b.x.year) || 0) ||
            Number(isFreshArrival(b.x) && !b.x.watched) - Number(isFreshArrival(a.x) && !a.x.watched) ||
            String(b.x.releaseDate || '').localeCompare(String(a.x.releaseDate || '')) ||
            boostRank(b.x, b.e) - boostRank(a.x, a.e) ||
            b.e.score - a.e.score ||
            Math.max(b.x.kp ?? -1, b.x.imdb ?? -1, b.x.tmdbRating ?? -1) - Math.max(a.x.kp ?? -1, a.x.imdb ?? -1, a.x.tmdbRating ?? -1) ||
            (b.x.imdb ?? -1) - (a.x.imdb ?? -1) ||
            Number(!!b.x.poster?.id) - Number(!!a.x.poster?.id)
          );
        }
      );

    const mediaPromise = window.streamMedia.list().catch(() => []);
    const headingCountEl = document.getElementById('heading-count');
    if (headingCountEl) {
      headingCountEl.textContent = views[tab] === 'taste' && filtered.length ? String(filtered.length) : '';
    }
    const listFrag = document.createDocumentFragment();

    // Строка списка: всё нужное на одной линии, без правки данных руками.
    const renderRow = ({ x }) => {
      const name = x.localizedTitle || x.title;
      const row = make('article', undefined, 'film-row' + (x.watched ? ' is-seen' : ''));
      row.dataset.itemId = x.id;
      const go2 = button('', () => window.StreamFilm.open(x.id), 'film-row-open');
      go2.setAttribute('aria-label', 'Открыть: ' + name);
      const pic = make('span', name.slice(0, 1), 'film-row-pic');
      if (x.poster?.id) window.streamCatalog.readPoster(x.poster.id).then((src) => {
        if (!src || !pic.isConnected) return;
        const im = make('img');
        im.alt = '';
        im.src = src;
        pic.replaceChildren(im);
      }).catch(() => {});
      const main = make('span', undefined, 'film-row-main');
      const nameEl = make('strong', name);
      if (Kit.isGold(x)) nameEl.prepend(Kit.crown());
      else if (Kit.score10(x)) nameEl.append(make('i', String(Kit.score10(x)), 'row-mine'));
      main.append(nameEl, make('small', [x.year, T.normalizeGenres(x.genre || '', 2), x.director].filter(Boolean).join(' · ')));
      const why = make('span', '', 'film-row-why');
      const aw = x.honors?.length ? x.honors.filter((h) => h.wins && !String(h.id).startsWith('kp-')).slice(0, 2).map((h) => h.title + (h.wins > 1 ? ' ×' + h.wins : '')) : (x.facts?.awards || []).filter((h) => h.id !== 'other').slice(0, 2).map((h) => h.title + (h.count > 1 ? ' ×' + h.count : ''));
      why.textContent = [x.top250 ? 'Топ-250 · № ' + x.top250 : '', ...aw].filter(Boolean).join(' · ') || String(x.actors || '').split(',').slice(0, 3).join(',');
      if (x.top250 || aw.length) why.classList.add('is-honor');
      const marks = make('span', undefined, 'film-row-marks');
      const KP_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4.2 3h4v18h-4V3zm5.2 9L15.8 3h4.2l-6.1 7.2 7.2-1.8v3.1l-7.2 1.2 7.2 1.6v3.1l-7.2-2.2 6.1 5.8h-4.2L9.4 12z"/></svg>';
      for (const [cls, label, val] of [['is-kp', 'КП', x.kp], ['is-imdb', 'IMDb', x.imdb]]) {
        const m = make('span', undefined, 'film-row-mark');
        const ico = make('i', cls === 'is-kp' ? '' : label, 'svc-mark ' + cls);
        if (cls === 'is-kp') ico.innerHTML = KP_SVG;
        m.append(ico, make('b', typeof val === 'number' ? val.toFixed(1) : '—'));
        marks.append(m);
      }
      const q = make('span', x.waitRuAudio ? 'Ждём озвучку' : T.qualityLabel(x.videoQuality) || '', 'film-row-quality');
      go2.append(pic, main, why, marks, q);
      const act = (icon, title, on, fn) => {
        const b = button(icon, () => { if (mutateItem(x.id, fn)) renderTaste(); }, 'film-row-act');
        b.title = title;
        b.setAttribute('aria-label', title + ': ' + name);
        b.setAttribute('aria-pressed', String(on));
        return b;
      };
      row.append(go2,
        act(x.favorite ? '★' : '☆', x.favorite ? 'Убрать из избранного' : 'В избранное', !!x.favorite, (t) => { t.favorite = !t.favorite; }),
        act('✓', x.watched ? 'Вернуть в подборку' : 'Уже смотрел', !!x.watched, (t) => { t.watched = !t.watched; if (t.watched && !t.decision) t.decision = 'понравился'; if (!t.watched) t.decision = ''; }));
      return row;
    };

    // Мультики: лучшие в мире, живая полка из gold.js
    if (tab === 'Мультики' && window.streamLookup?.familyPicks) void window.StreamGold.mountFamily(familyShelf).then(() => { if (tab !== 'Мультики') familyShelf.hidden = true; });
    else familyShelf.hidden = true;

    const renderCard = ({ x, e }) => {
      const displayTitle = x.localizedTitle || x.title;
      const panel = make('article', undefined, 'panel taste-card');
      const top = make('div', undefined, 'taste-top');
      const identity = make('div', undefined, 'taste-identity');
      panel.dataset.itemId = x.id;

      const metaRest = [x.director, x.actors].filter(Boolean).join(' · ');
      const creditsEl = make('div', '', 'taste-credits');
      const displayYear = x.kind === 'Сериал' && x.seriesMeta?.yearRange ? x.seriesMeta.yearRange : (x.year ? String(x.year) : '');
      if (displayYear) {
        creditsEl.append(make('span', displayYear, 'taste-year-badge'));
        if (metaRest) creditsEl.append(document.createTextNode(' · ' + metaRest));
      } else {
        creditsEl.textContent = metaRest || 'Данные уточняются';
      }
      identity.append(
        make('div', displayTitle, 'taste-title'),
        creditsEl
      );

      top.append(make('div', displayTitle.slice(0, 1).toUpperCase(), 'poster-stub'), identity);

      for (const [name, val] of [
        ['IMDb', x.imdb],
        ['КП', x.kp]
      ]) {
        const b = make('div', undefined, 'taste-rating');
        b.append(make('small', name), make('strong', typeof val === 'number' ? val.toFixed(1) : '—'));
        top.append(b);
      }

      const status = make('div', labels[e.lane], 'taste-lane');
      status.dataset.lane = e.lane;
      top.append(status);

      // Единая обложка 2:3 без дубля заголовка и лишних кнопок смены обложки внутри .media-cover
      const cover = make('div', undefined, 'media-cover');
      cover.dataset.variant = String([...x.title].reduce((n, c) => n + c.codePointAt(0), 0) % 3);

      const kindLabel = (x.kind === 'Сериал' ? 'СЕРИАЛ' : 'ФИЛЬМ') + (x.year ? ' · ' + x.year : '');
      const coverMark = make('span', kindLabel, 'cover-mark');
      const coverMonogram = make('span', displayTitle.trim().slice(0, 1).toUpperCase() || 'Б', 'cover-monogram');
      coverMonogram.setAttribute('aria-hidden', 'true');
      const coverSubParts = [x.director, x.genre].filter(Boolean);
      const coverSub = coverSubParts.length ? make('span', coverSubParts.join(' · '), 'cover-editorial-sub') : null;

      const coverBadges = make('div', undefined, 'cover-badges');
      const leftStack = make('div', undefined, 'cover-badge-stack');
      const coverReadyBadge = make('span', '', 'cover-ready-badge');
      coverReadyBadge.hidden = true;
      leftStack.append(coverReadyBadge);

      if (isFreshArrival(x) && !x.watched) {
        const freshLabel = x.ruDubReadyAt && (nowMsRank - Date.parse(x.ruDubReadyAt) < 7 * 86400000)
          ? 'РУ ВЫШЕЛ'
          : x.newSeasonAt && (nowMsRank - Date.parse(x.newSeasonAt) < 7 * 86400000)
            ? 'НОВЫЙ СЕЗОН'
            : 'НОВИНКА';
        leftStack.append(make('span', freshLabel, 'cover-fresh-badge'));
      }

      const qRaw = String(x.videoQuality || '').trim();
      const hasRuAudioBadge = Boolean(x.audioLabel && /ру|рус|дубл|2×ru|mvo|dragon|red head|rhs|alphaproject/i.test(x.audioLabel));
      if (x.waitRuAudio) {
        leftStack.append(make('span', 'Ждём РУ', 'cover-wait-ru-badge'));
      } else if (qRaw) {
        const isCam = /^(?:TS|TC|CAM|HDTS|TSRip|CAMRip|Telesync|Telecine)$/i.test(qRaw);
        const qText = T.qualityLabel(qRaw) + (hasRuAudioBadge ? ' · РУ' : '');
        const isSuper = !isCam && hasRuAudioBadge && /2160|4k|uhd|remux|blu-?ray|bdrip|web-?dl/i.test(qRaw);
        const qBadge = make('span', qText, isCam ? 'cover-quality-badge is-warn' : 'cover-quality-badge' + (isSuper ? ' is-super' : ''));
        leftStack.append(qBadge);
      } else if (hasRuAudioBadge) {
        leftStack.append(make('span', 'РУ озвучка', 'cover-audio-ru-badge'));
      }
      if (x.kind === 'Сериал' && x.seriesMeta?.totalSeasons) {
        const ws = Array.isArray(x.watchedSeasons) ? x.watchedSeasons : [];
        const relNums = (x.seriesMeta.seasons || []).filter((s) => s.released).map((s) => s.number);
        const latestRel = relNums.length ? relNums[relNums.length - 1] : null;
        if (latestRel && ws.length > 0 && !ws.includes(latestRel)) {
          leftStack.append(make('span', `Новый S${latestRel}`, 'cover-series-badge is-new'));
        } else {
          const stShort = x.seriesMeta.status === 'Ended' ? 'Финал' : x.seriesMeta.status === 'Running' ? 'Идёт' : '';
          const sTxt = `${x.seriesMeta.totalSeasons} сез.` + (stShort ? ` · ${stShort}` : '');
          leftStack.append(make('span', sTxt, 'cover-series-badge' + (x.trackNewSeasons ? ' is-track' : '')));
        }
      }
      if (tab === 'Избранное' && (x.watched || x.decision === 'не понравился')) {
        leftStack.append(make('span', x.decision === 'не понравился' ? 'Не моё' : 'Просмотрено', 'cover-quality-badge is-warn'));
      }
      coverBadges.append(leftStack);

      const mineMark = myMark(x);
      if (mineMark) cover.append(mineMark);
      if (Kit.isGold(x)) panel.classList.add('is-gold');
      const honor = honorOf(x);
      if (honor) {
        const h = make('span', honor[0], 'cover-honor' + (honor[1] === 'номинация' ? ' is-nom' : ''));
        if (honor[1]) h.append(make('b', honor[1]));
        cover.append(h);
      }

      const ratingStack = make('div', undefined, 'cover-rating-stack');
      if (typeof x.kp === 'number') {
        const kpTag = scoreTag('КП', x.kp, 'is-kp');
        if (x.kp >= 7) kpTag.classList.add('is-good');
        ratingStack.append(kpTag);
      }
      if (typeof x.imdb === 'number') {
        const imTag = scoreTag('IMDb', x.imdb, 'is-imdb');
        if (x.imdb >= 7) imTag.classList.add('is-good');
        ratingStack.append(imTag);
      }
      if (typeof x.kp !== 'number' && typeof x.imdb !== 'number' && typeof x.tmdbRating === 'number') {
        const tmTag = scoreTag('TMDB', x.tmdbRating, 'is-imdb');
        if (x.tmdbRating >= 7) tmTag.classList.add('is-good');
        ratingStack.append(tmTag);
      }
      if (typeof x.rtScore === 'number') {
        const rtTag = make('span', 'Критики ' + x.rtScore + '%', 'cover-score-badge is-rt');
        if (x.rtScore >= 70) rtTag.classList.add('is-good');
        ratingStack.append(rtTag);
      }
      if (ratingStack.childNodes.length) coverBadges.append(ratingStack);

      cover.append(coverBadges, coverMark, coverMonogram);
      if (coverSub) cover.append(coverSub);

      const previewArt = x.poster || null;
      if (previewArt?.id) {
        window.streamCatalog
          .readPoster(previewArt.id)
          .then((src) => {
            if (!cover.isConnected) return;
            if (!src) {
              cover.classList.add('poster-unavailable');
              return;
            }
            const im = make('img', undefined, 'real-poster');
            im.alt = (x.poster ? 'Обложка ' : 'Кадр из видео ') + displayTitle;
            im.onload = () => {
              if (!cover.isConnected) return;
              cover.classList.add('has-poster');
              if (x.poster) {
                cover.prepend(im);
              } else {
                cover.classList.add('has-local-frame');
                const backdrop = make('img', undefined, 'frame-backdrop');
                backdrop.alt = '';
                backdrop.setAttribute('aria-hidden', 'true');
                backdrop.src = src;
                const stage = make('div', undefined, 'frame-stage');
                stage.append(im);
                cover.prepend(stage);
                cover.prepend(backdrop);
                cover.append(make('span', x.year ? 'Кадр · ' + x.year : 'Кадр', 'local-frame-note'));
              }
            };
            im.onerror = () => {
              cover.classList.add('poster-unavailable');
            };
            im.src = src;
          })
          .catch(() => {});
      }

      const openFilm = button('Открыть фильм', () => window.StreamFilm.open(x.id), 'film-open');
      openFilm.setAttribute('aria-label', 'Открыть фильм: ' + displayTitle);

      const soon = x.releaseDate > new Date().toISOString().slice(0, 10);
      const triggerWatch = async () => {
        try {
          const rows = await window.streamMedia.list();
          if (x.kind === 'Сериал' || rows.filter((r) => r.item_id === x.id && r.available).length > 1) {
            await window.StreamFilm.open(x.id);
            return;
          }
          const r =
            rows.find((r) => r.item_id === x.id && r.available && !r.completed) ||
            rows.find((r) => r.item_id === x.id && r.available);
          if (r) {
            await window.StreamLibrary.openCard(x.id);
            await window.StreamLibrary.playCinema(r.id, !r.completed);
          } else {
            await window.StreamFilm[soon ? 'open' : 'watch'](x.id);
          }
        } catch (err) {
          showAppToast(err.message, 'error');
        }
      };

      const coverHover = make('div', undefined, 'cover-hover-actions');
      const coverWatch = button(soon ? 'Скоро' : 'Смотреть', triggerWatch, 'cover-watch-btn');
      const animateRemove = (fn) => {
        panel.classList.add('card-leaving');
        setTimeout(() => {
          mutateItem(x.id, fn);
          renderTaste();
        }, 170);
      };
      const coverWatched = button(
        '✓',
        () => {
          animateRemove((target) => {
            target.watched = true;
            if (!target.decision) target.decision = 'понравился';
          });
        },
        'cover-mini-btn'
      );
      coverWatched.title = 'Просмотрено (убрать из подборки)';
      coverWatched.setAttribute('aria-label', 'Отметить просмотренным: ' + displayTitle);

      const coverDismiss = button(
        '✕',
        () => {
          animateRemove((target) => {
            target.decision = 'не понравился';
            target.watched = true;
          });
        },
        'cover-mini-btn'
      );
      coverDismiss.title = 'Не моё (скрыть из подборки)';
      coverDismiss.setAttribute('aria-label', 'Скрыть: ' + displayTitle);

      const coverFav = button(
        x.favorite ? '★' : '☆',
        (ev) => {
          ev.stopPropagation();
          let nowFav = false;
          if (mutateItem(x.id, (target) => {
            target.favorite = !target.favorite;
            nowFav = target.favorite;
          })) {
            showAppToast(nowFav ? 'Добавлено в Избранное' : 'Убрано из Избранного', 'info', 1800);
            renderTaste();
          }
        },
        'cover-fav-btn'
      );
      coverFav.setAttribute('aria-pressed', String(!!x.favorite));
      coverFav.title = x.favorite ? 'Убрать из избранного' : 'В избранное';
      coverHover.append(coverWatch, coverWatched, coverDismiss, coverFav);

      cover.append(openFilm, coverHover);

      const shortDesc = x.synopsis || x.description || '';
      const reasonNode = make('p', e.reasons.join(' · ') || 'Нет персональных совпадений', 'taste-reason');
      panel.append(cover, top, reasonNode);
      if (shortDesc) {
        panel.append(make('p', shortDesc, 'taste-card-desc'));
      }

      const quick = make('div', undefined, 'quick-actions');
      const fav = button(
        x.favorite ? 'В избранном' : 'В избранное',
        () => {
          if (mutateItem(x.id, (target) => { target.favorite = !target.favorite; })) {
            renderTaste();
          }
        },
        'favorite-action'
      );
      fav.setAttribute('aria-pressed', String(!!x.favorite));
      quick.append(fav);

      for (const [label, decisionValue] of [
        ['Интересно', 'интерес'],
        ['Ждать качества', 'ждать качества'],
        ['Понравился', 'понравился'],
        ['Не моё', 'не понравился']
      ]) {
        const b = button(label, () => {
          if (mutateItem(x.id, (target) => {
            target.decision = decisionValue;
            target.watched = ['понравился', 'не понравился'].includes(decisionValue);
          })) {
            renderTaste();
          }
        });
        b.setAttribute('aria-pressed', String(x.decision === decisionValue));
        quick.append(b);
      }

      const watch = button(soon ? 'Скоро' : 'Смотреть', triggerWatch, 'watch-action');

      mediaPromise
        .then((rows) => {
          if (!watch.isConnected && !coverWatch.isConnected) return;
          const r =
            rows.find((r) => r.item_id === x.id && r.available && !r.completed) ||
            rows.find((r) => r.item_id === x.id && r.available);
          const hasOnline = !r && linkedIds.has(x.id);
          let paused = r?.position > 0 && !r.completed;
          if (!paused && x.kind !== 'Сериал') try { paused = JSON.parse(localStorage.getItem('bah_stream_pos_' + x.id) || 'null')?.pos > 60; } catch {}
          const actionText = paused ? 'Продолжить' : soon ? 'Скоро' : 'Смотреть';
          if (watch.isConnected) watch.textContent = actionText;
          if (coverWatch.isConnected) coverWatch.textContent = actionText;
          if (coverReadyBadge.isConnected && r) {
            coverReadyBadge.hidden = false;
            coverReadyBadge.classList.remove('is-online');
            coverReadyBadge.textContent = 'На диске';
          } else if (coverReadyBadge.isConnected && hasOnline) {
            coverReadyBadge.hidden = false;
            coverReadyBadge.classList.add('is-online');
            coverReadyBadge.textContent = 'Онлайн';
          }
        })
        .catch(() => {});

      quick.prepend(watch);
      panel.append(quick);

      const feedback = button(
        'Оценить',
        () => {
          const on = panel.classList.toggle('feedback-open');
          feedback.setAttribute('aria-expanded', String(on));
          feedback.textContent = on ? 'Скрыть оценки' : 'Оценить';
        },
        'feedback-toggle'
      );
      feedback.setAttribute('aria-expanded', 'false');
      panel.append(feedback);

      if (x.migrationConflicts) {
        panel.append(
          make('p', 'При переносе обнаружены различающиеся значения. Проверь карточку; варианты сохранены в экспорте.', 'taste-reason')
        );
      }

      const detail = make('details');
      detail.open = !!openItem && x.id === openItem.id;
      detail.append(
        make('summary', 'Редактировать'),
        make('p', e.reasons.join(' · ') || 'Нет персональных совпадений', 'detail-reason')
      );

      if (x.source) {
        const a = make('a', 'Проверить источник метаданных');
        a.href = x.source;
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        detail.append(a);
      }

      const fillEditor = () => {
      const metadata = make('div', undefined, 'metadata-actions');
      const idInput = make('input');
      idInput.placeholder = 'tt1234567 или ссылка IMDb';
      idInput.value = x.imdbId || '';
      idInput.setAttribute('aria-label', 'IMDb ID');
      const idButton = button('Привязать IMDb', async () => {
        const id = normalizeId(idInput.value);
        if (!id) {
          alert('Некорректный IMDb ID');
          return;
        }
        if (data.some((y) => y.id !== x.id && y.imdbId === id)) {
          alert('Этот IMDb ID уже связан с другой карточкой');
          return;
        }
        if (!(await window.StreamConfirm('Подтверждаешь, что IMDb ' + id + ' соответствует фильму «' + x.title + '» (' + (x.year || 'год неизвестен') + ')?', { title: 'Привязка IMDb', okLabel: 'Привязать' }))) {
          return;
        }
        if (x.imdbId !== id) {
          x.imdb = null;
          delete x.imdbVotes;
          delete x.imdbProvenance;
        }
        x.imdbId = id;
        save();
        renderTaste(x);
      });
      metadata.append(idInput, idButton);

      if (x.imdbId) {
        const a = make('a', 'Открыть IMDb');
        a.href = 'https://www.imdb.com/title/' + x.imdbId + '/';
        a.target = '_blank';
        a.rel = 'noopener noreferrer';
        metadata.append(a);
      }

      const posterButton = button('Выбрать обложку', async () => {
        posterButton.disabled = true;
        try {
          const p = await window.streamCatalog.choosePoster();
          if (p) {
            const target = data.find((y) => y.id === x.id);
            if (target) {
              target.poster = p;
              delete target.posterDismissed;
              save();
              renderTaste(target);
            }
          }
        } catch (err) {
          alert(err.message);
        } finally {
          posterButton.disabled = false;
        }
      });
      metadata.append(posterButton);

      if (x.poster) {
        metadata.append(
          button('Убрать обложку', () => {
            delete x.poster;
            x.posterDismissed = true;
            save();
            renderTaste(x);
          })
        );
      }

      if (x.imdbProvenance) {
        metadata.append(
          make('p', 'IMDb · голосов: ' + x.imdbVotes + ' · импорт ' + new Date(x.imdbProvenance.importedAt).toLocaleDateString('ru-RU'))
        );
      }

      if (x.poster?.sourcePage) {
        const sourceLink = make('a', 'Источник обложки: ' + x.poster.source);
        sourceLink.href = x.poster.sourcePage;
        sourceLink.target = '_blank';
        sourceLink.rel = 'noopener noreferrer';
        metadata.append(sourceLink);
      }

      detail.append(metadata);

      const form = make('div', undefined, 'form');
      const edits = {};
      for (const [k, t] of [
        ['title', 'Название'],
        ['year', 'Год'],
        ['director', 'Режиссёр'],
        ['actors', 'Актёры'],
        ['country', 'Страна'],
        ['genre', 'Жанр'],
        ['theme', 'Тема'],
        ['imdb', 'IMDb'],
        ['kp', 'Кинопоиск'],
        ['videoQuality', 'Качество видео'],
        ['audioQuality', 'Качество озвучки'],
        ['audioStudio', 'Студия озвучки']
      ]) {
        const label = make('label', t);
        const i = make('input');
        i.value = x[k] ?? '';
        if (['imdb', 'kp'].includes(k)) {
          i.type = 'number';
          i.min = '0';
          i.max = '10';
          i.step = '0.1';
        }
        if (k === 'imdb') i.dataset.originalRating = String(x.imdb ?? '');
        edits[k] = i;
        label.append(i);
        form.append(label);
      }

      const kind = make('select');
      const decision = make('select');
      ['Фильм', 'Сериал'].forEach((v) => opt(kind, v, v));
      kind.value = x.kind || 'Фильм';
      ['', 'интерес', 'средний', 'ждать качества', 'понравился', 'не понравился'].forEach((v) =>
        opt(decision, v, v || 'Без личной оценки')
      );
      decision.value = x.decision || '';

      const klabel = make('label', 'Тип');
      const dlabel = make('label', 'Решение');
      klabel.append(kind);
      dlabel.append(decision);
      form.append(klabel, dlabel);
      detail.append(form);

      const actions = make('div', undefined, 'tools');
      actions.append(
        button(
          'Сохранить',
          async () => {
            if (!edits.title.value.trim() || !Object.values(edits).every((i) => i.checkValidity())) {
              alert('Проверь название и рейтинги от 0 до 10');
              return;
            }
            const changedIdentity =
              edits.title.value.trim() !== x.title ||
              String(edits.year.value.trim()) !== String(x.year ?? '') ||
              kind.value !== x.kind;
            if (
              changedIdentity &&
              x.imdbId &&
              !(await window.StreamConfirm('Название, год или тип меняются. Снять привязку IMDb и импортированный рейтинг?', { title: 'Смена карточки', okLabel: 'Снять и сохранить', danger: true }))
            ) {
              return;
            }
            for (const [k, i] of Object.entries(edits)) {
              const v = i.value.trim();
              x[k] = ['imdb', 'kp'].includes(k) ? (v === '' ? null : Number(v)) : v;
            }
            if (changedIdentity && x.imdbId) {
              delete x.imdbId;
              x.imdb = null;
              delete x.imdbVotes;
              delete x.imdbProvenance;
            }
            if (x.imdbProvenance && x.imdb !== Number(edits.imdb.dataset.originalRating)) {
              delete x.imdbVotes;
              delete x.imdbProvenance;
            }
            x.kind = kind.value;
            x.decision = decision.value;
            x.watched = ['понравился', 'не понравился'].includes(x.decision);
            save();
            renderTaste();
          },
          'primary'
        ),
        button('Убрать карточку', async () => {
          if (await window.StreamConfirm('Убрать «' + x.title + '» из персонального списка?', { title: 'Удаление из списка', okLabel: 'Убрать', danger: true })) {
            data = data.filter((y) => y !== x);
            save();
            renderTaste();
            Kit.removed(x);
          }
        })
      );
      detail.append(actions);
      };
      // форма правки создаётся, только когда её открыли
      if (detail.open) fillEditor();
      else detail.addEventListener('toggle', fillEditor, { once: true });
      panel.append(detail);
      return panel;
    };

    // Карточки порциями: сразу 40, дальше по прокрутке. Все 609 разом вешали окно на 7–13 с.
    const viewKey = [tab, lane, sortMode, sortSelect.dataset.dir, seriesMood, q].join('|');
    shownCount = viewKey === shownKey ? Math.max(shownCount, PAGE) : PAGE;
    shownKey = viewKey;
    const openIndex = openItem ? filtered.findIndex(({ x }) => x.id === openItem.id) : -1;
    shownCount = Math.max(shownCount, openIndex + 1);
    const draw = layout === 'list' && !openItem ? renderRow : renderCard;
    for (const f of filtered.slice(0, shownCount)) listFrag.append(draw(f));

    if (!filtered.length) {
      listFrag.append(
        make('div', data.length ? 'Здесь пока пусто. Загляни в «Весь каталог» или смени фильтр.' : 'Собираю каталог. Первые фильмы появятся через минуту.', 'taste-empty')
      );
    }
    list.replaceChildren(listFrag);
    moreObserver?.disconnect();
    if (filtered.length > shownCount) {
      const sentinel = make('div', '', 'list-sentinel');
      sentinel.setAttribute('aria-hidden', 'true');
      list.append(sentinel);
      moreObserver = new IntersectionObserver((en) => {
        if (!en.some((i) => i.isIntersecting)) return;
        const frag = document.createDocumentFragment();
        for (const f of filtered.slice(shownCount, shownCount + PAGE)) frag.append(draw(f));
        shownCount += PAGE;
        sentinel.before(frag);
        moreObserver.unobserve(sentinel);
        if (shownCount >= filtered.length) sentinel.remove();
        else moreObserver.observe(sentinel);
      }, { rootMargin: '900px' });
      moreObserver.observe(sentinel);
    }
    renderedRevision = snap.revision;
    renderedTab = tab;
  }

  let profileDirty = false;
  let refreshRaf = 0;

  const oldGo = go;
  go = function (t) {
    const previous = tab;
    oldGo(t);
    for (const b of nav.children) b.classList.toggle('active', b.dataset.page === t);
    if (t !== previous && t === 'Подборка') lane = 'auto';
    else if (t === 'Избранное' || t === 'Мультики') lane = 'all';
    else if (t !== previous && ['Новинки', 'Сериалы'].includes(t)) lane = 'auto';
    if (t === 'История') renderHistory();
    if (t === 'Мой вкус' || t === 'Настройки') {
      renderProfile();
      profileDirty = false; // renderProfile уже нарисовал свежие данные
    }
    if (views[t] === 'taste') {
      filmThreshold.value = String(state.threshold);
      threshold.value = String(seriesMin);
      renderTaste();
      renderLookupPrompt();
    } else {
      const hc = document.getElementById('heading-count');
      if (hc) hc.textContent = '';
    }
  };

  let waiting = false;
  window.addEventListener('stream-nav-idle', () => { if (waiting) { waiting = false; window.dispatchEvent(new Event('stream-catalog-refresh')); } });
  window.addEventListener('stream-catalog-refresh', () => {
    if (document.querySelector('.film-screen[open], .person-screen[open]')) { waiting = true; return; }
    if (refreshRaf) return;
    refreshRaf = requestAnimationFrame(() => {
      refreshRaf = 0;
      snap = window.streamCatalog.load();
      const same = snap.revision === renderedRevision && tab === renderedTab;
      data = snap.items;
      remember();
      tasteProfile = snap.tasteProfile;
      state.queue = snap.queue;
      if (same) return; // данные те же — не перерисовываем
      renderTaste();
      if (tab === 'История') renderHistory();
      if (tab === 'Настройки' || tab === 'Мой вкус') {
        profileDirty = false;
        if (typeof window.StreamProfileEditor?.refresh === 'function') window.StreamProfileEditor.refresh();
      } else {
        profileDirty = true;
      }
    });
  });

  window.addEventListener('stream-auto-refresh', (e) => {
    const r = e.detail || {};
    const names = {
      updated: 'Каталог обновлён',
      'no-auth': 'Открытые источники активны',
      cached: 'Сохранённая подборка',
      'retry-later': 'Повтор позже',
      'source-unavailable': 'Нет сети',
      'kp-updated': 'Кинопоиск: обновлено',
      'keyless-updated': 'Кинопоиск / IMDb: обновлено',
      'keyless-cached': 'Кинопоиск / IMDb: кэш',
      'keyless-retry': 'Повтор позже',
      'keyless-unavailable': 'Источник временно недоступен',
      'refresh-error': 'Обновление не выполнено'
    };
    const n = document.getElementById('storage');
    if (n) n.textContent = data.length + ' карточек · ' + (names[r.status] || 'Кэш');
  });

  window.StreamFilmEditor = {
    open(id) {
      layout = 'list';
      layoutBtn.textContent = 'Сетка';
      go('Подборка');
      lane = 'all';
      search.value = '';
      const item = data.find((x) => x.id === id);
      renderTaste(item);
      const card = [...list.children].find((c) => c.dataset.itemId === id);
      card?.scrollIntoView({ block: 'center' });
      card?.querySelector('details summary')?.focus();
    }
  };

  globalThis.renderTaste = renderTaste;
  window.StreamProfileEnsure = renderProfile;
  renderProfile();
  renderTaste();
  go('Подборка');
})();
