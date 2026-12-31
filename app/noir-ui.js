(() => {
  'use strict';
  const nav = document.getElementById('nav');
  if (!nav) return;

  const groups = [
    ['Смотреть', ['Подборка', 'Новинки', 'Сериалы', 'Мультики', 'ТВ', 'Избранное']],
    ['Медиатека', ['Библиотека', 'История']],
    ['Управление', ['Настройки']]
  ];

  const buttons = new Map([...nav.querySelectorAll('button')].map((b) => [b.dataset.page, b]));
  for (const [name, ids] of groups) {
    const h = document.createElement('div');
    h.className = 'nav-group';
    h.textContent = name;
    nav.append(h);
    for (const id of ids) {
      const b = buttons.get(id);
      if (b) nav.append(b);
    }
  }

  for (const hiddenPage of ['Мой вкус', 'Источники', 'Загрузки']) {
    const b = buttons.get(hiddenPage);
    if (b) b.remove();
  }

  const labels = {
    Подборка: 'Подборка',
    Новинки: 'Фильмы',
    Сериалы: 'Сериалы',
    Мультики: 'Мультфильмы',
    ТВ: 'ТВ',
    Избранное: 'Избранное',
    Библиотека: 'Мои видео',
    История: 'История',
    Загрузки: 'Загрузки',
    Настройки: 'Настройки'
  };

  for (const [id, b] of buttons) {
    if (labels[id]) {
      const lbl = b.querySelector('.nav-label');
      if (lbl) lbl.textContent = labels[id];
      b.setAttribute('aria-label', labels[id]);
      b.title = labels[id];
    }
  }

  const settingsSec = document.getElementById('settings');
  const profileSec = document.getElementById('profile');
  const sourcesSec = document.getElementById('sources');
  const downloadsSec = document.getElementById('downloads');

  let activeSettingsTab = 'taste';
  let settingsStage = null;
  let sysWrap = null;
  let sysExtra = null;
  const tabButtons = new Map();

  if (settingsSec) {
    const tabsBar = document.createElement('div');
    tabsBar.className = 'settings-tabs';
    tabsBar.setAttribute('role', 'tablist');

    settingsStage = document.createElement('div');
    settingsStage.className = 'settings-stage';

    sysWrap = document.createElement('div');
    sysWrap.className = 'settings-system-wrap hidden';

    const existingKids = [...settingsSec.children];
    settingsSec.replaceChildren(tabsBar, settingsStage);

    const sysMain = document.createElement('div');
    sysExtra = document.createElement('details');
    sysExtra.className = 'settings-fold';
    const sysSum = document.createElement('summary');
    sysSum.innerHTML = '<b>Дополнительно</b><small>Сеть, трафик, обложки, рейтинги IMDb и домашний кинотеатр</small>';
    sysExtra.append(sysSum);

    existingKids.forEach((node, idx) => {
      if (idx === 0) sysMain.append(node);
      else sysExtra.append(node);
    });
    sysWrap.append(sysMain, sysExtra);
    settingsStage.append(sysWrap);

    if (profileSec) settingsStage.append(profileSec);
    if (sourcesSec) settingsStage.append(sourcesSec);
    if (downloadsSec) settingsStage.append(downloadsSec);

    for (const [key, title] of [
      ['taste', 'Вкус и жанры'],
      ['sources', 'Кинопоиск и TMDB'],
      ['system', 'Система']
    ]) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'settings-tab-btn';
      btn.dataset.settingsTab = key;
      btn.textContent = title;
      btn.setAttribute('role', 'tab');
      btn.onclick = () => selectSettingsTab(key);
      tabsBar.append(btn);
      tabButtons.set(key, btn);
    }
  }

  function selectSettingsTab(key) {
    activeSettingsTab = key;
    for (const [k, b] of tabButtons.entries()) {
      b.setAttribute('aria-selected', String(k === key));
      b.classList.toggle('active', k === key);
    }
    if (profileSec) {
      profileSec.classList.toggle('hidden', key !== 'taste');
      if (key === 'taste') {
        if (typeof window.StreamProfileEnsure === 'function') window.StreamProfileEnsure();
        else if (typeof window.StreamProfileEditor?.refresh === 'function') window.StreamProfileEditor.refresh();
      }
    }
    if (sourcesSec) sourcesSec.classList.toggle('hidden', key !== 'sources');
    if (downloadsSec) downloadsSec.classList.toggle('hidden', key !== 'downloads');
    if (sysWrap) sysWrap.classList.toggle('hidden', key !== 'system');
  }

  const share = document.getElementById('share-panel');
  if (share && !share.closest('details.share-fold')) {
    const d = document.createElement('details');
    d.className = 'share-fold';
    const s = document.createElement('summary');
    s.innerHTML = '<b>Домашний кинотеатр</b><small>Смотреть с телевизора по Wi-Fi</small>';
    d.append(s);
    d.append(share);
    if (sysExtra) sysExtra.append(d);
    else if (sysWrap) sysWrap.append(d);
  }

  const kicker = document.querySelector('header .kicker');
  if (kicker) kicker.textContent = 'ЛИЧНАЯ МЕДИАТЕКА';

  const previous = go;
  go = function (t) {
    if (t === 'Мой вкус') {
      previous('Настройки');
      selectSettingsTab('taste');
      document.getElementById('heading').textContent = 'Настройки';
      document.getElementById('intro').textContent = 'Вкус, любимые актёры, источники и система.';
    } else if (t === 'Источники') {
      previous('Настройки');
      selectSettingsTab('sources');
      document.getElementById('heading').textContent = 'Настройки';
      document.getElementById('intro').textContent = 'Вкус, источники, загрузки, система и устройства.';
    } else if (t === 'Загрузки') {
      previous('Настройки');
      selectSettingsTab('downloads');
      document.getElementById('heading').textContent = 'Настройки';
      document.getElementById('intro').textContent = 'Вкус, источники, загрузки, система и устройства.';
    } else {
      previous(t);
      if (t === 'Настройки') selectSettingsTab(activeSettingsTab);
      document.getElementById('heading').textContent = labels[t] || t;
      document.getElementById('intro').textContent =
        {
          Подборка: 'Выбирай, что посмотреть. Лучшие фильмы и сериалы по твоему отбору.',
          Новинки: 'Фильмы в твоём каталоге.',
          Сериалы: 'Сериалы в твоём каталоге.',
          Избранное: 'Твои сохранённые фильмы и сериалы.',
          ТВ: 'Включил канал, и он идёт.',
          Библиотека: 'Локальные видео на диске и продолжение просмотра.',
          История: 'Журнал твоих решений и оценок.',
          Загрузки: 'Очередь загрузок и готовые файлы.',
          Настройки: 'Вкус, источники, загрузки, система и устройства.'
        }[t] || info[t] || '';
    }

    const activeBtnKey = t === 'Мой вкус' || t === 'Источники' || t === 'Загрузки' ? 'Настройки' : t;
    for (const b of nav.querySelectorAll('button')) {
      b.classList.toggle('active', b.dataset.page === activeBtnKey);
    }
    const main = document.querySelector('main');
    if (main) main.scrollTop = 0;
  };

  window.StreamSettingsUI = { selectTab: selectSettingsTab };
  go('Подборка');
})();
