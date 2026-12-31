// Просмотр в открытой сборке: онлайн-кинотеатры и свои видеофайлы с телефона.
(() => {
  'use strict';
  const native = window.BahAndroid || null;
  const away = (url) => { if (native?.openExternal) native.openExternal(url); else window.open(url, '_blank', 'noopener'); };
  const q = (f) => encodeURIComponent(f.t);
  const PLACES = [
    ['Кинопоиск', (f) => (f.kp ? `https://www.kinopoisk.ru/${f.k === 's' ? 'series' : 'film'}/${f.kp}/` : `https://www.kinopoisk.ru/index.php?kp_query=${q(f)}`)],
    ['Иви', (f) => `https://www.ivi.ru/search/?q=${q(f)}`],
    ['Okko', (f) => `https://okko.tv/search/${q(f)}`],
    ['Wink', (f) => `https://wink.ru/search?query=${q(f)}`],
    ['PREMIER', (f) => `https://premier.one/search?query=${q(f)}`]
  ];
  const pickFile = (f) => window.StreamFiles.pick(f);

  window.StreamWatch = {
    about: 'Личный дневник кино: что посмотреть, что видел и что понравилось. Фильмы не хранит и не раздаёт, а открывает онлайн-кинотеатры и твои видеофайлы.',
    away, pickFile,
    label: (f, pos) => (pos ? 'Продолжить с ' + window.UI.clock(pos[0]) : 'Где посмотреть'),
    open(f) {
      const { UI } = window, s = UI.sheet(`<h2>Где посмотреть</h2><div class="items">${PLACES.map(([n], i) => `<button type="button" class="item" data-i="${i}"><span><b>${n}</b></span>${UI.ic('right', 'is-go')}</button>`).join('')}<button type="button" class="item" data-file="1">${UI.ic('film')}<span><b>Свой файл</b><small>Видео с телефона</small></span>${UI.ic('right', 'is-go')}</button></div><p class="hint">Откроется поиск в выбранном кинотеатре. Подписка у каждого своя</p>`);
      s.addEventListener('click', (e) => { const b = e.target.closest('.item'); if (!b) return; if (b.dataset.file) { UI.back(); setTimeout(() => pickFile(f), 60); } else away(PLACES[b.dataset.i][1](f)); });
    }
  };
})();
