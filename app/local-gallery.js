(() => {
  'use strict';
  const api = window.streamLocalCollection;
  if (!api) return;
  const root = document.getElementById('player');
  const make = (tag, t, c) => {
    const e = document.createElement(tag);
    if (t !== undefined) e.textContent = t;
    if (c) e.className = c;
    return e;
  };
  const button = (t, fn, c) => {
    const b = make('button', t, c);
    b.type = 'button';
    b.onclick = fn;
    return b;
  };

  // Значки одной толщины, как в меню
  const ICON = {
    check: 'M5 12.5l4.8 4.8L19.5 7',
    star: 'M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.1 6.6 20l1-6.1-4.4-4.3 6.1-.9z',
    folder: 'M3.5 7.5a2 2 0 0 1 2-2h4l2 2.4h7a2 2 0 0 1 2 2v7.6a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z',
    trash: 'M5 7h14M9.5 7V4.8h5V7M7 7l.9 12.2h8.2L17 7M10.3 10.5v5.4M13.7 10.5v5.4'
  };
  const icoBtn = (name, title, fn, on) => {
    const b = button('', fn, 'collection-ico is-' + name);
    const v = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    v.setAttribute('viewBox', '0 0 24 24');
    v.setAttribute('aria-hidden', 'true');
    v.setAttribute('fill', on && name === 'star' ? 'currentColor' : 'none');
    const p = document.createElementNS(v.namespaceURI, 'path');
    p.setAttribute('d', ICON[name]);
    v.append(p);
    b.append(v);
    b.title = title;
    b.setAttribute('aria-label', title);
    if (on !== undefined) b.setAttribute('aria-pressed', String(!!on));
    return b;
  };

  let items = [];
  let entries = [];
  let gridMode = true;
  let renderSerial = 0;

  const panel = make('section', undefined, 'collection-panel');
  const tools = make('div', undefined, 'collection-tools');
  const grid = make('div', undefined, 'collection-grid');
  const status = make('p', undefined, 'collection-status');
  const search = make('input');
  const sort = make('select');

  search.type = 'search';
  search.placeholder = 'Найти фильм или сериал на диске';
  search.setAttribute('aria-label', 'Поиск в личной коллекции');

  for (const [id, t] of [
    ['recent', 'По году: новые'],
    ['old', 'По году: старые'],
    ['imdb', 'По IMDb'],
    ['kp', 'По Кинопоиску'],
    ['name', 'По названию']
  ]) {
    const o = make('option', t);
    o.value = id;
    sort.append(o);
  }
  sort.setAttribute('aria-label', 'Сортировка');

  const toggle = button('Список файлов', () => {
    gridMode = !gridMode;
    toggle.textContent = gridMode ? 'Список файлов' : 'Витрина';
    root.classList.toggle('collection-grid-active', gridMode);
    grid.hidden = !gridMode;
    render();
  });

  const scan = button(
    '＋ Добавить папку с видео',
    async () => {
      scan.disabled = true;
      try {
        const r = await api.importFolders();
        if (r) {
          status.textContent = 'Добавлено файлов: ' + r.attached + ' · новых карточек: ' + r.newCards;
          window.dispatchEvent(new Event('stream-catalog-refresh'));
          await window.StreamLibrary.refresh();
        }
      } catch (e) {
        status.textContent = e.message;
      } finally {
        scan.disabled = false;
      }
    },
    'collection-scan'
  );

  // Файлы были закладками «не забыть посмотреть»: отметить одним нажатием и освободить место
  const GB = (n) => (n / 1e9).toFixed(n < 1e10 ? 1 : 0).replace('.', ',') + ' ГБ';
  const sweep = make('div', undefined, 'sweep-bar');
  async function toBin(rows) {
    if (!rows.length) return;
    try {
      const r = await window.streamMedia.trash(rows.map((x) => x.id));
      if (r?.trashed) window.showAppToast?.('В Корзине: ' + r.trashed + ' · ' + GB(r.bytes), 'ok', 4200);
      if (r?.failed?.length) window.showAppToast?.('Не удалось: ' + r.failed.slice(0, 3).join(', '), 'error', 7000);
      window.dispatchEvent(new Event('stream-catalog-refresh'));
      await window.StreamLibrary.refresh();
    } catch (e) { status.textContent = e.message; }
  }
  function renderSweep() {
    const here = entries.filter((r) => r.available), by = new Map(items.map((x) => [x.id, x]));
    const seen = here.filter((r) => by.get(r.item_id)?.watched || by.get(r.item_id)?.decision === 'не понравился');
    const later = [...new Set(here.map((r) => r.item_id))].filter((id) => { const x = by.get(id); return x && !x.watched && !x.favorite && x.decision !== 'не понравился'; });
    const sum = (a) => a.reduce((n, r) => n + r.bytes, 0);
    const disks = new Map();
    for (const r of here) disks.set(r.folder.slice(0, 2), (disks.get(r.folder.slice(0, 2)) || 0) + r.bytes);
    sweep.hidden = !here.length;
    const info = make('div', undefined, 'sweep-info');
    info.append(make('strong', 'Занято ' + GB(sum(here))), make('span', [...disks].sort((a, b) => b[1] - a[1]).map(([d, n]) => d + ' ' + GB(n)).join(' · ')));
    sweep.replaceChildren(info);
    if (later.length) sweep.append(button('Непросмотренное в избранное · ' + later.length, () => {
      const set = new Set(later);
      window.streamCatalog.change((s) => { for (const x of s.items) if (set.has(x.id)) x.favorite = true; });
      window.showAppToast?.('В избранном: +' + later.length, 'ok');
      window.dispatchEvent(new Event('stream-catalog-refresh'));
      void window.StreamLibrary.refresh();
    }, 'primary'));
    if (seen.length) sweep.append(button('Стереть просмотренное · ' + GB(sum(seen)), () => toBin(seen)));
    if (here.length) sweep.append(button('Стереть всё · ' + GB(sum(here)), () => toBin(here), 'sweep-all'));
  }

  tools.append(window.StreamKit.clearable(search), sort, toggle, scan);
  panel.append(sweep, tools, status, grid);
  root.querySelector('.library-header').after(panel);
  root.classList.add('collection-grid-active');
  search.oninput = sort.onchange = render;

  function render() {
    renderSweep();
    const seq = ++renderSerial;
    const group = new Map();
    for (const r of entries) {
      if (!group.has(r.item_id)) group.set(r.item_id, []);
      group.get(r.item_id).push(r);
    }

    const q = search.value.toLowerCase().trim();
    const mode = root.querySelector('.library-filter [aria-pressed=true]')?.dataset.mode || 'all';
    const a = items.filter(
      (x) =>
        group.has(x.id) &&
        (!q ||
          [x.title, x.originalTitle, x.localizedTitle, x.year, x.director, x.actors, x.genre].some((v) =>
            String(v || '').toLowerCase().includes(q)
          )) &&
        group.get(x.id).some(
          (r) =>
            mode === 'all' ||
            (mode === 'resume' && r.available && r.position > 0 && !r.completed) ||
            (mode === 'done' && r.completed) ||
            (mode === 'missing' && !r.available)
        )
    );

    a.sort((x, y) =>
      sort.value === 'name'
        ? (x.localizedTitle || x.title).localeCompare(y.localizedTitle || y.title, 'ru')
        : sort.value === 'imdb'
          ? (y.imdb ?? -1) - (x.imdb ?? -1)
          : sort.value === 'kp'
            ? (y.kp ?? -1) - (x.kp ?? -1)
            : sort.value === 'old'
              ? (x.year || 9999) - (y.year || 9999)
              : (y.year || 0) - (x.year || 0)
    );

    grid.replaceChildren();
    grid.hidden = !gridMode;
    if (!gridMode) return;

    const summary = make(
      'p',
      a.length + ' карточек · ' + entries.length + ' видеофайлов на компьютере',
      'collection-summary'
    );
    grid.append(summary);

    for (const x of a) {
      const rows = group.get(x.id);
      const displayTitle = x.localizedTitle || x.title;
      const card = make('article', undefined, 'collection-card');
      const art = make('button', undefined, 'collection-art');
      art.type = 'button';
      art.setAttribute('aria-label', 'Открыть ' + displayTitle);
      art.onclick = () => window.StreamFilm.open(x.id);
      art.append(make('span', displayTitle.slice(0, 1).toUpperCase(), 'collection-placeholder'));

      // Только настоящий постер (никаких кадров из видео)
      const pic = x.poster || null;
      if (pic?.id) {
        window.streamCatalog
          .readPoster(pic.id)
          .then((src) => {
            if (seq !== renderSerial || !art.isConnected || !src) return;
            const img = make('img');
            img.src = src;
            img.alt = 'Обложка ' + displayTitle;
            art.replaceChildren(img);
          })
          .catch(() => {});
      }

      const info = make('div', undefined, 'collection-copy');
      info.append(
        make('strong', displayTitle),
        make('small', [x.year || 'Год уточняется', x.kind, rows.length > 1 ? rows.length + ' файла' : null].filter(Boolean).join(' · ')),
        make('small', 'IMDb ' + (x.imdb?.toFixed(1) ?? '—') + ' · КП ' + (x.kp?.toFixed(1) ?? '—'), 'collection-ratings'),
        make('small', [...new Set(rows.map((r) => r.folder.length > 3 ? r.folder : 'Диск ' + r.folder.slice(0, 2)))].join(', ') + ' · ' + GB(rows.reduce((n, r) => n + r.bytes, 0)), 'collection-where')
      );

      const available = rows.filter((r) => r.available);
      const primaryRow = available[0] || rows[0];
      const btns = make('div', undefined, 'collection-actions');

      const play = button(
        available.length ? '▶ Смотреть' : 'Диск отключён',
        async () => {
          try {
            if (x.kind === 'Сериал' || available.length > 1) {
              await window.StreamFilm.open(x.id);
              return;
            }
            await window.StreamLibrary.openCard(x.id);
            await window.StreamLibrary.playCinema(available[0].id, !available[0].completed);
          } catch (e) {
            status.textContent = e.message;
          }
        },
        'primary'
      );
      play.disabled = !available.length;

      const watchedBtn = icoBtn('check', x.watched ? 'Снять «смотрел»' : 'Смотрел', () => {
        window.streamCatalog.change((s) => {
          const item = s.items.find((i) => i.id === x.id);
          if (!item) return false;
          item.watched = !item.watched;
          if (item.watched && !item.decision) item.decision = 'понравился';
          if (!item.watched) item.decision = '';
        });
        window.dispatchEvent(new Event('stream-catalog-refresh'));
        void window.StreamLibrary.refresh();
      }, !!x.watched);

      const favBtn = icoBtn('star', x.favorite ? 'Убрать из избранного' : 'В избранное', () => {
        window.streamCatalog.change((s) => { const t = s.items.find((i) => i.id === x.id); if (!t) return false; t.favorite = !t.favorite; });
        window.dispatchEvent(new Event('stream-catalog-refresh'));
        void window.StreamLibrary.refresh();
      }, !!x.favorite);
      btns.append(play, watchedBtn, favBtn);

      if (primaryRow?.available) {
        const revealBtn = icoBtn('folder', 'Показать файл в папке', async () => {
          try {
            await window.streamMedia.reveal(primaryRow.id);
          } catch (e) {
            status.textContent = e.message;
          }
        });
        revealBtn.setAttribute('aria-label', 'Показать файл в папке: ' + displayTitle);

        const trashBtn = icoBtn('trash', 'Файл в Корзину. Непросмотренное останется в избранном', () => toBin(available));
        trashBtn.setAttribute('aria-label', 'Удалить видеофайл в Корзину: ' + displayTitle);
        btns.append(revealBtn, trashBtn);
      }

      info.append(btns);
      card.append(art, info);
      grid.append(card);
    }
  }

  window.LocalGallery = {
    update(a, b) {
      items = a;
      entries = b;
      // Файлов нет — пункт меню не нужен, вернётся вместе с первым файлом
      const link = document.querySelector('#nav button[data-page="Библиотека"]');
      if (link) link.hidden = !b.length;
      render();
    }
  };
  window.StreamLibrary.refresh();
})();
