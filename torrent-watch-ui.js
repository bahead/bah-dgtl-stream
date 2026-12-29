(() => {
  'use strict';
  const make = (t, v, c) => {
    const e = document.createElement(t);
    if (v !== undefined) e.textContent = v;
    if (c) e.className = c;
    return e;
  };
  const btn = (v, fn, c) => {
    const b = make('button', v, c);
    b.type = 'button';
    b.onclick = fn;
    return b;
  };
  const fmtSpeed = (bps) => {
    if (!bps || bps < 1024) return Math.round(bps || 0) + ' Б/с';
    if (bps < 1024 * 1024) return (bps / 1024).toFixed(0) + ' КБ/с';
    return (bps / (1024 * 1024)).toFixed(1) + ' МБ/с';
  };

  let session = null;

  function removeOverlay() {
    document.querySelector('.cinema-buffer-overlay')?.remove();
    document.querySelector('.stream-buffer-dock')?.remove();
  }

  function clearStreamTrackMenu() {
    window.CinemaPlayer?.setAudioMenu?.({ tracks: null, releases: [] });
  }

  function mountStreamTrackMenu(s) {
    if (!window.CinemaPlayer?.setAudioMenu) return;
    window.CinemaPlayer.setAudioMenu({
      tracks: s.tracks || null,
      activeAudioIndex: s.selectedAudioIndex,
      onSelectTrack: (idx) => { void switchAudio(Number(idx)); },
      releases: s.altReleases || [],
      activeMagnet: s.magnet || '',
      loadingReleases: !!s.loadingReleases,
      onSelectRelease: (rel) => {
        if (!rel?.magnet || session !== s) return;
        saveLocalResume(s);
        window.CinemaPlayer?.loading?.({ text: 'Переключаю озвучку…' });
        void play({
          itemId: s.itemId,
          magnet: rel.magnet,
          altReleases: s.altReleases,
          fileIndex: s.fileIndex,
          seasonNumber: s.seasonNumber,
          episodeNumber: s.episodeNumber,
          episodeLabel: s.episodeLabel,
          releaseMeta: {
            qualityTag: rel.qualityTag || rel.videoQuality || '',
            audioTag: rel.audioTag || '',
            studioLabel: rel.studioLabel || '',
            sizeBytes: rel.sizeBytes || null,
            sourceName: rel.sourceName || ''
          }
        });
      }
    });
  }

  async function loadAltReleasesInBg(s, item) {
    if (!item || !window.streamSources?.search) return;
    s.loadingReleases = true;
    mountStreamTrackMenu(s);
    try {
      const res = await window.streamSources.search({
        itemId: s.itemId,
        title: item.localizedTitle || item.title,
        originalTitle: item.originalTitle || '',
        imdbId: item.imdbId || '',
        year: item.year || null,
        kind: item.kind || 'Фильм'
      });
      if (session !== s) return;
      const all = [...(res?.releases || []), ...(res?.badQualityReleases || [])]
        .filter((r) => r && r.magnet && r.hasRussianAudio !== false);
      const seen = new Set();
      const dedup = [];
      for (const r of all) {
        const key = (r.studioLabel || r.audioTag || r.audioLabel || 'ru') + '|' + (r.qualityTag || r.videoQuality || '');
        if (seen.has(key) && r.magnet !== s.magnet) continue;
        seen.add(key);
        dedup.push(r);
        if (dedup.length >= 10) break;
      }
      s.altReleases = dedup;
      if (window.__streamReleasesCache && s.itemId) window.__streamReleasesCache.set(s.itemId, dedup);
    } catch {}
    finally {
      if (session === s) {
        s.loadingReleases = false;
        mountStreamTrackMenu(s);
      }
    }
  }

  function createOverlay(titleText, subtitleText, _onBack, onCancel) {
    removeOverlay();
    const dock = make('div', undefined, 'stream-buffer-dock');
    dock.setAttribute('role', 'status');
    dock.setAttribute('aria-live', 'polite');

    const info = make('div', undefined, 'stream-buffer-dock-info');
    const head = make('div', undefined, 'stream-buffer-dock-head');
    const title = make('strong', titleText);
    const pctLabel = make('span', '0%');
    head.append(title, pctLabel);

    const bar = make('progress', undefined, 'stream-buffer-dock-bar');
    bar.max = 100;
    bar.value = 0;

    const stats = make('div', subtitleText || 'Поиск пиров…', 'stream-buffer-dock-sub');
    info.append(head, bar, stats);

    const cancelBtn = btn('Отмена', onCancel, 'stream-buffer-dock-cancel');
    dock.append(info, cancelBtn);
    document.body.append(dock);
    return {
      box: dock,
      setProgress(pct, txt) {
        const clean = Math.max(0, Math.min(100, Number(pct) || 0));
        bar.value = clean;
        pctLabel.textContent = clean.toFixed(0) + '%';
        stats.textContent = txt;
      }
    };
  }

  function readLocalResume(itemId, fileIndex, seasonNumber, episodeNumber) {
    try {
      if (Number.isInteger(seasonNumber) && seasonNumber > 0 && Number.isInteger(episodeNumber) && episodeNumber > 0) {
        const rawSE = localStorage.getItem(`bah_stream_pos_${itemId}_s${seasonNumber}e${episodeNumber}`);
        if (rawSE) return JSON.parse(rawSE);
      }
      if (Number.isInteger(fileIndex) && fileIndex > 0) {
        const rawEp = localStorage.getItem('bah_stream_pos_' + itemId + '_f' + fileIndex);
        if (rawEp) return JSON.parse(rawEp);
      }
      const raw = localStorage.getItem('bah_stream_pos_' + itemId);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function saveLocalResume(s) {
    const v = document.getElementById('video');
    if (!s?.itemId || !v || !Number.isFinite(v.currentTime)) return;
    const pos = Math.max(0, Math.floor((s.remuxRequired ? s.remuxOffset : 0) + v.currentTime));
    if (pos <= 0) return;
    const dur = Math.max(0, Math.floor(s.duration || (Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0)));
    const payload = {
      pos,
      duration: dur || null,
      fileIndex: s.fileIndex || null,
      episodeLabel: s.episodeLabel || '',
      title: s.displayTitle || '',
      magnet: s.magnet || null,
      releaseMeta: s.releaseMeta || null,
      at: Date.now()
    };
    try {
      localStorage.setItem('bah_stream_pos_' + s.itemId, JSON.stringify(payload));
      if (Number.isInteger(s.seasonNumber) && s.seasonNumber > 0 && Number.isInteger(s.episodeNumber) && s.episodeNumber > 0) {
        localStorage.setItem(`bah_stream_pos_${s.itemId}_s${s.seasonNumber}e${s.episodeNumber}`, JSON.stringify(payload));
      }
      if (Number.isInteger(s.fileIndex) && s.fileIndex > 0) {
        localStorage.setItem('bah_stream_pos_' + s.itemId + '_f' + s.fileIndex, JSON.stringify(payload));
      }
    } catch {}
  }

  async function saveStreamProgress(s) {
    saveLocalResume(s);
    const v = document.getElementById('video');
    if (!s?.attachedMediaId || !v || !Number.isFinite(v.duration) || v.duration <= 0) return;
    try {
      const rows = await window.streamMedia.list();
      const row = rows.find((r) => r.id === s.attachedMediaId);
      if (!row) return;
      await window.streamMedia.progress(s.attachedMediaId, v.currentTime, v.duration, v.ended, row.progress_rev);
    } catch {}
  }

  async function seekStream(targetSec) {
    const s = session;
    const v = document.getElementById('video');
    if (!s || !s.token || !v) return false;
    const cleanSec = Math.max(0, Math.floor(Number(targetSec) || 0));
    if (s.remuxRequired) {
      s.remuxOffset = cleanSec;
      const aParam = Number.isInteger(s.selectedAudioIndex) ? `&audio=${s.selectedAudioIndex}` : '';
      v.pause();
      v.src = `bah-media://remux/${s.token}?t=${cleanSec}${aParam}`;
      v.load();
      pushStreamStatus(s, s.lastStatus);
      await v.play().catch((err) => {
        s.error = err.message;
        window.CinemaPlayer?.streamError(err.message);
      });
      return true;
    }
    if (Number.isFinite(v.duration) && v.duration > 0) {
      v.currentTime = Math.min(v.duration, cleanSec);
    }
    return true;
  }

  function pushStreamStatus(s, st) {
    if (!st || !window.CinemaPlayer?.streamStatus) return;
    const v = document.getElementById('video');
    const dur = s.duration || st.duration || (v && Number.isFinite(v.duration) && v.duration > 0 ? v.duration : null);
    window.CinemaPlayer.streamStatus({
      transport: st.routeMode === 'loopback-test' ? 'p2p-loopback' : 'p2p',
      complete: st.ready,
      seekable: true,
      duration: dur,
      offset: s.remuxRequired ? s.remuxOffset : 0,
      seekHandler: s.remuxRequired ? (t) => seekStream(t) : null,
      nextEpisodeHandler: s.nextEpisodeHandler || null,
      downloaded: st.completedBytes,
      received: st.completedBytes,
      total: Math.max(1, st.totalBytes)
    });
  }

  async function switchAudio(audioIndex) {
    const s = session;
    const v = document.getElementById('video');
    if (!s || !s.token || !v || !Number.isInteger(audioIndex)) return false;
    const curSec = Math.max(0, Math.floor((s.remuxRequired ? s.remuxOffset : 0) + (Number.isFinite(v.currentTime) ? v.currentTime : 0)));
    s.selectedAudioIndex = audioIndex;
    s.remuxRequired = true;
    s.remuxOffset = curSec;
    if (window.CinemaPlayer?.controls?.settings) {
      window.CinemaPlayer.controls.settings.open = false;
    }
    v.pause();
    v.src = `bah-media://remux/${s.token}?audio=${audioIndex}&t=${curSec}`;
    v.load();
    pushStreamStatus(s, s.lastStatus);
    await v.play().catch((err) => {
      s.error = err.message;
      window.CinemaPlayer?.streamError(err.message);
    });
    return true;
  }

  async function cleanupSession(cancelDownload = false) {
    const s = session;
    if (!s) return;
    session = null;
    clearInterval(s.pollTimer);
    if (s.videoTimer) clearInterval(s.videoTimer);
    removeOverlay();
    clearStreamTrackMenu();

    const v = document.getElementById('video');
    if (v && s.handlers) {
      for (const [ev, fn] of s.handlers) v.removeEventListener(ev, fn);
    }
    if (s.startedNative) {
      await saveStreamProgress(s);
      if (v) {
        v.pause();
        v.removeAttribute('src');
        v.load();
      }
    }
    if (s.token) {
      try {
        await window.streamDownloader.watchStop({ token: s.token, cancelDownload });
      } catch {}
    }
  }

  function formatTelemetry(st) {
    const pct = Number(st.percent || 0).toFixed(0);
    const speedTxt = fmtSpeed(st.downloadSpeed);
    const active = Number(st.connections || 0);
    const total = Number(st.totalPeers || 0);
    if (!active && !total && !st.completedBytes) {
      return 'Поиск пиров…';
    }
    const peerPart = total > 0 ? `Пиры: ${active}/${total}` : `Пиры: ${active}`;
    const modePart = st.remuxRequired ? 'Аудиодорожка · буфер' : 'Буфер';
    return `${peerPart} · ${modePart} ${pct}% · ${speedTxt}`;
  }

  function pickPreferredRuTrack(tracks) {
    const audios = Array.isArray(tracks?.audios) ? tracks.audios : [];
    if (audios.length < 2) return null;
    const isRu = (a) => /\b(ru|rus|russian)\b|рус|дубл|lostfilm|hdrezka|rhs|red head|jaskier|кубик|пифагор/i.test(`${a.lang || ''} ${a.language || ''} ${a.label || ''}`);
    const isBad = (a) => /\b(uk|ukr|ua|eng|en)\b|украин|цікава|бабай|original|оригинал/i.test(`${a.lang || ''} ${a.language || ''} ${a.label || ''}`);
    const defTrack = audios.find((a) => a.index === tracks.defaultAudioIndex) || audios[0];
    if (defTrack && !isRu(defTrack) && isBad(defTrack)) {
      return audios.find((a) => isRu(a)) || null;
    }
    return null;
  }

  async function play({ itemId, magnet = null, torrentPath = null, fileIndex = null, seasonNumber = null, episodeNumber = null, episodeLabel = '', altReleases = null, releaseMeta = null } = {}) {
    if (!window.streamDownloader?.watchStart || !window.CinemaPlayer) {
      throw Error('Потоковый плеер недоступен');
    }
    await cleanupSession(false);

    const snap = window.streamCatalog?.load?.();
    const item = snap?.items?.find((x) => x.id === itemId);
    const displayTitle = item ? item.localizedTitle || item.title : 'Просмотр';
    const subTitle = episodeLabel || (item?.kind === 'Сериал' ? 'Серия' : 'Подготовка видео');
    const cachedRel = Array.isArray(altReleases) && altReleases.length
      ? altReleases
      : (window.__streamReleasesCache?.get?.(itemId) || []);

    window.StreamFilm?.close?.();

    const s = {
      id: Date.now() + Math.random(),
      itemId,
      displayTitle,
      magnet: magnet || null,
      releaseMeta: releaseMeta || null,
      altReleases: cachedRel,
      autoSwitchedRu: false,
      loadingReleases: false,
      fileIndex: Number.isInteger(fileIndex) ? fileIndex : null,
      seasonNumber: Number.isInteger(seasonNumber) ? seasonNumber : null,
      episodeNumber: Number.isInteger(episodeNumber) ? episodeNumber : null,
      episodeLabel: episodeLabel || '',
      restoredResume: false,
      token: null,
      pollTimer: null,
      videoTimer: null,
      startedNative: false,
      attachedMediaId: null,
      bufferedPercent: 0,
      remuxRequired: false,
      remuxOffset: 0,
      duration: null,
      lastStatus: null,
      nextEpisodeHandler: null,
      tracks: null,
      selectedAudioIndex: null,
      error: null,
      handlers: [],
      overlay: null
    };
    const linked = (snap?.queueLinks || []).find((l) => l?.itemId === itemId);
    const tsRow = linked?.magnet ? (snap?.torrentSources || []).find((t) => t?.magnet === linked.magnet) : null;
    if (Array.isArray(tsRow?.preview) && tsRow.preview.length > 1) {
      const videoFiles = tsRow.preview
        .map((f, idx) => ({ idx: idx + 1, path: String(f?.path || '') }))
        .filter((f) => /\.(mp4|m4v|mkv|webm|mov|avi)$/i.test(f.path));
      const curPos = Number.isInteger(fileIndex) ? videoFiles.findIndex((f) => f.idx === fileIndex) : 0;
      const nextEp = curPos >= 0 && curPos + 1 < videoFiles.length ? videoFiles[curPos + 1] : null;
      if (nextEp) {
        s.nextEpisodeHandler = () => {
          void play({ itemId, magnet: magnet || linked?.magnet, fileIndex: nextEp.idx, episodeLabel: nextEp.path.split(/[\\/]/).pop() });
        };
      }
    }
    session = s;

    const stopFromPlayer = async () => {
      if (session !== s) return;
      await cleanupSession(false);
    };

    const doCancel = async () => {
      if (session !== s) return;
      await cleanupSession(true);
      if (window.CinemaPlayer.screen.open) {
        await window.CinemaPlayer.exit({ film: !!itemId });
      }
    };
    const doBack = async () => {
      if (session !== s) return;
      if (window.CinemaPlayer.screen.open) {
        await window.CinemaPlayer.exit({ film: !!itemId });
      } else {
        await cleanupSession(false);
      }
    };

    // Плеер на экране сразу; что происходит с загрузкой, видно в нём самом
    window.CinemaPlayer.openStream(stopFromPlayer);
    window.CinemaPlayer.open({ item_id: itemId });
    mountStreamTrackMenu(s);
    if (!s.altReleases.length && item) void loadAltReleasesInBg(s, item);
    const resumeAt = readLocalResume(itemId, s.fileIndex, s.seasonNumber, s.episodeNumber)?.pos || 0;
    const clock = (n) => [Math.floor(n / 3600), Math.floor(n / 60) % 60, Math.floor(n % 60)].filter((v, i) => i || v).map((v, i) => (i ? String(v).padStart(2, '0') : v)).join(':');
    window.CinemaPlayer.loading({ posterId: item?.poster?.id || null, text: resumeAt > 30 ? 'Продолжаю с ' + clock(resumeAt) : 'Открываю…' });
    s.overlay = {
      setProgress(_pct, txt) {
        if (session === s) window.CinemaPlayer.loading({ text: (resumeAt > 30 ? 'Продолжаю с ' + clock(resumeAt) + ' · ' : '') + txt, error: /^Не удалось|^Ошибка/.test(txt) });
      }
    };

    try {
      const initial = await window.streamDownloader.watchStart({
        itemId,
        magnet,
        torrentPath,
        fileIndex,
        seasonNumber: s.seasonNumber,
        episodeNumber: s.episodeNumber,
        title: displayTitle
      });
      if (session !== s) return;
      s.token = initial.token;

      const handleTick = async (st) => {
        if (session !== s || !st) return;
        s.lastStatus = st;
        s.bufferedPercent = st.percent || 0;
        if (st.duration) s.duration = st.duration;
        if (st.error) s.error = st.error;
        if (st.mediaId) s.attachedMediaId = st.mediaId;
        if (st.tracks && !s.tracks) {
          s.tracks = st.tracks;
          s.selectedAudioIndex = st.tracks.defaultAudioIndex ?? null;
          const ruPref = pickPreferredRuTrack(st.tracks);
          if (ruPref && !s.autoSwitchedRu) {
            s.autoSwitchedRu = true;
            s.selectedAudioIndex = ruPref.index;
          }
        }

        if (!s.startedNative) {
          s.overlay?.setProgress(st.percent, formatTelemetry(st));

          if (st.watchReady && st.playableUrl) {
            if (st.ready && st.mediaId) {
              const targetMediaId = st.mediaId;
              clearInterval(s.pollTimer);
              removeOverlay();
              const stopToken = s.token;
              session = null;
              await window.streamDownloader.watchStop({ token: stopToken, cancelDownload: false }).catch(() => {});
              if (window.CinemaPlayer.screen.open) {
                await window.CinemaPlayer.exit({ film: false });
              }
              await window.StreamLibrary.playCinema(targetMediaId, true);
              return;
            }

            s.startedNative = true;
            s.remuxRequired = Boolean(st.remuxRequired);
            removeOverlay();
            const v = document.getElementById('video');
            const saved = !s.restoredResume ? readLocalResume(itemId, s.fileIndex, s.seasonNumber, s.episodeNumber) : null;
            const resumeSec =
              saved &&
              Number.isFinite(saved.pos) &&
              saved.pos >= 2 &&
              (!saved.duration || saved.pos < saved.duration - 15) &&
              (!s.fileIndex || !saved.fileIndex || saved.fileIndex === s.fileIndex)
                ? Math.floor(saved.pos)
                : 0;
            s.restoredResume = true;
            if (resumeSec > 0 && s.remuxRequired) {
              s.remuxOffset = resumeSec;
              const u = new URL(st.playableUrl);
              u.searchParams.set('t', String(resumeSec));
              v.src = u.href;
            } else {
              v.src = st.playableUrl;
              if (resumeSec > 0) {
                v.addEventListener(
                  'loadedmetadata',
                  () => {
                    if (session === s && Number.isFinite(v.duration) && resumeSec < v.duration - 8) {
                      v.currentTime = resumeSec;
                    }
                  },
                  { once: true }
                );
              }
            }
            v.load();

            const onTime = () => {
              if (session === s) void saveStreamProgress(s);
            };
            const onPause = () => {
              if (session === s) void saveStreamProgress(s);
            };
            const onEnded = () => {
              if (session === s) void saveStreamProgress(s);
            };
            s.handlers = [
              ['pause', onPause],
              ['ended', onEnded],
              ['seeked', onPause]
            ];
            for (const [ev, fn] of s.handlers) v.addEventListener(ev, fn);
            s.videoTimer = setInterval(onTime, 3000);

            pushStreamStatus(s, st);
            mountStreamTrackMenu(s);
            await v.play().catch((err) => {
              s.error = err.message;
              window.CinemaPlayer.streamError(err.message);
            });
          }
        } else {
          pushStreamStatus(s, st);
          if (st.tracks && !s.tracks) {
            s.tracks = st.tracks;
            s.selectedAudioIndex = st.tracks.defaultAudioIndex ?? null;
            const ruPref = pickPreferredRuTrack(st.tracks);
            if (ruPref && !s.autoSwitchedRu) {
              s.autoSwitchedRu = true;
              void switchAudio(ruPref.index);
            }
            mountStreamTrackMenu(s);
          }
          if (st.ready && st.mediaId && !s.attachedMediaId) {
            s.attachedMediaId = st.mediaId;
            await saveStreamProgress(s);
          }
        }
      };

      await handleTick(initial);
      if (session === s) {
        s.pollTimer = setInterval(async () => {
          if (session !== s || !s.token) return;
          try {
            const st = await window.streamDownloader.watchStatus(s.token);
            await handleTick(st);
          } catch (err) {
            if (session === s) {
              s.error = err.message;
              s.overlay?.setProgress(s.bufferedPercent, 'Ошибка потока: ' + err.message);
            }
          }
        }, 500);
      }
    } catch (err) {
      if (session === s) {
        s.error = err.message;
        s.overlay?.setProgress(0, 'Не удалось начать просмотр: ' + err.message);
      }
    }
  }

  function status() {
    const v = document.getElementById('video');
    if (!session) return { active: false };
    return {
      active: true,
      token: session.token,
      itemId: session.itemId,
      startedNative: session.startedNative,
      remuxRequired: session.remuxRequired,
      selectedAudioIndex: session.selectedAudioIndex,
      tracksCount: session.tracks?.audios?.length || 0,
      playing: Boolean(session.startedNative && v && !v.paused && v.readyState >= 2),
      bufferedPercent: session.bufferedPercent,
      mediaId: session.attachedMediaId,
      error: session.error
    };
  }

  window.StreamWatch = { play, seek: seekStream, switchAudio, getResume: (itemId, sn, en) => readLocalResume(itemId, null, sn, en), status, cancel: () => cleanupSession(true) };
})();
