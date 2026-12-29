(() => {
  'use strict';
  const make = (t, v, c) => {
    const e = document.createElement(t);
    if (v !== undefined) e.textContent = v;
    if (c) e.className = c;
    return e;
  };
  const button = (v, fn, c) => {
    const b = make('button', v, c);
    b.type = 'button';
    b.onclick = fn;
    return b;
  };
  const SVG_PATHS = {
    play: 'M8 5.5l11 6.5-11 6.5z',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm9.5 16.5-4.3-4.3',
    star: 'M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.1 6.6 20l1-6.1-4.4-4.3 6.1-.9z',
    check: 'M5 12.5l4.8 4.8L19.5 7',
    x: 'M6 6l12 12M18 6L6 18',
    folder: 'M3.5 6.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z',
    trash: 'M4 7h16M9 7V5h6v2M6.5 7l1 12h9l1-12',
    alert: 'M12 3.5l9.5 16.5h-19L12 3.5zm0 6v4.5m0 3h.01',
    plus: 'M12 5v14M5 12h14',
    back: 'M14.5 5.5L8 12l6.5 6.5',
    more: 'M5 12h.01M12 12h.01M19 12h.01'
  };
  window.StreamKit.ico = (name, filled) => uiIco(name, filled);
  // Трейлер внутри окна: сначала Rutube (без VPN, по-русски), потом YouTube.
  function openTrailer(q, youtubeId) {
    const box = make('dialog', undefined, 'trailer-box');
    box.setAttribute('aria-label', 'Трейлер: ' + q.title);
    const note = make('p', 'Подключаю трейлер…', 'trailer-note');
    note.setAttribute('role', 'status');
    const x = button('×', () => box.close(), 'trailer-close');
    x.setAttribute('aria-label', 'Закрыть трейлер');
    const bar = make('div', undefined, 'trailer-bar');
    const stage = make('div', undefined, 'trailer-stage');
    const alt = button('YouTube', () => {}, 'trailer-alt');
    alt.title = 'Открыть этот трейлер с YouTube';
    alt.hidden = true;
    bar.append(make('strong', q.title), alt, x);
    stage.append(note);
    box.append(bar, stage);
    box.addEventListener('click', (e) => { if (e.target === box) box.close(); });
    box.addEventListener('close', () => box.remove());
    document.body.append(box);
    box.showModal();
    const limit = (p, ms) => Promise.race([Promise.resolve(p).catch(() => null), new Promise((ok) => setTimeout(() => ok(null), ms))]);
    // Готово, когда страница плеера действительно открылась; иначе пробуем следующий источник.
    const show = (src, ms, onReady) => new Promise((done) => {
      const frame = document.createElement('iframe');
      frame.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
      frame.title = 'Трейлер: ' + q.title;
      frame.src = src;
      // Полную загрузку не ждём: счётчики на странице плеера могут висеть минутами. Плеер готов, когда прислал сообщение.
      const end = (ok) => {
        clearTimeout(fail);
        window.removeEventListener('message', heard);
        if (ok) { note.hidden = true; onReady?.(frame); } else frame.remove();
        done(ok);
      };
      const heard = (e) => { if (e.source === frame.contentWindow) end(true); };
      const fail = setTimeout(() => end(false), ms);
      window.addEventListener('message', heard);
      frame.addEventListener('load', () => end(true), { once: true });
      stage.querySelector('iframe')?.remove();
      note.hidden = false;
      stage.prepend(frame);
    });
    // YouTube — без двух рекламных роликов подряд, но живёт только с рабочим VPN. Rutube открывается всегда.
    const urls = {};
    const NAME = { yt: 'YouTube', ru: 'Rutube' };
    let now = null;
    const run = async (key, ms) => {
      note.textContent = 'Подключаю ' + NAME[key] + '…';
      const ok = await show(urls[key], ms, key === 'ru' ? (f) => { for (const t of [300, 1500]) setTimeout(() => f.contentWindow?.postMessage(JSON.stringify({ type: 'player:play', data: {} }), 'https://rutube.ru'), t); } : null);
      if (ok) now = key;
      const other = now === 'yt' ? 'ru' : 'yt';
      alt.hidden = !(now && urls[other]);
      alt.textContent = 'Включить ' + NAME[other];
      return ok;
    };
    alt.onclick = async () => {
      const back = now, next = now === 'yt' ? 'ru' : 'yt';
      alt.disabled = true;
      if (!await run(next, 12000) && box.isConnected) { delete urls[next]; await run(back, 15000); }
      alt.disabled = false;
    };
    void (async () => {
      const found = limit(window.streamLookup?.trailer?.(q), 10000).then((u) => { if (u) urls.ru = u; });
      const yt = `https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1&rel=0&hl=ru&cc_lang_pref=ru`;
      const check = youtubeId ? limit(window.streamLookup?.route?.(), 12000) : Promise.resolve(null);
      const net = await limit(check, 3500);
      if (net?.alive?.youtube) urls.yt = yt;
      if (urls.yt && box.isConnected && await run('yt', 7000)) { await found; alt.hidden = !urls.ru; return; }
      delete urls.yt;
      await found;
      if (!box.isConnected) return;
      if (urls.ru && await run('ru', 15000)) {
        if (!net && (await check)?.alive?.youtube && box.isConnected) { urls.yt = yt; alt.textContent = 'Включить YouTube'; alt.hidden = false; }
        return;
      }
      if (!box.isConnected) return;
      note.hidden = false;
      note.textContent = 'Трейлер не нашёлся. ';
      const ext = make('a', 'Поискать в браузере');
      ext.href = 'https://rutube.ru/search/?query=' + encodeURIComponent(q.title + ' ' + (q.year || '') + ' трейлер');
      ext.target = '_blank';
      ext.rel = 'noopener noreferrer';
      note.append(ext);
    })();
  }

  const uiIco = (name, filled = false) => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'ui-ico');
    svg.setAttribute('fill', filled ? 'currentColor' : 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '2');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const p = document.createElementNS(svg.namespaceURI, 'path');
    p.setAttribute('d', SVG_PATHS[name] || SVG_PATHS.play);
    svg.append(p);
    return svg;
  };
  const setBtnContent = (btn, iconName, text, filled = false) => {
    btn.replaceChildren(uiIco(iconName, filled), document.createTextNode(text));
  };

  const dialog = make('dialog', undefined, 'film-screen');
  dialog.setAttribute('aria-labelledby', 'film-screen-title');
  document.body.append(dialog);

  const appFrameEl = document.querySelector('.app-frame');
  let modalScrim = appFrameEl?.querySelector('.app-modal-scrim') || null;
  if (appFrameEl && !modalScrim) {
    modalScrim = make('div', undefined, 'app-modal-scrim');
    modalScrim.setAttribute('aria-hidden', 'true');
    modalScrim.onclick = () => stepBack();
    appFrameEl.append(modalScrim);
  }
  const setScrim = (on) => {
    if (appFrameEl) appFrameEl.classList.toggle('has-modal-scrim', !!on);
  };
  const fmtReleaseDate = (iso) => {
    const s = String(iso || '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return '';
    try {
      const dt = new Date(s + 'T12:00:00Z');
      if (Number.isNaN(dt.getTime())) return '';
      return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).format(dt);
    } catch {
      return '';
    }
  };
  const Kit = window.StreamKit, Nav = window.StreamNav;
  const peopleSplit = (v) => String(v || '').split(/[,;\n]+/).map((n) => n.trim()).filter(Boolean);
  const isDraft = (x) => String(x?.id || '').startsWith('draft:');
  const RATING_VERDICTS_10 = {
    1: 'Мимо',
    2: 'Мимо',
    3: 'Слабо',
    4: 'Слабо',
    5: 'На разок',
    6: 'Неплохо',
    7: 'Хорошо',
    8: 'Отлично',
    9: 'Шедевр',
    10: 'В золотой фонд'
  };
  // Цвет шкалы — цвет скина; десятка всегда золотая, до четырёх — красная
  const ratingColor = (v) => (v === 10 ? 'var(--crown, #ffd35c)' : v >= 1 && v <= 4 ? 'var(--danger)' : 'var(--accentDeep)');
  const normalizeUserRating10 = (item) => {
    if (typeof item?.userRating !== 'number' || !Number.isFinite(item.userRating)) return null;
    if (item.userRatingScale === 10 || item.userRating > 5) return Math.max(1, Math.min(10, Math.round(item.userRating)));
    return Math.max(1, Math.min(10, Math.round(item.userRating * 2)));
  };

  let activeLightbox = null;
  function closeLightbox() {
    if (activeLightbox) {
      const lb = activeLightbox;
      activeLightbox = null;
      if (lb.open) lb.close();
      lb.remove();
    }
  }
  function openStillLightbox(entries, startIndex, titleLabel) {
    closeLightbox();
    if (!entries.length) return;
    let idx = Math.max(0, Math.min(entries.length - 1, startIndex));

    const lb = make('dialog', undefined, 'film-still-lightbox');
    lb.setAttribute('aria-label', 'Кадры: ' + titleLabel);

    const frame = make('div', undefined, 'film-lightbox-frame');
    const fullImg = make('img', undefined, 'film-lightbox-img');
    fullImg.setAttribute('referrerpolicy', 'no-referrer');
    fullImg.alt = titleLabel;

    const topBar = make('div', undefined, 'film-lightbox-top');
    const counter = make('span', '', 'film-lightbox-counter');
    const lbClose = button('', () => closeLightbox(), 'film-lightbox-close');
    lbClose.setAttribute('aria-label', 'Закрыть просмотр кадра');
    lbClose.replaceChildren(uiIco('x'));
    topBar.append(counter, lbClose);

    const prevBtn = button('‹', (e) => {
      e.stopPropagation();
      showAt(idx - 1, -1);
    }, 'film-lightbox-nav is-prev');
    prevBtn.setAttribute('aria-label', 'Предыдущий кадр');
    const nextBtn = button('›', (e) => {
      e.stopPropagation();
      showAt(idx + 1, 1);
    }, 'film-lightbox-nav is-next');
    nextBtn.setAttribute('aria-label', 'Следующий кадр');

    const showAt = (n, dir = 0) => {
      idx = (n + entries.length) % entries.length;
      const cur = entries[idx];
      const fullUrl = cur.full || cur.thumb;
      const thumbUrl = cur.thumb || cur.full;
      fullImg.dataset.fallbackUsed = '';
      fullImg.onerror = () => {
        if (!fullImg.dataset.fallbackUsed && thumbUrl && thumbUrl !== fullImg.src) {
          fullImg.dataset.fallbackUsed = '1';
          fullImg.src = thumbUrl;
        }
      };
      fullImg.classList.remove('is-ready', 'is-dir-next', 'is-dir-prev');
      if (dir > 0) fullImg.classList.add('is-dir-next');
      else if (dir < 0) fullImg.classList.add('is-dir-prev');
      void fullImg.offsetWidth;
      fullImg.src = fullUrl;
      counter.textContent = (idx + 1) + ' / ' + entries.length;
      prevBtn.hidden = entries.length <= 1;
      nextBtn.hidden = entries.length <= 1;
    };
    fullImg.onload = () => fullImg.classList.add('is-ready');

    lb.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeLightbox();
      } else if (e.key === 'ArrowLeft' && entries.length > 1) {
        e.preventDefault();
        showAt(idx - 1, -1);
      } else if (e.key === 'ArrowRight' && entries.length > 1) {
        e.preventDefault();
        showAt(idx + 1, 1);
      }
    });
    lb.addEventListener('cancel', (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeLightbox();
    });
    lb.addEventListener('click', (e) => {
      if (e.target !== lb && e.target !== frame && e.target !== fullImg) return;
      if (entries.length < 2) { if (e.target !== fullImg) closeLightbox(); return; }
      const d = e.clientX < window.innerWidth / 2 ? -1 : 1;
      showAt(idx + d, d);
    });
    lb.addEventListener('close', () => {
      if (activeLightbox === lb) activeLightbox = null;
      lb.remove();
    });

    frame.append(fullImg);
    lb.append(topBar, prevBtn, frame, nextBtn);
    document.body.append(lb);
    activeLightbox = lb;
    lb.classList.toggle('is-album', entries.length > 1);
    showAt(idx);
    lb.showModal();
  }

  let version = 0;
  let current = null;
  let returnFocus = null;
  let catalogDirtyWhileOpen = false;
  let pendingRatingTimer = null;
  let pendingRatingCommit = null;

  function flushPendingRating() {
    if (pendingRatingTimer) {
      clearTimeout(pendingRatingTimer);
      pendingRatingTimer = null;
    }
    if (typeof pendingRatingCommit === 'function') {
      const fn = pendingRatingCommit;
      pendingRatingCommit = null;
      fn();
    }
  }

  function markCatalogDirty() {
    if (dialog.open) {
      catalogDirtyWhileOpen = true;
    } else {
      window.dispatchEvent(new Event('stream-catalog-refresh'));
    }
  }

  const time = (n) => {
    const s = Math.floor(n || 0);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };

  const fmtSize = (n) => {
    if (!Number.isFinite(n) || n <= 0) return '';
    if (n >= 1e9) return (n / 1e9).toFixed(2).replace('.', ',') + ' ГБ';
    if (n >= 1e6) return (n / 1e6).toFixed(0) + ' МБ';
    return Math.round(n / 1024) + ' КБ';
  };

  let activeHoverCard = null;
  let hoverCardTimer = null;
  // Карточка закрывается по положению мыши, а не по событию ухода: событие теряется, если плитка уехала или окно подвисло.
  const farFrom = (e) => {
    if (!activeHoverCard) return;
    const r = activeHoverCard.getBoundingClientRect();
    if (e.clientX < r.left - 6 || e.clientX > r.right + 6 || e.clientY < r.top - 6 || e.clientY > r.bottom + 6) clearPersonHover();
  };
  document.addEventListener('pointermove', farFrom, { passive: true });
  document.addEventListener('wheel', () => clearPersonHover(), { passive: true, capture: true });
  document.documentElement.addEventListener('pointerleave', () => clearPersonHover());
  window.addEventListener('blur', () => clearPersonHover());
  function clearPersonHover() {
    if (hoverCardTimer) {
      clearTimeout(hoverCardTimer);
      hoverCardTimer = null;
    }
    if (activeHoverCard) {
      activeHoverCard.remove();
      activeHoverCard = null;
    }
  }

  // Закрыть всё и выйти к списку: запуск просмотра, переход в настройки.
  function close() {
    Nav.clear();
    hide();
  }
  // Шаг назад: к режиссёру, к прошлому фильму или к списку.
  const stepBack = () => (Nav.top()?.type === 'film' ? Nav.back() : hide());
  function hide() {
    tidy();
    if (dialog.open) dialog.close();
  }
  function tidy() {
    flushPendingRating();
    clearPersonHover();
    version++;
    current = null;
    if (!document.querySelector('.person-screen[open]')) setScrim(false);
    closeLightbox();
    if (catalogDirtyWhileOpen) {
      catalogDirtyWhileOpen = false;
      requestAnimationFrame(() => {
        setTimeout(() => window.dispatchEvent(new Event('stream-catalog-refresh')), 0);
      });
    }
  }
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); stepBack(); });

  dialog.addEventListener('close', () => {
    if (dialog.open) return; // окно подняли поверх другого — это не закрытие
    if (current !== null) { tidy(); if (Nav.top()?.type === 'film') Nav.back(); }
    if (returnFocus?.isConnected) returnFocus.focus();
    returnFocus = null;
  });

  dialog.addEventListener('click', (e) => {
    if (e.target === dialog) {
      const b = dialog.getBoundingClientRect();
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) stepBack();
    }
  });

  async function renderReleasesSection(container, x, modalVersion, setStatus, onSearchResult, seasonNumber = null) {
    const api = window.streamSources;
    if (!api) return;

    const fmtResumeTime = (sec) => {
      const s = Math.max(0, Math.floor(Number(sec) || 0));
      const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
      return (h ? h + ':' : '') + String(m).padStart(h ? 2 : 1, '0') + ':' + String(r).padStart(2, '0');
    };
    const btihOf = (mag) => { const m = String(mag || '').match(/urn:btih:([a-f0-9]{40}|[a-z2-7]{32})/i); return m ? m[1].toLowerCase() : ''; };
    const WAVE_SVG = '<svg class="ui-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3"/></svg>';
    const setReleasesHead = (sumEl, textStr, countNum = 0) => {
      sumEl.innerHTML = WAVE_SVG;
      sumEl.append(make('span', textStr, 'release-sum-label'));
      if (countNum > 0) sumEl.append(make('span', String(countNum), 'release-count-pill'));
    };

    const fold = make('details', undefined, 'film-alt-releases');
    const foldSum = make('summary');
    setReleasesHead(foldSum, seasonNumber ? `Озвучки · Сезон ${seasonNumber}` : 'Озвучки и качество');
    fold.append(foldSum);
    const body = make('div', undefined, 'film-releases-list');
    const hint = make('p', seasonNumber ? `Ищу русские раздачи для ${seasonNumber} сезона…` : 'Ищу русские раздачи…', 'film-releases-hint');
    fold.append(hint, body);
    container.replaceChildren(fold);

    const makeCleanTitle = (rel) => {
      if (rel.displayTitle) return rel.displayTitle;
      const parts = [];
      if (rel.qualityTag) parts.push(rel.qualityTag);
      if (rel.audioTag) parts.push(rel.studioLabel ? `${rel.audioTag} (${rel.studioLabel})` : rel.audioTag);
      return parts.length ? parts.join(' · ') : 'Русская версия';
    };

    const runSearch = async () => {
      try {
        const res = await api.search({
          itemId: isDraft(x) ? null : x.id,
          title: x.localizedTitle || x.title,
          originalTitle: x.originalTitle || '',
          imdbId: x.imdbId || '',
          year: x.year || null,
          seasonNumber: Number.isInteger(seasonNumber) && seasonNumber > 0 ? seasonNumber : null,
          kind: x.kind || 'Фильм'
        });
        if (modalVersion !== version || !dialog.open) return;
        if (typeof onSearchResult === 'function') onSearchResult(res);

        body.replaceChildren();
        const goodList = Array.isArray(res?.releases) ? res.releases : [];
        const camList = Array.isArray(res?.badQualityReleases) ? res.badQualityReleases : [];
        const allRu = [...goodList, ...camList].filter((r) => r && r.magnet && r.hasRussianAudio !== false);
        const hiddenNonRu = Number(res?.hiddenNonRuCount || 0);
        const activeCount = Number(res?.activeSearchSources || 0);

        if (!activeCount) {
          setReleasesHead(foldSum, 'Источники поиска', 0);
          hint.textContent = 'Подключи русские источники (NNM-Club, RuTor) в «Настройках → Источники».';
          return;
        }

        if (!allRu.length) {
          setReleasesHead(foldSum, 'Озвучки и качество · пока нет', 0);
          hint.textContent = hiddenNonRu > 0
            ? `Русской озвучки пока нет (скрыто оригиналов и укр.: ${hiddenNonRu}).`
            : 'Русских раздач пока не найдено.';
          const btnCfg = button('Настройки источников', () => { close(); go('Источники'); }, 'film-tool-pill');
          body.append(btnCfg);
          return;
        }

        setReleasesHead(foldSum, seasonNumber ? `Озвучки · Сезон ${seasonNumber}` : 'Озвучки и качество', allRu.length);
        hint.textContent = goodList.length
          ? 'Отсортировано по качеству озвучки и быстрому запуску:'
          : 'Хорошего качества пока нет — найдена экранка с русской озвучкой:';
        if (!window.__streamReleasesCache) window.__streamReleasesCache = new Map();
        if (x.id) window.__streamReleasesCache.set(x.id, allRu);

        const savedRes = window.StreamWatch?.getResume?.(x.id, seasonNumber, null);
        const savedHash = savedRes?.magnet ? btihOf(savedRes.magnet) : '';

        for (const rel of allRu.slice(0, 10)) {
          const isResumed = Boolean(savedHash && rel.magnet && btihOf(rel.magnet) === savedHash && savedRes?.pos >= 10);
          const row = make('div', undefined, 'release-row' + (rel.tier === 'wait-quality' ? ' is-bad-quality' : '') + (isResumed ? ' is-resumed' : ''));
          const info = make('div', undefined, 'release-info');
          info.append(make('strong', makeCleanTitle(rel)));

          const badges = make('div', undefined, 'release-badges');
          if (isResumed) badges.append(make('span', `Смотрели здесь · ${fmtResumeTime(savedRes.pos)}`, 'release-badge is-resumed'));
          if (rel.studioTier === 'S') badges.append(make('span', 'Топ-дубляж', 'release-badge release-audio-ru'));
          else if (rel.studioTier === 'A') badges.append(make('span', 'Студийная', 'release-badge release-audio-ru'));
          if (rel.qualityTag) badges.append(make('span', rel.qualityTag, 'release-badge is-quality'));
          if (rel.sizeBytes) badges.append(make('span', fmtSize(rel.sizeBytes), 'release-badge'));
          if (Number.isFinite(rel.seeders)) badges.append(make('span', 'Сиды ' + rel.seeders, 'release-badge'));
          if (rel.sourceName) {
            const shortSrc = String(rel.sourceName).split('·')[0].trim();
            badges.append(make('span', shortSrc, 'release-badge is-src'));
          }
          info.append(badges);

          const watchRelBtn = button('', async () => {
            watchRelBtn.disabled = true;
            try {
              await x.ensureSaved?.();
              await api.enqueue({ release: rel, itemId: x.id });
              window.dispatchEvent(new Event('stream-catalog-refresh'));
              if (window.StreamWatch) {
                await window.StreamWatch.play({
                  itemId: x.id,
                  magnet: rel.magnet,
                  altReleases: allRu,
                  seasonNumber,
                  releaseMeta: {
                    qualityTag: rel.qualityTag || '',
                    audioTag: rel.audioTag || '',
                    studioLabel: rel.studioLabel || '',
                    sizeBytes: rel.sizeBytes || null,
                    sourceName: rel.sourceName || ''
                  }
                });
                return;
              }
              setBtnContent(watchRelBtn, 'check', 'В очереди');
            } catch (err) {
              watchRelBtn.disabled = false;
              if (setStatus) setStatus('Не удалось запустить: ' + err.message);
            }
          }, (isResumed || rel.tier === 'recommended') ? 'primary release-enqueue' : 'release-enqueue');
          setBtnContent(watchRelBtn, 'play', isResumed ? 'Продолжить' : 'Смотреть', true);
          row.append(info, watchRelBtn);
          body.append(row);
        }
      } catch (err) {
        if (modalVersion === version) {
          foldSum.textContent = 'Другие озвучки';
          hint.textContent = 'Поиск временно недоступен: ' + err.message;
        }
      }
    };

    try {
      const cfg = await api.list();
      if (modalVersion !== version || !dialog.open) return;
      const searchSources = (cfg?.sources || []).filter((s) => s.enabled && ['nnm-search', 'torznab', 'rss', 'html-search', 'json-api', 'solid-api', 'yts-api'].includes(s.type));
      if (searchSources.length) {
        void runSearch();
      } else {
        foldSum.textContent = 'Источники';
        hint.textContent = 'Включи NNM-Club или RuTor в «Настройках → Источники».';
      }
    } catch {
      foldSum.textContent = 'Источники';
      hint.textContent = 'Источники готовы к настройке.';
    }
  }

  const DRAFT_KEEP = ['tmdbId', 'castKp', 'directorsKp', 'honors', 'detailsAt', 'detailsFull', 'ageLimit', 'kpVotes', 'imdbVotes', 'synopsisProvenance', 'show', 'facts'];
  // draft — фильм, которого ещё нет в каталоге: смотрим карточку, а в каталог он попадает только от действия.
  let partTicket = 0, onPart = null, retryDetails = null;
  window.streamLookup?.onPart?.((m) => onPart?.(m));
  window.streamLookup?.onNet?.((s) => { if (s.tmdb || s.ru || s.wiki) retryDetails?.(); }); // связь вернулась — догружаем открытую карточку
  async function open(id, draft = null) {
    const snap = window.streamCatalog.load();
    let x = snap?.items.find((i) => i.id === id);
    if (!x && draft) {
      x = snap.items.find((i) => (draft.imdbId && i.imdbId === draft.imdbId) || (draft.kpId && String(i.kpId || i.kinopoiskId || '') === String(draft.kpId))) || { ...draft, id };
      id = x.id;
    }
    if (!x) return;
    const openTasteProf = snap?.tasteProfile || snap?.prefs?.tasteProfile || {};
    let saving = null;
    const ensureSaved = () => {
      if (!isDraft(x)) return Promise.resolve(x.id);
      return (saving ??= window.streamLookup.add({
        title: x.originalTitle || x.title, localizedTitle: x.localizedTitle || x.title, originalTitle: x.originalTitle || x.title, year: x.year, kind: x.kind,
        imdbId: x.imdbId, kpId: x.kpId, imdb: x.imdb, kp: x.kp, synopsis: x.synopsis, country: x.country, genre: x.genre, director: x.director, actors: x.actors, durationMinutes: x.durationMinutes
      }).then(async (r) => {
        if (!r?.item) throw Error('Не получилось сохранить карточку');
        const extra = {};
        if (!r.existing) for (const k of DRAFT_KEEP) if (x[k] !== undefined && x[k] !== null) extra[k] = x[k];
        if (Object.keys(extra).length) await window.streamCatalog.patchItem(r.item.id, extra);
        id = x.id = r.item.id;
        if (r.item.poster) x.poster = r.item.poster;
        if (v === version) { current = id; entry.key = id; }
        catalogDirtyWhileOpen = true;
        return id;
      }).catch((e) => { saving = null; throw e; }));
    };
    Object.defineProperty(x, 'ensureSaved', { value: ensureSaved, enumerable: false, configurable: true });
    const patchCurrentItem = (patch) => {
      for (const [k, val] of Object.entries(patch)) {
        if (val === undefined) delete x[k];
        else x[k] = val;
      }
      return ensureSaved().then(() => window.streamCatalog.patchItem(id, patch));
    };
    const entry = { type: 'film', key: id, title: x.localizedTitle || x.title, shown: () => dialog.open && current === entry.key, show: () => window.StreamFilm.open(entry.key, isDraft({ id: entry.key }) ? draft : null), hide };
    Nav.push(entry);
    const v = ++version;
    current = id;
    if (!dialog.open) returnFocus = document.activeElement;
    dialog.replaceChildren();

    const linkedQueue = (snap?.queueLinks || []).filter((l) => l.itemId === id);

    const wrap = make('div', undefined, 'film-wrap');
    const visual = make('div', undefined, 'film-art');
    const copy = make('div', undefined, 'film-copy');
    const top = make('div', undefined, 'film-header');
    const back = Nav.prev();
    const closeBtn = button('', stepBack, 'film-close');
    closeBtn.setAttribute('aria-label', back ? 'Назад: ' + back.title : 'Закрыть');
    closeBtn.title = back ? 'Назад (Esc)' : 'Закрыть (Esc)';
    closeBtn.replaceChildren(uiIco('x'));
    const crumb = make('span', undefined, 'film-crumb');
    if (back) {
      const b = button('', stepBack, 'film-back');
      b.append(uiIco('back'), make('span', back.title));
      crumb.append(b);
      if (Nav.depth() > 2) crumb.append(button('На главную', close, 'film-home'));
    }
    top.append(crumb, closeBtn);
    // Отметили человека на плитке — рамка и строка «Любимые» обновляются сразу
    const onPeople = (e) => {
      if (v !== version) return window.removeEventListener('stream-people', onPeople);
      snap.tasteProfile = window.streamCatalog.load().tasteProfile;
      for (const c of castBox.querySelectorAll('.film-person')) if (c.dataset.person === e.detail.name) { c.classList.toggle('is-top', e.detail.level === 2); c.classList.toggle('is-fav', e.detail.level === 1); }
      renderHead();
    };
    window.addEventListener('stream-people', onPeople);
    const wide = make('div', undefined, 'film-wide');
    wrap.append(top, visual, copy, wide);
    dialog.append(wrap);

    visual.append(make('div', x.localizedTitle || x.title, 'film-placeholder'));
    const headBox = make('div', undefined, 'film-headbox');
    copy.append(headBox);
    const todayIsoModal = new Date().toISOString().slice(0, 10);
    let isCamQuality, qualityBadgeLabel, ruAudioDisplay;
    const fmtVotes = (n) => (!Number.isFinite(n) || n <= 0 ? '' : n >= 1000 ? Math.round(n / 1000) + ' тыс.' : String(n));
    let loadingDetails = false, offline = false;
    const renderHead = () => {
      headBox.replaceChildren();
      isCamQuality = /^(?:TS|TC|CAM|HDTS|TSRip|CAMRip|Telesync|Telecine)$/i.test(String(x.videoQuality || '').trim());
      qualityBadgeLabel = x.videoQuality ? window.BAHTaste.qualityLabel(x.videoQuality) : null;
      ruAudioDisplay = x.audioLabel && /ру|рус|дубл|2×ru|mvo|dragon|red head|rhs|alphaproject/i.test(x.audioLabel) ? x.audioLabel : null;
      const titleRow = make('div', undefined, 'film-title-row');
      const title = make('h2', x.localizedTitle || x.title);
      title.id = 'film-screen-title';
      if (Kit.isGold(x)) titleRow.append(Kit.crown('is-title'));
      titleRow.append(title);
      if (x.year) titleRow.append(make('span', String(x.year), 'film-year-badge'));
      headBox.append(
        make('div', [x.kind, String(x.country || '').split(',').slice(0, 2).join(','), qualityBadgeLabel, ruAudioDisplay, Number.isFinite(x.durationMinutes) ? x.durationMinutes + ' мин' : null].filter(Boolean).join(' · '), 'film-kicker'),
        titleRow
      );
      const original = x.originalTitle || x.title;
      if (original && original !== (x.localizedTitle || x.title)) headBox.append(make('p', original, 'film-original'));
      const relParts = [];
      if (x.releaseDate && (!x.digitalReleaseDate || x.digitalReleaseDate !== x.releaseDate)) relParts.push((x.digitalReleaseDate ? 'В кино: ' : 'Премьера: ') + fmtReleaseDate(x.releaseDate));
      if (x.digitalReleaseDate) relParts.push(`В цифре${x.digitalPlatform ? ` (${x.digitalPlatform})` : ''}: ${fmtReleaseDate(x.digitalReleaseDate)}`);
      if (relParts.length) headBox.append(make('p', relParts.join(' · '), 'film-release-date'));
      if (x.waitRuAudio && x.digitalReleaseDate && x.digitalReleaseDate >= todayIsoModal) {
        headBox.append(make('p', `Выход в цифре ${fmtReleaseDate(x.digitalReleaseDate)}${x.digitalPlatform ? ` (${x.digitalPlatform})` : ''} — русская озвучка обычно выходит через 1–3 дня; приложение проверит автоматически.`, 'film-digital-hint'));
      }

      const ratings = make('div', undefined, 'film-ratings');
      const dispForLink = x.localizedTitle || x.title || '';
      const kpHref = x.kpId ? `https://www.kinopoisk.ru/film/${x.kpId}/` : dispForLink ? `https://www.kinopoisk.ru/index.php?kp_query=${encodeURIComponent(dispForLink)}` : null;
      const imdbHref = x.imdbId && /^tt\d+$/i.test(x.imdbId) ? `https://www.imdb.com/title/${x.imdbId}/` : null;
      const scoreItems = [
        ['Кинопоиск', x.kp, x.kpVotes, 'is-kp', (n) => n.toFixed(1), kpHref],
        ['IMDb', x.imdb, x.imdbVotes, 'is-imdb', (n) => n.toFixed(1), imdbHref]
      ];
      const rtQuery = encodeURIComponent(x.originalTitle || dispForLink);
      const rtHref = rtQuery ? `https://www.rottentomatoes.com/search?search=${rtQuery}` : null;
      const mcHref = rtQuery ? `https://www.metacritic.com/search/${rtQuery}/` : null;
      if (typeof x.rtScore === 'number') scoreItems.push(['Критики (Rotten Tomatoes)', x.rtScore, null, 'is-rt', (n) => n + '%', rtHref]);
      if (typeof x.metacritic === 'number') scoreItems.push(['Metacritic', x.metacritic, null, 'is-mc', (n) => n + '/100', mcHref]);
      for (const [k, val, votes, cls, fmtFn, href] of scoreItems) {
        const rating = href ? document.createElement('a') : document.createElement('div');
        rating.className = 'film-rating ' + cls + (href ? ' film-rating-link' : '');
        if (href) {
          rating.href = href;
          rating.target = '_blank';
          rating.rel = 'noopener noreferrer';
          rating.title = `Открыть страницу «${dispForLink}» на ${k}`;
        }
        const labelEl = make('span', { 'is-kp': '', 'is-imdb': 'IMDb', 'is-rt': '', 'is-mc': 'M' }[cls], 'svc-mark ' + cls);
        if (cls === 'is-kp') labelEl.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M4.2 3h4v18h-4V3zm5.2 9L15.8 3h4.2l-6.1 7.2 7.2-1.8v3.1l-7.2 1.2 7.2 1.6v3.1l-7.2-2.2 6.1 5.8h-4.2L9.4 12z"/></svg>';
        labelEl.setAttribute('role', 'img');
        labelEl.setAttribute('aria-label', k);
        rating.title ||= k;
        rating.append(labelEl, make('strong', typeof val === 'number' ? fmtFn(val) : '—'));
        if (fmtVotes(votes)) rating.append(make('span', fmtVotes(votes), 'film-rating-votes'));
        ratings.append(rating);
      }
      headBox.append(ratings);

      // Награды: победы золотом, номинации контуром. Кинопоиск точнее, Wikidata — пока его ответа нет.
      const honors = [];
      if (x.top250) honors.push({ id: 'top', title: 'Топ-250', num: '№ ' + x.top250, win: true, items: [`${x.top250} место в списке «250 лучших фильмов» Кинопоиска`] });
      if (x.honors?.length) for (const h of x.honors.slice(0, 6)) {
        honors.push({ id: h.id, title: h.title, win: h.wins > 0, num: h.wins ? (h.wins > 1 ? '×' + h.wins : '') : h.noms > 1 ? `${h.noms} ном.` : 'номинация', items: h.items.map((i) => (i.win ? 'Победа: ' : 'Номинация: ') + i.text.charAt(0).toLowerCase() + i.text.slice(1) + (i.year ? ', ' + i.year : '')) });
      }
      else for (const a of x.facts?.awards || []) honors.push({ id: a.id, title: a.title, win: true, num: a.count > 1 ? '×' + a.count : '', items: a.items });
      if (honors.length) {
        const hEl = make('div', undefined, 'film-honors');
        const list = make('ul', undefined, 'film-honor-list');
        list.hidden = true;
        honors.forEach((h, i) => {
          const b = button('', () => {
            const same = !list.hidden && list.dataset.id === h.id;
            list.hidden = same || !h.items.length;
            list.dataset.id = h.id;
            list.replaceChildren(...h.items.map((t) => make('li', t, /^Победа/.test(t) ? 'is-win' : '')));
            for (const o of hEl.querySelectorAll('button')) o.setAttribute('aria-expanded', String(o === b && !list.hidden));
          }, 'film-honor' + (h.win ? ' is-gold' : ' is-nom'));
          b.style.setProperty('--i', String(i));
          b.setAttribute('aria-expanded', 'false');
          b.append(make('i', '', 'honor-mark'), make('span', h.title));
          if (h.num) b.append(make('b', h.num));
          hEl.append(b);
        });
        headBox.append(hEl, list);
      }

      const text = x.synopsis || x.description || '';
      const about = make('p', text || (loadingDetails ? 'Загружаю описание…' : offline ? 'Сеть не отвечает. Описание и актёры появятся, как только связь вернётся. ' : 'Описания пока нет ни в одном источнике.'), 'film-description' + (text ? '' : loadingDetails ? ' is-loading' : ' is-empty'));
      if (!text && offline) about.append(button('Повторить', () => retryDetails?.(), 'film-retry'));
      headBox.append(about);

      const ev = window.BAHTaste?.evaluate ? window.BAHTaste.evaluate(x, snap?.tasteProfile, { filmMinimum: snap?.threshold ?? 5.5, seriesMinimum: snap?.seriesMin ?? 7 }) : null;
      const prof = window.streamCatalog.load()?.tasteProfile;
      const known = [...peopleSplit(x.director).map((n) => [n, 'director']), ...peopleSplit(x.actors).map((n) => [n, 'actor'])].map(([n, r]) => [n, r, Kit.people.level(n, r, prof)]).filter((p) => p[2]);
      if (known.length) {
        const mEl = make('div', '', 'film-people-match');
        for (const [lv, title] of [[2, 'Любимые:'], [1, 'Отмеченные:']]) {
          const rows = known.filter((p) => p[2] === lv);
          if (!rows.length) continue;
          const g = make('div', undefined, 'film-people-line' + (lv === 2 ? ' is-top' : ''));
          g.append(make('span', title));
          for (const [n, r] of rows) { const b = button('', () => window.StreamPerson?.open(n, r), 'film-mine'); if (lv === 2) b.append(Kit.crown()); b.append(document.createTextNode(n)); g.append(b); }
          mEl.append(g);
        }
        headBox.append(mEl);
      }
      if (isCamQuality || ev?.lane === 'wait') {
        const wEl = make('div', '', 'film-quality-warn');
        wEl.append(uiIco('alert'), document.createTextNode(' ' + (isCamQuality ? 'Экранка · ждём хорошее качество (смотреть можно и сейчас)' : ev?.reason || 'Ждём качество получше')));
        headBox.append(wEl);
      }
    };
    const actionsSlot = make('div', undefined, 'film-actions-slot');
    copy.append(actionsSlot);
    // Подробности ещё ни разу не загружали или они старые
    const needDetails = Boolean(window.streamLookup?.details && (x.kpId || x.kinopoiskId || x.imdbId || x.tmdbId) && !(x.detailsFull && x.tmdbId && Date.now() - Date.parse(x.detailsAt || 0) < (x.year >= new Date().getFullYear() - 1 ? 7 : 60) * 86400000));
    loadingDetails = needDetails;
    renderHead();

    // Инфографическая анимированная шкала личной оценки 1–10
    const initialScore = normalizeUserRating10(x);
    let committedScore = initialScore;
    const meterBox = make('div', undefined, 'film-rating-meter' + (initialScore ? ' is-rated' : ''));
    const meterHead = make('div', undefined, 'film-meter-head');
    const meterHeadLeft = make('div', undefined, 'film-meter-head-left');
    meterHeadLeft.append(make('small', 'Твоя оценка'));
    const verdictEl = make('span', initialScore ? RATING_VERDICTS_10[initialScore] || '' : 'Нажми на число', 'film-meter-verdict');
    meterHeadLeft.append(verdictEl);

    const meterHeadRight = make('div', undefined, 'film-meter-head-right');
    const scoreReadout = make('div', '', 'film-meter-score');
    const clearBtn = button('', () => {
      committedScore = null;
      rangeInput.value = '7';
      renderMeter(null, false);
      // Оценка сама ставила «просмотрено» и убирала из избранного: сняли её — всё возвращается, как было
      const was = x.beforeRating;
      if (window.showAppToast) window.showAppToast(was?.favorite ? 'Оценка снята, фильм снова в избранном' : 'Оценка снята', 'info', 1800);
      markCatalogDirty();
      const wasGold = Kit.isGold(x);
      void patchCurrentItem({ userRating: null, userRatingScale: undefined, beforeRating: undefined, ...(was ? { watched: !!was.watched, decision: was.decision || '', favorite: !!was.favorite } : {}) }).catch((e) => {
        if (message.isConnected) message.textContent = e.message;
      });
      if (was) {
        setBtnContent(watchedBtn, 'check', was.watched ? 'Просмотрено' : 'Уже смотрел');
        watchedBtn.setAttribute('aria-pressed', String(!!was.watched));
        setBtnContent(fav, 'star', was.favorite ? 'В избранном' : 'В избранное', !!was.favorite);
        fav.setAttribute('aria-pressed', String(!!was.favorite));
      }
      if (wasGold) renderHead();
    }, 'film-meter-clear');
    clearBtn.setAttribute('aria-label', 'Сбросить оценку');
    clearBtn.title = 'Сбросить оценку';
    clearBtn.replaceChildren(uiIco('x'));
    meterHeadRight.append(scoreReadout, clearBtn);
    meterHead.append(meterHeadLeft, meterHeadRight);

    // Эквалайзер: столбики горят до оценки, под ними ряд 1–10. Мышь примеряет, нажатие ставит.
    const meterStage = make('div', undefined, 'film-meter-stage');
    const sky = make('div', undefined, 'eq-stage');
    const barsWrap = make('div', undefined, 'eq-nums');
    const barNodes = [];
    for (let s = 1; s <= 10; s++) {
      const num = make('span', String(s), 'film-meter-num');
      barsWrap.append(num);
      barNodes.push({ s, num });
    }

    const rangeInput = document.createElement('input');
    rangeInput.type = 'range';
    rangeInput.min = '1';
    rangeInput.max = '10';
    rangeInput.step = '1';
    rangeInput.value = String(initialScore || 7);
    rangeInput.className = 'film-meter-input';
    rangeInput.setAttribute('aria-label', 'Личная оценка от 1 до 10');

    const eq = window.StreamEqualizer.mount(sky);
    const renderMeter = (val, pop) => {
      const hasVal = typeof val === 'number' && val >= 1 && val <= 10;
      const col = ratingColor(hasVal ? val : 0);
      meterBox.classList.toggle('is-rated', hasVal);
      meterBox.style.setProperty('--meter-color', col);
      meterBox.dataset.tone = val === 10 ? 'gold' : hasVal && val <= 4 ? 'low' : '';
      const pct = hasVal ? ((val - 1) / 9) * 100 : 0;
      meterBox.style.setProperty('--pct', pct + '%');
      scoreReadout.replaceChildren(
        document.createTextNode(hasVal ? String(val) : '—'),
        ...(hasVal ? [make('small', '/10')] : [])
      );
      if (pop && hasVal) {
        scoreReadout.classList.remove('is-pop');
        requestAnimationFrame(() => {
          if (scoreReadout.isConnected) scoreReadout.classList.add('is-pop');
        });
      }
      verdictEl.replaceChildren(...(val === 10 ? [Kit.crown()] : []), hasVal ? RATING_VERDICTS_10[val] || '' : 'Нажми на число');
      meterBox.classList.toggle('is-gold', val === 10);
      clearBtn.hidden = !hasVal;
      for (const node of barNodes) {
        node.num.classList.toggle('is-active', hasVal && node.s <= val);
        node.num.classList.toggle('is-peak', hasVal && node.s === val);
      }
      eq.set(hasVal ? val : null, pop);
    };

    const persistRating = (nextVal) => {
      const nextDecision = nextVal <= 4 ? 'не понравился' : nextVal <= 6 ? 'средний' : 'понравился';
      const isSeries = x.kind === 'Сериал';
      const relSeasons = Array.isArray(x.seriesMeta?.seasons)
        ? x.seriesMeta.seasons.filter((s) => s.released).map((s) => s.number)
        : [];
      const watchedSet = new Set(Array.isArray(x.watchedSeasons) ? x.watchedSeasons : []);
      const allRelWatched = relSeasons.length > 0 && relSeasons.every((n) => watchedSet.has(n));
      const keepActiveSeries = isSeries && !x.watched && !allRelWatched && (relSeasons.length > 1 || !relSeasons.length);
      const nextWatched = keepActiveSeries ? Boolean(x.watched) : true;
      committedScore = nextVal;
      const wasGold = Kit.isGold(x);
      setBtnContent(watchedBtn, 'check', nextWatched ? 'Просмотрено' : 'Уже смотрел');
      watchedBtn.setAttribute('aria-pressed', String(nextWatched));
      if (window.showAppToast) {
        const msgSuffix = keepActiveSeries
          ? ' · сериал остаётся в подборке, пока не отмечены все сезоны'
          : ` · ${RATING_VERDICTS_10[nextVal]}`;
        window.showAppToast(`Твоя оценка: ${nextVal}/10${msgSuffix}`, 'info', 2600);
      }
      markCatalogDirty();
      void patchCurrentItem({
        userRating: nextVal,
        userRatingScale: 10,
        decision: nextDecision,
        watched: nextWatched,
        ...(x.userRating || x.beforeRating ? {} : { beforeRating: { watched: !!x.watched, decision: x.decision || '', favorite: !!x.favorite } })
      }).catch((e) => {
        if (message.isConnected) message.textContent = e.message;
      });
      if (wasGold !== Kit.isGold(x)) renderHead();
    };

    let lastScheduledScore = null;
    const schedulePersistRating = (nextVal) => {
      if (pendingRatingTimer && lastScheduledScore === nextVal) return;
      if (pendingRatingTimer) clearTimeout(pendingRatingTimer);
      lastScheduledScore = nextVal;
      pendingRatingCommit = () => {
        lastScheduledScore = null;
        persistRating(nextVal);
      };
      pendingRatingTimer = setTimeout(() => {
        pendingRatingTimer = null;
        if (pendingRatingCommit) {
          const fn = pendingRatingCommit;
          pendingRatingCommit = null;
          fn();
        }
      }, 120);
    };

    rangeInput.addEventListener('input', () => {
      renderMeter(Number(rangeInput.value), true);
    });
    rangeInput.addEventListener('change', () => {
      schedulePersistRating(Number(rangeInput.value));
    });
    // Мышь: число под курсором по всей ширине, клавиатура — через невидимый ползунок
    let dragVal = null;
    const valueAt = (e) => { const r = meterStage.getBoundingClientRect(); return Math.max(1, Math.min(10, Math.floor((e.clientX - r.left) / r.width * 10) + 1)); };
    const ghostAt = (v, pos) => {
      eq.preview(v, pos);
      meterBox.style.setProperty('--meter-color', ratingColor(v || (Number(scoreReadout.textContent.replace('/10', '')) || 0)));
      const near = v || Number(scoreReadout.textContent.replace('/10', '')) || 0;
      meterBox.dataset.tone = near === 10 ? 'gold' : near && near <= 4 ? 'low' : '';
      for (const node of barNodes) node.num.classList.toggle('is-ghost', !!v && node.s === v);
      const shown = v || Number(scoreReadout.textContent.replace('/10', '')) || 0;
      verdictEl.textContent = shown ? RATING_VERDICTS_10[shown] || '' : 'Нажми на число';
    };
    meterStage.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      meterStage.setPointerCapture(e.pointerId);
      dragVal = valueAt(e);
      ghostAt(null);
      renderMeter(dragVal, true);
    });
    meterStage.addEventListener('pointermove', (e) => {
      const v = valueAt(e);
      const r = meterStage.getBoundingClientRect(), pos = (e.clientX - r.left) / r.width;
      if (dragVal === null) return ghostAt(v, pos);
      if (v !== dragVal) { dragVal = v; renderMeter(v, false); }
    });
    meterStage.addEventListener('pointerleave', () => { if (dragVal === null) ghostAt(null); });
    meterStage.addEventListener('pointerup', () => {
      if (dragVal === null) return;
      const v = dragVal;
      dragVal = null;
      rangeInput.value = String(v);
      schedulePersistRating(v);
    });
    meterStage.addEventListener('pointercancel', () => { dragVal = null; renderMeter(committedScore, false); });

    meterStage.append(sky, barsWrap, rangeInput);
    meterBox.append(meterHead, meterStage);
    renderMeter(initialScore, false);
    copy.append(meterBox);

    const castBox = make('div', undefined, 'film-cast');
    wide.append(castBox);
    const credits = make('div', undefined, 'film-credits');

    const buildGenreChips = (rawGenres) => {
      const normalized = window.BAHTaste?.normalizeGenres ? window.BAHTaste.normalizeGenres(rawGenres, 5) : String(rawGenres || '');
      const names = String(normalized || '').split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean).slice(0, 6);
      if (!names.length) return null;
      const box = make('div', undefined, 'film-person-chips');
      const P = window.StreamProfile;
      const normG = (s) => (P?.norm ? P.norm(s) : String(s || '').toLowerCase().trim());
      const curRules = openTasteProf?.rules || {};
      for (const gn of names) {
        const favNow = (curRules.preferredThemes || []).some((v) => normG(v) === normG(gn));
        const lowNow = (curRules.lowPriorityGenres || []).some((v) => normG(v) === normG(gn));
        const chip = button('', () => {
          const curSnap = window.streamCatalog.load();
          const curProf = P ? P.normalize(curSnap.tasteProfile || null, window.BAHTaste.data.profile) : { directors: [], actors: [], rules: {}, weights: {} };
          const favList = Array.isArray(curProf.rules.preferredThemes) ? curProf.rules.preferredThemes : [];
          const lowList = Array.isArray(curProf.rules.lowPriorityGenres) ? curProf.rules.lowPriorityGenres : [];
          const wasFav = favList.some((v) => normG(v) === normG(gn));
          const wasLow = lowList.some((v) => normG(v) === normG(gn));
          const nextFav = favList.filter((v) => normG(v) !== normG(gn));
          const nextLow = lowList.filter((v) => normG(v) !== normG(gn));
          let stateLabel = 'нейтрально';
          if (!wasFav && !wasLow) {
            nextFav.push(gn);
            stateLabel = 'в любимые';
          } else if (wasFav) {
            nextLow.push(gn);
            stateLabel = 'не в приоритете';
          }
          curProf.rules.preferredThemes = nextFav;
          curProf.rules.lowPriorityGenres = nextLow;
          curSnap.tasteProfile = curProf;
          try {
            window.streamCatalog.save(curSnap, curSnap.revision);
            const nowFav = !wasFav && !wasLow;
            const nowLow = wasFav;
            chip.classList.toggle('is-fav', nowFav);
            chip.classList.toggle('is-low', nowLow);
            chip.replaceChildren(uiIco(nowFav ? 'check' : nowLow ? 'x' : 'plus'), document.createTextNode(gn));
            message.textContent = `Жанр «${gn}»: ${stateLabel}`;
            markCatalogDirty();
          } catch (e) {
            message.textContent = e.message;
          }
        }, 'film-genre-chip' + (favNow ? ' is-fav' : lowNow ? ' is-low' : ''));
        chip.title = 'Клик: обычный → любимый → не в приоритете';
        chip.replaceChildren(uiIco(favNow ? 'check' : lowNow ? 'x' : 'plus'), document.createTextNode(gn));
        box.append(chip);
      }
      return box;
    };

    // Один человек в двух написаниях («Фримен» и «Фриман») — одна карточка.
    const alike = (a, b) => {
      a = a.toLowerCase().replace(/ё/g, 'е'); b = b.toLowerCase().replace(/ё/g, 'е');
      if (a === b) return true;
      if (Math.abs(a.length - b.length) > 2 || a.length < 8 || a[0] !== b[0]) return false;
      let row = Array.from({ length: b.length + 1 }, (_, i) => i);
      for (let i = 1; i <= a.length; i++) {
        const next = [i];
        for (let k = 1; k <= b.length; k++) next[k] = Math.min(row[k] + 1, next[k - 1] + 1, row[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
        row = next;
      }
      return row[b.length] <= 2;
    };
    const peopleOf = (raw) => String(raw || '').split(/[,;\n]+/).map((n) => n.trim()).filter(Boolean).reduce((out, n) => (out.some((o) => alike(o, n)) ? out : [...out, n]), []);
    // Сколько фильмов человека уже в каталоге: считаем один раз на карточку, а не на каждое наведение
    let ownIndex = null;
    const plain = (n) => n.trim().toLowerCase().replace(/ё/g, 'е');
    const ownCount = (nm) => {
      if (!ownIndex) {
        ownIndex = new Map();
        for (const i of snap.items) for (const n of new Set([i.director, i.actors, i.facts?.dop].flatMap((v) => String(v || '').split(',')).map(plain).filter(Boolean))) ownIndex.set(n, (ownIndex.get(n) || 0) + 1);
      }
      return ownIndex.get(plain(nm)) || 0;
    };
    const buildPersonChips = (rawNames, profileKey, limit = 10) => {
      const names = peopleOf(rawNames).slice(0, limit);
      if (!names.length) return null;
      const box = make('div', undefined, 'film-person-chips');
      const roleKey = profileKey === 'directors' ? 'director' : profileKey === 'operators' ? 'operator' : 'actor';
      for (const nm of names) {
        const level = profileKey === 'operators' ? 0 : Kit.people.level(nm, roleKey, snap.tasteProfile);
        const cell = make('div', undefined, 'film-person' + (level === 2 ? ' is-top' : level ? ' is-fav' : ''));
        cell.dataset.person = nm;
        const kpRole = x.castKp?.find((c) => c.name === nm)?.role || '';
        const under = profileKey === 'directors' ? 'Режиссёр' : profileKey === 'operators' ? 'Оператор' : /[а-яё]/i.test(kpRole) && !/[a-z]/i.test(kpRole) ? kpRole : '';
        const face = button('', () => window.StreamPerson?.open(nm, roleKey), 'film-face');
        face.setAttribute('aria-label', 'Все фильмы: ' + nm);
        const letters = nm.split(/\s+/).map((w) => w[0]).slice(0, 2).join('');
        const pic = make('span', letters, 'film-face-pic');
        face.append(pic, make('strong', nm));
        const small = make('small', under);
        if (under) face.append(small);
        cell.append(face);
        let photo = null;
        const tryPhotos = (list, none) => Kit.firstPhoto(list, (im, src) => { if (!photo) { photo = src; pic.replaceChildren(im); } }, none);
        // Портрет из карточки; не открылся — ищем человека на Кинопоиске и IMDb
        tryPhotos([(profileKey === 'directors' ? x.directorsKp : x.castKp)?.find((c) => c.name === nm)?.photo?.replace('/t/p/h632/', '/t/p/w342/')], () => {
          if (cell.isConnected) void window.streamLookup?.personCard?.(nm).then((info) => {
            if (cell.isConnected && !photo) tryPhotos([info?.altPhoto, info?.photoUrl]);
          }).catch(() => {});
        });

        // Наведение: плитка вырастает на своём месте. Карточка живёт ВНУТРИ окна фильма: снаружи открытого окна система не даёт нажимать.
        face.addEventListener('pointerenter', (e) => {
          if (e.pointerType === 'touch') return;
          if (hoverCardTimer) clearTimeout(hoverCardTimer);
          hoverCardTimer = setTimeout(() => {
            if (!face.matches(':hover') || !dialog.open || activeHoverCard?.dataset.person === nm) return;
            clearPersonHover();
            const card = make('div', undefined, 'person-hover-card');
            card.dataset.person = nm;
            const go = button('', () => { clearPersonHover(); window.StreamPerson?.open(nm, roleKey); }, 'person-hover-open');
            go.setAttribute('aria-label', 'Все фильмы: ' + nm);
            const big = make('span', letters, 'person-hover-pic');
            if (photo) { const im = make('img'); im.alt = ''; im.referrerPolicy = 'no-referrer'; im.src = photo; // уже в кэше
              big.replaceChildren(im); }
            const meta = make('span', undefined, 'person-hover-meta');
            const n = ownCount(nm);
            meta.append(make('strong', nm));
            if (small.textContent) meta.append(make('small', small.textContent));
            if (n > 1) meta.append(make('em', `В каталоге: ${n}`));
            go.append(big, meta);
            card.append(go);
            if (profileKey !== 'operators') card.append(Kit.people.buttons(nm, roleKey, { prof: snap.tasteProfile }));
            card.popover = 'manual';
            dialog.append(card);
            card.showPopover();
            activeHoverCard = card;
            const r = pic.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
            const left = Math.max(12, Math.min(innerWidth - w - 12, r.left + r.width / 2 - w / 2)), topPx = Math.max(12, Math.min(innerHeight - h - 12, r.top + r.height / 2 - h * 0.42));
            card.style.left = left + 'px';
            card.style.top = topPx + 'px';
            card.style.transformOrigin = `${r.left + r.width / 2 - left}px ${r.top + r.height / 2 - topPx}px`;
          }, 90);
        });
        face.addEventListener('pointerleave', () => { if (hoverCardTimer) { clearTimeout(hoverCardTimer); hoverCardTimer = null; } });
        box.append(cell);
      }
      return box;
    };

    let allDirectors = false;
    const renderCredits = () => {
    clearPersonHover();
    credits.replaceChildren();
    castBox.replaceChildren();
    for (const [label, value, kindKey] of [
      ['Жанр', x.genre, 'genres'],
      ['Страна', x.country, null],
      ['Качество', qualityBadgeLabel, null],
      ['Озвучка', ruAudioDisplay, null],
      ['Длительность', Number.isFinite(x.durationMinutes) ? x.durationMinutes + ' мин' : null, null],
      ['Тематика', x.theme, null],
      ['Сборы в мире', x.facts?.box ? (x.facts.box >= 1e9 ? (x.facts.box / 1e9).toFixed(2).replace('.', ',') + ' млрд $' : Math.round(x.facts.box / 1e6) + ' млн $') : null, null]
    ]) {
      if (!value) continue;
      const row = make('div');
      row.append(make('small', label));
      if (kindKey === 'genres') {
        const chips = buildGenreChips(value);
        if (chips) row.append(chips);
      } else {
        row.append(make('span', value));
      }
      credits.append(row);
    }
    const dirs = x.directorsKp?.length ? x.directorsKp.map((d) => d.name).join(', ') : x.director;
    const dirTotal = peopleOf(dirs).length;
    const group = (title, val, key, limit) => {
      const row = val ? buildPersonChips(val, key, limit) : null;
      if (!row) return;
      const g = make('section', undefined, 'film-cast-group is-' + key);
      g.append(make('h4', title));
      const lane = make('div', undefined, 'film-cast-row');
      lane.append(...row.childNodes);
      g.append(lane);
      if (key === 'directors' && dirTotal > limit) g.append(button(`Все режиссёры (${dirTotal})`, () => { allDirectors = true; renderCredits(); }, 'film-cast-more'));
      castBox.append(g);
    };
    if (dirTotal > 3) {
      group('В ролях', x.actors, 'actors', 10);
      group('Режиссёры серий', dirs, 'directors', allDirectors ? 60 : 10);
    } else {
      // Режиссёр, оператор и актёры — одним рядом
      const g = make('section', undefined, 'film-cast-group');
      const lane = make('div', undefined, 'film-cast-row');
      for (const [val, key] of [[dirs, 'directors'], [x.facts?.dop, 'operators'], [x.actors, 'actors']]) {
        const row = val ? buildPersonChips(val, key) : null;
        if (row) lane.append(...row.childNodes);
      }
      if (lane.childNodes.length) { g.append(lane); castBox.append(g); }
    }
    if (loadingDetails && castBox.querySelectorAll('.film-person').length < 3) {
      const g = make('div', undefined, 'film-cast-row is-loading');
      for (let i = 0; i < 7; i++) g.append(make('i', undefined, 'film-person-skeleton'));
      castBox.append(g);
    }
    castBox.hidden = !castBox.childNodes.length;
    // Сборник: подписываем, кто какую серию снял
    if (x.kind === 'Сериал' && dirTotal > 3 && (x.tvmazeId || x.seriesMeta?.tvmazeId)) {
      void window.streamLookup?.episodeCrew?.(x.tvmazeId || x.seriesMeta.tvmazeId).then((by) => {
        if (!by || v !== version) return;
        for (const d of x.directorsKp || []) {
          const hit = Object.entries(by).find(([n]) => d.en && alike(n, d.en))?.[1];
          const cell = hit && [...castBox.querySelectorAll('.film-person')].find((c) => c.dataset.person === d.name);
          const cap = cell?.querySelector('small');
          if (cap) { cap.textContent = hit.map((e) => `${e.s}×${e.e} «${e.name}»`).slice(0, 2).join(', '); cap.title = cap.textContent; }
        }
      }).catch(() => {});
    }
    };
    renderCredits();
    copy.append(credits);

    const actions = make('div', undefined, 'film-actions');
    const message = make('p', 'Проверяю доступность видео…', 'film-state');
    message.setAttribute('role', 'status');
    const play = button('Проверка…', () => {}, 'primary film-play');
    play.disabled = true;

    const fav = button('', () => {
      const nextFav = !x.favorite;
      let restored = false;
      const patch = { favorite: nextFav };
      if (nextFav && x.decision === 'не понравился') {
        patch.decision = '';
        patch.watched = false;
        restored = true;
      }
      setBtnContent(fav, 'star', nextFav ? 'В избранном' : 'В избранное', nextFav);
      fav.setAttribute('aria-pressed', String(nextFav));
      if (restored) {
        setBtnContent(watchedBtn, 'check', 'Уже смотрел');
        watchedBtn.setAttribute('aria-pressed', 'false');
        message.textContent = 'Возвращено из скрытых и добавлено в Избранное.';
      }
      markCatalogDirty();
      void patchCurrentItem(patch).catch((e) => {
        if (message.isConnected) message.textContent = e.message;
      });
    }, 'film-fav');
    setBtnContent(fav, 'star', x.favorite ? 'В избранном' : 'В избранное', !!x.favorite);
    fav.setAttribute('aria-pressed', String(!!x.favorite));

    const watchedBtn = button('', () => {
      const nextWatched = !x.watched;
      const patch = { watched: nextWatched, beforeRating: undefined };
      if (nextWatched && !x.decision) patch.decision = 'понравился';
      if (!nextWatched && ['понравился', 'не понравился'].includes(x.decision)) patch.decision = '';
      setBtnContent(watchedBtn, 'check', nextWatched ? 'Просмотрено' : 'Уже смотрел');
      watchedBtn.setAttribute('aria-pressed', String(nextWatched));
      markCatalogDirty();
      message.textContent = nextWatched ? 'Убрано из подборки как просмотренное.' : 'Возвращено в подборку.';
      void patchCurrentItem(patch).then((r) => {
        const item = r?.item;
        if (!item) return;
        x.favorite = item.favorite; x.wasFavorite = item.wasFavorite; x.decision = item.decision;
        setBtnContent(fav, 'star', x.favorite ? 'В избранном' : 'В избранное', !!x.favorite);
        fav.setAttribute('aria-pressed', String(!!x.favorite));
      }).catch((e) => {
        if (message.isConnected) message.textContent = e.message;
      });
    }, 'film-watched-btn');
    setBtnContent(watchedBtn, 'check', x.watched ? 'Просмотрено' : 'Уже смотрел');
    watchedBtn.setAttribute('aria-pressed', String(!!x.watched));

    const dismissBtn = button('', () => {
      markCatalogDirty();
      void patchCurrentItem({ decision: 'не понравился', watched: true })
        .then(() => { stepBack(); })
        .catch((e) => { if (message.isConnected) message.textContent = e.message; });
    }, 'film-dismiss-btn');
    setBtnContent(dismissBtn, 'x', 'Не моё');

    let trailerId = /^[\w-]{11}$/.test(x.trailerYoutubeId || '') ? x.trailerYoutubeId : null;
    const trailerBtn = button('', () => openTrailer({ title: x.localizedTitle || x.title, year: x.year, kind: x.kind }, trailerId), 'film-trailer-btn');
    setBtnContent(trailerBtn, 'play', 'Трейлер');
    actions.append(play, trailerBtn, fav, watchedBtn, dismissBtn);
    actions.dataset.count = '4';
    actionsSlot.append(message, actions);

    // Интерактивный блок сезонов и отслеживания для сериалов
    const seasonsBox = make('div', undefined, 'film-seasons-box');
    seasonsBox.hidden = true;
    const pluralSeasons = (n) => {
      const m = n % 10;
      const m100 = n % 100;
      if (m === 1 && m100 !== 11) return 'сезон';
      if (m >= 2 && m <= 4 && (m100 < 12 || m100 > 14)) return 'сезона';
      return 'сезонов';
    };
    const renderSeasonsBox = (metaObj, curItem) => {
      seasonsBox.replaceChildren();
      const sList = Array.isArray(metaObj?.seasons) ? metaObj.seasons : [];
      if (!sList.length) {
        seasonsBox.hidden = true;
        return;
      }
      const head = make('div', undefined, 'film-seasons-head');
      const statusText = metaObj.status === 'Ended'
        ? `Завершён · ${metaObj.totalSeasons} ${pluralSeasons(metaObj.totalSeasons)}`
        : metaObj.status === 'Running'
          ? `Идёт · ${metaObj.totalSeasons} ${pluralSeasons(metaObj.totalSeasons)}`
          : `${metaObj.totalSeasons} ${pluralSeasons(metaObj.totalSeasons)}`;
      const rangeStr = metaObj.yearRange ? ` (${metaObj.yearRange})` : '';
      const statusPill = make('span', statusText + rangeStr, 'film-seasons-status' + (metaObj.status === 'Running' ? ' is-running' : ''));
      const leftHead = make('div', undefined, 'film-seasons-title-group');
      leftHead.append(make('h4', 'Сезоны'), statusPill);
      if (metaObj.nextSeasonNumber) {
        const nextTxt = metaObj.nextSeasonDate
          ? `Продлён · ждём S${metaObj.nextSeasonNumber} (${fmtReleaseDate(metaObj.nextSeasonDate)})`
          : `Продлён · ждём S${metaObj.nextSeasonNumber}`;
        leftHead.append(make('span', nextTxt, 'film-seasons-next'));
      }

      const trackBtn = button('', () => {
        const t = x;
        t.trackNewSeasons = !t.trackNewSeasons;
        if (t.trackNewSeasons) t.favorite = true;
        try {
          void patchCurrentItem({ trackNewSeasons: t.trackNewSeasons, favorite: !!t.favorite }).catch((e) => { message.textContent = e.message; });
          trackBtn.classList.toggle('is-active', !!t.trackNewSeasons);
          trackBtn.setAttribute('aria-pressed', String(!!t.trackNewSeasons));
          setBtnContent(trackBtn, t.trackNewSeasons ? 'check' : 'star', t.trackNewSeasons ? 'Слежу за сезонами' : 'Следить за новыми сезонами', !!t.trackNewSeasons);
          setBtnContent(fav, 'star', t.favorite ? 'В избранном' : 'В избранное', !!t.favorite);
          fav.setAttribute('aria-pressed', String(!!t.favorite));
          if (window.showAppToast) {
            window.showAppToast(t.trackNewSeasons ? 'Будем отслеживать новые сезоны и показывать в «Избранном»' : 'Отслеживание новых сезонов выключено', 'info', 2200);
          }
          markCatalogDirty();
        } catch (e) {
          message.textContent = e.message;
        }
      }, 'film-seasons-track' + (curItem.trackNewSeasons ? ' is-active' : ''));
      trackBtn.setAttribute('aria-pressed', String(!!curItem.trackNewSeasons));
      setBtnContent(trackBtn, curItem.trackNewSeasons ? 'check' : 'star', curItem.trackNewSeasons ? 'Слежу за сезонами' : 'Следить за новыми сезонами', !!curItem.trackNewSeasons);

      head.append(leftHead, trackBtn);
      const watchedSet = new Set(Array.isArray(curItem.watchedSeasons) ? curItem.watchedSeasons : []);
      const watchedEpMap = curItem.watchedEpisodes && typeof curItem.watchedEpisodes === 'object' ? curItem.watchedEpisodes : {};
      const releasedSeasons = sList.filter((ss) => ss.released);

      let selectedSeasonNum = Number(seasonsBox.dataset.selectedSeason || 0);
      if (!sList.some((ss) => ss.number === selectedSeasonNum)) {
        const firstUnwatched = releasedSeasons.slice().reverse().find((ss) => !watchedSet.has(ss.number));
        selectedSeasonNum = firstUnwatched?.number || releasedSeasons[releasedSeasons.length - 1]?.number || sList[0].number;
      }
      seasonsBox.dataset.selectedSeason = String(selectedSeasonNum);

      const tabsRow = make('div', undefined, 'film-season-tabs');
      for (const s of sList) {
        const isWatched = watchedSet.has(s.number);
        const yrText = s.endDate && s.year && Number(s.endDate.slice(0, 4)) > s.year
          ? `${s.year}–${s.endDate.slice(0, 4)}`
          : (s.year ? String(s.year) : '');
        const label = s.released
          ? `Сезон ${s.number}${yrText ? ' · ' + yrText : ''}`
          : `Сезон ${s.number} · ожидается`;
        const tb = button('', () => {
          seasonsBox.dataset.selectedSeason = String(s.number);
          const freshSnap = window.streamCatalog.load();
          const freshItem = freshSnap.items.find((i) => i.id === id) || x;
          renderSeasonsBox(freshItem.seriesMeta || metaObj, freshItem);
        }, 'film-season-tab' + (s.number === selectedSeasonNum ? ' is-selected' : '') + (isWatched ? ' is-watched' : '') + (!s.released ? ' is-upcoming' : ''));
        tb.setAttribute('aria-pressed', String(s.number === selectedSeasonNum));
        const sc = x.seasonRatings?.[s.number];
        tb.replaceChildren(...(isWatched ? [uiIco('check')] : []), document.createTextNode(label), ...(sc ? [sc === 10 ? Kit.crown() : make('b', String(sc), 'season-tab-score')] : []));
        tabsRow.append(tb);
      }

      const selSeason = sList.find((ss) => ss.number === selectedSeasonNum) || sList[0];
      const detail = make('div', undefined, 'film-season-detail');
      const dHead = make('div', undefined, 'film-season-detail-head');
      const premRu = selSeason.premiereDate ? fmtReleaseDate(selSeason.premiereDate) : '';
      const endRu = selSeason.endDate && selSeason.endDate !== selSeason.premiereDate ? fmtReleaseDate(selSeason.endDate) : '';
      const dateStr = premRu ? (endRu ? `${premRu} — ${endRu}` : premRu) : (selSeason.released ? 'Дата уточняется' : 'Ожидается анонс');
      const epCount = Array.isArray(selSeason.episodesList) && selSeason.episodesList.length ? selSeason.episodesList.length : (selSeason.episodes || 0);
      dHead.append(make('span', `Сезон ${selSeason.number} · ${dateStr}` + (epCount ? ` · ${epCount} сер.` : ''), 'film-season-meta-text'));

      const dActs = make('div', undefined, 'film-season-detail-acts');
      const seasonScore = make('div', undefined, 'film-season-score');
      if (selSeason.released) {
        const mineScore = x.seasonRatings?.[selSeason.number] || 0;
        seasonScore.append(make('span', 'Оценка сезона'));
        const row = make('div', undefined, 'film-season-stars');
        for (let n = 1; n <= 10; n++) {
          const b = button(String(n), () => {
            const next = { ...(x.seasonRatings || {}) };
            if (next[selSeason.number] === n) delete next[selSeason.number]; else next[selSeason.number] = n;
            x.seasonRatings = next;
            renderSeasonsBox(x.seriesMeta || metaObj, x);
            markCatalogDirty();
            void patchCurrentItem({ seasonRatings: next }).catch((e) => { message.textContent = e.message; });
          }, 'film-season-star' + (n <= mineScore ? ' is-on' : ''));
          b.style.setProperty('--meter-color', ratingColor(mineScore || n));
          b.setAttribute('aria-pressed', String(n === mineScore));
          b.setAttribute('aria-label', `Сезон ${selSeason.number}: ${n} из 10`);
          row.append(b);
        }
        seasonScore.append(row);
        if (mineScore) seasonScore.append(mineScore === 10 ? Kit.crown() : make('b', RATING_VERDICTS_10[mineScore]));
      }
      if (selSeason.released) {
        const isSelWatched = watchedSet.has(selSeason.number);
        const toggleSeasonBtn = button('', () => {
          const ws = new Set(Array.isArray(x.watchedSeasons) ? x.watchedSeasons : []);
          const epMap = x.watchedEpisodes && typeof x.watchedEpisodes === 'object' ? { ...x.watchedEpisodes } : {};
          const relEpNums = (selSeason.episodesList || []).filter((e) => e.released).map((e) => e.number);
          if (ws.has(selSeason.number)) {
            ws.delete(selSeason.number);
            epMap[String(selSeason.number)] = [];
          } else {
            ws.add(selSeason.number);
            epMap[String(selSeason.number)] = relEpNums;
          }
          const nextWs = [...ws].sort((a, b) => a - b);
          const relNums = (x.seriesMeta?.seasons || sList).filter((ss) => ss.released).map((ss) => ss.number);
          const allDone = relNums.length > 0 && relNums.every((n) => ws.has(n));
          let nextDec = x.decision || '';
          if (!allDone && ['понравился', 'не понравился'].includes(nextDec)) nextDec = '';
          if (allDone && !nextDec) nextDec = 'понравился';
          const patch = { watchedSeasons: nextWs, watchedEpisodes: epMap, watched: allDone, decision: nextDec };
          Object.assign(x, patch);
          renderSeasonsBox(x.seriesMeta || metaObj, x);
          setBtnContent(watchedBtn, 'check', x.watched ? 'Просмотрено' : 'Уже смотрел');
          watchedBtn.setAttribute('aria-pressed', String(!!x.watched));
          markCatalogDirty();
          void patchCurrentItem(patch).catch((e) => {
            if (message.isConnected) message.textContent = e.message;
          });
        }, 'film-season-action' + (isSelWatched ? ' is-watched' : ''));
        setBtnContent(toggleSeasonBtn, 'check', isSelWatched ? 'Сезон просмотрен' : 'Отметить весь сезон');
        dActs.append(toggleSeasonBtn);

        const findSeasonBtn = button('Найти раздачи S' + selSeason.number, () => {
          void renderReleasesSection(releasesBox, curItem, v, (txt) => { message.textContent = txt; }, null, selSeason.number);
          const foldEl = releasesBox.querySelector('details');
          if (foldEl) foldEl.open = true;
          releasesBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }, 'film-season-action');
        dActs.append(findSeasonBtn);
      }
      dHead.append(dActs);
      detail.append(dHead);
      if (seasonScore.childNodes.length) detail.append(seasonScore);

      const epList = Array.isArray(selSeason.episodesList) ? selSeason.episodesList : [];
      const voiceBar = make('div', undefined, 'film-season-voices');
      voiceBar.hidden = true;
      let pickedSeasonRelease = null;
      if (selSeason.released && window.streamSources?.search) {
        void window.streamSources.search({
          itemId: isDraft(x) ? null : x.id,
          title: x.localizedTitle || x.title,
          originalTitle: x.originalTitle || '',
          imdbId: x.imdbId || '',
          year: selSeason.year || x.year || null,
          seasonNumber: selSeason.number,
          kind: 'Сериал'
        }).then((sRes) => {
          if (v !== version || !voiceBar.isConnected) return;
          const allS = [...(sRes?.releases || []), ...(sRes?.badQualityReleases || [])]
            .filter((r) => r && r.magnet && r.hasRussianAudio !== false);
          if (!allS.length) return;
          if (!window.__streamReleasesCache) window.__streamReleasesCache = new Map();
          window.__streamReleasesCache.set(x.id, allS);
          const seenV = new Set();
          const uniqV = [];
          for (const r of allS) {
            const lbl = r.studioLabel || r.audioTag || 'Русская озвучка';
            if (seenV.has(lbl)) continue;
            seenV.add(lbl);
            uniqV.push({ rel: r, label: lbl });
            if (uniqV.length >= 6) break;
          }
          pickedSeasonRelease = uniqV[0].rel;
          voiceBar.replaceChildren(make('span', 'Озвучка:', 'film-season-voices-label'));
          uniqV.forEach((entry, idx) => {
            const vb = button(entry.label, () => {
              pickedSeasonRelease = entry.rel;
              for (const el of voiceBar.querySelectorAll('.film-voice-chip')) {
                const active = el === vb;
                el.classList.toggle('is-active', active);
                el.setAttribute('aria-pressed', String(active));
              }
            }, 'film-voice-chip' + (idx === 0 ? ' is-active' : ''));
            vb.setAttribute('aria-pressed', String(idx === 0));
            voiceBar.append(vb);
          });
          voiceBar.hidden = false;
        }).catch(() => {});
      }
      detail.append(voiceBar);

      if (epList.length) {
        const listEl = make('div', undefined, 'film-episodes-list');
        const epWatchedSet = new Set(Array.isArray(watchedEpMap[String(selSeason.number)]) ? watchedEpMap[String(selSeason.number)] : (watchedSet.has(selSeason.number) ? epList.map((e) => e.number) : []));
        for (const ep of epList) {
          const epDone = epWatchedSet.has(ep.number);
          const epSaved = window.StreamWatch?.getResume?.(id, selSeason.number, ep.number);
          const row = make('div', undefined, 'film-ep-row' + (epDone ? ' is-watched' : '') + (!ep.released ? ' is-upcoming' : ''));
          const code = `S${String(selSeason.number).padStart(2, '0')}E${String(ep.number).padStart(2, '0')}`;
          const infoBox = make('div', undefined, 'film-ep-info');
          const topLine = make('div', undefined, 'film-ep-title-line');
          topLine.append(make('span', code, 'film-ep-code'), make('strong', ep.name || `Серия ${ep.number}`));
          if (epSaved?.pos >= 10) {
            const ms = Math.floor(epSaved.pos / 60), ss = String(Math.floor(epSaved.pos % 60)).padStart(2, '0');
            topLine.append(make('span', `Смотрели · ${ms}:${ss}`, 'release-badge is-resumed'));
          }
          const metaLine = [ep.airdate ? fmtReleaseDate(ep.airdate) : (ep.released ? '' : 'ожидается'), ep.runtime ? ep.runtime + ' мин' : ''].filter(Boolean).join(' · ');
          infoBox.append(topLine);
          if (metaLine) infoBox.append(make('small', metaLine));
          row.append(infoBox);

          const rowActs = make('div', undefined, 'film-ep-acts');
          if (ep.released) {
            const epPlayBtn = button('', async () => {
              epPlayBtn.disabled = true;
              setBtnContent(epPlayBtn, 'search', 'Поиск…');
              try {
                const sSnap = window.streamCatalog.load();
                const linked = (sSnap?.queueLinks || []).filter((l) => l.itemId === id && !/YTS\.MX|YIFY/i.test(String(l?.magnet || '')));
                let mag = pickedSeasonRelease?.magnet || epSaved?.magnet || linked[0]?.magnet || null;
                let relChosen = pickedSeasonRelease || null;
                if (!mag && window.streamSources?.search) {
                  const sRes = await window.streamSources.search({
                    itemId: isDraft(x) ? null : x.id,
                    title: x.localizedTitle || x.title,
                    originalTitle: x.originalTitle || '',
                    imdbId: x.imdbId || '',
                    year: selSeason.year || x.year || null,
                    seasonNumber: selSeason.number,
                    kind: 'Сериал'
                  });
                  const bestRel = [...(sRes?.releases || []), ...(sRes?.badQualityReleases || [])].find((r) => r && r.magnet && r.hasRussianAudio !== false);
                  if (bestRel?.magnet) {
                    mag = bestRel.magnet;
                    relChosen = bestRel;
                  }
                }
                if (relChosen) {
                  await ensureSaved();
                  await window.streamSources.enqueue({ release: relChosen, itemId: x.id }).catch(() => {});
                }
                if (mag && window.StreamWatch) {
                  await window.StreamWatch.play({
                    itemId: id,
                    magnet: mag,
                    seasonNumber: selSeason.number,
                    episodeNumber: ep.number,
                    episodeLabel: `${code} · ${ep.name || 'Серия ' + ep.number}`,
                    altReleases: window.__streamReleasesCache?.get?.(x.id) || [],
                    releaseMeta: relChosen ? { qualityTag: relChosen.qualityTag || '', audioTag: relChosen.audioTag || '', studioLabel: relChosen.studioLabel || '' } : null
                  });
                  return;
                }
                message.textContent = `Русская раздача для S${selSeason.number} пока не найдена.`;
              } catch (err) {
                message.textContent = 'Не удалось запустить серию: ' + err.message;
              } finally {
                if (epPlayBtn.isConnected) {
                  epPlayBtn.disabled = false;
                  setBtnContent(epPlayBtn, 'play', epSaved?.pos >= 10 ? 'Продолжить' : 'Смотреть', true);
                }
              }
            }, 'film-ep-play');
            setBtnContent(epPlayBtn, 'play', epSaved?.pos >= 10 ? 'Продолжить' : 'Смотреть', true);
            rowActs.append(epPlayBtn);

            const epCheckBtn = button('', () => {
              const epMap = x.watchedEpisodes && typeof x.watchedEpisodes === 'object' ? { ...x.watchedEpisodes } : {};
              const curSet = new Set(Array.isArray(epMap[String(selSeason.number)]) ? epMap[String(selSeason.number)] : []);
              if (curSet.has(ep.number)) curSet.delete(ep.number);
              else curSet.add(ep.number);
              epMap[String(selSeason.number)] = [...curSet].sort((a, b) => a - b);
              const relEpNums = epList.filter((e) => e.released).map((e) => e.number);
              const ws = new Set(Array.isArray(x.watchedSeasons) ? x.watchedSeasons : []);
              if (relEpNums.length && relEpNums.every((n) => curSet.has(n))) ws.add(selSeason.number);
              else ws.delete(selSeason.number);
              const nextWs = [...ws].sort((a, b) => a - b);
              const relSeasonsNums = (x.seriesMeta?.seasons || sList).filter((ss) => ss.released).map((ss) => ss.number);
              const nextWatched = relSeasonsNums.length > 0 && relSeasonsNums.every((n) => ws.has(n));
              const patch = { watchedEpisodes: epMap, watchedSeasons: nextWs, watched: nextWatched };
              Object.assign(x, patch);
              renderSeasonsBox(x.seriesMeta || metaObj, x);
              setBtnContent(watchedBtn, 'check', x.watched ? 'Просмотрено' : 'Уже смотрел');
              watchedBtn.setAttribute('aria-pressed', String(!!x.watched));
              markCatalogDirty();
              void patchCurrentItem(patch).catch((e) => {
                if (message.isConnected) message.textContent = e.message;
              });
            }, 'film-ep-check' + (epDone ? ' is-watched' : ''));
            epCheckBtn.title = epDone ? 'Снять отметку' : 'Отметить серию просмотренной';
            epCheckBtn.replaceChildren(uiIco('check'));
            rowActs.append(epCheckBtn);
          } else {
            rowActs.append(make('span', 'скоро', 'film-ep-soon'));
          }
          row.append(rowActs);
          listEl.append(row);
        }
        detail.append(listEl);
      } else if (selSeason.released) {
        detail.append(make('p', 'Список серий подгрузится автоматически при наличии сети.', 'film-season-empty'));
      }

      seasonsBox.append(head, tabsRow, detail);
      seasonsBox.hidden = false;
    };
    wide.append(seasonsBox);
    if (x.kind === 'Сериал') {
      if (x.seriesMeta?.seasons?.length) {
        renderSeasonsBox(x.seriesMeta, x);
      }
      const checkedAtMs = x.seriesMeta?.checkedAt ? Date.parse(x.seriesMeta.checkedAt) : 0;
      const stale = !checkedAtMs || Date.now() - checkedAtMs > 24 * 60 * 60 * 1000;
      const missingEps = !x.seriesMeta?.seasons?.some((ss) => Array.isArray(ss.episodesList) && ss.episodesList.length > 0);
      if (window.streamSources?.seasons && (!x.seriesMeta?.seasons?.length || stale || missingEps)) {
        void window.streamSources
          .seasons({
            imdbId: x.imdbId || '',
            tvmazeId: x.tvmazeId || x.seriesMeta?.tvmazeId || null,
            title: x.localizedTitle || x.title,
            originalTitle: x.originalTitle || ''
          })
          .then((sr) => {
            if (v !== version || !dialog.open || !sr?.seriesMeta?.seasons?.length) return;
            const patch = { seriesMeta: sr.seriesMeta };
            if (!x.tvmazeId && sr.seriesMeta.tvmazeId) patch.tvmazeId = sr.seriesMeta.tvmazeId;
            void patchCurrentItem(patch)
              .then(() => { if (v === version && dialog.open) renderSeasonsBox(sr.seriesMeta, x); })
              .catch(() => {});
          })
          .catch(() => {});
      }
    }

    const stillsBox = make('div', undefined, 'film-stills-wrap');
    stillsBox.hidden = true;
    wide.append(stillsBox);

    const releasesBox = make('div', undefined, 'film-releases-wrap');
    wide.append(releasesBox);

    const dangerFooter = make('div', undefined, 'film-danger-footer');
    const famBtn = button('', () => {
      const next = window.BAHTaste.isFamily(x) ? 'no' : 'yes';
      x.familyOverride = next;
      syncFam();
      markCatalogDirty();
      void patchCurrentItem({ familyOverride: next }).catch((e) => { message.textContent = e.message; });
    }, 'film-tool-pill');
    const syncFam = () => { famBtn.textContent = window.BAHTaste.isFamily(x) ? 'Не для детей' : 'Можно с ребёнком'; };
    syncFam();
    famBtn.title = 'Показывать ли в разделе «Мультфильмы»';
    if (window.BAHTaste.isFamily(x) || x.facts?.animated || /семейн|мульт|аниме|детск/i.test(x.genre || '')) dangerFooter.append(famBtn);
    if (!x.poster && !x.posterDismissed && x.posterCandidate?.page && window.streamPoster) {
      const load = button(
        'Загрузить найденную обложку',
        async () => {
          load.disabled = true;
          message.textContent = 'Загрузка обложки…';
          try {
            const r = await window.streamPoster.acquire(id);
            if (v !== version) return;
            if (r.changed) {
              window.dispatchEvent(new Event('stream-catalog-refresh'));
              await open(id);
            } else {
              message.textContent = 'Обложка сохранена без изменений.';
            }
          } catch (e) {
            if (v === version) message.textContent = 'Обложка не загружена: ' + e.message;
          } finally {
            load.disabled = false;
          }
        },
        'film-poster-download'
      );
      actions.append(load);
    }
    dangerFooter.append(
      (() => {
        let armDelete = false;
        let armTimer = null;
        const b = button('', () => {
          if (!armDelete) {
            armDelete = true;
            setBtnContent(b, 'trash', 'Точно удалить?');
            clearTimeout(armTimer);
            armTimer = setTimeout(() => {
              armDelete = false;
              if (b.isConnected) setBtnContent(b, 'trash', 'Удалить из каталога');
            }, 3500);
            return;
          }
          clearTimeout(armTimer);
          try {
            window.streamCatalog.change((s) => { s.items = s.items.filter((i) => i.id !== id); });
            window.dispatchEvent(new Event('stream-catalog-refresh'));
            stepBack();
            window.StreamKit.removed(x);
          } catch (e) {
            message.textContent = e.message;
          }
        }, 'film-tool-pill film-trash-btn');
        setBtnContent(b, 'trash', 'Удалить из каталога');
        b.hidden = isDraft(x);
        return b;
      })()
    );
    wide.append(dangerFooter);

    // Окно должно лечь поверх карточки человека, если она открыта
    if (dialog.open && document.querySelector('.person-screen[open]')) dialog.close();
    if (!dialog.open) {
      dialog.showModal();
      setScrim(true);
    }
    wrap.scrollTop = 0;

    // Сведения приходят частями: показываем каждую сразу. Связи нет — говорим об этом и повторяем сами.
    const draftKeys = ['imdbId', 'kpId', 'tmdbId', 'posterUrl', 'year', 'genre', 'country', 'synopsis', 'director', 'actors', 'castKp', 'directorsKp', 'durationMinutes', 'kp', 'kpVotes', 'imdb', 'imdbVotes', 'ageLimit', 'honors', 'originalTitle', 'localizedTitle', 'kind', 'show'];
    const takeDetails = (item, part) => {
      const seen = JSON.stringify([x.actors, x.castKp, x.directorsKp, x.director, x.genre, x.country, x.durationMinutes]), hadPoster = !!x.poster?.id;
      if (item) {
        const { userRating, userRatingScale, favorite, watched, decision, ...rest } = item; // личное мог поменять, пока грузилось
        Object.assign(x, rest);
      } else for (const k of draftKeys) if (part?.[k] !== null && part?.[k] !== undefined && part?.[k] !== '') x[k] = part[k];
      renderHead();
      if (seen !== JSON.stringify([x.actors, x.castKp, x.directorsKp, x.director, x.genre, x.country, x.durationMinutes]) || !loadingDetails) renderCredits();
      if (!hadPoster && x.poster?.id) showPoster();
    };
    let tries = 0;
    const askDetails = () => {
      const ticket = ++partTicket;
      loadingDetails = true;
      offline = false;
      onPart = (m) => { if (m.ticket === ticket && v === version && dialog.open) takeDetails(m.item, m.part); };
      const done = (res, broke) => {
        if (v !== version || !dialog.open || ticket !== partTicket) return;
        loadingDetails = false;
        offline = broke;
        if (isDraft(x)) { if (res) { x.detailsAt = res.at; if (!res.partial) x.detailsFull = true; x.synopsisProvenance = { provider: res.provider, url: res.url, checkedAt: res.at }; } }
        else if (res?.changed) catalogDirtyWhileOpen = true;
        takeDetails(isDraft(x) ? null : res?.item, res);
        loadStills();
        retryDetails = broke ? askDetails : null;
        if (broke && ++tries < 4) setTimeout(() => { if (v === version && dialog.open && retryDetails === askDetails) askDetails(); }, 12000 * tries);
      };
      window.streamLookup.details(isDraft(x) ? { ticket, kpId: x.kpId || x.kinopoiskId, imdbId: x.imdbId, tmdbId: x.tmdbId, title: x.localizedTitle, originalTitle: x.originalTitle, year: x.year, kind: x.kind } : { ticket, id })
        .then((res) => done(res, isDraft(x) ? !res : !!res?.offline), () => done(null, true));
    };
    retryDetails = null;
    if (needDetails) askDetails();
    top.querySelector('button').focus();

    let stillsDone = false;
    const loadStills = () => {
      if (stillsDone || !window.streamSources?.stills) return;
      stillsDone = true;
      void (async () => {
        const kpm = await window.streamLookup?.media?.({ kpId: x.kpId, imdbId: x.imdbId, tmdbId: x.tmdbId, title: x.localizedTitle || x.title, originalTitle: x.originalTitle, year: x.year, kind: x.kind }).catch(() => null);
        if (v !== version || !dialog.open) return null;
        if (kpm?.trailer && !trailerId) {
          trailerId = kpm.trailer;
          void patchCurrentItem({ trailerYoutubeId: trailerId }).catch(() => {});
        }
        if (kpm?.stills?.length) return kpm;
        return window.streamSources.stills({
          itemId: isDraft(x) ? null : x.id,
          title: x.localizedTitle || x.title,
          originalTitle: x.originalTitle || '',
          imdbId: x.imdbId || '',
          year: x.year || null,
          kind: x.kind || 'Фильм'
        });
      })()
        .then((sr) => {
          if (v !== version || !dialog.open) return;
          const rawList = Array.isArray(sr?.stills) ? sr.stills.slice(0, 9) : [];
          const entries = rawList
            .map((entry) => (typeof entry === 'string' ? { thumb: entry, full: entry } : entry))
            .filter((e) => e && (e.full || e.thumb));
          if (!entries.length) return;
          stillsBox.replaceChildren(make('h4', 'Кадры'));
          const rowStills = make('div', undefined, 'film-stills-row');
          const titleText = x.localizedTitle || x.title;
          entries.forEach((entry, idx) => {
            const tb = button('', () => openStillLightbox(entries, idx, titleText), 'film-still-thumb');
            tb.setAttribute('aria-label', `Открыть кадр ${idx + 1} из ${entries.length}`);
            const img = make('img');
            const primarySrc = entry.full || entry.thumb;
            const fallbackSrc = entry.thumb || entry.full;
            img.src = primarySrc;
            img.alt = 'Кадр ' + titleText;
            img.loading = 'lazy';
            img.setAttribute('referrerpolicy', 'no-referrer');
            img.onerror = () => {
              if (!img.dataset.fallbackUsed && fallbackSrc && fallbackSrc !== img.src) {
                img.dataset.fallbackUsed = '1';
                img.src = fallbackSrc;
              } else {
                tb.remove();
              }
            };
            const zoomBadge = make('span', '⤢', 'film-still-zoom');
            zoomBadge.setAttribute('aria-hidden', 'true');
            tb.append(img, zoomBadge);
            rowStills.append(tb);
          });
          stillsBox.append(rowStills);
          stillsBox.hidden = false;
        })
        .catch(() => {});
    };
    if (!needDetails) loadStills();

    let searchResolvedCb = null;
    void renderReleasesSection(releasesBox, x, v, (txt) => {
      message.textContent = txt;
    }, (res) => {
      if (typeof searchResolvedCb === 'function') searchResolvedCb(res);
    });

    // Только настоящий постер (никаких сырых видеокадров в витрине)
    const showPoster = () => {
    const filmArt = x.poster || null;
    if (filmArt?.id) {
      window.streamCatalog
        .readPoster(filmArt.id)
        .then((src) => {
          if (v !== version || !dialog.open) return;
          if (!src) {
            visual.append(make('span', 'Обложка недоступна', 'film-poster-warning'));
            return;
          }
          const img = make('img');
          const titleForPoster = x.localizedTitle || x.title;
          img.alt = 'Обложка ' + titleForPoster;
          img.src = src;
          visual.replaceChildren(img);
          visual.classList.add('is-zoomable');
          visual.title = 'Нажми, чтобы увеличить обложку';
          const zoomHint = make('span', '⤢', 'film-poster-zoom-hint');
          zoomHint.setAttribute('aria-hidden', 'true');
          visual.append(zoomHint);
          const hdPosterUrl = x.kpId ? `https://st.kp.yandex.net/images/film_big/${x.kpId}.jpg` : src;
          visual.onclick = () => openStillLightbox([{ thumb: src, full: hdPosterUrl }], 0, titleForPoster);
          const bg = make('img', undefined, 'film-backdrop');
          bg.src = src;
          bg.alt = '';
          bg.setAttribute('aria-hidden', 'true');
          wrap.prepend(bg);
        })
        .catch(() => {});
    }
    else if ((x.kpId || x.posterUrl) && !x.posterDismissed) {
      // В каталоге обложки ещё нет — показываем с Кинопоиска, но не его заглушку
      const im = make('img');
      im.alt = 'Обложка ' + (x.localizedTitle || x.title);
      im.referrerPolicy = 'no-referrer';
      im.onload = () => { if (v === version && !x.poster?.id && !Kit.isStub(im)) visual.replaceChildren(im); };
      im.src = x.posterUrl || `https://st.kp.yandex.net/images/film_iphone/iphone360_${Number(x.kpId)}.jpg`;
    }
    };
    showPoster();

    try {
      const rows = (await window.streamMedia.list()).filter((r) => r.item_id === id && r.available);
      if (v !== version) return;
      const r = rows.find((r) => r.position > 0 && !r.completed) || rows.find((r) => !r.completed) || rows[0];
      play.disabled = false;

      let activeFileRow = r || null;
      let localBar = null;
      const syncLocalBar = (entry) => {
        activeFileRow = entry;
        if (!entry) {
          localBar?.remove();
          localBar = null;
          return;
        }
        if (!localBar) {
          localBar = make('div', undefined, 'film-local-bar');
          const fileNameEl = make('span', '', 'film-local-name');
          const revealBtn = button('Папка', async () => {
            if (!activeFileRow) return;
            try {
              await window.streamMedia.reveal(activeFileRow.id);
            } catch (err) {
              message.textContent = err.message;
            }
          });
          const trashBtn = button(
            'В корзину',
            async () => {
              if (!activeFileRow) return;
              try {
                const res = await window.streamMedia.trash(activeFileRow.id);
                if (res?.trashed) {
                  window.dispatchEvent(new Event('stream-catalog-refresh'));
                  if (window.StreamLibrary?.refresh) await window.StreamLibrary.refresh();
                  await open(id);
                }
              } catch (err) {
                message.textContent = err.message;
              }
            },
            'film-trash-btn'
          );
          localBar.append(fileNameEl, revealBtn, trashBtn);
          actions.after(localBar);
        }
        const nameEl = localBar.querySelector('.film-local-name');
        if (nameEl) {
          nameEl.textContent = entry.label;
          nameEl.title = entry.label;
        }
      };
      if (r) {
        syncLocalBar(r);
      }

      const validLinkedQueue = linkedQueue.filter((l) => {
        const mag = String(l?.magnet || '');
        if (/YTS\.MX|YIFY/i.test(mag)) return false;
        return Boolean(mag);
      });

      if (r && (x.kind === 'Сериал' || rows.length > 1)) {
        const list = make('section', undefined, 'film-episode-list');
        list.append(make('h3', x.kind === 'Сериал' ? 'Выбрать серию' : 'Выбрать видео'));
        const entries = rows.slice().sort((a, b) => a.label.localeCompare(b.label, 'ru', { numeric: true }));
        let selected = r;
        function select(entry) {
          selected = entry;
          syncLocalBar(entry);
          for (const b of list.querySelectorAll('button[data-video-id]')) {
            b.setAttribute('aria-pressed', String(b.dataset.videoId === entry.id));
          }
          play.textContent = entry.position > 0 && !entry.completed ? 'Продолжить просмотр' : 'Смотреть';
          message.textContent =
            entry.position > 0 && !entry.completed ? 'Остановлено на ' + time(entry.position) : 'Видео доступно на компьютере';
        }
        for (const row of entries) {
          const b = button('', () => select(row), 'film-episode');
          b.dataset.videoId = row.id;
          b.setAttribute('aria-label', row.label);
          b.append(
            make('strong', row.label),
            make('small', row.completed ? 'Просмотрено' : row.position > 0 ? 'Остановлено на ' + time(row.position) : 'Готово к просмотру')
          );
          list.append(b);
        }
        actions.after(list);
        select(r);
        play.onclick = async () => {
          try {
            const choice = selected;
            close();
            await window.StreamLibrary.openCard(id);
            await window.StreamLibrary.playCinema(choice.id, !choice.completed);
          } catch (e) {
            document.getElementById('playmsg').textContent = e.message;
          }
        };
        return;
      }

      if (r) {
        play.textContent = r.position > 0 && !r.completed ? '▶ Продолжить просмотр' : '▶ Смотреть';
        message.textContent = r.position > 0 && !r.completed ? 'Остановлено на ' + time(r.position) : 'Видео доступно на компьютере';
        if (r.duration && r.position && !r.completed) {
          const p = make('progress');
          p.max = r.duration;
          p.value = r.position;
          p.setAttribute('aria-label', 'Позиция просмотра');
          message.after(p);
        }
        play.onclick = async () => {
          try {
            close();
            await window.StreamLibrary.openCard(id);
            await window.StreamLibrary.playCinema(r.id, !r.completed);
          } catch (e) {
            document.getElementById('playmsg').textContent = e.message;
          }
        };
      } else if (validLinkedQueue.length && window.StreamWatch) {
        const firstMagnet = validLinkedQueue[0].magnet;
        const tsMeta = (snap?.torrentSources || []).find((t) => t.magnet === firstMagnet);
        const videoFiles = (tsMeta?.preview || [])
          .map((f, idx) => ({ ...f, fileIndex: idx + 1, name: String(f.path || '').split(/[\\/]/).pop() }))
          .filter((f) => /\.(mp4|m4v|mkv|avi|webm|mov|ogv)$/i.test(f.name));

        let selectedFileIndex = videoFiles[0]?.fileIndex || null;
        let selectedFileName = videoFiles[0]?.name || '';

        if (videoFiles.length > 1) {
          const epList = make('section', undefined, 'film-episode-list');
          epList.append(make('h3', x.kind === 'Сериал' ? 'Выбрать серию' : 'Выбрать видео'));
          const selectEp = (vf) => {
            selectedFileIndex = vf.fileIndex;
            selectedFileName = vf.name;
            for (const b of epList.querySelectorAll('button[data-file-index]')) {
              b.setAttribute('aria-pressed', String(Number(b.dataset.fileIndex) === vf.fileIndex));
            }
          };
          for (const vf of videoFiles) {
            const b = button('', () => selectEp(vf), 'film-episode');
            b.dataset.fileIndex = String(vf.fileIndex);
            b.setAttribute('aria-label', vf.name);
            b.append(make('strong', vf.name), make('small', fmtSize(vf.bytes) || 'Доступно к просмотру'));
            epList.append(b);
          }
          actions.after(epList);
          selectEp(videoFiles[0]);
        }

        const qBadge = window.BAHTaste.qualityLabel(x.videoQuality);
        const aBadge = ruAudioDisplay ? 'РУ Дубляж' : '';
        const tag = [qBadge, aBadge].filter(Boolean).join(' · ');
        setBtnContent(play, 'play', tag ? `Смотреть · ${tag}` : 'Смотреть', true);
        message.textContent =
          videoFiles.length > 1 ? 'Выбери серию и нажми «Смотреть».' : 'Готово к просмотру онлайн' + (ruAudioDisplay ? ' · ' + ruAudioDisplay : '');
        play.onclick = async () => {
          play.disabled = true;
          try {
            await window.StreamWatch.play({
              itemId: id,
              magnet: firstMagnet,
              fileIndex: selectedFileIndex,
              episodeLabel: selectedFileName
            });
          } catch (e) {
            if (v === version) {
              message.textContent = e.message;
              play.disabled = false;
            }
          }
        };
      } else {
        const searchSources = (await (async () => {
          try {
            if (window.streamSources) {
              const cfg = await window.streamSources.list();
              return (cfg?.sources || []).filter((s) => s.enabled && ['nnm-search', 'torznab', 'rss', 'html-search', 'json-api', 'solid-api', 'yts-api'].includes(s.type));
            }
          } catch {}
          return [];
        })());

        if (searchSources.length && window.StreamWatch) {
          let cachedSearch = null;
          let pickedBest = null;

          const setWaitRuMode = (hiddenNonRu) => {
            const curItem = window.streamCatalog.load()?.items?.find((i) => i.id === id) || x;
            const waitingNow = !!curItem.waitRuAudio;
            play.classList.add('film-wait-ru-btn');
            play.disabled = false;
            setBtnContent(play, waitingNow ? 'check' : 'star', waitingNow ? 'В ожидании русской озвучки' : 'Ждать русскую озвучку', waitingNow);
            message.textContent = hiddenNonRu > 0
              ? 'Русской озвучки пока нет (в сети пока только оригинал). Уведомим, как появится.'
              : 'Русской озвучки пока нет. Поставь в ожидание — проверим автоматически.';
            play.onclick = () => {
              const nextWait = !x.waitRuAudio;
              const patch = { waitRuAudio: nextWait };
              if (nextWait) patch.favorite = true;
              setBtnContent(play, nextWait ? 'check' : 'star', nextWait ? 'В ожидании русской озвучки' : 'Ждать русскую озвучку', nextWait);
              setBtnContent(fav, 'star', (nextWait || x.favorite) ? 'В избранном' : 'В избранное', !!(nextWait || x.favorite));
              fav.setAttribute('aria-pressed', String(!!(nextWait || x.favorite)));
              message.textContent = nextWait ? 'Добавлено в ожидание русской озвучки и Избранное.' : 'Убрано из ожидания.';
              if (window.showAppToast) window.showAppToast(nextWait ? 'Ждём русскую озвучку: ' + (x.localizedTitle || x.title) : 'Снято ожидание');
              markCatalogDirty();
              void patchCurrentItem(patch).catch((e) => {
                if (message.isConnected) message.textContent = e.message;
              });
            };
          };

          const applySearchRes = (res) => {
            if (v !== version || !dialog.open) return;
            cachedSearch = res;
            const savedFilm = window.StreamWatch?.getResume?.(id, null, null);
            const hasSavedMag = savedFilm?.pos >= 10 && savedFilm?.magnet;
            const good = (res?.releases || []).find((r) => r.tier !== 'wait-quality' && r.magnet && r.hasRussianAudio !== false);
            const cam = (res?.badQualityReleases || []).find((r) => r.magnet && r.hasRussianAudio !== false);
            pickedBest = good || cam || null;
            if (!pickedBest && !hasSavedMag) {
              setWaitRuMode(Number(res?.hiddenNonRuCount || 0));
              return;
            }
            const targetMag = hasSavedMag ? savedFilm.magnet : pickedBest.magnet;
            const targetMeta = hasSavedMag && savedFilm.releaseMeta
              ? savedFilm.releaseMeta
              : pickedBest
                ? { qualityTag: pickedBest.qualityTag || '', audioTag: pickedBest.audioTag || '', studioLabel: pickedBest.studioLabel || '', sizeBytes: pickedBest.sizeBytes || null, sourceName: pickedBest.sourceName || '' }
                : null;
            play.classList.remove('film-wait-ru-btn');
            play.disabled = false;
            const tag = [targetMeta?.qualityTag || pickedBest?.qualityTag, targetMeta?.studioLabel || targetMeta?.audioTag || pickedBest?.audioTag || 'Русский'].filter(Boolean).join(' · ');
            if (hasSavedMag) {
              const mm = Math.floor(savedFilm.pos / 60), ss = String(Math.floor(savedFilm.pos % 60)).padStart(2, '0');
              setBtnContent(play, 'play', `Продолжить · ${mm}:${ss}` + (tag ? ` · ${tag}` : ''), true);
              message.textContent = `Остановились на ${mm}:${ss}` + (tag ? ` · ${tag}` : '');
            } else {
              setBtnContent(play, 'play', good ? `Смотреть · ${tag}` : `Смотреть (${tag})`, true);
              const studioNote = pickedBest.studioLabel ? ` (${pickedBest.studioLabel})` : '';
              message.textContent = good
                ? `Готово онлайн · ${tag}${studioNote}`
                : `Экранка с русской озвучкой · ${tag}${studioNote}`;
            }
            play.onclick = async () => {
              play.disabled = true;
              message.textContent = hasSavedMag ? 'Продолжаю с сохранённой секунды…' : 'Подключаюсь к раздаче…';
              try {
                await ensureSaved();
                if (!hasSavedMag && pickedBest) await window.streamSources.enqueue({ release: pickedBest, itemId: id });
                const allAlt = [...(cachedSearch?.releases || []), ...(cachedSearch?.badQualityReleases || [])].filter((r) => r && r.magnet && r.hasRussianAudio !== false);
                await window.StreamWatch.play({ itemId: id, magnet: targetMag, altReleases: allAlt, releaseMeta: targetMeta });
              } catch (e) {
                if (v === version) {
                  message.textContent = e.message;
                  play.disabled = false;
                }
              }
            };
          };

          setBtnContent(play, 'play', 'Проверяю озвучку…', true);
          play.disabled = false;
          message.textContent = 'Ищу лучшую русскую озвучку…';
          searchResolvedCb = applySearchRes;

          play.onclick = async () => {
            if (cachedSearch) {
              applySearchRes(cachedSearch);
              return;
            }
            play.disabled = true;
            message.textContent = 'Ищу лучшую русскую озвучку…';
            try {
              const res = await window.streamSources.search({
                itemId: isDraft(x) ? null : id,
                title: x.localizedTitle || x.title,
                originalTitle: x.originalTitle || '',
                imdbId: x.imdbId || '',
                year: x.year || null,
                kind: x.kind || 'Фильм'
              });
              applySearchRes(res);
              if (pickedBest && v === version) {
                await ensureSaved();
                await window.streamSources.enqueue({ release: pickedBest, itemId: id });
                const allAlt = [...(cachedSearch?.releases || []), ...(cachedSearch?.badQualityReleases || [])].filter((r) => r && r.magnet && r.hasRussianAudio !== false);
                await window.StreamWatch.play({ itemId: id, magnet: pickedBest.magnet, altReleases: allAlt });
              }
            } catch (e) {
              if (v === version) {
                message.textContent = e.message;
                play.disabled = false;
              }
            }
          };
        } else {
          setBtnContent(play, 'star', x.waitRuAudio ? 'В ожидании озвучки' : 'Ждать русскую озвучку', !!x.waitRuAudio);
          play.classList.add('film-wait-ru-btn');
          play.disabled = false;
          message.textContent = 'Включи русские источники (NNM-Club, RuTor) в «Настройках → Источники».';
          play.onclick = () => {
            const nextWait = !x.waitRuAudio;
            const patch = { waitRuAudio: nextWait };
            if (nextWait) patch.favorite = true;
            setBtnContent(play, 'star', nextWait ? 'В ожидании озвучки' : 'Ждать русскую озвучку', nextWait);
            markCatalogDirty();
            void patchCurrentItem(patch).catch((e) => {
              if (message.isConnected) message.textContent = e.message;
            });
          };
        }
      }
    } catch (e) {
      if (v === version) message.textContent = 'Не удалось проверить видео: ' + e.message;
    }
  }

  // «Смотреть» прямо с обложки: открываем карточку и запускаем, как только видео готово. Тронул карточку сам — не мешаем
  async function watch(id) {
    void window.StreamFilm.open(id);
    let off = false;
    const stop = () => { off = true; };
    await new Promise((r) => setTimeout(r, 250));
    dialog.addEventListener('pointerdown', stop, { once: true });
    for (let i = 0; i < 150 && !off && dialog.open; i++) {
      const b = dialog.querySelector('.film-play');
      if (b?.classList.contains('film-wait-ru-btn')) break;
      const t = b && !b.disabled ? b.textContent.replace('▶', '').trim() : '';
      if (/^(Смотреть|Продолжить)/.test(t) && !/^Смотреть \(/.test(t)) { b.click(); break; }
      await new Promise((r) => setTimeout(r, 160));
    }
    dialog.removeEventListener('pointerdown', stop);
  }

  window.StreamFilm = { open, close, dialog, watch };
})();
