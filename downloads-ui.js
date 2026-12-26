(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const section = $('downloads');
  const form = $('queueform');
  const q = $('queue');
  const input = $('magnet');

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
  const withIcon = (ico, v, fn, c) => { const b = button(v, fn, c); if (window.StreamKit?.ico) b.prepend(window.StreamKit.ico(ico)); return b; };
  const parse = (s) => {
    try {
      return window.StreamMagnet.parse(s);
    } catch {
      return null;
    }
  };

  const extractHash = (raw, source) => {
    if (source?.hash && /^[a-f0-9]{40}$/i.test(source.hash)) return source.hash.toLowerCase();
    const m = String(raw || '').match(/xt=urn:btih:([a-f0-9]{40})/i);
    return m ? m[1].toLowerCase() : null;
  };

  const fmtSpeed = (bps) => {
    if (!bps || bps < 1024) return Math.round(bps || 0) + ' Б/с';
    if (bps < 1024 * 1024) return (bps / 1024).toFixed(0) + ' КБ/с';
    return (bps / (1024 * 1024)).toFixed(1) + ' МБ/с';
  };

  function size(n) {
    if (!Number.isFinite(n) || n <= 0) return '0 Б';
    const [v, u] =
      n >= 1e9 ? [n / 1e9, 'ГБ'] : n >= 1e6 ? [n / 1e6, 'МБ'] : n >= 1e3 ? [n / 1e3, 'КБ'] : [n, 'Б'];
    return v.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + ' ' + u;
  }

  const panel = section.querySelector('.panel');
  panel.className = 'downloads-panel';
  panel.querySelector('h2')?.remove();
  panel.querySelector('p')?.remove();

  const overview = make('div', undefined, 'download-overview');
  const copy = make('div');
  const count = make('strong', '0', 'download-count');
  const dirBar = make('div', undefined, 'download-dir-bar');
  const dirText = make('span', 'Папка: E:\\Downloads\\BAH-STREAM', 'download-dir-path');
  const dirBtn = withIcon('folder', 'Папка', async () => {
    if (!window.streamDownloader) return;
    try {
      const cfg = await window.streamDownloader.chooseDir();
      if (cfg?.downloadDir) dirText.textContent = 'Папка: ' + cfg.downloadDir;
    } catch (e) {
      note.textContent = e.message;
    }
  });
  dirBar.append(dirText, dirBtn);

  copy.append(
    make('span', 'ОЧЕРЕДЬ ЗАГРУЗОК', 'download-kicker'),
    make('h2', 'Твои загрузки'),
    make('p', 'Фильмы, сериалы и magnet-ссылки · загрузка через встроенный aria2'),
    dirBar
  );

  const countWrap = make('div', undefined, 'download-count-wrap');
  countWrap.append(count, make('small', 'в очереди'));
  overview.append(copy, countWrap);
  panel.prepend(overview);

  const note = make('p', undefined, 'download-message');
  note.setAttribute('role', 'status');

  const add = make('details', undefined, 'download-add');
  add.append(make('summary', '+ Добавить magnet-ссылку'));
  form.before(add);
  add.append(form, note);

  input.placeholder = 'Вставь magnet-ссылку';
  input.maxLength = 16384;
  input.setAttribute('aria-label', 'Magnet-ссылка');

  const itemSelect = make('select');
  itemSelect.setAttribute('aria-label', 'Связать с фильмом (необязательно)');
  form.insertBefore(itemSelect, form.querySelector('button'));
  form.querySelector('button').textContent = 'Добавить';

  const importButton = button(
    'Импорт .torrent',
    async () => {
      importButton.disabled = true;
      try {
        const r = await window.streamTorrents.choose(itemSelect.value || null);
        if (r) {
          window.dispatchEvent(new Event('stream-catalog-refresh'));
          render();
          note.textContent = r.existing
            ? 'Метаданные обновлены для существующего задания.'
            : 'Файл .torrent добавлен в очередь и готов к скачиванию.';
          add.open = true;
        }
      } catch (e) {
        note.textContent = e.message;
        add.open = true;
      } finally {
        importButton.disabled = false;
      }
    },
    'primary torrent-import'
  );
  importButton.id = 'torrent-import';
  overview.append(importButton);

  const listHead = make('div', undefined, 'download-list-head');
  const routeBadge = make('span', 'aria2 · готов к загрузке');
  listHead.append(make('h3', 'Очередь'), routeBadge);
  q.before(listHead);

  function snapshot() {
    return window.streamCatalog.load();
  }

  function commit(s) {
    window.streamCatalog.save(s, s.revision);
    window.dispatchEvent(new Event('stream-catalog-refresh'));
    render();
  }

  function option(sel, value, label) {
    const o = make('option', label);
    o.value = value;
    sel.append(o);
  }

  function choices(sel, items, value) {
    sel.replaceChildren();
    option(sel, '', 'Без привязки к фильму');
    for (const x of items) option(sel, x.id, x.localizedTitle || x.title);
    sel.value = value || '';
  }

  let latestDlState = { running: false, downloadDir: 'E:\\Downloads\\BAH-STREAM', totalDownloadSpeed: 0, activeCount: 0, jobs: [] };
  const cardHooks = new Map();
  let pollTimer = null;

  async function watchReadyFile(key, filePath, itemId) {
    const res = await window.streamDownloader.watchFile({ key, filePath, itemId });
    window.dispatchEvent(new Event('stream-catalog-refresh'));
    await window.StreamLibrary.openCard(res.itemId);
    await window.StreamLibrary.playCinema(res.mediaId, true);
  }

  function applyLiveToCard(hook, dlState) {
    const {
      key,
      source,
      item,
      bar,
      bytes,
      stateEl,
      status,
      startBtn,
      pauseBtn,
      resumeBtn,
      stopBtn,
      watchBtn,
      folderBtn,
      epList
    } = hook;
    const job = (dlState.jobs || []).find((j) => j.key === key || (hook.hash && j.hash === hook.hash));

    if (!job) {
      startBtn.hidden = false;
      startBtn.disabled = false;
      pauseBtn.hidden = true;
      resumeBtn.hidden = true;
      stopBtn.hidden = true;
      watchBtn.hidden = !hook.localReadyMedia;
      folderBtn.hidden = true;
      if (!hook.localReadyMedia) {
        status.textContent = 'В очереди';
        if (source) {
          stateEl.textContent =
            source.fileCount > 1
              ? `Готов к скачиванию · сериал / папка (${source.fileCount} файлов)`
              : 'Готов к скачиванию';
        }
      }
      return;
    }

    const total = job.total || source?.total || 0;
    const dl = job.downloaded || 0;
    if (total > 0) {
      bar.max = total;
      bar.value = dl;
    }

    const readyVideos = (job.files || []).filter((f) => f.isVideo && f.ready);
    const hasReadyVideo = readyVideos.length > 0;
    const isDownloading = job.state === 'downloading';
    const isPaused = job.state === 'paused';
    const isComplete = job.state === 'complete';

    startBtn.hidden = isDownloading || isPaused || isComplete;
    startBtn.disabled = startBtn.hidden;
    pauseBtn.hidden = !isDownloading;
    resumeBtn.hidden = !isPaused;
    stopBtn.hidden = !(isDownloading || isPaused);
    folderBtn.hidden = false;

    if (hasReadyVideo) {
      watchBtn.hidden = false;
      watchBtn.disabled = false;
      watchBtn.onclick = () =>
        watchReadyFile(job.key, readyVideos[0].path, item?.id || job.itemId).catch((e) => (status.textContent = e.message));
    } else if (!hook.localReadyMedia) {
      watchBtn.hidden = true;
    }

    if (isDownloading) {
      status.textContent = 'Загрузка · ' + job.percent.toFixed(0) + '%';
      stateEl.textContent = `↓ ${fmtSpeed(job.downloadSpeed)} · пиров: ${job.connections}`;
      bytes.textContent = `${size(dl)} / ${total ? size(total) : 'уточняется'} (${job.percent.toFixed(1)}%)`;
    } else if (isPaused) {
      status.textContent = 'Пауза · ' + job.percent.toFixed(0) + '%';
      stateEl.textContent = 'Загрузка на паузе · сохранённые части на диске';
      bytes.textContent = `${size(dl)} / ${total ? size(total) : '—'}`;
    } else if (isComplete) {
      status.textContent = 'Готово';
      stateEl.textContent = 'Загружено в ' + job.dir;
      bytes.textContent = `${size(total || dl)} · 100%`;
    } else if (job.state === 'error') {
      status.textContent = 'Ошибка';
      stateEl.textContent = job.error || 'Ошибка загрузки';
    }

    if (epList && job.files?.length) {
      epList.replaceChildren();
      const vids = job.files.filter((f) => f.isVideo || job.files.length <= 15);
      for (const f of vids) {
        const row = make('div', undefined, 'download-ep-row');
        const lbl = make('span', f.name, 'download-ep-name');
        lbl.title = f.name;
        const pct = make('small', f.ready ? 'Готово' : f.percent.toFixed(0) + '% · ' + size(f.length));
        row.append(lbl, pct);
        if (f.isVideo && f.ready) {
          const playEp = button(
            '▶ Смотреть',
            () => watchReadyFile(job.key, f.path, item?.id || job.itemId).catch((e) => (status.textContent = e.message)),
            'primary'
          );
          row.append(playEp);
        }
        epList.append(row);
      }
    }
  }

  async function refreshLiveStatus() {
    if (!window.streamDownloader) return;
    try {
      const st = await window.streamDownloader.status();
      if (!st) return;
      latestDlState = st;
      if (st.downloadDir) dirText.textContent = 'Папка: ' + st.downloadDir;
      if (st.activeCount > 0) {
        routeBadge.textContent = `aria2 · ↓ ${fmtSpeed(st.totalDownloadSpeed)} · активных: ${st.activeCount}`;
      } else {
        routeBadge.textContent = st.running ? 'aria2 · на паузе / готов' : 'aria2 · готов к загрузке';
      }
      for (const hook of cardHooks.values()) {
        if (hook.card.isConnected) applyLiveToCard(hook, st);
      }
    } catch {
      routeBadge.textContent = 'aria2 · готов к загрузке';
    }
  }

  function schedulePoll() {
    clearInterval(pollTimer);
    pollTimer = setInterval(() => {
      if (tab === 'Загрузки' && section && !section.classList.contains('hidden')) {
        void refreshLiveStatus();
      }
    }, 1000);
  }

  function render() {
    const s = snapshot();
    if (!s) return;
    const sources = new Map((s.torrentSources || []).map((x) => [x.magnet, x]));
    const links = new Map((s.queueLinks || []).map((x) => [x.magnet, x]));
    const items = new Map(s.items.map((x) => [x.id, x]));
    const selected = itemSelect.value;
    const mediaPromise = window.streamMedia.list().catch(() => []);

    choices(itemSelect, s.items, selected);
    count.textContent = String(s.queue.length);
    cardHooks.clear();
    q.replaceChildren();

    if (!s.queue.length) {
      const empty = make('div', undefined, 'download-empty');
      empty.append(
        make('h3', 'Пока нет заданий'),
        make('p', 'Импортируй .torrent, вставь magnet-ссылку или выбери раздачу из карточки фильма.'),
        button('Импорт .torrent', () => importButton.click(), 'primary')
      );
      q.append(empty);
      void refreshLiveStatus();
      return;
    }

    for (const raw of s.queue) {
      let m = null;
      let magnetError = null;
      try {
        m = window.StreamMagnet.parse(raw);
      } catch (err) {
        magnetError = String(err?.message || err);
      }
      const source = sources.get(raw);
      const link = links.get(raw);
      const item = items.get(link?.itemId);
      const hash = extractHash(raw, source);
      const key = hash || raw;
      const canDownload = Boolean(source || (m && !magnetError));

      const card = make('article', undefined, 'download-card');
      const art = make('div', undefined, 'download-art');
      const info = make('div', undefined, 'download-info');
      const actions = make('div', undefined, 'download-actions');

      art.append(make('span', item ? (item.kind === 'Сериал' ? 'СЕРИАЛ' : 'ФИЛЬМ') : 'P2P'));
      if (item?.poster?.id) {
        window.streamCatalog
          .readPoster(item.poster.id)
          .then((src) => {
            if (src && card.isConnected) {
              const im = make('img');
              im.src = src;
              im.alt = 'Обложка ' + (item.localizedTitle || item.title);
              art.replaceChildren(im);
            }
          })
          .catch(() => {});
      }

      const title =
        item?.localizedTitle ||
        item?.title ||
        source?.title ||
        m?.name ||
        (m ? 'Задание ' + m.keys[0].slice(3, 13) : 'Некорректная ссылка');

      const stateEl = make(
        'p',
        source
          ? source.fileCount > 1
            ? `Готов к скачиванию · ${source.fileCount} файлов (серии)`
            : 'Готов к скачиванию'
          : m
            ? 'Magnet-ссылка · готов к скачиванию метаданных и видео'
            : 'Ошибка magnet-ссылки: ' + (magnetError || 'неизвестный формат'),
        'download-state'
      );

      info.append(make('h3', title), stateEl);

      if (source) {
        info.append(make('small', 'Торрент · ' + size(source.total) + ' · файлов: ' + source.fileCount));
      } else if (m) {
        const sizeNote =
          m.bytes !== null && m.bytes !== undefined
            ? 'Заявленный размер: ' + size(m.bytes)
            : 'Размер определится при старте';
        info.append(make('small', sizeNote + (hash ? ' · #' + hash.slice(0, 8) : '')));
      }
      if (link?.addedAt) {
        info.append(make('small', 'Добавлено ' + new Date(link.addedAt).toLocaleDateString('ru-RU')));
      }

      const bar = make('progress');
      bar.max = source?.total || 100;
      bar.value = 0;
      bar.setAttribute('aria-label', 'Прогресс загрузки');
      const bytes = make('small', source ? `0 Б / ${size(source.total)}` : 'Готово к старту', 'queue-verified-bytes');
      info.append(bar, bytes);

      const status = make('span', canDownload ? 'В очереди' : 'Ошибка ссылки', 'download-status');
      actions.append(status);

      const startBtn = button(
        '▶ Смотреть',
        async () => {
          startBtn.disabled = true;
          status.textContent = 'Запуск…';
          try {
            if (item?.id && window.StreamWatch) {
              await window.StreamWatch.play({ itemId: item.id, magnet: raw });
              startBtn.disabled = false;
              return;
            }
            const st = await window.streamDownloader.start({ magnet: raw, hash, itemId: item?.id || null });
            latestDlState = st;
            applyLiveToCard(hook, st);
          } catch (e) {
            status.textContent = e.message;
            note.textContent = e.message;
            startBtn.disabled = false;
          }
        },
        'primary queue-start'
      );
      startBtn.disabled = !canDownload;
      startBtn.hidden = !canDownload;

      const pauseBtn = button('⏸ Пауза', async () => {
        try {
          const st = await window.streamDownloader.pause(key);
          latestDlState = st;
          applyLiveToCard(hook, st);
        } catch (e) {
          status.textContent = e.message;
        }
      });
      pauseBtn.hidden = true;

      const resumeBtn = button(
        '▶ Продолжить',
        async () => {
          try {
            const st = await window.streamDownloader.resume(key);
            latestDlState = st;
            applyLiveToCard(hook, st);
          } catch (e) {
            status.textContent = e.message;
          }
        },
        'primary'
      );
      resumeBtn.hidden = true;

      const stopBtn = button('✕ Стоп', async () => {
        try {
          const st = await window.streamDownloader.cancel(key);
          latestDlState = st;
          applyLiveToCard(hook, st);
        } catch (e) {
          status.textContent = e.message;
        }
      });
      stopBtn.hidden = true;

      const watchBtn = button('▶ Смотреть', () => {}, 'primary queue-watch');
      watchBtn.hidden = true;

      const folderBtn = withIcon('folder', 'Папка', async () => {
        try {
          await window.streamDownloader.openFolder({ key });
        } catch (e) {
          status.textContent = e.message;
        }
      });
      folderBtn.hidden = true;

      actions.append(startBtn, pauseBtn, resumeBtn, stopBtn, watchBtn, folderBtn);

      if (item) {
        actions.append(button('Открыть карточку', () => window.StreamFilm.open(item.id)));
      }

      let epList = null;
      if (source?.fileCount > 1) {
        const epWrap = make('details', undefined, 'download-episodes');
        epWrap.append(make('summary', `Серии / Файлы (${source.fileCount})`));
        epList = make('div', undefined, 'download-ep-list');
        for (const f of (source.preview || []).slice(0, 30)) {
          const row = make('div', undefined, 'download-ep-row');
          const lbl = make('span', f.path, 'download-ep-name');
          lbl.title = f.path;
          row.append(lbl, make('small', size(f.bytes)));
          epList.append(row);
        }
        epWrap.append(epList);
        info.append(epWrap);
      }

      if (source && item && source.fileCount === 1) {
        const ready = button(
          'Подключить готовое видео',
          async () => {
            ready.disabled = true;
            status.textContent = 'Проверяю файл…';
            try {
              const r = await window.streamReady.attach(source.hash);
              if (!r) {
                status.textContent = 'Отменено';
                return;
              }
              render();
              await window.StreamLibrary.openCard(r.item_id);
              await window.StreamLibrary.playCinema(r.id, !r.completed);
            } catch (e) {
              status.textContent = 'Не проверено';
              note.textContent = e.message;
              add.open = true;
            } finally {
              ready.disabled = false;
            }
          },
          'ready-action'
        );
        actions.append(ready);
      }

      const detail = make('details', undefined, 'download-detail');
      detail.append(make('summary', 'Управление'));

      const edit = make('select');
      edit.setAttribute('aria-label', 'Фильм для ' + title);
      choices(edit, s.items, link?.itemId);
      edit.onchange = () => {
        try {
          const fresh = snapshot();
          fresh.queueLinks = (fresh.queueLinks || []).filter((x) => x.magnet !== raw);
          fresh.queueLinks.push({ magnet: raw, itemId: edit.value || null, addedAt: link?.addedAt || null });
          commit(fresh);
        } catch (e) {
          note.textContent = e.message;
          add.open = true;
        }
      };

      const rawText = make('p', 'magnet: ' + (m ? m.keys.join(' / ') : 'непроверенная ссылка'), 'download-hash');
      detail.append(
        edit,
        rawText,
        button('Убрать из очереди', async () => {
          if (!(await window.StreamConfirm('Убрать задание из очереди? Файлы на диске не удаляются.', { title: 'Очередь загрузок', okLabel: 'Убрать', danger: true }))) return;
          try {
            if (window.streamDownloader) await window.streamDownloader.cancel(key).catch(() => {});
            const fresh = snapshot();
            fresh.queue = fresh.queue.filter((v) => v !== raw);
            commit(fresh);
          } catch (e) {
            note.textContent = e.message;
            add.open = true;
          }
        })
      );
      info.append(detail);
      card.append(art, info, actions);
      q.append(card);

      const hook = {
        key,
        hash,
        card,
        source,
        item,
        bar,
        bytes,
        stateEl,
        status,
        startBtn,
        pauseBtn,
        resumeBtn,
        stopBtn,
        watchBtn,
        folderBtn,
        epList,
        localReadyMedia: null
      };
      cardHooks.set(key, hook);

      if (item && source) {
        mediaPromise
          .then((rows) => {
            if (!card.isConnected) return;
            const r = rows.find((x) => x.item_id === item.id && x.verified_hash === source.hash && x.available);
            if (!r) return;
            hook.localReadyMedia = r;
            bar.value = source.total;
            bytes.textContent = size(source.total) + ' / ' + size(source.total) + ' · готово';
            status.textContent = 'Готово к просмотру';
            stateEl.textContent = 'Видео проверено на диске';
            watchBtn.hidden = false;
            watchBtn.disabled = false;
            watchBtn.onclick = async () => {
              await window.StreamLibrary.openCard(r.item_id);
              await window.StreamLibrary.playCinema(r.id, !r.completed);
            };
          })
          .catch(() => {});
      }

      applyLiveToCard(hook, latestDlState);
    }

    void refreshLiveStatus();
  }

  form.onsubmit = (e) => {
    e.preventDefault();
    note.textContent = '';
    try {
      const raw = input.value.trim();
      const parsed = window.StreamMagnet.parse(raw);
      const s = snapshot();
      if (
        s.queue.some((v) => {
          const old = parse(v);
          return old && window.StreamMagnet.same(old, parsed);
        })
      ) {
        throw Error('Этот файл уже есть в очереди');
      }
      s.queue.push(raw);
      s.queueLinks = [...(s.queueLinks || []), { magnet: raw, itemId: itemSelect.value || null, addedAt: new Date().toISOString() }];
      commit(s);
      input.value = '';
      note.textContent = 'Задание добавлено в очередь и готово к скачиванию.';
    } catch (e) {
      note.textContent = e.message;
      add.open = true;
    }
  };

  window.renderQueue = render;
  window.addEventListener('stream-catalog-refresh', () => {
    if (tab === 'Загрузки') render();
  });
  schedulePoll();
  render();
})();
