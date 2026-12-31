// «Смотреть» в версии для всех: онлайн-кинотеатры или свой файл с компьютера.
(() => {
  'use strict';
  const q = (x) => encodeURIComponent(x.localizedTitle || x.title);
  const PLACES = [
    ['Кинопоиск', (x) => { const kp = x.kpId || x.kinopoiskId; return kp ? `https://www.kinopoisk.ru/${x.kind === 'Сериал' ? 'series' : 'film'}/${kp}/` : `https://www.kinopoisk.ru/index.php?kp_query=${q(x)}`; }],
    ['Иви', (x) => `https://www.ivi.ru/search/?q=${q(x)}`],
    ['Okko', (x) => `https://okko.tv/search/${q(x)}`],
    ['Wink', (x) => `https://wink.ru/search?query=${q(x)}`],
    ['PREMIER', (x) => `https://premier.one/search?query=${q(x)}`]
  ];
  const make = (t, v, c) => { const e = document.createElement(t); if (v !== undefined) e.textContent = v; if (c) e.className = c; return e; };

  async function play({ itemId, item = null } = {}) {
    const x = item || window.streamCatalog.peek()?.items.find((i) => i.id === itemId);
    if (!x) return;
    const d = make('dialog', undefined, 'stream-confirm places-dialog'), card = make('div', undefined, 'stream-confirm-body'), list = make('div', undefined, 'places-list'), note = make('p', '', 'stream-confirm-msg');
    const shut = () => { d.close(); d.remove(); };
    const add = (label, fn, c) => { const b = make('button', label, c); b.type = 'button'; b.onclick = fn; list.append(b); return b; };
    for (const [name, url] of PLACES) add(name, () => { window.open(url(x), '_blank'); shut(); });
    add('Открыть свой файл', async () => {
      try {
        const id = x.ensureSaved ? await x.ensureSaved() : x.id;
        const row = await window.streamMedia.attach(id);
        if (!row) return;
        shut(); window.StreamFilm.close();
        await window.StreamLibrary.openCard(id);
        await window.StreamLibrary.playCinema(row.id, true);
      } catch (e) { note.textContent = e.message; }
    }, 'primary');
    card.append(make('h3', 'Где посмотреть', 'stream-confirm-title'), make('p', x.localizedTitle || x.title, 'stream-confirm-msg'), list, note);
    d.append(card); document.body.append(d);
    d.addEventListener('cancel', (e) => { e.preventDefault(); shut(); });
    d.addEventListener('click', (e) => { if (e.target === d) shut(); });
    d.showModal();
  }
  // Первый запуск: каталог набирается фоном, показываем фильмы по мере прихода, а не в самом конце.
  if ((window.streamCatalog.peek()?.items.length || 0) < 30) {
    let rev = window.streamCatalogBridge.revision();
    const t = setInterval(() => { const now = window.streamCatalogBridge.revision(); if (now !== rev) { rev = now; window.dispatchEvent(new Event('stream-catalog-refresh')); } }, 3000);
    window.addEventListener('stream-auto-refresh', () => clearInterval(t), { once: true });
  }
  window.StreamWatch = { play, getResume: () => null, status: () => null, cancel() {} };
})();
