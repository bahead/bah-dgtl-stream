(() => {
  'use strict';

  const section = document.getElementById('sources');
  if (!section) return;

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

  section.replaceChildren();

  // 1. Карточка Кинопоиска (авто-обложки, КП/IMDb и подборка новинок)
  const kpCard = make('div', undefined, 'panel sources-panel kp-card');
  const kpHead = make('div', undefined, 'sources-head');
  const kpCopy = make('div');
  kpCopy.append(
    make('h2', 'Кинопоиск — актёры, описания, обложки'),
    make(
      'p',
      'Рейтинги, обложки и фото актёров приходят без ключа. С ключом — полный состав в порядке главных ролей, имена ролей и описания, всё с Кинопоиска. Ключ бесплатный: 500 запросов в день.'
    )
  );
  const kpBadge = make('span', 'Проверяю…', 'sources-badge');
  kpHead.append(kpCopy, kpBadge);

  const kpForm = make('form', undefined, 'kp-form');
  const providerSelect = make('select');
  providerSelect.setAttribute('aria-label', 'Откуда брать данные Кинопоиска');
  const keyInput = make('input');
  keyInput.type = 'password';
  keyInput.placeholder = 'Вставь ключ сюда, сохранится сам';
  keyInput.setAttribute('aria-label', 'Ключ Кинопоиска');
  keyInput.autocomplete = 'off';

  const saveBtn = make('button', 'Сохранить ключ', 'primary');
  saveBtn.type = 'submit';
  const testEnrichBtn = button('Проверить и обновить обложки', runEnrich, 'kp-enrich-btn');
  const clearBtn = button('Удалить ключ', clearKey, 'kp-clear-btn');

  let kpEdit = false;
  const kpChange = button('Заменить ключ', () => { kpEdit = !kpEdit; void renderKp().then(() => kpEdit && keyInput.focus()); });
  kpForm.append(providerSelect, keyInput, saveBtn, testEnrichBtn, kpChange, clearBtn);

  const kpStatus = make('p', '', 'sources-status');
  kpStatus.setAttribute('role', 'status');

  const kpLinks = make('div', undefined, 'sources-links');
  for (const [label, href] of [
    ['Получить ключ бесплатно: kinopoiskapiunofficial.tech (500/день)', 'https://kinopoiskapiunofficial.tech/'],
    ['Бот PoiskKino / KinopoiskDev EU (200/день)', 'https://t.me/poiskkinodev_bot']
  ]) {
    const a = make('a', label);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    kpLinks.append(a);
  }

  kpCard.append(kpHead, kpForm, kpStatus, kpLinks);

  // 2. Карточка торрент-источников и оригинальных закладок NNM-Club
  const srcCard = make('div', undefined, 'panel sources-panel');
  const srcHead = make('div', undefined, 'sources-head');
  const srcCopy = make('div');
  srcCopy.append(
    make('h2', 'Источники раздач (поиск и закладки)'),
    make(
      'p',
      'Подключи Torznab (Jackett / Prowlarr) или RSS-ленты для поиска раздач прямо внутри карточек фильмов. Включает твои закладки NNM-Club (разделы 3 и 10).'
    )
  );
  const badLabel = make('label', undefined, 'sources-toggle');
  const hideBadCheck = make('input');
  hideBadCheck.type = 'checkbox';
  hideBadCheck.checked = true;
  badLabel.append(hideBadCheck, make('span', 'Скрывать экранки'));
  const ruLabel = make('label', undefined, 'sources-toggle');
  const ruOnlyCheck = make('input');
  ruOnlyCheck.type = 'checkbox';
  ruOnlyCheck.checked = true;
  ruLabel.append(ruOnlyCheck, make('span', 'Только русская озвучка'));
  const sizeModeSel = make('select', undefined, 'sources-size-mode');
  sizeModeSel.setAttribute('aria-label', 'Приоритет качества и размера');
  for (const [val, txt] of [['compact', 'До 5 ГБ (1080p, быстро)'], ['4k', 'Максимум 4K HDR']]) {
    const o = make('option', txt);
    o.value = val;
    sizeModeSel.append(o);
  }
  sizeModeSel.onchange = async () => {
    await window.streamSources?.toggle?.({ preferSizeMode: sizeModeSel.value });
    srcMsg.textContent = sizeModeSel.value === '4k' ? 'Приоритет: 4K HDR.' : 'Приоритет: компактный 1080p до 5 ГБ.';
  };
  const refreshFeedsBtn = button('Проверить ленты', async () => {
    refreshFeedsBtn.disabled = true;
    try {
      await renderSources();
      if (window.streamCatalog?.refresh) await window.streamCatalog.refresh();
      srcMsg.textContent = 'Ленты проверены, новинки и качество обновлены.';
    } catch (e) {
      srcMsg.textContent = 'Ошибка проверки: ' + e.message;
    } finally {
      refreshFeedsBtn.disabled = false;
    }
  });
  const headRight = make('div', undefined, 'sources-head-actions');
  headRight.append(ruLabel, badLabel, sizeModeSel, refreshFeedsBtn);
  srcHead.append(srcCopy, headRight);

  const srcList = make('div', undefined, 'sources-list');

  const addDetails = make('details', undefined, 'sources-add');
  addDetails.append(make('summary', '+ Добавить источник (Torznab / RSS / Веб)'));
  const addForm = make('form', undefined, 'sources-add-form');
  const nameIn = make('input');
  nameIn.required = true;
  nameIn.placeholder = 'Название (например, NNM-Club через Jackett)';
  const typeSel = make('select');
  for (const [val, txt] of [
    ['bah-proxy-torrents', 'RuTracker + RU-трекеры (без входа)'],
    ['nnm-search', 'NNM-Club (поиск RU)'],
    ['rutracker-search', 'RuTracker (поиск RU, bb_session)'],
    ['html-search', 'Поиск RU (HTML)'],
    ['solid-api', 'SolidTorrents (JSON)'],
    ['yts-api', 'YTS HD / 4K (JSON)'],
    ['json-api', 'Open Index (JSON)'],
    ['torznab', 'Torznab (Jackett / Prowlarr)'],
    ['rss', 'RSS-лента раздач'],
    ['web', 'Веб-источник (закладка)']
  ]) {
    const o = make('option', txt);
    o.value = val;
    typeSel.append(o);
  }
  const urlIn = make('input');
  urlIn.required = true;
  urlIn.placeholder = 'http://127.0.0.1:9117/api/v2.0/indexers/nnmclub/results/torznab';
  const apiKeyIn = make('input');
  apiKeyIn.type = 'password';
  apiKeyIn.placeholder = 'API-ключ источника (если нужен)';
  const addSubmit = make('button', 'Добавить источник', 'primary');
  addSubmit.type = 'submit';
  addForm.append(nameIn, typeSel, urlIn, apiKeyIn, addSubmit);
  const srcMsg = make('p', '', 'sources-status');
  addDetails.append(addForm, srcMsg);

  srcCard.append(srcHead, srcList, addDetails);
  // TMDB: подробности и кадры без дневного лимита
  const tmCard = make('div', undefined, 'panel sources-panel kp-card');
  const tmHead = make('div', undefined, 'sources-head');
  const tmCopy = make('div');
  tmCopy.append(make('h2', 'TMDB: карточки без дневного лимита'), make('p', 'Описания, кадры, состав и фильмографии по-русски, сразу с годами. Кинопоиск тогда нужен только для наград, его лимита хватит надолго. Ключ бесплатный для личного использования.'));
  const tmBadge = make('span', 'Проверяю…', 'sources-badge');
  tmHead.append(tmCopy, tmBadge);
  const tmForm = make('form', undefined, 'kp-form');
  const tmInput = make('input');
  tmInput.type = 'password'; tmInput.autocomplete = 'off';
  tmInput.placeholder = 'Вставь ключ сюда, сохранится сам';
  tmInput.setAttribute('aria-label', 'Ключ TMDB');
  const tmSave = make('button', 'Сохранить ключ', 'primary');
  tmSave.type = 'submit';
  const tmStatus = make('p', '', 'sources-status');
  tmStatus.setAttribute('role', 'status');
  const tmClear = button('Удалить ключ', async () => { await window.streamTmdb.save(''); await renderTm(); });
  let tmEdit = false;
  const tmChange = button('Заменить ключ', () => { tmEdit = !tmEdit; void renderTm().then(() => tmEdit && tmInput.focus()); });
  const tmFill = button('Подтянуть всё сейчас', () => fillTm(), 'primary');
  const tmCount = make('p', '', 'sources-status tm-count');
  async function fillTm() {
    tmFill.disabled = true;
    tmFill.textContent = 'Подтягиваю…';
    const tick = setInterval(() => void renderTm().catch(() => {}), 2500);
    try { const r = await window.streamTmdb.fill(); tmStatus.textContent = r.changed ? 'Готово, обновлено карточек: ' + r.changed + '.' : 'Всё, что нашлось, уже подтянуто.'; }
    catch (e) { tmStatus.textContent = e.message; }
    finally { clearInterval(tick); tmFill.disabled = false; tmFill.textContent = 'Подтянуть всё сейчас'; await renderTm(); }
  }
  tmForm.append(tmInput, tmSave, tmFill, tmChange, tmClear);
  const tmLinks = make('div', undefined, 'sources-links');
  for (const [label, href] of [['1. Регистрация', 'https://www.themoviedb.org/signup'], ['2. Страница ключа (API Key)', 'https://www.themoviedb.org/settings/api']]) {
    const l = make('a', label); l.href = href; l.target = '_blank'; l.rel = 'noopener noreferrer'; tmLinks.append(l);
  }
  tmCard.append(tmHead, tmForm, tmStatus, tmCount, tmLinks, make('p', 'Приложение использует TMDB и API TMDB, но не одобрено и не сертифицировано TMDB.', 'sources-status'));
  async function renderTm() {
    const st = await window.streamTmdb.status();
    const ok = st.configured || st.proxyReady;
    tmBadge.textContent = st.configured
      ? 'Подключён · свой ключ …' + st.tail
      : st.proxyReady
        ? 'Подключён · общий сервер BAH.DGTL (без ключа)'
        : 'Нужен ключ';
    tmBadge.dataset.state = ok ? 'ok' : 'warn';
    tmClear.hidden = !st.configured;
    tmChange.hidden = !ok;
    tmFill.hidden = !ok;
    tmInput.hidden = tmSave.hidden = ok && !tmEdit;
    tmLinks.hidden = ok;
    tmCount.textContent = ok ? `Из TMDB заполнено ${st.fromTmdb} из ${st.total} карточек` + (st.noPoster ? ` · без обложки ${st.noPoster}` : '') : '';
    return st;
  }
  async function checkTm() {
    try {
      const r = await window.streamTmdb.test();
      tmStatus.textContent = 'Ключ сохранён и работает: TMDB ответил «' + r.title + '».';
    } catch (e) { tmStatus.textContent = 'Ключ сохранён, но TMDB не ответил: ' + e.message; }
  }
  tmForm.onsubmit = async (e) => {
    e.preventDefault();
    if (!tmInput.value.trim()) return;
    tmSave.disabled = true;
    try {
      await window.streamTmdb.save(tmInput.value.trim());
      tmInput.value = '';
      tmEdit = false;
      tmStatus.textContent = 'Проверяю ключ…';
      await checkTm();
      void fillTm();
    } catch (err) { tmStatus.textContent = err.message; } finally { tmSave.disabled = false; await renderTm(); }
  };
  tmInput.addEventListener('paste', () => setTimeout(() => tmInput.value.trim() && tmForm.requestSubmit()));
  if (window.streamTmdb) { section.append(tmCard); void renderTm().then((st) => { if (st.configured) tmStatus.textContent = 'Ключ сохранён.'; }); }
  section.append(kpCard, srcCard);

  keyInput.addEventListener('paste', () => setTimeout(() => keyInput.value.trim() && kpForm.requestSubmit())); // вставил — сохранилось

  async function renderKp() {
    if (!window.streamKinopoisk) return;
    try {
      const st = await window.streamKinopoisk.status();
      if (!providerSelect.options.length && Array.isArray(st.providers)) {
        for (const p of st.providers) {
          const o = make('option', p.label);
          o.value = p.id;
          providerSelect.append(o);
        }
      }
      providerSelect.value = st.provider || 'unofficial';
      clearBtn.hidden = kpChange.hidden = !st.configured;
      providerSelect.hidden = keyInput.hidden = saveBtn.hidden = st.configured && !kpEdit;
      kpLinks.hidden = st.configured;
      kpBadge.textContent = st.configured ? 'Ключ сохранён (' + st.keyPreview + ')' : 'Ключ не задан (работает резерв без ключа)';
      kpBadge.dataset.state = st.configured ? 'ok' : 'warn';
      if (st.lastStatus === 'ok') {
        kpStatus.textContent = 'Кинопоиск подключён, ключ работает.';
      } else if (st.lastError) {
        kpStatus.textContent = 'Последняя ошибка: ' + st.lastError;
      } else if (!st.configured) {
        kpStatus.textContent = 'Пока без ключа: фильмы берут метаданные из Wikidata/TVmaze, а с ключом появятся обложки и оценки КП.';
      }
    } catch (e) {
      kpBadge.textContent = 'Ошибка статуса';
      kpStatus.textContent = e.message;
    }
  }

  kpForm.onsubmit = async (e) => {
    e.preventDefault();
    if (!window.streamKinopoisk) return;
    saveBtn.disabled = true;
    try {
      await window.streamKinopoisk.save({
        provider: providerSelect.value,
        apiKey: keyInput.value.trim()
      });
      keyInput.value = '';
      kpEdit = false;
      await renderKp();
      kpStatus.textContent = 'Ключ сохранён. Актёры, роли и описания загружаются сами.';
    } catch (err) {
      kpStatus.textContent = err.message;
    } finally {
      saveBtn.disabled = false;
    }
  };

  async function runEnrich() {
    if (!window.streamKinopoisk) return;
    testEnrichBtn.disabled = true;
    kpStatus.textContent = 'Проверяю ключ и загружаю обложки Кинопоиска…';
    try {
      const testRes = await window.streamKinopoisk.test();
      kpStatus.textContent =
        'Подключено (' + testRes.sampleTitle + ', КП ' + (testRes.kp ?? '—') + '). Загружаю недостающие обложки…';
      const enr = await window.streamKinopoisk.enrich();
      window.dispatchEvent(new Event('stream-catalog-refresh'));
      kpStatus.textContent =
        'Готово: обновлено карточек ' +
        (enr.updated || 0) +
        ', загружено обложек ' +
        (enr.posters || 0) +
        ', новинок добавлено ' +
        (enr.added || 0) +
        '.';
      await renderKp();
    } catch (err) {
      kpStatus.textContent = 'Не удалось обновить: ' + err.message;
      await renderKp();
    } finally {
      testEnrichBtn.disabled = false;
    }
  }

  async function clearKey() {
    if (!window.streamKinopoisk) return;
    await window.streamKinopoisk.save({ provider: providerSelect.value, clear: true });
    kpStatus.textContent = 'Локальный ключ удалён.';
    await renderKp();
  }

  async function renderSources() {
    if (!window.streamSources) return;
    try {
      const res = await window.streamSources.list();
      hideBadCheck.checked = res.hideBadQuality !== false;
      ruOnlyCheck.checked = res.russianOnly !== false;
      sizeModeSel.value = res.preferSizeMode === '4k' ? '4k' : 'compact';
      srcList.replaceChildren();
      for (const s of res.sources || []) {
        const row = make('div', undefined, 'source-row');
        const info = make('div', undefined, 'source-info');
        const tag =
          s.type === 'bah-proxy-torrents'
            ? 'RuTracker + RU трекеры · без входа'
            : s.type === 'nnm-search'
              ? 'NNM-Club RU'
            : s.type === 'rutracker-search'
              ? 'RuTracker RU' + (s.hasApiKey ? ' · кука есть' : ' · нужна кука bb_session')
              : s.type === 'html-search'
            ? 'Поиск RU'
            : s.type === 'solid-api'
              ? 'SolidTorrents'
              : s.type === 'yts-api'
                ? 'YTS HD/4K'
                : s.type === 'json-api'
                  ? 'Индекс JSON'
                  : s.type === 'torznab'
                    ? 'Torznab'
                    : s.type === 'rss'
                      ? 'RSS'
                      : 'Веб';
        info.append(make('strong', s.name), make('small', tag + ' · ' + s.url));
        const acts = make('div', undefined, 'source-actions');
        if (s.type === 'web') {
          const a = make('a', 'Открыть', 'source-open-link');
          a.href = s.url;
          a.target = '_blank';
          a.rel = 'noopener noreferrer';
          acts.append(a);
        }
        acts.append(
          button(s.enabled ? 'Вкл' : 'Выкл', async () => {
            await window.streamSources.toggle({ id: s.id, enabled: !s.enabled });
            await renderSources();
          }),
          button('Убрать', async () => {
            await window.streamSources.remove(s.id);
            await renderSources();
          })
        );
        if (s.type === 'rutracker-search') {
          const authRow = make('div', undefined, 'source-auth-row');
          authRow.style.cssText = 'display:flex;gap:8px;margin-top:8px;width:100%';
          const ckIn = make('input');
          ckIn.type = 'password';
          ckIn.autocomplete = 'off';
          ckIn.style.flex = '1';
          ckIn.placeholder = s.hasApiKey ? `bb_session сохранена (${s.keyPreview}) — вставь новую для замены` : 'bb_session (из браузера после входа на rutracker.org)';
          const ckSave = button('Сохранить куку', async () => {
            await window.streamSources.toggle({ id: s.id, apiKey: ckIn.value.trim() });
            ckIn.value = '';
            srcMsg.textContent = 'Кука bb_session для RuTracker сохранена локально.';
            await renderSources();
          });
          authRow.append(ckIn, ckSave);
          info.append(authRow);
        }
        row.append(info, acts);
        srcList.append(row);
      }
    } catch (err) {
      srcMsg.textContent = err.message;
    }
  }

  hideBadCheck.onchange = async () => {
    if (!window.streamSources) return;
    await window.streamSources.toggle({ hideBadQuality: hideBadCheck.checked });
  };
  ruOnlyCheck.onchange = async () => {
    if (!window.streamSources) return;
    await window.streamSources.toggle({ russianOnly: ruOnlyCheck.checked });
  };

  addForm.onsubmit = async (e) => {
    e.preventDefault();
    if (!window.streamSources) return;
    addSubmit.disabled = true;
    try {
      await window.streamSources.add({
        name: nameIn.value.trim(),
        type: typeSel.value,
        url: urlIn.value.trim(),
        apiKey: apiKeyIn.value.trim()
      });
      nameIn.value = '';
      urlIn.value = '';
      apiKeyIn.value = '';
      srcMsg.textContent = 'Источник добавлен и сразу доступен в карточках фильмов.';
      await renderSources();
    } catch (err) {
      srcMsg.textContent = err.message;
    } finally {
      addSubmit.disabled = false;
    }
  };

  void renderKp();
  void renderSources();
  window.addEventListener('stream-catalog-refresh', () => {
    void renderKp();
  });
})();
