(() => {
  'use strict';

  // Знак 1B, выбран Бахом 24.12.2026. Мастер: design/logo-20261223/v2/1B.vectorcraft
  const BRAND_SVG =
    '<svg viewBox="64 64 384 384" aria-hidden="true">' +
    '<path stroke="none" fill="currentColor" d="M142 94.907 C142 85.112 146.782 75.933 154.809 70.32 C162.837 64.708 173.099 63.367 182.299 66.73 L372.182 136.136 C381.565 139.565 387.842 148.449 387.942 158.438 C388.041 168.428 381.942 177.434 372.629 181.05 L273.717 219.451 C271.808 220.192 270.544 222.023 270.527 224.071 C270.51 226.119 271.744 227.97 273.64 228.742 L351.319 260.389 C362.615 264.991 370 275.974 370 288.172 L370 417.093 C370 426.888 365.218 436.067 357.191 441.68 C349.163 447.292 338.901 448.633 329.701 445.27 L139.818 375.864 C130.435 372.435 124.158 363.551 124.058 353.562 C123.959 343.572 130.058 334.566 139.371 330.95 L238.283 292.549 C240.192 291.808 241.456 289.977 241.473 287.929 C241.49 285.881 240.256 284.03 238.36 283.258 L160.681 251.611 C149.385 247.009 142 236.026 142 223.828 Z"/>' +
    '</svg>';

  const NAV_ICONS = {
    'Мой вкус': '<path class="ico-l1" d="M4 7h16"/><path class="ico-l2" d="M4 12h16"/><path class="ico-l3" d="M4 17h16"/><circle class="ico-k1" cx="9" cy="7" r="2"/><circle class="ico-k2" cx="15" cy="12" r="2"/><circle class="ico-k3" cx="8" cy="17" r="2"/>',
    'Избранное': '<path class="ico-star" d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3l-5.6 2.9 1.1-6.2L3 9.6l6.2-.9z"/>',
    'История': '<circle class="ico-dial" cx="12" cy="12" r="9"/><path class="ico-hand-h" d="M12 12V7.2"/><path class="ico-hand-m" d="M12 12l3.6 2.1"/>',
    'Подборка': '<path class="ico-l1" d="M3 7h18"/><path class="ico-l2" d="M3 12h18"/><path class="ico-l3" d="M3 17h12"/><path class="ico-check" d="m17 16 2 2 3-4"/>',
    'Новинки': '<rect x="3" y="8.5" width="18" height="11.5" rx="2.5"/><g class="ico-clap"><path d="M3 8.5V6.5A2.5 2.5 0 0 1 5.5 4h13A2.5 2.5 0 0 1 21 6.5v2Z"/><path d="M7.5 4v4.5M16.5 4v4.5"/></g><path class="ico-play" d="m10 11.8 4.8 2.6-4.8 2.6z"/>',
    'Сериалы': '<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="M8 21h8"/><g class="ico-ant"><path d="M8.5 2.5 12 5.5l3.5-3"/></g>',
    'Мультики': '<circle class="ico-ear-l" cx="5.5" cy="6" r="2.8"/><circle class="ico-ear-r" cx="18.5" cy="6" r="2.8"/><g class="ico-face"><circle cx="12" cy="13" r="7.5"/><path d="M9.5 12h.01M14.5 12h.01"/><path class="ico-smile" d="M9.5 16c1.5 1.2 3.5 1.2 5 0"/></g>',
    'ТВ': '<rect x="3" y="6.5" width="18" height="12" rx="3"/><path d="M9 21.5h6"/><g class="ico-ant"><path d="M8.5 2.5 12 6.5l3.5-4"/></g><path class="ico-play" d="m10.3 9.8 4.6 2.7-4.6 2.7z"/>',
    'Загрузки': '<g class="ico-arrow"><path d="M12 3v11m-4.5-4.5L12 14l4.5-4.5"/></g><path d="M4 16v4h16v-4"/>',
    'Библиотека': '<rect class="ico-p1" x="3.5" y="4" width="7" height="16" rx="2"/><rect class="ico-p2" x="13.5" y="4" width="7" height="16" rx="2"/>',
    'Источники': '<g class="ico-globe"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c4.2 4.8 4.2 13.2 0 18-4.2-4.8-4.2-13.2 0-18z"/></g>',
    'Настройки': '<g class="ico-gear"><path d="M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z"/></g>'
  };

  const svg = (s) => '<svg viewBox="0 0 24 24" aria-hidden="true">' + s + '</svg>';

  const brand = document.querySelector('.brand');
  if (brand) {
    brand.innerHTML =
      '<span class="brand-mark">' + BRAND_SVG + '</span>' +
      '<span class="brand-copy" role="img" aria-label="BAH.DGTL STREAM"><small>' + [...'BAH.DGTL'].map((c) => '<i>' + c + '</i>').join('') + '</small><b></b></span>';
  }

  // Надпись своя у каждой темы; буквы отдельными контурами, чтобы двигались волной.
  function drawWord(theme) {
    const w = window.StreamWordmark?.[theme], b = document.querySelector('.brand-copy b');
    if (!w || !b || b.dataset.theme === theme) return;
    b.dataset.theme = theme;
    const width = { cyber: 66, fog: 128, obsidian: 56, coral: 116 }[theme] || 104;
    b.innerHTML = '<svg class="wm-' + w.a + '" viewBox="0 0 ' + w.w + ' 100" style="width:' + width + 'px;height:' + (width / w.w * 100).toFixed(2) + 'px" aria-hidden="true">' + w.l.map(([n, x, y, d]) => '<path style="--i:' + n + ';--x:' + x + 'px;--y:' + y + 'px' + (x || y ? '' : ';--o:1') + '" d="' + d + '"/>').join('') + '</svg>';
  }
  // Логотип — кнопка «домой»: в подборку и наверх. Двойной клик по нему, как по всей шапке, разворачивает окно (fx.js).
  if (brand) {
    brand.tabIndex = 0;
    brand.setAttribute('role', 'button');
    brand.title = 'BAH.DGTL STREAM v1.1.3 — на главную';
    brand.setAttribute('aria-label', 'BAH.DGTL STREAM v1.1.3: на главную');
    const tap = () => { brand.classList.remove('is-tap'); void brand.offsetWidth; brand.classList.add('is-tap'); clearTimeout(tapTimer); tapTimer = setTimeout(() => brand.classList.remove('is-tap'), 1100); };
    let tapTimer = 0;
    brand.addEventListener('click', () => { tap(); document.querySelector('nav button[data-page="Подборка"]')?.click(); document.querySelector('main')?.scrollTo({ top: 0, behavior: 'smooth' }); });
    brand.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); brand.click(); } });
    window.StreamBrandTap = tap;
  }

  for (const b of document.querySelectorAll('nav button')) {
    const t = b.textContent;
    b.dataset.page = t;
    b.title = t;
    b.setAttribute('aria-label', t);
    b.innerHTML = svg(NAV_ICONS[t] || NAV_ICONS['Подборка']) + '<span class="nav-label"></span>';
    b.lastElementChild.textContent = t;
  }

  function updateQueueNavBadge() {
    try {
      const btn = document.querySelector('nav button[data-page="Загрузки"]');
      if (!btn) return;
      const snap = window.streamCatalog?.peek?.() || window.streamCatalog?.load?.();
      const count = Array.isArray(snap?.queue) ? snap.queue.length : 0;
      let badge = btn.querySelector('.nav-badge');
      if (count > 0) {
        if (!badge) {
          badge = document.createElement('span');
          badge.className = 'nav-badge';
          btn.append(badge);
        }
        badge.textContent = String(count);
      } else if (badge) {
        badge.remove();
      }
    } catch {}
  }

  const wrap = document.createElement('div');
  wrap.className = 'theme-switch';
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', 'Тема интерфейса');

  const select = document.createElement('select');
  select.hidden = true;
  select.tabIndex = -1;
  select.setAttribute('aria-hidden', 'true');

  const tones = document.createElement('div');
  tones.className = 'theme-tones';

  const choices = [
    ['coral', 'Liquid', 'radial-gradient(circle at 34% 30%, #ffb394, #ff5921 64%)'],
    ['obsidian', 'Обсидиан', 'radial-gradient(circle at 32% 28%, #cbf7ff, #3ed6ff 46%, #091724 82%)'],
    ['cyber', 'Ультра', 'linear-gradient(135deg, #9b72ff, #38e8ff)'],
    ['fog', 'Рубин', '#e35d73'],
    ['dark', 'Янтарь', '#e5b567'],
    ['graphite', 'Нуар', 'linear-gradient(135deg, #ffffff 50%, #16161a 50%)'],
    ['light', 'Светлая', '#f5f7fa']
  ];

  // Встроенный переключатель светлого и тёмного Liquid прямо внутри скина
  const coralToggle = document.createElement('button');
  coralToggle.type = 'button';
  coralToggle.className = 'coral-mode-toggle';
  coralToggle.setAttribute('aria-label', 'Переключить светлый и тёмный Liquid');
  coralToggle.innerHTML =
    '<span class="coral-mode-thumb" aria-hidden="true"></span>' +
    '<span class="coral-mode-opt is-sun" aria-hidden="true"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3l1.7 1.7M17 17l1.7 1.7M18.7 5.3 17 7M7 17l-1.7 1.7"/></svg></span>' +
    '<span class="coral-mode-opt is-moon" aria-hidden="true"><svg viewBox="0 0 24 24"><path d="M20 14.6A8.5 8.5 0 0 1 9.4 4a8.5 8.5 0 1 0 10.6 10.6Z"/></svg></span>';

  let coralMode = 'light';
  try {
    const sm = localStorage.getItem('bah-stream-coral-mode');
    if (sm === 'dark' || sm === 'light') coralMode = sm;
  } catch {}

  function applyCoralMode(mode, animate) {
    coralMode = mode === 'dark' ? 'dark' : 'light';
    if (animate) document.body.classList.add('theme-transitioning');
    document.body.dataset.coralMode = coralMode;
    coralToggle.setAttribute('aria-pressed', String(coralMode === 'dark'));
    coralToggle.title = coralMode === 'light' ? 'Liquid: Светлый · нажми для Тёмного' : 'Liquid: Тёмный · нажми для Светлого';
    try { localStorage.setItem('bah-stream-coral-mode', coralMode); } catch {}
    if (animate) setTimeout(() => document.body.classList.remove('theme-transitioning'), 280);
  }
  coralToggle.onclick = () => applyCoralMode(coralMode === 'light' ? 'dark' : 'light', true);

  const buttons = [];
  for (const [v, label, color] of choices) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = label;
    select.append(o);

    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.themeChoice = v;
    b.title = 'Тема: ' + label;
    b.setAttribute('aria-label', 'Тема: ' + label);

    const dot = document.createElement('span');
    dot.className = 'theme-dot';
    dot.style.background = color;
    b.append(dot);

    let themeTimer = null;
    b.onclick = () => {
      clearTimeout(themeTimer);
      document.body.classList.add('theme-transitioning');
      select.value = v;
      apply();
      window.StreamBrandTap?.();
      themeTimer = setTimeout(() => {
        document.body.classList.remove('theme-transitioning');
      }, 260);
    };
    tones.append(b);
    buttons.push(b);
  }

  let saved = 'coral';
  try {
    saved = localStorage.getItem('bah-stream-theme') || 'coral';
  } catch {}
  if (!choices.some((o) => o[0] === saved)) saved = 'coral';
  select.value = saved;

  function apply() {
    const current = choices.find((o) => o[0] === select.value) || choices[0];
    document.body.dataset.theme = current[0];
    applyCoralMode(coralMode, false);
    drawWord(current[0]);
    buttons.forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.themeChoice === current[0]))
    );
    try {
      localStorage.setItem('bah-stream-theme', current[0]);
    } catch {}
  }

  select.onchange = apply;
  wrap.append(coralToggle, tones, select);
  const aside = document.querySelector('aside');
  if (aside) aside.append(wrap);
  apply();

  // Системная полоса заголовка и безопасное управление окном
  const titlebar = document.getElementById('window-titlebar');
  const titleMark = document.querySelector('.window-titlebar-mark');
  if (titleMark) titleMark.innerHTML = BRAND_SVG;


  const minBtn = document.getElementById('win-minimize');
  const maxBtn = document.getElementById('win-maximize');
  const closeBtn = document.getElementById('win-close');

  const MAX_SVG =
    '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2.25" y="2.25" width="7.5" height="7.5" rx="1.2"/></svg>';
  const RESTORE_SVG =
    '<svg viewBox="0 0 12 12" aria-hidden="true"><rect x="2" y="3.5" width="6.5" height="6.5" rx="1"/><path d="M4 3.5V2.3c0-.4.3-.8.8-.8h5c.4 0 .7.3.7.8v5c0 .5-.3.7-.7.7H8.5"/></svg>';

  if (minBtn) {
    minBtn.innerHTML =
      '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.5 6h7"/></svg>';
    minBtn.onclick = () => window.streamWindow?.minimize?.();
  }
  if (maxBtn) {
    maxBtn.innerHTML = MAX_SVG;
    maxBtn.onclick = () => window.streamWindow?.toggleMaximize?.();
  }
  if (closeBtn) {
    closeBtn.innerHTML =
      '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2.8 2.8 9.2 9.2M9.2 2.8 2.8 9.2"/></svg>';
    closeBtn.onclick = () => window.streamWindow?.close?.();
  }

  function syncMaximized(isMax) {
    const max = !!isMax;
    document.body.classList.toggle('is-maximized', max);
    if (maxBtn) {
      const label = max ? 'Восстановить' : 'Развернуть';
      maxBtn.setAttribute('aria-label', label);
      maxBtn.title = label;
      maxBtn.innerHTML = max ? RESTORE_SVG : MAX_SVG;
    }
  }

  window.streamWindow?.onMaximized?.(syncMaximized);
  try {
    const maybeState = window.streamWindow?.state?.();
    if (maybeState && typeof maybeState.then === 'function') {
      maybeState.then((st) => {
        if (st && typeof st.maximized === 'boolean') syncMaximized(st.maximized);
      }).catch(() => {});
    }
  } catch {}

  function enforceRussianLabels() {
    const brandSmall = document.querySelector('.brand small');
    if (brandSmall && brandSmall.textContent !== 'BAH.DGTL') {
      brandSmall.textContent = 'BAH.DGTL';
    }
    const kicker = document.querySelector('main > header .kicker');
    if (kicker && /BAH|STREAM|PRIVATE|WORKSPACE/i.test(kicker.textContent)) {
      kicker.textContent = 'ЛИЧНЫЙ КАТАЛОГ';
    }
    const filmHeaderSpan = document.querySelector('.film-screen .film-header span');
    if (filmHeaderSpan && /BAH|PRIVATE|CINEMA/i.test(filmHeaderSpan.textContent)) {
      filmHeaderSpan.textContent = 'ЛИЧНЫЙ КИНОТЕАТР';
    }
    const profileEyebrow = document.querySelector('.profile-hero small');
    if (profileEyebrow && /STREAM|TASTE ENGINE/i.test(profileEyebrow.textContent)) {
      profileEyebrow.textContent = 'НАСТРОЙКИ ВКУСА';
    }
    updateQueueNavBadge();
  }

  enforceRussianLabels();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', enforceRussianLabels);
  }
  setTimeout(enforceRussianLabels, 0);
  let labelSyncQueued = false;
  window.addEventListener('stream-catalog-refresh', () => {
    updateQueueNavBadge();
    if (labelSyncQueued) return;
    labelSyncQueued = true;
    queueMicrotask(() => {
      labelSyncQueued = false;
      enforceRussianLabels();
    });
  });
})();
