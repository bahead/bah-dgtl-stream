(() => {
  'use strict';

  const video = document.getElementById('video');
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
  const topActions = make('div', undefined, 'player-top-actions');
  top.append(titles, topActions);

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

  const videoMarker = document.createComment('video-home');
  const tracksMarker = document.createComment('tracks-home');
  video.before(videoMarker);
  tracks.before(tracksMarker);

  const svgIcon = (key, cls = 'player-icon') => {
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('class', cls);
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.9');
    svg.setAttribute('stroke-linecap', 'round');
    svg.setAttribute('stroke-linejoin', 'round');

    const path = (d, extra = {}) => {
      const p = document.createElementNS(NS, 'path');
      p.setAttribute('d', d);
      for (const [k, v] of Object.entries(extra)) p.setAttribute(k, v);
      svg.append(p);
    };

    if (key === 'play') {
      path('M8 5.2v13.6L19 12z', { fill: 'currentColor', stroke: 'currentColor', 'stroke-width': '1.2', 'stroke-linejoin': 'round' });
    } else if (key === 'pause') {
      path('M8.5 5.5v13M15.5 5.5v13', { 'stroke-width': '2.6' });
    } else if (key === 'back') {
      path('m12 5-7 7 7 7M5 12h14');
    } else if (key === 'close') {
      path('M6 6l12 12M18 6 6 18');
    } else if (key === 'full') {
      path('M8 4H4v4M16 4h4v4M20 16v4h-4M4 16v4h4');
    } else if (key === 'restore') {
      path('M4 9h5V4M20 9h-5V4M15 20v-5h5M9 20v-5H4');
    } else if (key === 'sound') {
      path('M11 5 6 9H3v6h3l5 4z', { fill: 'currentColor', 'fill-opacity': '0.18' });
      path('M15 9a4 4 0 0 1 0 6M18 6.2a8 8 0 0 1 0 11.6');
    } else if (key === 'mute') {
      path('M11 5 6 9H3v6h3l5 4z', { fill: 'currentColor', 'fill-opacity': '0.15' });
      path('M16 9l5 6M21 9l-5 6');
    } else if (key === 'audio') {
      path('M4 10v4M8 7v10M12 4v16M16 8v8M20 10.5v3', { 'stroke-width': '2.1' });
    } else if (key === 'pip') {
      const r1 = document.createElementNS(NS, 'rect');
      r1.setAttribute('x', '3'); r1.setAttribute('y', '4.5'); r1.setAttribute('width', '18'); r1.setAttribute('height', '15'); r1.setAttribute('rx', '2.5');
      const r2 = document.createElementNS(NS, 'rect');
      r2.setAttribute('x', '11.5'); r2.setAttribute('y', '11'); r2.setAttribute('width', '6.5'); r2.setAttribute('height', '5.5'); r2.setAttribute('rx', '1.2'); r2.setAttribute('fill', 'currentColor');
      svg.append(r1, r2);
    } else if (key === 'expand') {
      path('M14 4h6v6M10 20H4v-6M20 4l-6.5 6.5M4 20l6.5-6.5');
    } else if (key === 'back10') {
      path('M6.5 8.5A7.5 7.5 0 1 1 5 14');
      path('M4 5.5v4h4');
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('x', '12.5'); t.setAttribute('y', '15.2'); t.setAttribute('text-anchor', 'middle');
      t.setAttribute('font-size', '7.6'); t.setAttribute('font-weight', '800'); t.setAttribute('fill', 'currentColor'); t.setAttribute('stroke', 'none');
      t.textContent = '10';
      svg.append(t);
    } else if (key === 'fwd10') {
      path('M17.5 8.5A7.5 7.5 0 1 0 19 14');
      path('M20 5.5v4h-4');
      const t = document.createElementNS(NS, 'text');
      t.setAttribute('x', '11.5'); t.setAttribute('y', '15.2'); t.setAttribute('text-anchor', 'middle');
      t.setAttribute('font-size', '7.6'); t.setAttribute('font-weight', '800'); t.setAttribute('fill', 'currentColor'); t.setAttribute('stroke', 'none');
      t.textContent = '10';
      svg.append(t);
    } else if (key === 'check') {
      path('m5 12.5 4.2 4.2L19 7', { 'stroke-width': '2.4' });
    }
    return svg;
  };

  function draw(el, key, label, badgeText) {
    if (el.dataset.icon === key && el.dataset.label === (label || '') && el.dataset.badge === (badgeText || '')) return;
    el.dataset.icon = key;
    el.dataset.label = label || '';
    el.dataset.badge = badgeText || '';
    const nodes = [svgIcon(key)];
    if (label) nodes.push(document.createTextNode(label));
    if (badgeText) nodes.push(make('span', badgeText, 'player-audio-badge'));
    el.replaceChildren(...nodes);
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
  let minimized = false;
  let audioMenuState = null;

  const focusStageAfter = (el) => {
    try { el?.blur?.(); } catch {}
    if (screen.open) {
      try { stage.focus({ preventScroll: true }); } catch {}
    }
  };

  const scheduleHide = (delayMs = 1500) => {
    clearTimeout(hideTimer);
    if (!video.paused && !settings.open && !minimized) {
      hideTimer = setTimeout(() => {
        if (
          screen.open &&
          !minimized &&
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

  /* ── Центральный импульс ── */
  const centerPulse = make('div', undefined, 'player-center-pulse');
  centerPulse.setAttribute('aria-hidden', 'true');
  const pulseAction = (iconKey) => {
    if (minimized || !screen.open) return;
    centerPulse.replaceChildren(svgIcon(iconKey));
    centerPulse.classList.remove('is-on');
    void centerPulse.offsetWidth;
    centerPulse.classList.add('is-on');
  };

  /* ── Встроенный Mini-Player ── */
  const miniBox = make('div', undefined, 'cinema-mini-player');
  miniBox.hidden = true;
  miniBox.setAttribute('role', 'region');
  miniBox.setAttribute('aria-label', 'Мини-плеер');
  const miniStage = make('div', undefined, 'cinema-mini-stage');
  const miniOverlay = make('div', undefined, 'cinema-mini-overlay');
  const miniTop = make('div', undefined, 'cinema-mini-top');
  const miniTitle = make('span', 'Просмотр', 'cinema-mini-title');
  const miniExpandBtn = button('', 'Развернуть плеер', () => { void restore(); }, 'mini-expand-btn');
  draw(miniExpandBtn, 'expand');
  const miniCloseBtn = button('', 'Закрыть плеер', () => { void exit({ film: false }); }, 'mini-close-btn');
  draw(miniCloseBtn, 'close');
  miniTop.append(miniTitle, miniExpandBtn, miniCloseBtn);

  const miniCenter = make('div', undefined, 'cinema-mini-center');
  const miniPlayBtn = button('', 'Воспроизвести / Пауза', () => { void toggle(); }, 'mini-play-btn');
  draw(miniPlayBtn, 'play');
  const miniMuteBtn = button('', 'Звук', () => { video.muted = !video.muted; sync(); }, 'mini-mute-btn');
  draw(miniMuteBtn, 'sound');
  miniCenter.append(miniPlayBtn, miniMuteBtn);

  const miniProgress = make('div', undefined, 'cinema-mini-progress');
  const miniProgressFill = make('div', undefined, 'cinema-mini-progress-fill');
  miniProgress.append(miniProgressFill);
  miniProgress.addEventListener('click', (e) => {
    e.stopPropagation();
    const { d } = resolveTiming();
    if (!Number.isFinite(d) || d <= 0 || seek.disabled) return;
    const r = miniProgress.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    seek.value = String(Math.round(p * 1000));
    seek.onchange();
  });

  miniOverlay.append(miniTop, miniCenter);
  miniBox.append(miniStage, miniOverlay, miniProgress);
  document.body.append(miniBox);

  // Перетаскивание мини-плеера + клик Play/Pause + двойной клик Развернуть
  let miniDrag = null;
  let miniClickTimer = 0;
  miniBox.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.target.closest('button, .cinema-mini-progress')) return;
    const r = miniBox.getBoundingClientRect();
    miniDrag = { x: e.clientX, y: e.clientY, left: r.left, top: r.top, moved: false, id: e.pointerId };
    miniBox.classList.add('is-dragging');
    try { miniBox.setPointerCapture(e.pointerId); } catch {}
  });
  miniBox.addEventListener('pointermove', (e) => {
    if (!miniDrag || e.pointerId !== miniDrag.id) return;
    const dx = e.clientX - miniDrag.x;
    const dy = e.clientY - miniDrag.y;
    if (!miniDrag.moved && Math.hypot(dx, dy) > 4) miniDrag.moved = true;
    if (!miniDrag.moved) return;
    const maxL = Math.max(12, window.innerWidth - miniBox.offsetWidth - 12);
    const maxT = Math.max(12, window.innerHeight - miniBox.offsetHeight - 12);
    const nextL = Math.min(maxL, Math.max(12, miniDrag.left + dx));
    const nextT = Math.min(maxT, Math.max(12, miniDrag.top + dy));
    miniBox.style.left = nextL + 'px';
    miniBox.style.top = nextT + 'px';
    miniBox.style.right = 'auto';
    miniBox.style.bottom = 'auto';
  });
  const endMiniDrag = (e) => {
    if (!miniDrag || e.pointerId !== miniDrag.id) return;
    const wasMoved = miniDrag.moved;
    miniDrag = null;
    miniBox.classList.remove('is-dragging');
    try { miniBox.releasePointerCapture(e.pointerId); } catch {}
    if (!wasMoved && !e.target.closest('button, .cinema-mini-progress')) {
      clearTimeout(miniClickTimer);
      if (e.detail === 1) miniClickTimer = setTimeout(() => void toggle(), 210);
      else if (e.detail >= 2) void restore();
    }
  };
  miniBox.addEventListener('pointerup', endMiniDrag);
  miniBox.addEventListener('pointercancel', endMiniDrag);
  miniBox.addEventListener('dblclick', (e) => {
    if (e.target.closest('button, .cinema-mini-progress')) return;
    clearTimeout(miniClickTimer);
    void restore();
  });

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
    const pct = !Number.isFinite(d) || d <= 0 ? 0 : Math.min(100, Math.max(0, (t / d) * 100));
    miniProgressFill.style.width = pct.toFixed(2) + '%';
    miniBox.classList.toggle('is-paused', video.paused);
    miniTitle.textContent = title.textContent || 'Просмотр';
    draw(miniPlayBtn, video.paused ? 'play' : 'pause');
    draw(miniMuteBtn, video.muted ? 'mute' : 'sound');

    if (!screen.open) return;
    minus.disabled = plus.disabled = !streamSeekReady;
    seek.disabled = !streamSeekReady;
    if (!dragging) {
      seek.value = String(Math.round(pct * 10));
    }
    time.textContent = fmt(t) + ' / ' + fmt(d);
    draw(play, video.paused ? 'play' : 'pause');
    seek.style.setProperty('--played', Number(seek.value) / 10 + '%');
    play.setAttribute('aria-label', video.paused ? 'Воспроизвести' : 'Пауза');
    draw(mute, video.muted ? 'mute' : 'sound');
    mute.setAttribute('aria-label', video.muted ? 'Включить звук' : 'Выключить звук');
    volume.value = video.muted ? '0' : String(video.volume);
    nextBtn.hidden = typeof streamState?.nextEpisodeHandler !== 'function';
    if (video.paused) screen.classList.remove('controls-hidden');
  }

  async function toggle() {
    if (!loader.hidden && !video.currentSrc) return;
    try {
      if (video.paused) {
        await video.play();
        pulseAction('play');
      } else {
        video.pause();
        pulseAction('pause');
      }
    } catch (e) {
      notification.textContent = e.message;
    }
    showControls();
  }

  const nudgeBtn = (btn, deg) => {
    const svg = btn?.querySelector('svg');
    if (svg) svg.animate([{ transform: 'rotate(0deg) scale(1)' }, { transform: `rotate(${deg}deg) scale(1.18)`, offset: 0.45 }, { transform: 'rotate(0deg) scale(1)' }], { duration: 360, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' });
  };

  function jump(n) {
    const { compat, hasCustomSeek, d, t } = resolveTiming();
    nudgeBtn(n < 0 ? minus : plus, n < 0 ? -36 : 36);
    pulseAction(n < 0 ? 'back10' : 'fwd10');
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

  async function minimize() {
    if (minimized || (!screen.open && !active && !streamStop)) return false;
    if (nativeFull && !(await fullscreen(false))) return false;
    clearTimeout(hideTimer);
    settings.open = false;
    minimized = true;
    if (screen.open) screen.close();
    miniTitle.textContent = title.textContent || 'Просмотр';
    miniStage.append(video);
    if (!loader.hidden) miniStage.append(loader);
    miniBox.hidden = false;
    sync();
    return true;
  }

  async function restore() {
    if (!minimized) return false;
    minimized = false;
    miniBox.hidden = true;
    stage.append(video);
    frame.insertBefore(loader, flash);
    if (!screen.open) {
      screen.showModal();
      stage.focus({ preventScroll: true });
    }
    sync();
    showControls();
    return true;
  }

  const shouldMinimizeInsteadOfExit = () => Boolean(!video.ended && (!video.paused || !loader.hidden || (streamStop && video.currentTime > 0)));

  async function exit({ film = true } = {}) {
    if (closing || fullBusy || (!screen.open && !minimized)) return;
    closing = true;
    const item = active;
    try {
      video.pause();
      if (!streamStop) await window.StreamLibrary.persist(video.ended);
      if (nativeFull && !(await fullscreen(false))) return;
      const aviExit = !!streamState?.compat;
      if (aviExit && streamStop && (await streamStop()) === false) return;
      loading(null);
      minimized = false;
      miniBox.hidden = true;
      if (screen.open) screen.close();
      if (streamStop) {
        const stop = streamStop;
        streamStop = null;
        streamState = null;
        screen.classList.remove('stream-mode', 'stream-waiting');
        nextBtn.hidden = true;
        if (!aviExit) await stop();
      }
      audioMenuState = null;
      audioMenu.replaceChildren();
      audioMenu.hidden = true;
      tracks.hidden = false;
      draw(summary, 'audio', 'Озвучка');
      active = null;
      clearTimeout(hideTimer);
      videoMarker.after(video);
      tracksMarker.after(tracks);
      video.controls = true;
      settings.open = false;
      if (film && item?.item_id) {
        await window.StreamFilm.open(item.item_id);
      } else if (returnFocus?.isConnected) {
        returnFocus.focus();
      }
    } finally {
      closing = false;
    }
  }

  const back = button('', 'Свернуть или вернуться к фильму', () => {
    if (shouldMinimizeInsteadOfExit()) void minimize();
    else void exit();
  }, 'player-back');
  draw(back, 'back');
  top.prepend(back);

  const topMini = button('', 'Свернуть в мини-окно: P', () => { void minimize(); }, 'player-top-mini');
  draw(topMini, 'pip');
  const topClose = button('', 'Закрыть плеер', () => { void exit({ film: false }); }, 'player-close-btn');
  draw(topClose, 'close');
  topActions.append(topMini, topClose);

  const play = button('', 'Воспроизвести', () => { focusStageAfter(play); void toggle(); }, 'player-play');
  const minus = button('', 'Назад на 10 секунд', () => { focusStageAfter(minus); jump(-10); }, 'player-jump-back');
  const plus = button('', 'Вперёд на 10 секунд', () => { focusStageAfter(plus); jump(10); }, 'player-jump-fwd');
  const nextBtn = button('След. серия →', 'Следующая серия', () => {
    focusStageAfter(nextBtn);
    streamState?.nextEpisodeHandler?.();
  }, 'player-next');
  nextBtn.hidden = true;
  const mute = button('', 'Выключить звук', () => {
    video.muted = !video.muted;
    focusStageAfter(mute);
    sync();
    showControls();
  }, 'player-mute');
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

  /* ── Меню выбора озвучек, аудиодорожек и субтитров ── */
  const settings = make('details', undefined, 'player-settings');
  const summary = make('summary', '');
  summary.setAttribute('aria-label', 'Озвучка и субтитры');
  const audioMenu = make('div', undefined, 'player-audio-menu');
  audioMenu.hidden = true;
  settings.append(summary, audioMenu);
  settings.ontoggle = () => showControls();

  function setAudioMenu(opts = {}) {
    audioMenuState = opts;
    const audios = Array.isArray(opts.tracks?.audios) ? opts.tracks.audios : [];
    const releases = Array.isArray(opts.releases) ? opts.releases : [];
    const activeAudio = opts.activeAudioIndex;
    const activeMagnet = opts.activeMagnet || '';
    const totalCount = audios.length + releases.length;

    draw(summary, 'audio', 'Озвучка', totalCount > 1 ? String(totalCount) : '');

    if (!audios.length && !releases.length && !opts.loadingReleases) {
      audioMenu.hidden = true;
      audioMenu.replaceChildren();
      tracks.hidden = false;
      settings.hidden = false;
      return;
    }

    audioMenu.hidden = false;
    tracks.hidden = !(tracks.querySelector('select')?.options?.length > 1 || tracks.querySelectorAll('option').length > 1);
    audioMenu.replaceChildren();

    const makeOpt = (label, meta, isActive, onClick) => {
      const b = make('button', undefined, 'player-audio-opt' + (isActive ? ' is-active' : ''));
      b.type = 'button';
      const box = make('span', undefined, 'player-audio-opt-text');
      box.append(make('strong', label));
      if (meta) box.append(make('small', meta));
      b.append(box);
      if (isActive) b.append(svgIcon('check', 'player-audio-check'));
      b.onclick = () => {
        settings.open = false;
        focusStageAfter(b);
        onClick?.();
      };
      return b;
    };

    if (audios.length) {
      const sec = make('div', undefined, 'player-audio-section');
      sec.append(make('div', 'Аудиодорожки файла', 'player-audio-section-title'));
      for (const a of audios) {
        const isOn = a.index === activeAudio;
        const lbl = a.label || ('Дорожка ' + ((a.order ?? 0) + 1));
        const meta = [a.lang || a.language || '', a.channels ? a.channels + 'ch' : ''].filter(Boolean).join(' · ');
        sec.append(makeOpt(lbl, meta, isOn, () => opts.onSelectTrack?.(a.index)));
      }
      audioMenu.append(sec);
    }

    if (releases.length || opts.loadingReleases) {
      const sec = make('div', undefined, 'player-audio-section');
      sec.append(make('div', 'Другие озвучки (раздачи)', 'player-audio-section-title'));
      if (!releases.length && opts.loadingReleases) {
        sec.append(make('p', 'Ищу другие русские озвучки…', 'player-audio-empty'));
      }
      for (const rel of releases.slice(0, 12)) {
        const isOn = activeMagnet && rel.magnet === activeMagnet;
        const lbl = rel.studioLabel || rel.audioTag || rel.audioLabel || 'Русская озвучка';
        const sizeMb = rel.sizeBytes ? (rel.sizeBytes >= 1024 ** 3 ? (rel.sizeBytes / 1024 ** 3).toFixed(1) + ' ГБ' : Math.round(rel.sizeBytes / 1024 ** 2) + ' МБ') : '';
        const meta = [rel.qualityTag || rel.videoQuality || '', sizeMb, Number.isFinite(rel.seeders) ? 'сиды ' + rel.seeders : ''].filter(Boolean).join(' · ');
        sec.append(makeOpt(lbl, meta, isOn, () => {
          if (!isOn) opts.onSelectRelease?.(rel);
        }));
      }
      audioMenu.append(sec);
    }
    settings.hidden = false;
  }

  const full = button('', 'Полноэкранный режим', () => fullscreen(), 'player-full');
  const mini = button('', 'Свернуть в мини-окно: P (Shift+P — системное окно)', (e) => {
    focusStageAfter(mini);
    if (e.shiftKey) void sysPip();
    else void minimize();
  }, 'player-pip');

  draw(play, 'play');
  draw(minus, 'back10');
  draw(plus, 'fwd10');
  draw(mute, 'sound');
  draw(full, 'full');
  draw(mini, 'pip');
  draw(summary, 'audio', 'Озвучка');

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

  const sysPip = async () => {
    try { if (document.pictureInPictureElement) await document.exitPictureInPicture(); else await video.requestPictureInPicture(); }
    catch { showFlash('Системное мини-окно недоступно'); }
  };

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
    if (!state) {
      loaderArt.replaceChildren();
      if (loader.parentElement === miniStage) frame.insertBefore(loader, flash);
      return;
    }
    if (state.text !== undefined) loaderText.textContent = state.text;
    loader.classList.toggle('is-error', !!state.error);
    if (state.posterId) void window.streamCatalog.readPoster(state.posterId).then((src) => { if (!src || loader.hidden) return; const im = make('img'); im.alt = ''; im.src = src; loaderArt.replaceChildren(im); }).catch(() => {});
  }
  video.addEventListener('playing', () => loading(null));

  frame.append(stage, loader, centerPulse, flash, top, bottom);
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
  seek.onblur = () => { dragging = false; sync(); };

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
  screen.addEventListener('pointerdown', (e) => {
    if (settings.open && !e.target.closest('.player-settings')) settings.open = false;
    showControls();
  });
  screen.addEventListener('focusin', () => showControls());
  screen.addEventListener('cancel', (e) => {
    e.preventDefault();
    if (settings.open) { settings.open = false; return; }
    if (nativeFull) void fullscreen(false);
    else if (shouldMinimizeInsteadOfExit()) void minimize();
    else void exit();
  });

  stage.addEventListener('click', (e) => {
    if (e.target === video || e.target === stage) {
      clearTimeout(clickTimer);
      if (e.detail === 1) clickTimer = setTimeout(() => void toggle(), 220);
    }
  });
  const dbl = (e) => {
    if (e.target.closest('button, input, select, summary, a, details')) return;
    clearTimeout(clickTimer);
    void fullscreen();
  };
  for (const zone of [stage, loader, top]) zone.addEventListener('dblclick', dbl);
  screen.addEventListener('pointerup', (e) => { if (e.button === 3) { e.preventDefault(); if (shouldMinimizeInsteadOfExit()) void minimize(); else void exit(); } });

  screen.addEventListener('keydown', (e) => {
    if (e.target.closest('select,textarea,[contenteditable="true"]')) return;
    if (settings.open && e.code !== 'Escape') return;
    if (e.code === 'Enter' && e.target.closest('button,summary')) return;
    const keyMap = {
      Space: toggle,
      KeyK: toggle,
      ArrowLeft: () => jump(-10),
      ArrowRight: () => jump(10),
      ArrowUp: () => setVolume(video.volume + 0.05),
      ArrowDown: () => setVolume(video.volume - 0.05),
      KeyF: fullscreen,
      KeyP: () => (e.shiftKey ? sysPip() : minimize()),
      BracketLeft: () => setSpeed(-1),
      BracketRight: () => setSpeed(1),
      KeyM: () => { video.muted = !video.muted; sync(); showControls(); },
      KeyJ: () => jump(-10),
      KeyL: () => jump(10),
      KeyN: () => streamState?.nextEpisodeHandler?.(),
      Enter: fullscreen,
      Backspace: () => (shouldMinimizeInsteadOfExit() ? minimize() : exit()),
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

  const goTo = (part) => {
    const { d } = resolveTiming();
    if (!Number.isFinite(d) || d <= 0 || seek.disabled) return;
    seek.value = String(Math.round(part * 1000));
    seek.onchange();
    showFlash(part ? Math.round(part * 100) + '%' : 'В начало');
  };

  function open(r) {
    if (!r) return;
    if (minimized) {
      minimized = false;
      miniBox.hidden = true;
    }
    active = r;
    const item = window.streamCatalog.load()?.items.find((x) => x.id === r.item_id);
    title.textContent = item?.localizedTitle || item?.title || 'Просмотр';
    miniTitle.textContent = title.textContent;
    subtitle.textContent = [item?.year, item?.kind].filter(Boolean).join(' · ');
    notification.textContent = '';
    if (!screen.open) {
      returnFocus = document.activeElement;
      stage.append(video);
      settings.append(tracks);
      video.controls = false;
      screen.showModal();
      stage.focus({ preventScroll: true });
      window.streamWindow.state().then((res) => updateFull(res.fullscreen)).catch(() => {});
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
    if (minimized) {
      minimized = false;
      miniBox.hidden = true;
    }
    screen.classList.add('stream-mode');
    streamStop = stop;
    streamState = null;
    open({ item_id: null });
    settings.hidden = false;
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
    minimize,
    restore,
    isMinimized: () => minimized,
    setAudioMenu,
    screen,
    miniPlayer: miniBox,
    sync,
    controls: { play, seek, volume, full, settings, next: nextBtn, mini, close: topClose },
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
