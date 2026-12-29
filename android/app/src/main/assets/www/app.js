(() => {
  'use strict';

  const TMDB_PROXY = 'https://stream.195-10-205-24.sslip.io/tmdb';
  const TORR_PROXY = 'https://stream.195-10-205-24.sslip.io/torrents';
  const TORR_LOCAL = 'http://127.0.0.1:8090';
  const IMG_W342 = 'https://image.tmdb.org/t/p/w342';
  const IMG_W780 = 'https://image.tmdb.org/t/p/w780';
  const IMG_ORIG = 'https://image.tmdb.org/t/p/w1280';

  const STORE_KEY = 'bah_stream_android_v113';
  const THEMES = [
    { id: 'liquid-light', label: 'Liquid' },
    { id: 'liquid-dark', label: 'Liquid Dark' },
    { id: 'obsidian', label: 'Obsidian' },
    { id: 'noir', label: 'Noir' }
  ];

  const GENRES = {
    28: 'Боевик', 12: 'Приключения', 16: 'Мультфильм', 35: 'Комедия',
    80: 'Криминал', 99: 'Документальный', 18: 'Драма', 10751: 'Семейный',
    14: 'Фэнтези', 36: 'История', 27: 'Ужасы', 10402: 'Музыка',
    9648: 'Детектив', 10749: 'Мелодрама', 878: 'Фантастика', 10770: 'ТВ-фильм',
    53: 'Триллер', 10752: 'Военный', 37: 'Вестерн', 10759: 'Боевик',
    10762: 'Детский', 10765: 'Фантастика', 10768: 'Политика'
  };

  const hasNative = () => typeof window.BahAndroid !== 'undefined';
  const params = new URLSearchParams(location.search);
  const isTv = params.get('tv') === '1' || (hasNative() && window.BahAndroid.isTvMode());
  if (isTv) document.body.classList.add('tv-mode');

  // Async bridge for CORS-free HTTP calls via OkHttp on Android
  const pendingCbs = new Map();
  let cbSeq = 1;
  window.__bahCb = (id, ok, payload) => {
    const entry = pendingCbs.get(id);
    if (!entry) return;
    pendingCbs.delete(id);
    if (ok) entry.resolve(payload);
    else entry.reject(new Error(payload || 'Network error'));
  };

  function httpGet(url) {
    if (hasNative() && window.BahAndroid.httpGetAsync) {
      return new Promise((resolve, reject) => {
        const id = 'g' + (cbSeq++);
        pendingCbs.set(id, { resolve, reject });
        window.BahAndroid.httpGetAsync(id, url);
      });
    }
    return fetch(url).then(async (r) => {
      const t = await r.text();
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return t;
    });
  }

  function httpPostJson(url, obj) {
    const body = JSON.stringify(obj || {});
    if (hasNative() && window.BahAndroid.httpPostJsonAsync) {
      return new Promise((resolve, reject) => {
        const id = 'p' + (cbSeq++);
        pendingCbs.set(id, { resolve, reject });
        window.BahAndroid.httpPostJsonAsync(id, url, body);
      });
    }
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body
    }).then(async (r) => {
      const t = await r.text();
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return t;
    });
  }

  async function getJson(url) {
    return JSON.parse(await httpGet(url));
  }

  function loadStore() {
    const def = {
      theme: 'liquid-light',
      sizeMode: 'compact', // 'compact' (<=5 GB) or '4k'
      threshold: 5.5,
      favorites: [],
      watched: [],
      hidden: [],
      ratings: {}, // itemKey -> 1..10
      resumes: {}, // itemKey -> { pos, dur, magnet, releaseMeta, updatedAt }
      cache: {}    // itemKey -> minimal item meta
    };
    try {
      const raw = (hasNative() ? window.BahAndroid.readStorage(STORE_KEY) : '') || localStorage.getItem(STORE_KEY) || '';
      if (raw) return { ...def, ...JSON.parse(raw) };
    } catch {}
    return def;
  }

  let store = loadStore();
  function saveStore() {
    const raw = JSON.stringify(store);
    try { localStorage.setItem(STORE_KEY, raw); } catch {}
    if (hasNative()) {
      try { window.BahAndroid.writeStorage(STORE_KEY, raw); } catch {}
    }
  }

  function itemKey(it) {
    return `${it.mediaType || 'movie'}:${it.id}`;
  }

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    const pad = (n) => String(n).padStart(2, '0');
    return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
  }

  function fmtSize(bytes) {
    const b = Number(bytes) || 0;
    if (!b) return '';
    const gb = b / (1024 * 1024 * 1024);
    if (gb >= 1) return `${gb.toFixed(gb >= 10 ? 0 : 1).replace('.', ',')} ГБ`;
    return `${Math.round(b / (1024 * 1024))} МБ`;
  }

  // Strict v1.1.3 release filter & studio tiers (0% UKR)
  const UKR_RE = /(?:^|[\s([_.,/|+-])(ukr|ua|укр|ukrainian|украинск|open\s*index|le-?doyen|postmodern|цікава\s*ідея|бабай|tak\s*treba)(?:$|[\s)\]_.,/|+-])/i;
  const RU_MARK_RE = /(^|[\s([_.,/|+-])(rus|ru|рус|дубляж|dub|mvo|dvo|avo|d\d?|p\d?|red\s*head\s*sound|rhs|пифагор|мосфильм|невафильм|flarrow|lostfilm|hdrezka|rezka|кубик|jaskier|newstudio|alexfilm|tvshows|amedia|baibako|лицензия|itunes|кинопоиск|профессиональн)(?:$|[\s)\]_.,/|+-])/i;
  const TIER_S_RE = /(red\s*head\s*sound|\brhs\b|пифагор|мосфильм|невафильм|flarrow\s*films?|лицензия|itunes|кинопоиск|официальный\s*дубляж)/i;
  const TIER_A_RE = /(lostfilm|hdrezka|rezka|кубик\s*в\s*кубе|jaskier|newstudio|alexfilm|tvshows|amediateka|baibako|сыендук|гоблин|сербин|гаврилов|яроцкий)/i;
  const LOW_STUDIO_RE = /(dragon\s*money|alphaproject|alpha\s*project|viruseproject|coldfilm|open\s*index|1xbet|любительск|одноголос|машинн|субтитры\s*only)/i;

  function detectStudio(title) {
    const s = String(title || '');
    if (/red\s*head\s*sound|\brhs\b/i.test(s)) return { name: 'Red Head Sound', tier: 'S' };
    if (/пифагор/i.test(s)) return { name: 'Пифагор', tier: 'S' };
    if (/мосфильм/i.test(s)) return { name: 'Мосфильм', tier: 'S' };
    if (/невафильм/i.test(s)) return { name: 'Невафильм', tier: 'S' };
    if (/flarrow/i.test(s)) return { name: 'Flarrow Films', tier: 'S' };
    if (/лицензия|itunes|кинопоиск/i.test(s)) return { name: 'Лицензия', tier: 'S' };
    if (/lostfilm/i.test(s)) return { name: 'LostFilm', tier: 'A' };
    if (/hdrezka|rezka/i.test(s)) return { name: 'HDRezka', tier: 'A' };
    if (/кубик\s*в\s*кубе/i.test(s)) return { name: 'Кубик в кубе', tier: 'A' };
    if (/jaskier/i.test(s)) return { name: 'Jaskier', tier: 'A' };
    if (/newstudio/i.test(s)) return { name: 'NewStudio', tier: 'A' };
    if (/alexfilm/i.test(s)) return { name: 'AlexFilm', tier: 'A' };
    if (/tvshows/i.test(s)) return { name: 'TVShows', tier: 'A' };
    if (/amedia/i.test(s)) return { name: 'Amediateka', tier: 'A' };
    if (/baibako/i.test(s)) return { name: 'BaibaKo', tier: 'A' };
    if (/dragon\s*money/i.test(s)) return { name: 'Dragon Money', tier: 'LOW' };
    if (/alpha\s*project|alphaproject/i.test(s)) return { name: 'AlphaProject', tier: 'LOW' };
    if (/viruseproject/i.test(s)) return { name: 'ViruseProject', tier: 'LOW' };
    if (/coldfilm/i.test(s)) return { name: 'ColdFilm', tier: 'LOW' };
    if (/\bdub\b|дубляж|\|\s*d\d?\s*\|/i.test(s)) return { name: 'Дубляж', tier: 'B' };
    if (/\bmvo\b|многоголос|\|\s*p\d?\s*\|/i.test(s)) return { name: 'MVO', tier: 'B' };
    return { name: 'Русская', tier: 'B' };
  }

  function detectQuality(r) {
    const s = String(r.title || '');
    if (/2160p|\b4k\b|\buhd\b/i.test(s) || r.quality >= 2160) return '4K';
    if (/1080p|bdremux|bluray.*1080/i.test(s) || r.quality >= 1080) return '1080p';
    if (/720p/i.test(s) || r.quality >= 720) return '720p';
    if (/\b(ts|cam|camrip|telesync|hdts)\b/i.test(s)) return 'TS/CAM';
    return 'HD';
  }

  function rankReleases(rawList, sizeMode) {
    const list = Array.isArray(rawList) ? rawList : [];
    const filtered = [];
    for (const r of list) {
      if (!r || !r.magnet) continue;
      const t = String(r.title || '');
      const hasUkr = UKR_RE.test(t);
      const hasRu = RU_MARK_RE.test(t) || /[а-яё]{4,}/i.test(t);
      if (hasUkr && !/dub|дубляж/i.test(t.replace(UKR_RE, ''))) continue;
      if (hasUkr && /open\s*index|le-?doyen|postmodern|цікава\s*ідея|бабай/i.test(t)) continue;
      if (!hasRu) continue;

      const studio = detectStudio(t);
      const quality = detectQuality(r);
      const gb = (Number(r.sizeBytes) || 0) / (1024 * 1024 * 1024);
      let score = 0;

      if (TIER_S_RE.test(t)) score += 125;
      else if (TIER_A_RE.test(t)) score += 90;
      else if (/\bdub\b|дубляж|\|\s*d\d?\s*\|/i.test(t) && !LOW_STUDIO_RE.test(t)) score += 55;
      if (LOW_STUDIO_RE.test(t)) score -= 95;

      if (sizeMode === '4k') {
        if (quality === '4K') score += 90;
        else if (quality === '1080p') score += 45;
      } else {
        if (quality === '1080p') score += 52;
        else if (quality === '720p') score += 28;
        else if (quality === '4K') score += 14;
        if (gb >= 0.85 && gb <= 5.8) score += 38;
        else if (gb > 10) score -= 35;
      }
      if (quality === 'TS/CAM') score -= 80;
      score += Math.min(45, Math.round(Math.log10((Number(r.seeders) || 0) + 1) * 20));

      filtered.push({
        ...r,
        studio: studio.name,
        tier: studio.tier,
        qualityLabel: quality,
        sizeLabel: fmtSize(r.sizeBytes),
        score
      });
    }
    filtered.sort((a, b) => b.score - a.score || (b.seeders || 0) - (a.seeders || 0));
    return filtered.slice(0, 24);
  }

  function normalizeTmdb(raw, fallbackType) {
    if (!raw || !raw.id) return null;
    const mediaType = raw.media_type === 'tv' || raw.media_type === 'movie'
      ? raw.media_type
      : (raw.first_air_date ? 'tv' : (fallbackType || 'movie'));
    const title = raw.title || raw.name || raw.original_title || raw.original_name || 'Без названия';
    const date = raw.release_date || raw.first_air_date || '';
    const year = Number(String(date).slice(0, 4)) || null;
    const genres = (raw.genre_ids || []).map((id) => GENRES[id]).filter(Boolean);
    const vote = Number(raw.vote_average) || 0;
    const item = {
      id: raw.id,
      mediaType,
      title,
      origTitle: raw.original_title || raw.original_name || '',
      year,
      date,
      overview: raw.overview || '',
      rating: vote > 0 ? Math.round(vote * 10) / 10 : null,
      poster: raw.poster_path ? IMG_W342 + raw.poster_path : '',
      backdrop: raw.backdrop_path ? IMG_ORIG + raw.backdrop_path : (raw.poster_path ? IMG_W780 + raw.poster_path : ''),
      genres,
      genreIds: raw.genre_ids || []
    };
    return item;
  }

  // UI refs
  const $ = (id) => document.getElementById(id);
  const grid = $('catalog-grid');
  const emptyState = $('empty-state');
  const hero = $('hero');
  const settingsPanel = $('settings-panel');
  const detailModal = $('detail-modal');
  const bufferOverlay = $('buffer-overlay');

  let activeTab = 'movies';
  let searchQuery = '';
  let currentList = [];
  let activeItem = null;
  let activeReleases = [];
  let activeSeason = 1;
  let activeEpisode = 1;
  let cancelBuffer = false;

  // Theme application
  function applyTheme(themeId) {
    const t = THEMES.find((x) => x.id === themeId) || THEMES[0];
    document.body.setAttribute('data-theme', t.id);
    store.theme = t.id;
    saveStore();
    document.querySelector('.theme-label').textContent = t.label;
    document.querySelectorAll('.theme-choice').forEach((b) => {
      b.classList.toggle('active', b.dataset.themePick === t.id);
    });
  }

  applyTheme(store.theme);

  $('btn-theme').onclick = () => {
    const idx = THEMES.findIndex((x) => x.id === store.theme);
    applyTheme(THEMES[(idx + 1) % THEMES.length].id);
  };
  document.querySelectorAll('.theme-choice').forEach((b) => {
    b.onclick = () => applyTheme(b.dataset.themePick);
  });

  // Engine status poller
  function checkEngine() {
    const el = $('engine-status');
    if (!hasNative()) {
      el.textContent = 'Превью (веб-режим)';
      return;
    }
    try {
      const ok = window.BahAndroid.torrStatus();
      el.textContent = ok ? 'Торрент-движок готов' : 'Запуск торрент-движка…';
      el.classList.toggle('ready', ok);
    } catch {
      el.textContent = 'Локальный режим';
    }
  }
  checkEngine();
  setInterval(checkEngine, 4000);

  // Settings controls
  function syncSettingsUI() {
    document.querySelectorAll('#size-mode-group .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.size === store.sizeMode);
    });
    $('threshold-range').value = String(store.threshold);
    $('threshold-val').textContent = store.threshold.toFixed(1) + '+';
  }
  syncSettingsUI();

  document.querySelectorAll('#size-mode-group .seg-btn').forEach((b) => {
    b.onclick = () => {
      store.sizeMode = b.dataset.size;
      saveStore();
      syncSettingsUI();
    };
  });
  $('threshold-range').oninput = (e) => {
    store.threshold = Number(e.target.value);
    $('threshold-val').textContent = store.threshold.toFixed(1) + '+';
    saveStore();
  };

  // Tabs
  document.querySelectorAll('#nav-tabs .tab').forEach((btn) => {
    btn.onclick = () => {
      activeTab = btn.dataset.tab;
      searchQuery = '';
      $('search-input').value = '';
      $('search-clear').classList.add('hidden');
      document.querySelectorAll('#nav-tabs .tab').forEach((b) => b.classList.toggle('active', b === btn));
      loadTab();
    };
  });

  // Search
  let searchTimer = null;
  $('search-input').oninput = (e) => {
    const q = e.target.value.trim();
    $('search-clear').classList.toggle('hidden', !q);
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      searchQuery = q;
      if (q) runSearch(q);
      else loadTab();
    }, 350);
  };
  $('search-clear').onclick = () => {
    $('search-input').value = '';
    $('search-clear').classList.add('hidden');
    searchQuery = '';
    loadTab();
  };

  async function runSearch(q) {
    settingsPanel.classList.add('hidden');
    hero.classList.add('hidden');
    grid.classList.remove('hidden');
    $('section-title').textContent = `Поиск: ${q}`;
    grid.innerHTML = '';
    emptyState.textContent = 'Ищем…';
    emptyState.classList.remove('hidden');
    try {
      const data = await getJson(`${TMDB_PROXY}/search/multi?language=ru-RU&include_adult=false&query=${encodeURIComponent(q)}`);
      currentList = (data.results || [])
        .filter((r) => r.media_type === 'movie' || r.media_type === 'tv')
        .map((r) => normalizeTmdb(r))
        .filter(Boolean);
      renderGrid(currentList);
    } catch (e) {
      emptyState.textContent = 'Ошибка поиска: ' + e.message;
    }
  }

  async function loadTab() {
    if (activeTab === 'settings') {
      hero.classList.add('hidden');
      grid.classList.add('hidden');
      emptyState.classList.add('hidden');
      settingsPanel.classList.remove('hidden');
      $('section-title').textContent = 'Настройки';
      $('section-count').textContent = '';
      syncSettingsUI();
      return;
    }

    settingsPanel.classList.add('hidden');
    grid.classList.remove('hidden');
    emptyState.textContent = 'Загружаем подборку…';
    emptyState.classList.remove('hidden');
    grid.innerHTML = '';

    if (activeTab === 'favorites') {
      hero.classList.add('hidden');
      $('section-title').textContent = 'Избранное';
      currentList = store.favorites.map((k) => store.cache[k]).filter(Boolean);
      renderGrid(currentList, 'Здесь появятся фильмы, отмеченные звёздочкой.');
      return;
    }
    if (activeTab === 'watched') {
      hero.classList.add('hidden');
      $('section-title').textContent = 'Просмотрено';
      currentList = store.watched.map((k) => store.cache[k]).filter(Boolean);
      renderGrid(currentList, 'Отмеченные просмотренные фильмы и сериалы появятся здесь.');
      return;
    }

    try {
      const hiddenSet = new Set(store.hidden);
      let items = [];
      if (activeTab === 'movies') {
        $('section-title').textContent = 'Свежие фильмы и хиты';
        const [tr, fresh] = await Promise.all([
          getJson(`${TMDB_PROXY}/trending/movie/week?language=ru-RU`),
          getJson(`${TMDB_PROXY}/discover/movie?language=ru-RU&sort_by=popularity.desc&primary_release_date.gte=2025-01-01&vote_count.gte=20`)
        ]);
        const seen = new Set();
        for (const r of [...(tr.results || []), ...(fresh.results || [])]) {
          const it = normalizeTmdb(r, 'movie');
          if (!it || seen.has(it.id) || hiddenSet.has(itemKey(it))) continue;
          if (it.genreIds.includes(16)) continue; // cartoons -> cartoons tab
          if (it.rating && it.rating < store.threshold) continue;
          seen.add(it.id);
          items.push(it);
        }
      } else if (activeTab === 'tv') {
        $('section-title').textContent = 'Сериалы';
        const [tr, fresh] = await Promise.all([
          getJson(`${TMDB_PROXY}/trending/tv/week?language=ru-RU`),
          getJson(`${TMDB_PROXY}/discover/tv?language=ru-RU&sort_by=popularity.desc&first_air_date.gte=2024-01-01&vote_count.gte=15`)
        ]);
        const seen = new Set();
        for (const r of [...(tr.results || []), ...(fresh.results || [])]) {
          const it = normalizeTmdb(r, 'tv');
          if (!it || seen.has(it.id) || hiddenSet.has(itemKey(it))) continue;
          if (it.genreIds.includes(16)) continue;
          if (it.rating && it.rating < Math.min(store.threshold, 6.0)) continue;
          seen.add(it.id);
          items.push(it);
        }
      } else if (activeTab === 'cartoons') {
        $('section-title').textContent = 'Мультфильмы и аниме';
        const [m, t] = await Promise.all([
          getJson(`${TMDB_PROXY}/discover/movie?language=ru-RU&with_genres=16&sort_by=popularity.desc&vote_count.gte=30`),
          getJson(`${TMDB_PROXY}/discover/tv?language=ru-RU&with_genres=16&sort_by=popularity.desc&vote_count.gte=30`)
        ]);
        items = [...(m.results || []).map((r) => normalizeTmdb(r, 'movie')), ...(t.results || []).map((r) => normalizeTmdb(r, 'tv'))]
          .filter((it) => it && !hiddenSet.has(itemKey(it)));
      }

      // Sort released hits above future announcements
      const today = new Date().toISOString().slice(0, 10);
      items.sort((a, b) => {
        const aRel = a.date && a.date <= today ? 1 : 0;
        const bRel = b.date && b.date <= today ? 1 : 0;
        if (aRel !== bRel) return bRel - aRel;
        return (b.rating || 0) - (a.rating || 0);
      });

      currentList = items.slice(0, 30);
      for (const it of currentList) store.cache[itemKey(it)] = it;
      renderHero(currentList[0]);
      renderGrid(currentList);
    } catch (e) {
      hero.classList.add('hidden');
      emptyState.textContent = 'Не удалось загрузить каталог: ' + e.message;
      emptyState.classList.remove('hidden');
    }
  }

  function renderHero(it) {
    if (!it || !it.backdrop) {
      hero.classList.add('hidden');
      return;
    }
    hero.classList.remove('hidden');
    $('hero-bg').src = it.backdrop;
    $('hero-kicker').textContent = it.mediaType === 'tv' ? 'Сериал подборки' : 'Выбор вечера';
    $('hero-title').textContent = it.title;
    $('hero-meta').textContent = [it.year, it.rating ? `IMDb / TMDB ${it.rating.toFixed(1)}` : '', it.genres.slice(0, 2).join(', ')].filter(Boolean).join(' · ');
    $('hero-desc').textContent = it.overview || 'Открой карточку, чтобы выбрать лучшую русскую озвучку и начать просмотр.';
    $('hero-watch').onclick = () => openDetail(it, true);
    $('hero-more').onclick = () => openDetail(it, false);
  }

  function renderGrid(items, emptyMsg = 'Ничего не найдено.') {
    grid.innerHTML = '';
    $('section-count').textContent = items.length ? `${items.length} шт.` : '';
    if (!items.length) {
      emptyState.textContent = emptyMsg;
      emptyState.classList.remove('hidden');
      return;
    }
    emptyState.classList.add('hidden');
    for (const it of items) {
      const k = itemKey(it);
      const res = store.resumes[k];
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'card';
      card.onclick = () => openDetail(it, false);

      const posterHtml = it.poster ? `<img src="${it.poster}" loading="lazy" alt="">` : '';
      const flag = store.watched.includes(k) ? '<span class="card-flag">✓</span>' : (store.favorites.includes(k) ? '<span class="card-flag">★</span>' : '');
      const resumeHtml = res && res.pos > 15 ? `<span class="r-badge resume">▶ ${fmtTime(res.pos)}</span>` : '';

      card.innerHTML = `
        <div class="card-poster-wrap">
          ${posterHtml}
          <div class="card-badge-row">
            ${it.rating ? `<span class="r-badge imdb">★ ${it.rating.toFixed(1)}</span>` : '<span></span>'}
            ${it.mediaType === 'tv' ? '<span class="r-badge">Сериал</span>' : ''}
          </div>
          ${resumeHtml}
          ${flag}
        </div>
        <div class="card-info">
          <div class="card-title">${escapeHtml(it.title)}</div>
          <div class="card-sub">
            <span>${it.year || '—'}</span>
            <span>${escapeHtml(it.genres[0] || '')}</span>
          </div>
        </div>
      `;
      grid.appendChild(card);
    }
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  // Detail modal
  async function openDetail(it, autoPlay) {
    activeItem = it;
    activeReleases = [];
    activeSeason = 1;
    activeEpisode = 1;
    const k = itemKey(it);
    store.cache[k] = it;

    $('modal-backdrop-img').src = it.backdrop || it.poster || '';
    $('modal-poster').src = it.poster || '';
    $('modal-title').textContent = it.title;
    $('modal-meta').textContent = [it.origTitle !== it.title ? it.origTitle : '', it.year, it.mediaType === 'tv' ? 'Сериал' : 'Фильм'].filter(Boolean).join(' · ');
    $('modal-ratings').innerHTML = it.rating
      ? `<span class="imdb-pill"><strong>IMDb/TMDB</strong> ${it.rating.toFixed(1)}</span>`
      : '';
    $('modal-genres').innerHTML = (it.genres || []).slice(0, 4).map((g) => `<span class="g-chip">${escapeHtml(g)}</span>`).join('');
    $('modal-overview').textContent = it.overview || 'Описание пока не добавлено.';

    syncModalStateButtons();
    renderEqualizer(k);
    updateMainWatchButton();

    $('series-box').classList.add('hidden');
    $('releases-count').textContent = '…';
    $('releases-list').innerHTML = '<div class="muted">Ищем лучшие русские озвучки…</div>';
    detailModal.classList.remove('hidden');

    // Enrich details & seasons
    getJson(`${TMDB_PROXY}/${it.mediaType}/${it.id}?language=ru-RU`).then((d) => {
      if (activeItem?.id !== it.id) return;
      if (d.overview) $('modal-overview').textContent = d.overview;
      if (Array.isArray(d.genres) && d.genres.length) {
        $('modal-genres').innerHTML = d.genres.slice(0, 4).map((g) => `<span class="g-chip">${escapeHtml(g.name)}</span>`).join('');
      }
      if (it.mediaType === 'tv' && Array.isArray(d.seasons)) {
        const realSeasons = d.seasons.filter((s) => s.season_number > 0);
        if (realSeasons.length) renderSeasons(it.id, realSeasons);
      }
    }).catch(() => {});

    // Search torrent releases (strip quotes/punctuation + fallback to origTitle/without year)
    const cleanQ = (s) => String(s || '').replace(/[«»"'„“:!?—–]/g, ' ').replace(/\s+/g, ' ').trim();
    const queries = [
      cleanQ(it.title),
      it.origTitle && it.origTitle !== it.title ? cleanQ(it.origTitle) : '',
      [cleanQ(it.title), it.year].filter(Boolean).join(' ')
    ].filter((q, idx, arr) => q && arr.indexOf(q) === idx);

    try {
      let best = [];
      for (const q of queries) {
        const data = await getJson(`${TORR_PROXY}?q=${encodeURIComponent(q)}`);
        if (activeItem?.id !== it.id) return;
        const ranked = rankReleases(data.results || [], store.sizeMode);
        if (ranked.length > best.length) best = ranked;
        if (best.length >= 3) break;
      }
      activeReleases = best;
      renderReleases();
      if (autoPlay && activeReleases.length) startStream(activeReleases[0]);
    } catch (e) {
      if (activeItem?.id !== it.id) return;
      $('releases-count').textContent = '0';
      $('releases-list').innerHTML = `<div class="muted">Ошибка поиска раздач: ${escapeHtml(e.message)}</div>`;
    }
  }

  function renderSeasons(tvId, seasons) {
    $('series-box').classList.remove('hidden');
    const chips = $('season-chips');
    chips.innerHTML = '';
    seasons.forEach((s) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip-btn' + (s.season_number === activeSeason ? ' active' : '');
      b.textContent = `Сезон ${s.season_number}`;
      b.onclick = () => {
        activeSeason = s.season_number;
        activeEpisode = 1;
        chips.querySelectorAll('.chip-btn').forEach((x) => x.classList.toggle('active', x === b));
        loadEpisodes(tvId, s.season_number);
      };
      chips.appendChild(b);
    });
    loadEpisodes(tvId, activeSeason);
  }

  async function loadEpisodes(tvId, seasonNum) {
    const list = $('episodes-list');
    list.innerHTML = '<div class="muted">Загружаем серии…</div>';
    try {
      const data = await getJson(`${TMDB_PROXY}/tv/${tvId}/season/${seasonNum}?language=ru-RU`);
      const eps = data.episodes || [];
      list.innerHTML = '';
      eps.forEach((ep) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'ep-btn' + (ep.episode_number === activeEpisode ? ' active' : '');
        b.textContent = `${ep.episode_number}. ${ep.name || ('Серия ' + ep.episode_number)}`;
        b.onclick = () => {
          activeEpisode = ep.episode_number;
          list.querySelectorAll('.ep-btn').forEach((x) => x.classList.toggle('active', x === b));
        };
        list.appendChild(b);
      });
    } catch {
      list.innerHTML = '<div class="muted">Список серий временно недоступен</div>';
    }
  }

  function renderReleases() {
    const k = activeItem ? itemKey(activeItem) : '';
    const res = store.resumes[k];
    $('releases-count').textContent = String(activeReleases.length);
    const wrap = $('releases-list');
    wrap.innerHTML = '';
    if (!activeReleases.length) {
      wrap.innerHTML = '<div class="muted">Подходящих русских раздач пока не найдено (украинские и нерусские скрыты).</div>';
      return;
    }
    activeReleases.forEach((rel) => {
      const isResumed = res && res.magnet === rel.magnet && res.pos > 15;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'rel-item' + (isResumed ? ' active' : '');
      btn.innerHTML = `
        <div class="rel-head">
          <span>${escapeHtml(rel.studio)} · ${escapeHtml(rel.qualityLabel)}</span>
          <span>${escapeHtml(rel.sizeLabel)}</span>
        </div>
        <div class="rel-tags">
          ${rel.tier === 'S' ? '<span class="rel-tag tier-s">Топ дубляж</span>' : ''}
          ${isResumed ? `<span class="rel-tag resumed">Смотрели здесь · ${fmtTime(res.pos)}</span>` : ''}
          <span class="rel-tag seeds">Сиды: ${rel.seeders || 0}</span>
          <span class="rel-tag">${escapeHtml(rel.sourceName || rel.tracker || 'Трекер')}</span>
        </div>
        <div class="rel-raw">${escapeHtml(rel.title)}</div>
      `;
      btn.onclick = () => startStream(rel);
      wrap.appendChild(btn);
    });
  }

  function updateMainWatchButton() {
    if (!activeItem) return;
    const res = store.resumes[itemKey(activeItem)];
    const btn = $('modal-watch');
    if (res && res.pos > 15) {
      const label = res.releaseMeta?.studio ? ` · ${res.releaseMeta.studio}` : '';
      btn.textContent = `▶ Продолжить · ${fmtTime(res.pos)}${label}`;
    } else {
      btn.textContent = '▶ Смотреть';
    }
  }

  function syncModalStateButtons() {
    if (!activeItem) return;
    const k = itemKey(activeItem);
    const fav = store.favorites.includes(k);
    const wat = store.watched.includes(k);
    $('modal-fav').classList.toggle('active', fav);
    $('modal-fav').textContent = fav ? '★' : '☆';
    $('modal-watched').classList.toggle('active', wat);
  }

  function renderEqualizer(k) {
    const wrap = $('modal-eq');
    wrap.innerHTML = '';
    const current = Number(store.ratings[k]) || 0;
    $('modal-rate-val').textContent = current ? `${current}/10` : '—';
    for (let i = 1; i <= 10; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'eq-bar' + (i <= current ? ' on' : '');
      b.style.height = `${8 + i * 1.6}px`;
      b.onclick = () => {
        store.ratings[k] = i;
        saveStore();
        renderEqualizer(k);
      };
      wrap.appendChild(b);
    }
  }

  $('modal-close').onclick = () => detailModal.classList.add('hidden');
  detailModal.onclick = (e) => { if (e.target === detailModal) detailModal.classList.add('hidden'); };
  $('releases-toggle').onclick = () => $('releases-list').classList.toggle('hidden');

  $('modal-fav').onclick = () => {
    if (!activeItem) return;
    const k = itemKey(activeItem);
    if (store.favorites.includes(k)) store.favorites = store.favorites.filter((x) => x !== k);
    else store.favorites.unshift(k);
    saveStore();
    syncModalStateButtons();
  };
  $('modal-watched').onclick = () => {
    if (!activeItem) return;
    const k = itemKey(activeItem);
    if (store.watched.includes(k)) store.watched = store.watched.filter((x) => x !== k);
    else store.watched.unshift(k);
    saveStore();
    syncModalStateButtons();
  };
  $('modal-hide').onclick = () => {
    if (!activeItem) return;
    const k = itemKey(activeItem);
    if (!store.hidden.includes(k)) store.hidden.push(k);
    saveStore();
    detailModal.classList.add('hidden');
    loadTab();
  };
  $('modal-watch').onclick = () => {
    if (!activeItem) return;
    const res = store.resumes[itemKey(activeItem)];
    const matched = res?.magnet ? activeReleases.find((r) => r.magnet === res.magnet) : null;
    const target = matched || activeReleases[0];
    if (target) startStream(target);
    else if (res?.magnet) startStream({ magnet: res.magnet, studio: res.releaseMeta?.studio || 'Русская', qualityLabel: res.releaseMeta?.qualityLabel || 'HD', title: activeItem.title });
  };

  $('buffer-cancel').onclick = () => {
    cancelBuffer = true;
    bufferOverlay.classList.add('hidden');
  };

  function pickVideoFile(files, item) {
    const vids = (files || []).filter((f) => /\.(mp4|m4v|mkv|webm|mov|avi|ts)$/i.test(f.path || f.name || ''));
    if (!vids.length) return null;
    if (item.mediaType === 'tv') {
      const sPad = String(activeSeason).padStart(2, '0');
      const ePad = String(activeEpisode).padStart(2, '0');
      const re = new RegExp(`(?:s0*${activeSeason}e0*${activeEpisode}\\b|${activeSeason}x0*${activeEpisode}\\b|s${sPad}[._ -]?e${ePad})`, 'i');
      const hit = vids.find((f) => re.test(f.path || f.name || ''));
      if (hit) return hit;
    }
    return vids.sort((a, b) => (b.length || 0) - (a.length || 0))[0];
  }

  async function startStream(rel) {
    if (!activeItem) return;
    cancelBuffer = false;
    bufferOverlay.classList.remove('hidden');
    $('buffer-title').textContent = 'Подключаем пиры…';
    $('buffer-sub').textContent = `${rel.studio} · ${rel.qualityLabel}`;

    try {
      // Wait for local TorrServer
      let ready = false;
      for (let i = 0; i < 20 && !cancelBuffer; i++) {
        try {
          if (hasNative() ? window.BahAndroid.torrStatus() : true) {
            await httpGet(`${TORR_LOCAL}/echo`);
            ready = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 400));
      }
      if (cancelBuffer) return;
      if (!ready) throw new Error('Встроенный TorrServer ещё запускается. Попробуйте через пару секунд.');

      const added = JSON.parse(await httpPostJson(`${TORR_LOCAL}/torrents`, {
        action: 'add',
        link: rel.magnet,
        title: activeItem.title,
        save_to_db: false
      }));
      const hash = added.hash;
      if (!hash) throw new Error('Не удалось добавить торрент в движок');

      let files = added.file_stats || [];
      for (let i = 0; i < 28 && !files.length && !cancelBuffer; i++) {
        $('buffer-sub').textContent = `Получаем список файлов… (${i + 1} с)`;
        await new Promise((r) => setTimeout(r, 800));
        const info = JSON.parse(await httpPostJson(`${TORR_LOCAL}/torrents`, { action: 'get', hash }));
        files = info.file_stats || [];
      }
      if (cancelBuffer) return;
      const file = pickVideoFile(files, activeItem);
      if (!file) throw new Error('Видеофайлы не найдены в раздаче');

      const fileName = encodeURIComponent(String(file.path || 'video.mkv').split('/').pop());
      const streamUrl = `${TORR_LOCAL}/stream/${fileName}?link=${hash}&index=${file.id}&play`;
      const k = itemKey(activeItem);
      const prev = store.resumes[k];
      const startSec = prev && prev.magnet === rel.magnet ? (Number(prev.pos) || 0) : 0;
      const meta = { studio: rel.studio, qualityLabel: rel.qualityLabel, sizeLabel: rel.sizeLabel };

      bufferOverlay.classList.add('hidden');
      if (hasNative()) {
        window.BahAndroid.openPlayer(
          streamUrl,
          activeItem.title,
          `${rel.studio} · ${rel.qualityLabel}`,
          startSec,
          k,
          rel.magnet,
          JSON.stringify(meta)
        );
      } else {
        alert('Готов поток: ' + streamUrl);
      }
    } catch (e) {
      if (!cancelBuffer) {
        $('buffer-title').textContent = 'Не удалось запустить';
        $('buffer-sub').textContent = e.message || String(e);
      }
    }
  }

  // Called by MainActivity when ExoPlayer exits
  window.__bahOnPlayerReturn = (jsonStr) => {
    try {
      const data = JSON.parse(jsonStr);
      if (!data.itemId || !data.magnet) return;
      const meta = data.releaseJson ? JSON.parse(data.releaseJson) : {};
      store.resumes[data.itemId] = {
        pos: Number(data.positionSec) || 0,
        dur: Number(data.durationSec) || 0,
        magnet: data.magnet,
        releaseMeta: meta,
        updatedAt: Date.now()
      };
      saveStore();
      if (activeItem && itemKey(activeItem) === data.itemId) {
        updateMainWatchButton();
        renderReleases();
      }
    } catch {}
  };

  // Android Back button handler
  window.__bahBack = () => {
    if (!bufferOverlay.classList.contains('hidden')) {
      cancelBuffer = true;
      bufferOverlay.classList.add('hidden');
      return true;
    }
    if (!detailModal.classList.contains('hidden')) {
      detailModal.classList.add('hidden');
      return true;
    }
    if (searchQuery) {
      searchQuery = '';
      $('search-input').value = '';
      $('search-clear').classList.add('hidden');
      loadTab();
      return true;
    }
    if (activeTab !== 'movies') {
      activeTab = 'movies';
      document.querySelectorAll('#nav-tabs .tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === 'movies'));
      loadTab();
      return true;
    }
    return false;
  };

  loadTab();
})();
