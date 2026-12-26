(() => {
  'use strict';

  const video = document.getElementById('video');
  const msg = document.getElementById('playmsg');
  const tracks = document.querySelector('.playback-tracks');
  if (!video || !tracks) return;

  const make = (t, v, c) => {
    const e = document.createElement(t);
    if (v !== undefined) e.textContent = v;
    if (c) e.className = c;
    return e;
  };
  const button = (v, label, fn, c) => {
    const b = make('button', v, c);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.title = label;
    b.onclick = fn;
    return b;
  };

  const screen = make('dialog', undefined, 'cinema-player');
  screen.setAttribute('aria-label', 'Киноплеер');
  const frame = make('div', undefined, 'cinema-frame');
  const stage = make('div', undefined, 'cinema-stage');
  const top = make('div', undefined, 'cinema-player-top');
  const titles = make('div', undefined, 'player-titles');
  const title = make('strong');
  const subtitle = make('small');
  titles.append(title, subtitle);
  top.append(titles);

  const bottom = make('div', undefined, 'cinema-player-bottom');
  const row = make('div', undefined, 'player-controls');
  const seek = make('input', undefined, 'player-seek');
  seek.type = 'range';
  seek.min = '0';
  seek.max = '1000';
  seek.value = '0';
  seek.setAttribute('aria-label', 'Позиция просмотра');

  const time = make('span', '00:00 / 00:00', 'player-time');
  const notification = make('p', undefined, 'player-notification');
  notification.setAttribute('role', 'status');

  const original = video.parentElement;
  const videoMarker = document.createComment('video-home');
  const tracksMarker = document.createComment('tracks-home');
  video.before(videoMarker);
  tracks.before(tracksMarker);

  const icon = (name) => ({ play: '▶', pause: 'Ⅱ', back: '←', full: '⛶', mute: '×', sound: '♪', tracks: 'Аудио / CC' }[name] || name);
  const glyphs = {
    play: 'M9 5l12 7-12 7z',
    pause: 'M9 5v14M15 5v14',
    back: 'm12 5-7 7 7 7M5 12h14',
    full: 'M8 4H4v4M16 4h4v4M20 16v4h-4M4 16v4h4',
    restore: 'M4 8h4V4M20 8h-4V4M16 20v-4h4M8 20v-4H4',
    sound: 'M11 5 6 9H3v6h3l5 4zM15 9a4 4 0 0 1 0 6M18 6a8 8 0 0 1 0 12',
    mute: 'M11 5 6 9H3v6h3l5 4zM16 9l5 6M21 9l-5 6',
    tracks: 'M3 5h18v14H3zM10 10H7v4h3M17 10h-3v4h3'
  };

  function draw(el, key, label) {
    if (el.dataset.icon === key) return;
    el.dataset.icon = key;
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', 'player-icon');
    svg.setAttribute('fill', key === 'play' ? 'currentColor' : 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');
    const p = document.createElementNS(svg.namespaceURI, 'path');
    p.setAttribute('d', glyphs[key]);
    svg.append(p);
    el.replaceChildren(svg);
    if (label) el.append(document.createTextNode(label));
  }

  stage.tabIndex = -1;
  let streamStop = null;
  let streamState = null;
  let active = null;
  let hideTimer = null;
  let closing = false;
  let dragging = false;
  let returnFocus = null;
  let clickTimer = 0;

  const focusStageAfter = (el) => {
    try { el?.blur?.(); } catch {}
    if (screen.open) {
      try { stage.focus({ preventScroll: true }); } catch {}
    }
  };

  const scheduleHide = (delayMs = 1500) => {
    clearTimeout(hideTimer);
    if (!video.paused && !settings.open) {
      hideTimer = setTimeout(() => {
        if (
          screen.open &&
          !video.paused &&
          !settings.open &&
          !(document.activeElement?.matches?.(':focus-visible') &&
            (bottom.contains(document.activeElement) || top.contains(document.activeElement)))
        ) {
          screen.classList.add('controls-hidden');
        }
      }, delayMs);
    }
  };

  const showControls = (delayMs = 1500) => {
    screen.classList.remove('controls-hidden');
    scheduleHide(delayMs);
  };

  const fmt = (n) => {
    const s = Math.floor(Number.isFinite(n) ? Math.max(n, 0) : 0);
    const h = Math.floor(s / 3600);
    return (h ? h + ':' : '') + String(Math.floor((s % 3600) / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
  };

  let nativeFull = false;
  let fullBusy = false;
  function updateFull(on) {
    nativeFull = on === true;
    full.setAttribute('aria-label', nativeFull ? 'Выйти из полноэкранного режима' : 'Полноэкранный режим');
    full.title = full.getAttribute('aria-label');
    full.setAttribute('aria-pressed', String(nativeFull));
    draw(full, nativeFull ? 'restore' : 'full');
    showControls();
  }
  window.streamWindow.onFullscreen(updateFull);

  function resolveTiming() {
    const compat = !!streamState?.compat;
    const hasCustomSeek = typeof streamState?.seekHandler === 'function';
    const rawDur = (compat || hasCustomSeek) && Number.isFinite(streamState?.duration) && streamState.duration > 0
      ? streamState.duration
      : video.duration;
    const offset = compat || hasCustomSeek ? Number(streamState?.offset || 0) : 0;
    return { compat, hasCustomSeek, d: rawDur, t: offset + (Number.isFinite(video.currentTime) ? video.currentTime : 0), offset };
  }

  function sync() {
    if (!screen.open) return;
    const { compat, hasCustomSeek, d, t } = resolveTiming();
    const aviActive = compat && !!window.AviPlayer?.status?.();
    const streamSeekReady = Boolean(
      Number.isFinite(d) && d > 0 && (
        !streamStop ||
        hasCustomSeek ||
        streamState?.seekable === true ||
        (compat ? aviActive : (streamState?.complete && !streamState?.evicted))
      )
    );
    minus.disabled = plus.disabled = !streamSeekReady;
    seek.disabled = !streamSeekReady;
    if (!dragging) {
      seek.value = String(!Number.isFinite(d) || d <= 0 ? 0 : Math.min(1000, Math.max(0, Math.round((t / d) * 1000))));
    }
    time.textContent = fmt(t) + ' / ' + fmt(d);
    draw(play, video.paused ? 'play' : 'pause');
    seek.style.setProperty('--played', Number(seek.value) / 10 + '%');
    play.setAttribute('aria-label', video.paused ? 'Воспроизвести' : 'Пауза');
    draw(mute, video.muted ? 'mute' : 'sound');
    mute.setAttribute('aria-label', video.muted ? 'Включить звук' : 'Выключить звук');
    volume.value = String(video.volume);
    nextBtn.hidden = typeof streamState?.nextEpisodeHandler !== 'function';
    if (video.paused) screen.classList.remove('controls-hidden');
  }

  async function toggle() {
    if (!loader.hidden && !video.currentSrc) return;
    try {
      if (video.paused) await video.play();
      else video.pause();
    } catch (e) {
      notification.textContent = e.message;
    }
    showControls();
  }

  function jump(n) {
    const { compat, hasCustomSeek, d, t } = resolveTiming();
    if (compat) {
      window.AviPlayer.seek(t + n).catch((e) => {
        notification.textContent = e.message;
        showControls();
      });
      showControls();
      return;
    }
    if (hasCustomSeek) {
      const cap = Number.isFinite(d) && d > 0 ? d : Math.max(0, t + n);
      const target = Math.max(0, Math.min(cap, t + n));
      notification.textContent = 'Перемотка · подгрузка фрагмента…';
      void Promise.resolve(streamState.seekHandler(target)).catch((e) => {
        notification.textContent = e.message;
      });
      showControls();
      return;
    }
    if (streamStop && streamState?.seekable !== true && (!streamState?.complete || streamState?.evicted)) return;
    if (Number.isFinite(video.duration) && video.duration > 0) {
      if (streamStop && !streamState?.complete) notification.textContent = 'Перемотка · подгрузка фрагмента…';
      video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + n));
    }
    showControls();
  }

  async function fullscreen(target) {
    if (fullBusy) return false;
    fullBusy = true;
    full.disabled = true;
    try {
      const r = await window.streamWindow.fullscreen(typeof target === 'boolean' ? target : !nativeFull);
      updateFull(r.fullscreen);
      return true;
    } catch (e) {
      notification.textContent = 'Полноэкранный режим недоступен: ' + e.message;
      return false;
    } finally {
      fullBusy = false;
      full.disabled = false;
      focusStageAfter(full);
      if (!video.paused && !settings.open) scheduleHide(450);
    }
  }

  async function exit({ film = true } = {}) {
    if (closing || fullBusy || !screen.open) return;
    closing = true;
    const item = active;
    try {
      video.pause();
      if (!streamStop) await window.StreamLibrary.persist(video.ended);
      if (nativeFull && !(await fullscreen(false))) return;
      const aviExit = !!streamState?.compat;
      if (aviExit && streamStop && (await streamStop()) === false) return;
      loading(null);
      screen.close();
      if (streamStop) {
        const stop = streamStop;
        streamStop = null;
        streamState = null;
        screen.classList.remove('stream-mode', 'stream-waiting');
        settings.hidden = false;
        nextBtn.hidden = true;
        if (!aviExit) await stop();
      }
      active = null;
      clearTimeout(hideTimer);
      videoMarker.after(video);
      tracksMarker.after(tracks);
      video.controls = true;
      settings.open = false;
      if (film && item?.item_id) {
        await window.StreamFilm.open(item.item_id); // вкладка та же, что была: лишнего клика назад нет
      } else if (returnFocus?.isConnected) {
        returnFocus.focus();
      }
    } finally {
      closing = false;
    }
  }

  const back = button(icon('back'), 'Вернуться к фильму', () => exit(), 'player-back');
  top.prepend(back);

  const play = button(icon('play'), 'Воспроизвести', () => { focusStageAfter(play); void toggle(); }, 'player-play');
  const minus = button('−10', 'Назад на 10 секунд', () => { focusStageAfter(minus); jump(-10); });
  const plus = button('+10', 'Вперёд на 10 секунд', () => { focusStageAfter(plus); jump(10); });
  const nextBtn = button('След. серия →', 'Следующая серия', () => {
    focusStageAfter(nextBtn);
    streamState?.nextEpisodeHandler?.();
  }, 'player-next');
  nextBtn.hidden = true;
  const mute = button(icon('sound'), 'Выключить звук', () => {
    video.muted = !video.muted;
    focusStageAfter(mute);
    sync();
    showControls();
  });
  const volume = make('input', undefined, 'player-volume');
  volume.type = 'range';
  volume.min = '0';
  volume.max = '1';
  volume.step = '.01';
  volume.value = '1';
  volume.setAttribute('aria-label', 'Громкость');
  volume.oninput = () => {
    video.volume = Number(volume.value);
    video.muted = false;
    sync();
    showControls();
  };

  const settings = make('details', undefined, 'player-settings');
  const summary = make('summary', icon('tracks'));
  summary.setAttribute('aria-label', 'Звук и субтитры');
  settings.append(summary);
  settings.ontoggle = () => showControls();

  const full = button(icon('full'), 'Полноэкранный режим', () => fullscreen(), 'player-full');
  mute.classList.add('player-mute');
  draw(back, 'back');
  draw(play, 'play');
  draw(mute, 'sound');
  draw(full, 'full');
  draw(summary, 'tracks', 'Звук / CC');

  const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch {} return null; };
  const flash = make('div', '', 'player-flash');
  flash.setAttribute('role', 'status');
  let flashTimer = 0;
  const showFlash = (t) => {
    flash.textContent = t;
    flash.classList.add('is-on');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => flash.classList.remove('is-on'), 700);
  };
  const setVolume = (v) => {
    video.volume = Math.min(1, Math.max(0, v));
    video.muted = false;
    volume.value = String(video.volume);
    store('bah-stream-volume', String(video.volume));
    showFlash('Громкость ' + Math.round(video.volume * 100) + '%');
    sync();
    showControls();
  };
  const savedVolume = Number(store('bah-stream-volume') ?? 1);
  if (savedVolume >= 0 && savedVolume <= 1) { video.volume = savedVolume; volume.value = String(savedVolume); }
  volume.addEventListener('change', () => store('bah-stream-volume', volume.value));
  stage.addEventListener('wheel', (e) => { if (e.deltaY) setVolume(video.volume + (e.deltaY < 0 ? 0.05 : -0.05)); }, { passive: true });

  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
  const setSpeed = (dir) => {
    const at = SPEEDS.indexOf(video.playbackRate);
    const next = dir ? SPEEDS[Math.min(SPEEDS.length - 1, Math.max(0, (at < 0 ? 2 : at) + dir))] : SPEEDS[((at < 0 ? 2 : at) + 1) % SPEEDS.length];
    video.playbackRate = next;
    speed.textContent = String(next).replace('.', ',') + '×';
    showFlash('Скорость ' + speed.textContent);
    showControls();
  };
  const speed = button('1×', 'Скорость: клавиши [ и ]', () => { focusStageAfter(speed); setSpeed(0); }, 'player-speed');
  video.addEventListener('loadedmetadata', () => { speed.textContent = String(video.playbackRate).replace('.', ',') + '×'; });
  const pip = async () => {
    try { if (document.pictureInPictureElement) await document.exitPictureInPicture(); else await video.requestPictureInPicture(); }
    catch { showFlash('Мини-окно пока недоступно'); }
  };
  const mini = button('', 'Мини-окно поверх других: P', () => { focusStageAfter(mini); void pip(); }, 'player-pip');
  mini.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="3"/><rect x="12" y="11.5" width="6" height="5" rx="1.2" fill="currentColor"/></svg>';

  const hint = make('span', '', 'player-seek-hint');
  const seekWrap = make('div', undefined, 'player-seek-wrap');
  seekWrap.append(seek, hint);
  seek.addEventListener('pointermove', (e) => {
    const { d } = resolveTiming();
    if (!Number.isFinite(d) || d <= 0) return;
    const r = seek.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    hint.textContent = fmt(p * d);
    hint.style.left = p * 100 + '%';
  });

  row.append(play, minus, plus, time, nextBtn, mute, volume, speed, settings, mini, full);
  bottom.append(notification, seekWrap, row);
  // Плеер открывается сразу, фильм догружается под этой заставкой
  const loader = make('div', undefined, 'player-loader');
  loader.hidden = true;
  const loaderArt = make('div', undefined, 'player-loader-art');
  const loaderBars = make('div', undefined, 'player-loader-bars');
  for (let i = 0; i < 9; i++) { const b = make('i'); b.style.setProperty('--i', String(i)); loaderBars.append(b); }
  const loaderText = make('p', '', 'player-loader-text');
  loaderText.setAttribute('role', 'status');
  loader.append(loaderArt, loaderBars, loaderText);
  function loading(state) {
    loader.hidden = !state;
    if (!state) { loaderArt.replaceChildren(); return; }
    if (state.text !== undefined) loaderText.textContent = state.text;
    loader.classList.toggle('is-error', !!state.error);
    if (state.posterId) void window.streamCatalog.readPoster(state.posterId).then((src) => { if (!src || loader.hidden) return; const im = make('img'); im.alt = ''; im.src = src; loaderArt.replaceChildren(im); }).catch(() => {});
  }
  video.addEventListener('playing', () => loading(null));

  frame.append(stage, loader, flash, top, bottom);
  screen.append(frame);
  document.body.append(screen);

  seek.oninput = () => {
    dragging = true;
    seek.style.setProperty('--played', Number(seek.value) / 10 + '%');
    const { d } = resolveTiming();
    if (Number.isFinite(d) && d > 0) time.textContent = fmt((Number(seek.value) * d) / 1000) + ' / ' + fmt(d);
  };
  seek.onchange = () => {
    const { compat, hasCustomSeek, d } = resolveTiming();
    if (Number.isFinite(d) && d > 0) {
      const target = (Number(seek.value) * d) / 1000;
      if (compat) {
        window.AviPlayer.seek(target).catch((e) => {
          notification.textContent = e.message;
          sync();
        });
      } else if (hasCustomSeek) {
        void Promise.resolve(streamState.seekHandler(target)).catch((e) => {
          notification.textContent = e.message;
          sync();
        });
      } else {
        video.currentTime = target;
      }
    }
    dragging = false;
    focusStageAfter(seek);
    showControls();
  };
  seek.onblur = () => {
    dragging = false;
    sync();
  };

  for (const name of ['timeupdate', 'durationchange', 'volumechange', 'play', 'pause', 'ended', 'loadedmetadata']) {
    video.addEventListener(name, () => {
      sync();
      if (name === 'play' || name === 'pause' || name === 'ended') showControls();
    });
  }
  video.addEventListener('error', () => {
    if (screen.open) notification.textContent = 'Не удалось воспроизвести видео. Вернись к карточке фильма.';
  });

  screen.addEventListener('pointermove', () => showControls());
  screen.addEventListener('pointerdown', () => showControls());
  screen.addEventListener('focusin', () => showControls());
  screen.addEventListener('cancel', (e) => {
    e.preventDefault();
    if (nativeFull) void fullscreen(false);
    else void exit();
  });

  stage.addEventListener('click', (e) => {
    if (e.target === video || e.target === stage) {
      // Двойной клик — только весь экран. Одиночный ждёт 220 мс, иначе он успевал поставить паузу.
      clearTimeout(clickTimer);
      if (e.detail === 1) clickTimer = setTimeout(() => void toggle(), 220);
    }
  });
  const dbl = (e) => {
    if (e.target.closest('button, input, select, summary, a')) return;
    clearTimeout(clickTimer);
    void fullscreen();
  };
  for (const zone of [stage, loader, top]) zone.addEventListener('dblclick', dbl);
  // Кнопка «назад» на мыши
  screen.addEventListener('pointerup', (e) => { if (e.button === 3) { e.preventDefault(); void exit(); } });

  screen.addEventListener('keydown', (e) => {
    if (settings.open || e.target.closest('select,textarea,[contenteditable="true"]')) return;
    if (e.code === 'Enter' && e.target.closest('button,summary')) return;
    // По коду клавиши, а не по букве: в русской раскладке F — это «а», и раньше ничего не срабатывало.
    const keyMap = {
      Space: toggle,
      KeyK: toggle,
      ArrowLeft: () => jump(-10),
      ArrowRight: () => jump(10),
      ArrowUp: () => setVolume(video.volume + 0.05),
      ArrowDown: () => setVolume(video.volume - 0.05),
      KeyF: fullscreen,
      KeyP: pip,
      BracketLeft: () => setSpeed(-1),
      BracketRight: () => setSpeed(1),
      KeyM: () => { video.muted = !video.muted; sync(); showControls(); },
      KeyJ: () => jump(-10),
      KeyL: () => jump(10),
      KeyN: () => streamState?.nextEpisodeHandler?.(),
      Enter: fullscreen,
      Backspace: () => exit(),
      Home: () => goTo(0),
      End: () => goTo(0.98)
    };
    if (/^(Digit|Numpad)\d$/.test(e.code)) keyMap[e.code] = () => goTo(Number(e.code.slice(-1)) / 10);
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const action = keyMap[e.code];
    if (action) {
      e.preventDefault();
      e.stopPropagation();
      void action();
    }
  });

  // Цифры 1–9 — десятые доли фильма, 0 и Home — начало
  const goTo = (part) => {
    const { d } = resolveTiming();
    if (!Number.isFinite(d) || d <= 0 || seek.disabled) return;
    seek.value = String(Math.round(part * 1000));
    seek.onchange();
    showFlash(part ? Math.round(part * 100) + '%' : 'В начало');
  };

  function open(r) {
    if (!r) return;
    active = r;
    const item = window.streamCatalog.load()?.items.find((x) => x.id === r.item_id);
    title.textContent = item?.localizedTitle || item?.title || 'Просмотр';
    subtitle.textContent = [item?.year, item?.kind].filter(Boolean).join(' · ');
    notification.textContent = '';
    if (!screen.open) {
      returnFocus = document.activeElement;
      stage.append(video);
      settings.append(tracks);
      video.controls = false;
      screen.showModal();
      stage.focus({ preventScroll: true });
      window.streamWindow
        .state()
        .then((res) => updateFull(res.fullscreen))
        .catch(() => {});
    }
    sync();
    showControls();
  }

  function compatStatus(s) {
    streamState = { ...s, compat: true, complete: false };
    title.textContent = s.title;
    subtitle.textContent = 'AVI · совместимое воспроизведение';
    notification.textContent = 'Конвертация на лету · перемотка доступна';
    sync();
  }

  function streamStatus(s) {
    streamState = s;
    screen.classList.toggle('stream-waiting', !s.complete && video.readyState < 3 && !video.paused);
    const pct = Math.min(100, Math.max(0, Math.floor(((s.downloaded ?? s.received ?? 0) / Math.max(1, s.total || 1)) * 100)));
    subtitle.textContent =
      (s.transport === 'p2p-loopback'
        ? 'P2P · проверено · '
        : s.transport === 'http-loopback'
          ? 'HTTP · локальный тест · '
          : 'Поток P2P · ') +
      pct +
      '% получено';
    notification.textContent = s.complete
      ? 'Все части получены'
      : video.readyState < 3
        ? 'Буферизация…'
        : 'Потоковый просмотр · перемотка доступна';
    sync();
  }

  function streamError(e) {
    notification.textContent = e;
    showControls();
  }

  function openStream(stop) {
    screen.classList.add('stream-mode');
    streamStop = stop;
    streamState = null;
    open({ item_id: null });
    settings.hidden = true;
    nextBtn.hidden = true;
    sync();
  }

  for (const event of ['waiting', 'playing', 'canplay']) {
    video.addEventListener(event, () => {
      if (streamStop && streamState && !streamState.compat) {
        streamStatus(streamState);
        if (event === 'waiting') showControls();
      }
    });
  }

  window.CinemaPlayer = {
    loading,
    openStream,
    compatStatus,
    streamStatus,
    streamError,
    open,
    exit,
    screen,
    sync,
    controls: { play, seek, volume, full, settings, next: nextBtn },
    async testAutoHide() {
      stage.focus();
      video.currentTime = 0.1;
      await video.play();
      showControls();
      await new Promise((r) => setTimeout(r, 1750));
      const hidden = screen.classList.contains('controls-hidden');
      screen.dispatchEvent(new Event('pointermove'));
      const restored = !screen.classList.contains('controls-hidden');
      video.pause();
      return { hidden, restored };
    },
    async testFullscreen() {
      await fullscreen(true);
      const entered = (await window.streamWindow.state()).fullscreen;
      if (entered) await fullscreen(false);
      return { entered, exited: !(await window.streamWindow.state()).fullscreen };
    },
    async test() {
      if (!screen.open) throw Error('Player screen not opened');
      video.pause();
      sync();
      if (play.dataset.icon !== 'play') throw Error('Pause control');
      volume.value = '.35';
      volume.dispatchEvent(new Event('input'));
      if (Math.abs(video.volume - 0.35) > 0.01) throw Error('Volume');
      seek.value = '500';
      seek.dispatchEvent(new Event('change'));
      await new Promise((r) => setTimeout(r, 200));
      if (Math.abs(video.currentTime - video.duration / 2) > 0.4) throw Error('Seek');
      volume.value = '1';
      volume.dispatchEvent(new Event('input'));
      await window.StreamLibrary.persist();
      return { overlay: true, seek: true, volume: true, tracks: settings.contains(tracks), position: video.currentTime };
    }
  };
})();
