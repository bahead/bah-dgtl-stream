(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const make = (tag, t, cls) => {
    const n = document.createElement(tag);
    if (t !== undefined) n.textContent = t;
    if (cls) n.className = cls;
    return n;
  };
  const btn = (t, fn, cls) => {
    const b = make('button', t, cls);
    b.type = 'button';
    b.onclick = fn;
    return b;
  };

  const taste = $('taste');
  const home = make('div', undefined, 'cinema-home');
  const hero = make('section', undefined, 'cinema-hero');
  const resume = make('section', undefined, 'continue-shelf');
  const head = make('div', undefined, 'cinema-shelf-head');
  head.append(make('h2', 'Рекомендации для тебя'));
  const gold = make('section', undefined, 'gold-picks');
  home.append(hero, resume, gold, head);
  taste.prepend(home);

  let revision = 0;
  let mediaRows = [];
  let featuredIndex = 0;
  let heroDir = 0;
  let heroSwitchTimer = 0;
  let heroTab = '';
  // Главный кадр есть в каждой рубрике. В «Подборке» всё вперемешку, дальше только своё.
  const RUBRICS = {
    Подборка: { fits: () => true },
    Новинки: { fits: (x) => x.kind !== 'Сериал' && !window.BAHTaste.isFamily(x), label: 'ЛУЧШИЕ ФИЛЬМЫ' },
    Сериалы: { fits: (x) => x.kind === 'Сериал' && !window.BAHTaste.isFamily(x), label: 'ЛУЧШИЕ СЕРИАЛЫ' },
    Мультики: { fits: (x) => window.BAHTaste.isFamily(x), label: 'ЛУЧШИЕ МУЛЬТФИЛЬМЫ' }
  };

  function stamp(t) {
    const n = Math.floor(t || 0);
    return (
      (Math.floor(n / 3600) ? Math.floor(n / 3600) + ':' : '') +
      String(Math.floor((n % 3600) / 60)).padStart(2, '0') +
      ':' +
      String(n % 60).padStart(2, '0')
    );
  }

  function art(container, item, version) {
    const artRef = item?.poster || null;
    if (!artRef?.id) return;
    window.streamCatalog
      .readPoster(artRef.id)
      .then((src) => {
        if (!src || !container.isConnected || version !== revision) return;
        const im = make('img');
        im.alt = (item.poster ? 'Обложка ' : 'Кадр из видео ') + (item.localizedTitle || item.title);
        im.src = src;
        container.replaceChildren(im);
        container.classList.add('has-art');
        if (container === hero.querySelector('.hero-visual')) {
          const oldBg = hero.querySelector('.hero-backdrop');
          if (oldBg) oldBg.remove();
          const backdrop = make('img', undefined, 'hero-backdrop');
          backdrop.src = src;
          backdrop.alt = '';
          backdrop.setAttribute('aria-hidden', 'true');
          hero.prepend(backdrop);
        }
      })
      .catch(() => {});
  }

  async function openVideo(r) {
    try {
      await window.StreamLibrary.openCard(r.item_id);
      await window.StreamLibrary.playCinema(r.id, !r.completed);
    } catch (e) {
      const msg = $('playmsg');
      if (msg) msg.textContent = e.message;
    }
  }

  function pickFeatured(items, available, queueLinks, snap) {
    const mediaByItem = new Map();
    const inProgressIds = new Set();
    for (const r of available) {
      if (!mediaByItem.has(r.item_id)) mediaByItem.set(r.item_id, r);
      if (r.position > 0 && !r.completed && r.duration > 0 && r.position / r.duration < 0.95) {
        inProgressIds.add(r.item_id);
      }
    }
    const magnetByItem = new Map();
    for (const l of queueLinks || []) {
      if (l?.itemId && l?.magnet && !magnetByItem.has(l.itemId)) magnetByItem.set(l.itemId, l.magnet);
    }
    const todayIso = new Date().toISOString().slice(0, 10); // чего ещё нет, того в главном кадре нет
    const T = window.BAHTaste;
    const learnedProfile = T?.buildLearnedProfile ? T.buildLearnedProfile(items, snap?.tasteProfile) : null;
    const scored = items
      .filter((x) => !(x.releaseDate > todayIso) && !(Number(x.year) > Number(todayIso.slice(0, 4))) && (x.poster?.id || mediaByItem.has(x.id) || magnetByItem.has(x.id)) && RUBRICS[tab].fits(x))
      .map((x) => {
        const m = mediaByItem.get(x.id) || null;
        const linkedMagnet = magnetByItem.get(x.id) || null;
        const e = T
          ? T.evaluate(x, snap?.tasteProfile, {
              filmMinimum: snap?.threshold ?? 5.5,
              seriesMinimum: snap?.seriesMin ?? 7,
              learned: learnedProfile
            })
          : { lane: x.watched ? 'watched' : 'normal', score: 0, matchedActors: [], matchedDirectors: [] };
        if (e.lane === 'watched' || e.lane === 'reject' || inProgressIds.has(x.id)) return null;
        const rating = Math.max(x.kp || 0, x.imdb || 0, !x.kp && !x.imdb && typeof x.tmdbRating === 'number' ? x.tmdbRating : 0);
        const yearNum = Number(x.year) || 0;
        const laneBonus = e.lane === 'priority' || (e.lane === 'wait' && yearNum >= 2026) ? 40 : e.lane === 'normal' ? 22 : e.lane === 'wait' ? 18 : 8;
        // В рубриках «лучшие» решает оценка, а не свежесть
        const yearBonus = (yearNum >= 2026 ? 50 : yearNum === 2025 ? 24 : yearNum === 2024 ? 6 : -18) * (tab === 'Подборка' ? 1 : 0.35);
        const releaseAgeDays = x.releaseDate && /^\d{4}-\d{2}-\d{2}$/.test(x.releaseDate) && x.releaseDate <= todayIso ? (Date.parse(todayIso + 'T12:00:00Z') - Date.parse(x.releaseDate + 'T12:00:00Z')) / 86400000 : -1;
        const freshPremiereBonus = releaseAgeDays >= 0 && releaseAgeDays <= 30 ? 22 : 0;
        const peopleBonus = (e.matchedDirectors?.length || 0) * 16 + Math.min(2, e.matchedActors?.length || 0) * 14;
        const isBlockbuster = /avengers|doomsday|мстител|dune|дюна|cliff booth|клифф|odyssey|одиссея|голодн|hunger games/i.test((x.title || '') + ' ' + (x.localizedTitle || ''));
        const favReleasedBonus = x.favorite && (m || linkedMagnet) ? 38 : x.favorite ? 22 : 0;
        const score =
          laneBonus +
          yearBonus +
          freshPremiereBonus +
          peopleBonus +
          favReleasedBonus +
          (isBlockbuster ? 26 : 0) +
          e.score * 4 +
          (linkedMagnet ? 18 : 0) +
          (m ? 10 : 0) +
          (x.poster?.id ? 22 : 0) +
          rating * 10 +
          (x.synopsis && x.synopsis.length > 60 ? 5 : 0);
        return { x, m, e, linkedMagnet, score };
      })
      .filter(Boolean)
      .sort((a, b) => b.score - a.score);
    if (tab !== 'Подборка') return scored.slice(0, 300);
    // Вперемешку: сериалы и мультфильмы не теряются за новинками
    const T2 = window.BAHTaste, is = { s: (x) => x.kind === 'Сериал', m: (x) => T2.isFamily(x) };
    const extra = [...scored.filter((r) => is.s(r.x) && !is.m(r.x)).slice(0, 40), ...scored.filter((r) => is.m(r.x)).slice(0, 20)].sort((a, b) => b.score - a.score);
    const films = scored.filter((r) => !extra.includes(r)).slice(0, 295);
    return films.flatMap((f, i) => (i % 2 === 1 && extra.length ? [f, extra.shift()] : [f])).concat(extra);
  }

  function renderHero(featuredList, version) {
    const enterDir = heroDir;
    for (const ch of [...hero.children]) {
      if (!ch.classList.contains('coral-well')) ch.remove();
    }
    if (enterDir) {
      hero.dataset.switchDir = enterDir > 0 ? 'next' : 'prev';
      hero.classList.add('is-entering');
      hero.classList.remove('is-switching');
      void hero.offsetWidth;
      requestAnimationFrame(() => requestAnimationFrame(() => hero.classList.remove('is-entering', 'is-switching')));
      heroDir = 0;
    } else {
      requestAnimationFrame(() => hero.classList.remove('is-switching', 'is-entering'));
    }
    if (!featuredList.length) {
      hero.hidden = true;
      return;
    }
    hero.hidden = false;
    if (featuredIndex >= featuredList.length) featuredIndex = 0;
    if (featuredIndex < 0) featuredIndex = featuredList.length - 1;

    const { x, m, e, linkedMagnet } = featuredList[featuredIndex];
    const displayTitle = x.localizedTitle || x.title;
    const isReleased = Boolean(m || linkedMagnet);

    const visual = make('div', undefined, 'hero-visual');
    visual.setAttribute('role', 'button');
    visual.tabIndex = 0;
    visual.title = 'Открыть карточку: ' + displayTitle;
    visual.onclick = () => window.StreamFilm.open(x.id);
    visual.onkeydown = (ev) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault();
        window.StreamFilm.open(x.id);
      }
    };
    visual.append(make('span', displayTitle.slice(0, 1).toUpperCase(), 'hero-placeholder'));

    const copy = make('div', undefined, 'hero-copy');
    const statusRow = make('div', undefined, 'hero-status-row');
    const nowHeroMs = Date.now();
    const todayHeroIso = new Date(nowHeroMs).toISOString().slice(0, 10);
    const isHeroFresh =
      !x.watched &&
      ([x.newReleaseAt, x.ruDubReadyAt, x.newSeasonAt].some((ts) => ts && nowHeroMs - Date.parse(ts) >= 0 && nowHeroMs - Date.parse(ts) < 7 * 86400000) ||
        [x.digitalReleaseDate, x.releaseDate].some((iso) => iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) && iso <= todayHeroIso && nowHeroMs - Date.parse(iso + 'T12:00:00Z') >= 0 && nowHeroMs - Date.parse(iso + 'T12:00:00Z') < 21 * 86400000));
    if (isHeroFresh) {
      statusRow.append(make('span', 'НОВИНКА ДНЯ', 'hero-fresh-banner'));
    }
    if (x.favorite && isReleased) {
      const favBanner = make('span', '', 'hero-fav-banner is-released');
      const liveDot = make('i', undefined, 'hero-live-dot');
      liveDot.setAttribute('aria-hidden', 'true');
      favBanner.append(liveDot, document.createTextNode('Избранное · Вышел — смотреть сейчас'));
      statusRow.append(favBanner);
    } else if (x.favorite) {
      statusRow.append(make('span', 'Избранное · Отслеживается', 'hero-fav-banner'));
    }
    const eyebrow = make(
      'span',
      (RUBRICS[tab]?.label || (window.BAHTaste.isFamily(x) ? 'МУЛЬТФИЛЬМ ДНЯ' : x.kind === 'Сериал' ? 'СЕРИАЛ ДНЯ' : 'ФИЛЬМ ДНЯ')) + ' · ПО ТВОЕМУ ВКУСУ',
      'hero-eyebrow'
    );
    statusRow.append(eyebrow);

    const title = make('h2', displayTitle);

    const scoreRow = make('div', undefined, 'hero-score-row');
    const KP_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4.2 3h4v18h-4V3zm5.2 9L15.8 3h4.2l-6.1 7.2 7.2-1.8v3.1l-7.2 1.2 7.2 1.6v3.1l-7.2-2.2 6.1 5.8h-4.2L9.4 12z"/></svg>';
    const mark = (cls, label, val) => {
      const m = make('span', undefined, 'hero-mark');
      const icon = make('i', cls === 'is-kp' ? '' : label, 'svc-mark ' + cls);
      if (cls === 'is-kp') icon.innerHTML = KP_SVG;
      m.append(icon, make('b', val));
      return m;
    };
    if (x.year) scoreRow.append(make('span', String(x.year), 'hero-year-pill'));
    if (typeof x.kp === 'number') scoreRow.append(mark('is-kp', 'КП', x.kp.toFixed(1)));
    if (typeof x.imdb === 'number') scoreRow.append(mark('is-imdb', 'IMDb', x.imdb.toFixed(1)));
    if (typeof x.rtScore === 'number') scoreRow.append(mark('is-rt', '', x.rtScore + '%'));

    const isCamQuality = /^(?:TS|TC|CAM|HDTS|TSRip|CAMRip|Telesync|Telecine)$/i.test(String(x.videoQuality || '').trim());
    const ruAudioShort = x.audioLabel && /дубл/i.test(x.audioLabel) ? 'РУ Дубляж' : x.audioLabel && /ру|рус|mvo/i.test(x.audioLabel) ? 'РУ озвучка' : '';
    const qualPillText = x.videoQuality
      ? [window.BAHTaste.qualityLabel(x.videoQuality), ruAudioShort].filter(Boolean).join(' · ')
      : isReleased
        ? (ruAudioShort ? 'Онлайн · ' + ruAudioShort : 'Онлайн')
        : x.waitRuAudio
          ? 'Ждём РУ'
          : '';
    if (qualPillText) {
      scoreRow.append(make('span', qualPillText, 'hero-quality-pill' + (isCamQuality ? ' is-cam' : isReleased ? ' is-online' : '')));
    }
    if (x.digitalReleaseDate && /^\d{4}-\d{2}-\d{2}$/.test(x.digitalReleaseDate)) {
      const dtFmt = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(new Date(x.digitalReleaseDate + 'T12:00:00Z'));
      const platTxt = x.digitalPlatform ? ' · ' + x.digitalPlatform : '';
      scoreRow.append(make('span', 'Цифра: ' + dtFmt + platTxt, 'hero-digital-pill'));
    }

    const cleanGenres = window.BAHTaste?.normalizeGenres
      ? window.BAHTaste.normalizeGenres(x.genre || '', 4)
      : String(x.genre || '');
    const prof = window.streamCatalog.load()?.tasteProfile;
    const lv = (n) => window.StreamKit.people.level(n, null, prof);
    const matchedAll = [...new Set([...(e?.matchedDirectors || []), ...(e?.matchedActors || [])])];
    const favPeople = matchedAll.filter((n) => lv(n) === 2);
    const markedPeople = matchedAll.filter((n) => lv(n) === 1);
    const directorInTags = x.director && matchedAll.some((n) => n.toLowerCase() === String(x.director).toLowerCase());
    const metaBits = [
      Number.isFinite(x.durationMinutes) ? x.durationMinutes + ' мин' : null,
      !directorInTags && x.director ? x.director : null
    ].filter(Boolean);
    const meta = metaBits.length ? make('p', metaBits.join(' · '), 'hero-meta') : null;

    const tagsRow = make('div', undefined, 'hero-tags-row');
    if (favPeople.length) {
      const pFav = make('span', '', 'hero-people');
      pFav.append(make('b', 'Любимые:'), document.createTextNode(favPeople.slice(0, 3).join(', ') + (favPeople.length > 3 ? ' и ещё ' + (favPeople.length - 3) : '')));
      tagsRow.append(pFav);
    }
    if (markedPeople.length) {
      const pMark = make('span', '', 'hero-people');
      pMark.append(make('b', 'Отмеченные:'), document.createTextNode(markedPeople.slice(0, 3).join(', ') + (markedPeople.length > 3 ? ' и ещё ' + (markedPeople.length - 3) : '')));
      tagsRow.append(pMark);
    }
    if (cleanGenres) {
      tagsRow.append(make('span', cleanGenres, 'hero-genres'));
    }

    const synopsis = make(
      'p',
      x.synopsis || x.description || cleanGenres || 'Открой карточку фильма для подробностей и запуска.',
      'hero-synopsis'
    );

    const actionRow = make('div', undefined, 'hero-actions');
    const primaryLabel = m
      ? m.position > 0 && !m.completed
        ? 'Продолжить (' + stamp(m.position) + ')'
        : 'Смотреть'
      : 'Смотреть';
    const makePlaySvg = () => {
      const ns = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(ns, 'svg');
      svg.setAttribute('viewBox', '0 0 16 16');
      svg.setAttribute('width', '13');
      svg.setAttribute('height', '13');
      svg.setAttribute('fill', 'currentColor');
      svg.setAttribute('aria-hidden', 'true');
      const poly = document.createElementNS(ns, 'path');
      poly.setAttribute('d', 'M4.2 2.6a.6.6 0 0 1 .9-.5l8.1 5.4a.6.6 0 0 1 0 1L5.1 13.9a.6.6 0 0 1-.9-.5V2.6Z');
      svg.append(poly);
      return svg;
    };
    const primaryBtn = btn(
      '',
      async () => {
        if (m) return openVideo(m);
        if (linkedMagnet && window.StreamWatch) {
          primaryBtn.disabled = true;
          try {
            await window.StreamWatch.play({ itemId: x.id, magnet: linkedMagnet });
          } catch {
            primaryBtn.disabled = false;
            window.StreamFilm.open(x.id);
          }
          return;
        }
        window.StreamFilm.open(x.id);
      },
      'primary hero-play'
    );
    primaryBtn.append(makePlaySvg(), document.createTextNode(primaryLabel));
    const detailsBtn = btn('Подробнее', () => window.StreamFilm.open(x.id), 'hero-secondary');
    actionRow.append(primaryBtn, detailsBtn);

    if (featuredList.length > 1) {
      const switcher = make('div', undefined, 'hero-switch');
      const makeChevron = (dir) => {
        const ns = 'http://www.w3.org/2000/svg';
        const svg = document.createElementNS(ns, 'svg');
        svg.setAttribute('viewBox', '0 0 16 16');
        svg.setAttribute('width', '16');
        svg.setAttribute('height', '16');
        svg.setAttribute('fill', 'none');
        svg.setAttribute('stroke', 'currentColor');
        svg.setAttribute('stroke-width', '2.2');
        svg.setAttribute('stroke-linecap', 'round');
        svg.setAttribute('stroke-linejoin', 'round');
        svg.setAttribute('aria-hidden', 'true');
        const path = document.createElementNS(ns, 'path');
        path.setAttribute('d', dir < 0 ? 'M10 3.2 5.2 8 10 12.8' : 'M6 3.2 10.8 8 6 12.8');
        svg.append(path);
        return svg;
      };
      const switchHero = (targetIdx, dir) => {
        const d = dir ?? (targetIdx >= featuredIndex ? 1 : -1);
        heroDir = d;
        hero.dataset.switchDir = d > 0 ? 'next' : 'prev';
        hero.classList.add('is-switching');
        clearTimeout(heroSwitchTimer);
        heroSwitchTimer = setTimeout(() => {
          heroSwitchTimer = 0;
          featuredIndex = (targetIdx + featuredList.length) % featuredList.length;
          renderHero(featuredList, version);
        }, 120);
      };
      const prevBtn = btn('', () => switchHero(featuredIndex - 1, -1), 'hero-prev-btn');
      prevBtn.append(makeChevron(-1));
      prevBtn.setAttribute('aria-label', 'Предыдущая рекомендация');
      const dots = make('div', undefined, 'hero-dots');
      // Точек на виду двенадцать, окно едет вместе с тобой
      const from = Math.max(0, Math.min(featuredIndex - 5, featuredList.length - 12));
      featuredList.slice(from, from + 12).forEach((itemEntry, k) => {
        const dotIdx = from + k;
        const dot = btn('', () => {
          if (dotIdx !== featuredIndex) switchHero(dotIdx, dotIdx > featuredIndex ? 1 : -1);
        }, 'hero-dot');
        dot.setAttribute('aria-current', String(dotIdx === featuredIndex));
        dot.setAttribute('aria-label', 'Показать: ' + (itemEntry.x.localizedTitle || itemEntry.x.title));
        dots.append(dot);
      });
      const nextBtn = btn('', () => switchHero(featuredIndex + 1, 1), 'hero-next-btn');
      nextBtn.append(makeChevron(1));
      nextBtn.setAttribute('aria-label', 'Следующая рекомендация');
      const heroCount = make('span', `${featuredIndex + 1} / ${featuredList.length}`, 'hero-counter');
      switcher.append(prevBtn, dots, nextBtn, heroCount);
      actionRow.append(switcher);
    }

    copy.append(
      statusRow,
      title,
      scoreRow,
      ...(meta ? [meta] : []),
      ...(tagsRow.childNodes.length ? [tagsRow] : []),
      synopsis,
      actionRow
    );

    const existingWell = hero.querySelector(':scope > .coral-well');
    if (existingWell) hero.insertBefore(visual, existingWell), hero.insertBefore(copy, existingWell);
    else hero.append(visual, copy);
    art(visual, x, version);

    // Мягко подменяем фон на широкоформатный HD-кадр (в скине Liquid фон скрыт — не тратим запросы)
    if (document.body.dataset.theme !== 'coral' && window.streamSources?.stills) {
      const currentHeroId = x.id;
      void window.streamSources
        .stills({
          itemId: x.id,
          title: x.localizedTitle || x.title,
          originalTitle: x.originalTitle || '',
          imdbId: x.imdbId || '',
          year: x.year || null,
          kind: x.kind || 'Фильм'
        })
        .then((sr) => {
          if (version !== revision || !hero.isConnected || featuredList[featuredIndex]?.x?.id !== currentHeroId) return;
          const first = (sr?.stills || [])[0];
          const hdUrl = typeof first === 'string' ? first : first?.full || first?.thumb;
          if (!hdUrl) return;
          const probe = new Image();
          probe.referrerPolicy = 'no-referrer';
          probe.onload = () => {
            if (version !== revision || !hero.isConnected || featuredList[featuredIndex]?.x?.id !== currentHeroId) return;
            if (probe.naturalWidth < 600 || probe.naturalWidth < probe.naturalHeight) return;
            const hdBg = make('img', undefined, 'hero-backdrop is-hd-still');
            hdBg.src = hdUrl;
            hdBg.alt = '';
            hdBg.setAttribute('aria-hidden', 'true');
            hdBg.setAttribute('referrerpolicy', 'no-referrer');
            const oldBg = hero.querySelector('.hero-backdrop');
            hero.prepend(hdBg);
            if (oldBg) setTimeout(() => oldBg.remove(), 350);
          };
          probe.src = hdUrl;
        })
        .catch(() => {});
    }
  }

  async function show() {
    const main = tab === 'Подборка', on = !!RUBRICS[tab];
    taste.classList.toggle('cinema-mode', main);
    if (heroTab !== tab) { heroTab = tab; featuredIndex = 0; }
    resume.hidden = head.hidden = !main;
    if (!main) gold.hidden = true;
    home.hidden = !on;
    if (!on) {
      revision++;
      return;
    }

    const version = ++revision;
    const snapshot = window.streamCatalog.load();
    const items = snapshot?.items || [];
    try {
      mediaRows = await window.streamMedia.list();
    } catch {
      mediaRows = [];
    }
    if (version !== revision || heroTab !== tab) return;

    const available = mediaRows.filter((r) => r.available);
    const byId = new Map(items.map((x) => [x.id, x]));

    const featuredList = pickFeatured(items, available, snapshot?.queueLinks, snapshot);
    renderHero(featuredList, version);
    if (!main) return;
    void window.StreamGold.mountPicks(gold).then(() => { if (tab !== 'Подборка') gold.hidden = true; });

    const continuing = available.filter((r) => {
      const item = byId.get(r.item_id);
      if (!item || item.watched) return false;
      return r.position > 0 && !r.completed && r.duration > 0 && r.position / r.duration < 0.95;
    }).map((r) => ({ kind: 'local', media: r, item: byId.get(r.item_id), pos: r.position, dur: r.duration, label: r.label, at: Date.parse(r.updated || '') || 0 }));

    // Also include unfinished torrent stream sessions from localStorage
    const localIdsSet = new Set(continuing.map((c) => c.item?.id));
    const magnetByItemForResume = new Map();
    for (const l of snapshot?.queueLinks || []) {
      if (l?.itemId && l?.magnet && !magnetByItemForResume.has(l.itemId)) magnetByItemForResume.set(l.itemId, l.magnet);
    }
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i) || '';
        if (!k.startsWith('bah_stream_pos_') || /_f\d+$/.test(k)) continue;
        const itemId = k.slice('bah_stream_pos_'.length);
        if (localIdsSet.has(itemId)) continue;
        const item = byId.get(itemId);
        if (!item || item.watched) continue;
        const saved = JSON.parse(localStorage.getItem(k) || 'null');
        if (!saved || !Number.isFinite(saved.pos) || saved.pos < 2) continue;
        if (saved.duration && saved.pos / saved.duration >= 0.95) continue;
        const mag = saved.magnet || magnetByItemForResume.get(itemId);
        if (!mag) continue;
        continuing.push({
          kind: 'stream',
          item,
          magnet: mag,
          fileIndex: saved.fileIndex || null,
          pos: saved.pos,
          dur: saved.duration || 0,
          label: saved.episodeLabel || '',
          at: Number(saved.at || 0)
        });
      }
    } catch {}
    continuing.sort((a, b) => b.at - a.at);

    resume.replaceChildren();
    resume.hidden = !continuing.length;
    if (continuing.length) {
      resume.append(make('h2', 'Продолжить просмотр'));
      const shelf = make('div', undefined, 'resume-row');
      for (const entry of continuing.slice(0, 8)) {
        const x = entry.item;
        if (!x) continue;
        const wrap = make('div', undefined, 'resume-card-wrap');
        const openFn = () => {
          if (entry.kind === 'local') return openVideo(entry.media);
          if (window.StreamWatch) {
            return window.StreamWatch.play({
              itemId: x.id,
              magnet: entry.magnet,
              fileIndex: entry.fileIndex,
              episodeLabel: entry.label
            });
          }
          return window.StreamFilm.open(x.id);
        };
        const card = btn('', openFn, 'resume-card');
        const p = make('div', undefined, 'resume-poster');
        art(p, x, version);
        if (!(x.poster?.id)) p.append(make('span', (x.localizedTitle || x.title).slice(0, 1)));
        const info = make('div', undefined, 'resume-info');
        info.append(make('strong', x.localizedTitle || x.title));
        const isCam = /^(?:TS|CAM|HDTS|TSRip|CAMRip|Telesync)$/i.test(String(x.videoQuality || '').trim());
        const subText = [entry.label || (entry.kind === 'stream' ? 'Онлайн-поток' : ''), isCam ? 'экранка' : ''].filter(Boolean).join(' · ');
        if (subText && (entry.kind === 'stream' || isCam || continuing.filter((v) => v.item?.id === x.id).length > 1)) {
          const file = make('small', subText, 'resume-file');
          file.title = subText;
          info.append(file);
        }
        info.append(make('small', entry.dur > 0 ? stamp(entry.pos) + ' / ' + stamp(entry.dur) : stamp(entry.pos)));
        if (entry.dur > 0) {
          const bar = make('progress');
          bar.max = entry.dur;
          bar.value = entry.pos;
          info.append(bar);
        }
        card.append(p, info);

        const doneBtn = btn(
          '✓',
          (ev) => {
            ev.stopPropagation();
            try { localStorage.removeItem('bah_stream_pos_' + x.id); } catch {}
            window.streamCatalog.change((s) => {
              const target = s.items.find((i) => i.id === x.id);
              if (!target) return false;
              target.watched = true;
              if (!target.decision) target.decision = 'понравился';
            });
            window.dispatchEvent(new Event('stream-catalog-refresh'));
          },
          'resume-done-btn'
        );
        doneBtn.title = 'Отметить просмотренным';
        doneBtn.setAttribute('aria-label', 'Отметить просмотренным: ' + (x.localizedTitle || x.title));

        wrap.append(card, doneBtn);
        shelf.append(wrap);
      }
      resume.append(shelf);
    }
  }

  const header = $('heading').closest('header');
  const refreshBox = make('div', undefined, 'catalog-refresh-box');
  const refreshStatus = make('span', 'Сохранённая библиотека', 'catalog-refresh-status');
  const refreshButton = btn(
    'Обновить библиотеку',
    async () => {
      if (refreshButton.disabled) return;
      refreshButton.disabled = true;
      refreshButton.textContent = 'Обновление…';
      refreshStatus.textContent = 'Проверяем источники';
      try {
        const r = await window.streamCatalog.refresh();
        showRefresh(r);
      } catch (e) {
        refreshStatus.textContent = 'Обновление не выполнено: ' + String(e.message || e);
      } finally {
        refreshButton.disabled = false;
        refreshButton.textContent = 'Обновить библиотеку';
      }
    },
    'primary catalog-refresh-button'
  );
  const bellBtn = make('button', undefined, 'notif-bell-btn');
  bellBtn.type = 'button';
  bellBtn.setAttribute('aria-label', 'Мониторинг новинок и оповещения');
  bellBtn.title = 'Мониторинг новинок';
  const bellSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  bellSvg.setAttribute('viewBox', '0 0 24 24');
  bellSvg.setAttribute('width', '17');
  bellSvg.setAttribute('height', '17');
  bellSvg.setAttribute('fill', 'none');
  bellSvg.setAttribute('stroke', 'currentColor');
  bellSvg.setAttribute('stroke-width', '2');
  bellSvg.setAttribute('stroke-linecap', 'round');
  bellSvg.setAttribute('stroke-linejoin', 'round');
  const bp1 = document.createElementNS(bellSvg.namespaceURI, 'path');
  bp1.setAttribute('d', 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.73 21a2 2 0 0 1-3.46 0');
  bellSvg.append(bp1);
  const bellBadge = make('span', '', 'notif-bell-badge');
  bellBadge.hidden = true;
  bellBtn.append(bellSvg, bellBadge);

  let notifPop = null;
  let lastNotifState = { lastCheckedAt: null, intervalHours: 6, unreadCount: 0, events: [] };

  function paintBell(st) {
    lastNotifState = st || lastNotifState;
    const n = Number(lastNotifState?.unreadCount || 0);
    bellBadge.hidden = n <= 0;
    bellBadge.textContent = n > 9 ? '9+' : String(n);
    bellBtn.classList.toggle('has-unread', n > 0);
  }

  async function syncBell() {
    if (!window.streamNotifications?.list) return;
    try {
      const st = await window.streamNotifications.list();
      paintBell(st);
    } catch {}
  }

  function closeNotifPop() {
    if (notifPop) {
      notifPop.remove();
      notifPop = null;
    }
  }

  async function toggleNotifPop() {
    if (notifPop) {
      closeNotifPop();
      return;
    }
    await syncBell();
    notifPop = make('div', undefined, 'notif-popover');
    const headRow = make('div', undefined, 'notif-head');
    const hLeft = make('div', undefined, 'notif-head-left');
    hLeft.append(make('strong', 'Мониторинг новинок'));
    const checkedTxt = lastNotifState.lastCheckedAt
      ? 'Проверено: ' + new Date(lastNotifState.lastCheckedAt).toLocaleString('ru-RU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
      : 'Проверка при запуске';
    hLeft.append(make('small', `${checkedTxt} · авто каждые ${lastNotifState.intervalHours || 6} ч`));
    headRow.append(hLeft, btn('×', closeNotifPop, 'notif-close'));
    notifPop.append(headRow);

    const acts = make('div', undefined, 'notif-acts');
    const checkNowBtn = btn('Проверить сейчас', async () => {
      checkNowBtn.disabled = true;
      checkNowBtn.textContent = 'Проверяю…';
      try {
        const r = await window.streamCatalog.refresh();
        showRefresh(r);
        await syncBell();
      } catch {}
      closeNotifPop();
      void toggleNotifPop();
    }, 'notif-act-btn primary');
    const markAllBtn = btn('Прочитано', async () => {
      if (window.streamNotifications?.markRead) {
        const st = await window.streamNotifications.markRead(null).catch(() => null);
        if (st) paintBell(st);
      }
      closeNotifPop();
    }, 'notif-act-btn');
    acts.append(checkNowBtn, markAllBtn);
    notifPop.append(acts);

    const known = new Map((window.streamCatalog.load()?.items || []).map((i) => [i.id, i]));
    const once = new Set();
    // Один фильм — одна строка на событие: повторы одного и того же не нужны.
    const events = (Array.isArray(lastNotifState.events) ? lastNotifState.events : []).filter((ev) => {
      const k = ev.kind + '|' + (ev.itemId || ev.title);
      return !once.has(k) && once.add(k);
    });
    const when = (iso) => {
      const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(iso).setHours(0, 0, 0, 0)) / 86400000);
      return !iso || Number.isNaN(days) ? '' : days <= 0 ? 'сегодня' : days === 1 ? 'вчера' : new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
    };
    const plain = (t) => String(t || '').replace('Обновился релиз / качество', 'Стало лучше качество').replace('Цифровой релиз', 'Выход в цифре').replace(/(\d{4}-\d{2}-\d{2})/, (d) => new Date(d + 'T12:00:00Z').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }));
    if (!events.length) {
      notifPop.append(make('p', 'Новых фильмов, озвучек и сезонов пока нет. Приложение проверяет источники автоматически.', 'notif-empty'));
    } else {
      const listEl = make('div', undefined, 'notif-list');
      const kindMap = {
        ru_dub: ['РУ ОЗВУЧКА', 'is-ru'],
        new_season: ['НОВЫЙ СЕЗОН', 'is-season'],
        new_release: ['НОВИНКА', 'is-new'],
        upcoming_soon: ['СКОРО ЦИФРА', 'is-soon']
      };
      for (const ev of events.slice(0, 12)) {
        const row = make('button', undefined, 'notif-item' + (ev.read ? ' is-read' : ''));
        row.type = 'button';
        const [kLabel, kCls] = kindMap[ev.kind] || ['ОБНОВЛЕНИЕ', 'is-new'];
        const topLine = make('div', undefined, 'notif-item-top');
        const it = known.get(ev.itemId);
        const pic = make('span', (ev.title || '?').slice(0, 1), 'notif-pic');
        if (it?.poster?.id) void window.streamCatalog.readPoster(it.poster.id).then((src) => {
          if (!src) return;
          const im = make('img');
          im.alt = '';
          im.src = src;
          pic.replaceChildren(im);
        }).catch(() => {});
        topLine.append(make('span', kLabel, 'notif-kind ' + kCls), make('time', when(ev.at)));
        const body = make('span', undefined, 'notif-body');
        body.append(topLine, make('strong', it?.localizedTitle || ev.title || ''));
        if (ev.detail) body.append(make('small', plain(ev.detail)));
        row.append(pic, body);
        row.onclick = async () => {
          closeNotifPop();
          if (window.streamNotifications?.markRead) {
            const st = await window.streamNotifications.markRead(ev.id).catch(() => null);
            if (st) paintBell(st);
          }
          if (ev.itemId && window.StreamFilm?.open) void window.StreamFilm.open(ev.itemId);
        };
        listEl.append(row);
      }
      notifPop.append(listEl);
    }

    document.body.append(notifPop);
    setTimeout(() => {
      const onAway = (ev) => {
        if (notifPop && !notifPop.contains(ev.target) && !bellBtn.contains(ev.target)) {
          closeNotifPop();
          document.removeEventListener('click', onAway);
        }
      };
      document.addEventListener('click', onAway);
    }, 0);
  }
  bellBtn.onclick = () => { void toggleNotifPop(); };
  void syncBell();

  refreshStatus.setAttribute('role', 'status');
  refreshStatus.setAttribute('aria-live', 'polite');
  refreshBox.append(refreshStatus, bellBtn, refreshButton);
  header.append(refreshBox);

  let lastRefreshData = null;
  let refreshPop = null;

  refreshStatus.style.cursor = 'pointer';
  refreshStatus.onclick = () => {
    if (refreshPop) {
      refreshPop.remove();
      refreshPop = null;
      return;
    }
    const r = lastRefreshData;
    const titles = Array.isArray(r?.changedTitles) ? r.changedTitles : [];
    const ruReady = Array.isArray(r?.ruDubReadyTitles) ? r.ruDubReadyTitles : [];
    const newSeasons = Array.isArray(r?.newSeasonReadyTitles) ? r.newSeasonReadyTitles : [];
    if (!titles.length && !ruReady.length && !newSeasons.length) return;
    refreshPop = make('div', undefined, 'refresh-details-pop');
    const headRow = make('div', undefined, 'lookup-head');
    headRow.append(make('strong', 'Что обновилось'), btn('×', () => { refreshPop?.remove(); refreshPop = null; }));
    refreshPop.append(headRow);
    if (newSeasons.length) {
      refreshPop.append(make('small', 'Вышел новый сезон:'));
      const nsUl = make('ul');
      for (const nm of newSeasons) nsUl.append(make('li', nm));
      refreshPop.append(nsUl);
    }
    if (ruReady.length) {
      refreshPop.append(make('small', 'Появилась русская озвучка:'));
      const ruUl = make('ul');
      for (const nm of ruReady) ruUl.append(make('li', nm));
      refreshPop.append(ruUl);
    }
    if (titles.length) {
      const ul = make('ul');
      for (const nm of titles) ul.append(make('li', nm));
      refreshPop.append(ul);
    }
    document.body.append(refreshPop);
    setTimeout(() => {
      const onClickAway = (ev) => {
        if (refreshPop && !refreshPop.contains(ev.target) && ev.target !== refreshStatus) {
          refreshPop.remove();
          refreshPop = null;
          document.removeEventListener('click', onClickAway);
        }
      };
      document.addEventListener('click', onClickAway);
    }, 0);
  };

  function showRefresh(r) {
    lastRefreshData = r || null;
    const names = {
      updated: 'Обновлено',
      'kp-updated': 'Кинопоиск обновлён',
      'keyless-updated': 'Обновлено',
      cached: 'Подборка актуальна',
      'keyless-cached': 'Подборка актуальна',
      'keyless-retry': 'Повтор позже',
      'retry-later': 'Повтор позже',
      'keyless-unavailable': 'Источник недоступен',
      'source-unavailable': 'Источник недоступен',
      'no-auth': 'Сохранённая библиотека',
      'refresh-error': 'Не удалось обновить'
    };
    const ruReady = Array.isArray(r?.ruDubReadyTitles) ? r.ruDubReadyTitles : [];
    const newSeasons = Array.isArray(r?.newSeasonReadyTitles) ? r.newSeasonReadyTitles : [];
    const titles = Array.isArray(r?.changedTitles) ? r.changedTitles : [];
    const added = Number(r?.added || 0);
    const updated = Number(r?.updated || 0);
    if (newSeasons.length) {
      refreshStatus.textContent = 'Новый сезон: ' + newSeasons.slice(0, 2).join(', ');
      if (window.showAppToast) window.showAppToast('Вышел новый сезон: ' + newSeasons.join(', '), 'ok', 6500);
    } else if (ruReady.length) {
      refreshStatus.textContent = 'РУ озвучка готова: ' + ruReady.slice(0, 2).join(', ');
      if (window.showAppToast) window.showAppToast('Появилась русская озвучка: ' + ruReady.join(', '), 'ok', 6000);
    } else if (titles.length) {
      refreshStatus.textContent = 'Обновлены: ' + titles.slice(0, 2).join(', ') + (titles.length > 2 ? ' (ещё ' + (titles.length - 2) + ')' : '');
      refreshStatus.title = titles.join('\n');
    } else if (added > 0) {
      refreshStatus.textContent = 'Новых карточек: ' + added;
      refreshStatus.title = 'Нажми, чтобы открыть список';
    } else if (updated > 0) {
      refreshStatus.textContent = 'Подтянуты данные: ' + updated;
      refreshStatus.title = 'Обновлены описания, даты, сезоны или обложки. Нажми для деталей.';
    } else {
      refreshStatus.textContent = names[r?.status] || 'Подборка актуальна';
      refreshStatus.title = '';
    }
  }

  window.addEventListener('stream-auto-refresh', (e) => {
    showRefresh(e.detail || {});
    if (e.detail?.notifications) paintBell(e.detail.notifications);
    else void syncBell();
  });

  function refreshVisibility() {
    refreshBox.hidden = !['Подборка', 'Новинки', 'Сериалы', 'Мультики', 'Библиотека', 'Избранное'].includes(tab);
  }

  window.CinemaHome = { show, syncBell };
  const oldGo = go;
  go = function (t) {
    oldGo(t);
    refreshVisibility();
    if (t === 'Подборка') {
      $('heading').textContent = 'Подборка';
      $('intro').textContent = '';
    }
    show();
  };

  let showRaf = 0;
  const observer = new MutationObserver(() => {
    if (!RUBRICS[tab] || showRaf) return;
    showRaf = requestAnimationFrame(() => {
      showRaf = 0;
      if (RUBRICS[tab]) show();
    });
  });
  observer.observe(taste.querySelector('.taste-list'), { childList: true });
  go('Подборка');
})();
