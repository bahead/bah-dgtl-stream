(() => {
  'use strict';
  // Живой интерфейс: один обработчик на всё окно, меняются только transform и opacity — видеокарта в покое свободна.
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const BTN = 'button, .film-tool-pill, a.film-rating-link, .cinema-player summary';
  const PLAIN = '.film-open, .film-row-open, .film-still-thumb, .person-cover, .family-pick, .film-face, .resume-card, .hero-dot, .film-meter-clear';
  // «Коралл» двигается по-своему (coral.js): прыжки, волна и искры там молчат
  const quiet = () => document.body.dataset.theme === 'coral';
  const pillOf = (t) => { if (quiet()) return null; const b = t?.closest?.(BTN); return b && !b.disabled && !b.matches(PLAIN) ? b : null; };

  /* Свет идёт за курсором, кнопка чуть тянется к нему */
  let cur = null, raf = 0, ev = null;
  const leave = (b) => { b.classList.remove('fx-on'); b.style.removeProperty('--tx'); b.style.removeProperty('--ty'); };
  if (!calm) {
    document.addEventListener('pointermove', (e) => {
      ev = e;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const b = pillOf(ev.target);
        if (b !== cur) { if (cur) leave(cur); cur = b; if (b) b.classList.add('fx-on'); }
        if (!b) return;
        const r = b.getBoundingClientRect();
        const x = ev.clientX - r.left, y = ev.clientY - r.top;
        b.style.setProperty('--gx', x.toFixed(0) + 'px');
        b.style.setProperty('--gy', y.toFixed(0) + 'px');
        const pull = r.width < 64 ? 0.22 : 0.09;
        b.style.setProperty('--tx', Math.max(-7, Math.min(7, (x - r.width / 2) * pull)).toFixed(1) + 'px');
        b.style.setProperty('--ty', Math.max(-5, Math.min(5, (y - r.height / 2) * pull)).toFixed(1) + 'px');
      });
    }, { passive: true });
    document.documentElement.addEventListener('pointerleave', () => { if (cur) leave(cur); cur = null; });
  }

  /* Волна от точки нажатия */
  document.addEventListener('pointerdown', (e) => {
    const b = pillOf(e.target);
    if (!b || calm || e.button) return;
    const r = b.getBoundingClientRect();
    const w = document.createElement('i');
    w.className = 'fx-wave';
    const d = Math.hypot(Math.max(e.clientX - r.left, r.right - e.clientX), Math.max(e.clientY - r.top, r.bottom - e.clientY)) * 2;
    Object.assign(w.style, { width: d + 'px', height: d + 'px', left: e.clientX - r.left - d / 2 + 'px', top: e.clientY - r.top - d / 2 + 'px' });
    const clip = document.createElement('span');
    clip.className = 'fx-clip';
    clip.setAttribute('aria-hidden', 'true');
    clip.append(w);
    // Волне нужна опора: даём её только кнопкам без своей, остальных не сдвигаем.
    if (getComputedStyle(b).position === 'static') { b.style.position = 'relative'; b.dataset.fxPos = '1'; }
    b.append(clip);
    w.animate([{ transform: 'scale(0)', opacity: 0.34 }, { transform: 'scale(1)', opacity: 0 }], { duration: 620, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }).finished.finally(() => { clip.remove(); if (b.dataset.fxPos && !b.querySelector(':scope > .fx-clip')) { b.style.position = ''; delete b.dataset.fxPos; } }).catch(() => {});
  }, { passive: true });

  /* Искры: избранное, «посмотрел», оценка 9–10 */
  function burst(el, { n = 14, colors = ['#ffd76a', '#ff9d4d', '#fff3c9'], far = 46, x = 0.5 } = {}) {
    if (calm || !el?.isConnected) return;
    if (document.body.dataset.theme === 'graphite') colors = ['#ffffff', '#b9b9be', '#6f6f76'];
    else if (document.body.dataset.theme === 'coral') {
      colors = document.body.dataset.coralMode === 'light'
        ? ['#f05a28', '#ff8f61', '#ffc4a8']
        : ['#4a88ff', '#8ec0ff', '#eef2ff'];
    }
    const r = el.getBoundingClientRect();
    const host = document.createElement('div');
    host.className = 'fx-burst';
    host.popover = 'manual';
    host.style.left = r.left + r.width * x + 'px';
    host.style.top = r.top + r.height / 2 + 'px';
    document.body.append(host);
    host.showPopover();
    const jobs = [];
    for (let i = 0; i < n; i++) {
      const p = document.createElement('i');
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5, k = far * (0.6 + Math.random() * 0.7);
      p.style.background = colors[i % colors.length];
      p.style.borderRadius = '3px';
      host.append(p);
      jobs.push(p.animate([
        { transform: 'translate(-50%, -50%) scale(0.2)', opacity: 1 },
        { transform: `translate(${Math.cos(a) * k}px, ${Math.sin(a) * k}px) scale(1) rotate(${a * 90}deg)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${Math.cos(a) * k * 1.15}px, ${Math.sin(a) * k * 1.15 + 18}px) scale(0) rotate(${a * 180}deg)`, opacity: 0 }
      ], { duration: 640 + Math.random() * 220, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' }).finished);
    }
    Promise.allSettled(jobs).then(() => host.remove());
  }
  const spin = (el, frames, ms = 520) => { if (!calm && el) el.animate(frames, { duration: ms, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' }); };
  const POP = [{ transform: 'scale(0.4) rotate(-40deg)' }, { transform: 'scale(1.35) rotate(12deg)', offset: 0.6 }, { transform: 'none' }];
  const NO = [{ transform: 'none' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(5px)' }, { transform: 'translateX(-3px)' }, { transform: 'none' }];

  document.addEventListener('click', (e) => {
    const b = e.target.closest?.('button');
    if (!b || b.disabled) return;
    const wasOn = b.getAttribute('aria-pressed') === 'true';
    if (b.matches('.film-fav, .cover-fav-btn, .film-person-fav, .person-fav, .film-row-act:first-of-type, .film-genre-chip')) {
      if (!wasOn && !b.classList.contains('is-fav')) burst(b);
      requestAnimationFrame(() => spin(b.querySelector('svg') || b, POP));
    } else if (b.matches('.film-watched-btn, .cover-mini-btn:not(:last-of-type), .resume-done-btn')) {
      if (!wasOn) burst(b, { colors: ['#4fd69c', '#9ff0c8', '#ffffff'], n: 10, far: 36 });
    } else if (b.matches('.film-dismiss-btn')) spin(b.querySelector('svg') || b, NO, 320);
    else if (b.matches('.hero-prev-btn')) spin(b.querySelector('svg') || b, [{ transform: 'translateX(0)' }, { transform: 'translateX(-5px)', offset: 0.4 }, { transform: 'translateX(1px)', offset: 0.78 }, { transform: 'translateX(0)' }], 260);
    else if (b.matches('.hero-next-btn')) spin(b.querySelector('svg') || b, [{ transform: 'translateX(0)' }, { transform: 'translateX(5px)', offset: 0.4 }, { transform: 'translateX(-1px)', offset: 0.78 }, { transform: 'translateX(0)' }], 260);
    else if (b.matches('aside nav button[data-page="Настройки"]')) spin(b.querySelector('svg'), [{ transform: 'rotate(0deg) scale(0.92)' }, { transform: 'rotate(120deg) scale(1.12)', offset: 0.65 }, { transform: 'rotate(90deg) scale(1)' }], 420);
    else if (b.matches('aside nav button')) spin(b.querySelector('svg'), [{ transform: 'scale(0.84) rotate(-14deg)' }, { transform: 'scale(1.14) rotate(5deg)', offset: 0.62 }, { transform: 'none' }], 340);
    else if (b.matches('.view-mode-btn')) spin(b.querySelector('svg') || b, POP, 340);
    else if (b.matches('.theme-tones button')) spin(b.querySelector('.theme-dot'), [{ transform: 'scale(0.6) rotate(-55deg)' }, { transform: 'scale(1.32) rotate(16deg)', offset: 0.58 }, { transform: 'none' }], 460);
    else if (b.matches('.coral-mode-toggle')) {
      requestAnimationFrame(() => spin(b.querySelector('.coral-mode-opt svg') && (document.body.dataset.coralMode === 'dark' ? b.querySelector('.is-moon svg') : b.querySelector('.is-sun svg')), [{ transform: 'rotate(-45deg) scale(0.75)' }, { transform: 'rotate(10deg) scale(1.16)', offset: 0.65 }, { transform: 'none' }], 400));
    } else if (b.matches('.catalog-refresh-button')) {
      if (!quiet()) {
        const ico = b.querySelector('svg, .fx-glyph');
        if (ico) spin(ico, [{ transform: 'rotate(0)' }, { transform: 'rotate(360deg)' }], 800);
      } else {
        b.classList.remove('is-kicking');
        void b.offsetWidth;
        b.classList.add('is-kicking');
        setTimeout(() => b.classList.remove('is-kicking'), 640);
      }
    }
  }, true);

  // Оценка: 9 и 10 празднуем
  document.addEventListener('change', (e) => {
    if (!e.target.matches?.('.film-meter-input')) return;
    const v = Number(e.target.value);
    const rail = e.target.closest('.film-rating-meter')?.querySelector('.film-meter-rail');
    if (v >= 9) burst(rail, { x: (v - 1) / 9, n: v === 10 ? 30 : 18, far: v === 10 ? 96 : 64, colors: ['#3fd8f4', '#9b72ff', '#ffd76a', '#ffffff'] });
  });

  /* Колокольчик: качается при наведении и когда пришло новое */
  const ring = (b) => {
    const s = b.querySelector('svg'), bdg = b.querySelector('.notif-bell-badge');
    if (calm || !s) return;
    s.style.transformOrigin = '50% 8%';
    s.animate([0, 18, -15, 11, -7, 4, 0].map((d) => ({ transform: `rotate(${d}deg)` })), { duration: 900, easing: 'ease-out' });
    if (bdg && !bdg.hidden) bdg.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 480, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' });
  };
  const bell = document.querySelector('.notif-bell-btn');
  if (bell) {
    bell.addEventListener('pointerenter', () => ring(bell));
    const badge = bell.querySelector('.notif-bell-badge');
    let last = badge?.textContent || '';
    if (badge) new MutationObserver(() => { if (badge.textContent !== last && !badge.hidden) { last = badge.textContent; ring(bell); } }).observe(badge, { childList: true, attributes: true, characterData: true, subtree: true });
  }

  /* Пилюля выбранной кнопки переезжает к новой, а не мигает */
  const GROUPS = '.taste-summary, #nav, .person-seg, .settings-tabs, .view-mode-switch, .theme-tones, .film-season-tabs, .series-mood-bar, .tv-groups';
  const chosen = (g) => g.querySelector(':scope > [aria-pressed="true"], :scope > [aria-selected="true"], :scope > .active');
  const seen = new Map(); // ключ группы -> прежнее место
  const keyOf = (g) => g.id || g.className.split(' ')[0];
  function slide(g) {
    const b = chosen(g);
    if (!b) return;
    const r = b.getBoundingClientRect();
    if (!r.width) return;
    const k = keyOf(g), was = seen.get(k);
    seen.set(k, { x: r.left, y: r.top, w: r.width, h: r.height, id: b.textContent, b });
    if (calm || quiet() || !was || was.id === b.textContent || Math.abs(was.y - r.top) > 400) return;
    // Кликнули быстрее, чем доехало: та же плашка сворачивает с полпути, второй не бывает
    const late = was.b?.querySelector(':scope > .fx-slide')?.getBoundingClientRect();
    if (late) Object.assign(was, { x: late.left, y: late.top, w: late.width, h: late.height });
    was.b?.fxLand?.();
    b.fxLand?.();
    // Едет сама подложка кнопки в её же цвете и под надписями; раньше сверху ехала чужая рыжая плашка и закрывала соседей
    const cold = [...g.children].find((e) => e.matches('button') && e !== b && e !== was.b); // прежний ещё перекрашивается
    b.style.transition = 'none';
    const skin = getComputedStyle(b), warm = skin.color, face = { backgroundImage: skin.backgroundImage, backgroundColor: skin.backgroundColor, boxShadow: skin.boxShadow };
    const p = document.createElement('i');
    Object.assign(p.style, face);
    p.className = 'fx-slide';
    p.setAttribute('aria-hidden', 'true');
    b.prepend(p);
    b.classList.add('fx-moving');
    const tint = cold ? b.animate([{ color: getComputedStyle(cold).color }, { color: getComputedStyle(cold).color, offset: 0.3 }, { color: warm, offset: 0.62 }, { color: warm }], 420) : null;
    const land = b.fxLand = () => { b.fxLand = null; tint?.cancel(); p.remove(); b.classList.remove('fx-moving'); void b.offsetWidth; b.style.transition = ''; };
    // «Обсидиан»: капля тянется от прежнего пункта к новому и стягивается
    if (document.body.dataset.theme === 'obsidian' && k === 'nav') {
      const dx = was.x - r.left, right = dx + was.w, span = Math.max(r.width, right) - Math.min(0, dx);
      p.animate([
        { transform: `translate(${dx}px, 0) scale(${was.w / r.width}, 1)`, opacity: 1, easing: 'cubic-bezier(0.5, 0, 0.6, 1)' },
        { transform: `translate(${Math.min(0, dx)}px, ${r.height * 0.24}px) scale(${span / r.width}, 0.52)`, opacity: 1, offset: 0.4, easing: 'cubic-bezier(0.3, 1.4, 0.4, 1)' },
        { transform: 'none', opacity: 1 }
      ], { duration: 520 }).finished.then(land, () => {});
      return;
    }
    p.animate([
      { transform: `translate(${was.x - r.left}px, ${was.y - r.top}px) scale(${was.w / r.width}, ${was.h / r.height})`, opacity: 1 },
      { transform: 'none', opacity: 1 }
    ], { duration: 420, easing: 'cubic-bezier(0.3, 1.08, 0.4, 1)' }).finished.then(land, () => {});
  }
  let queued = false;
  const sweep = () => { queued = false; for (const g of document.querySelectorAll(GROUPS)) slide(g); };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(sweep); } };
  document.addEventListener('click', () => { queue(); }, { passive: true });
  queue();

  /* Обложка перелетает в карточку фильма (View Transitions) */
  const film = window.StreamFilm;
  if (film?.open && document.startViewTransition && !calm) {
    const plain = film.open.bind(film);
    let from = null;
    document.addEventListener('click', (e) => {
      const b = e.target.closest?.('.taste-card, .film-row, .hero-visual, .cinema-hero, .person-film, .resume-card');
      from = b ? { img: b.querySelector('.real-poster, .film-row-pic img, .hero-visual img, .person-cover img.is-in, img:not(.hero-backdrop)'), at: performance.now() } : null;
    }, true);
    film.open = (id, ...rest) => {
      const src = from && performance.now() - from.at < 400 ? from.img : null;
      from = null;
      if (!src?.isConnected || document.querySelector('.film-screen[open]')) return plain(id, ...rest);
      src.style.viewTransitionName = 'poster';
      let result;
      const vt = document.startViewTransition(async () => {
        src.style.viewTransitionName = '';
        film.dialog?.classList.add('fx-flown');
        film.dialog?.addEventListener('close', () => film.dialog.classList.remove('fx-flown'), { once: true });
        result = plain(id, ...rest);
        // Ждём обложку в карточке, но не дольше четверти секунды.
        for (let i = 0; i < 16; i++) {
          const im = document.querySelector('.film-screen[open] .film-art img');
          if (im?.complete && im.naturalWidth) { im.style.viewTransitionName = 'poster'; break; }
          await new Promise((r) => setTimeout(r, 15));
        }
      });
      vt.finished.finally(() => {
        const im = document.querySelector('.film-art img');
        if (im) im.style.viewTransitionName = '';
      }).catch(() => {});
      return vt.updateCallbackDone.then(() => result).catch(() => plain(id, ...rest));
    };
  }

  /* Двойной клик по всей шапке: развернуть и вернуть. F11 — на весь экран */
  const NOT = 'button, a, input, select, textarea, label, summary';
  document.addEventListener('dblclick', (e) => {
    if (e.target.closest(NOT) || (document.querySelector('dialog[open]') && e.clientY > 44)) return;
    const head = document.querySelector('main > header');
    const top = head ? head.getBoundingClientRect().bottom + 6 : 90;
    if (e.target.closest('main > header, .brand') || (e.clientY < Math.min(110, Math.max(44, top)))) {
      getSelection()?.removeAllRanges();
      void window.streamWindow?.toggleMaximize?.();
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.code !== 'F11') return;
    e.preventDefault();
    void window.streamWindow?.state?.().then((s) => window.streamWindow.fullscreen(!s.fullscreen)).catch(() => {});
  });

  window.StreamFx = { burst, ring };
})();
