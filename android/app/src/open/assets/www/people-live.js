// Живые люди: портрет наклоняется за рукой и проминается, корона падает на голову, звезда вспыхивает на лице. Одно на компьютер и телефон.
(() => {
  'use strict';
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), NS = 'http://www.w3.org/2000/svg';
  const CROWN = 'M4.1 20.4a1 1 0 0 1-1-.86L1.7 8.1a.8.8 0 0 1 1.26-.76l4.5 3.2 3.86-6.2a.8.8 0 0 1 1.36 0l3.86 6.2 4.5-3.2a.8.8 0 0 1 1.26.76l-1.4 11.44a1 1 0 0 1-1 .86z', STAR = 'M12 2.6l2.9 5.9 6.5 1-4.7 4.6 1.1 6.5L12 17.5l-5.8 3.1 1.1-6.5L2.6 9.5l6.5-1z';
  const P = 'perspective(420px) ';

  // Наклон, свет за рукой и волна нажатия. pic — сам портрет, hit — где ловим руку
  function bind(pic, hit = pic) {
    if (pic.dataset.live) return pic;
    pic.dataset.live = '1';
    pic.classList.add('pl-pic');
    let raf = 0;
    const lean = (e) => {
      if (calm.matches || raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const r = hit.getBoundingClientRect(), x = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)), s = pic.style;
        s.setProperty('--pl-ry', ((x - 0.5) * 30).toFixed(1) + 'deg'); s.setProperty('--pl-rx', ((0.5 - y) * 24).toFixed(1) + 'deg');
        s.setProperty('--pl-px', ((0.5 - x) * 9).toFixed(1) + 'px'); s.setProperty('--pl-py', ((0.5 - y) * 7).toFixed(1) + 'px');
        s.setProperty('--pl-gx', (x * 100).toFixed(0) + '%'); s.setProperty('--pl-gy', (y * 100).toFixed(0) + '%');
      });
    };
    const rest = () => { cancelAnimationFrame(raf); raf = 0; pic.classList.remove('is-near', 'is-in'); for (const n of ['--pl-rx', '--pl-ry', '--pl-px', '--pl-py']) pic.style.removeProperty(n); };
    hit.addEventListener('pointerenter', (e) => { pic.classList.add('is-near'); lean(e); });
    hit.addEventListener('pointermove', lean, { passive: true });
    hit.addEventListener('pointerleave', rest); hit.addEventListener('pointercancel', rest);
    pic.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      pic.classList.add('is-near', 'is-in'); lean(e);
      if (calm.matches) return;
      const r = pic.getBoundingClientRect(), w = document.createElement('i'), d = Math.hypot(r.width, r.height) * 2;
      w.className = 'pl-wave'; Object.assign(w.style, { width: d + 'px', height: d + 'px', left: e.clientX - r.left - d / 2 + 'px', top: e.clientY - r.top - d / 2 + 'px' });
      pic.append(w);
      w.animate([{ transform: 'scale(0)', opacity: 0.7 }, { transform: 'scale(1)', opacity: 0 }], { duration: 620, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' }).finished.finally(() => w.remove());
    }, { passive: true });
    pic.addEventListener('pointerup', (e) => { pic.classList.remove('is-in'); if (e.pointerType !== 'mouse') setTimeout(rest, 240); });
    return pic;
  }

  // Награда живёт поверх экрана, а не внутри карточки: список может перерисоваться, пока корона летит
  function award(pic, level) {
    const r = pic.getBoundingClientRect();
    if (calm.matches || !r.width || r.bottom < 0 || r.top > innerHeight) return;
    const size = Math.max(26, Math.min(96, r.width * (level === 2 ? 0.74 : 0.62)));
    const v = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
    v.setAttribute('viewBox', '0 0 24 24'); v.setAttribute('aria-hidden', 'true'); p.setAttribute('d', level === 1 ? STAR : CROWN);
    v.innerHTML = '<defs><linearGradient id="pl-gold" x1="0" y1="0" x2="0.35" y2="1"><stop offset="0" stop-color="#fff0b0"/><stop offset="0.42" stop-color="#ffc530"/><stop offset="1" stop-color="#ef8a10"/></linearGradient></defs>'; v.append(p);
    v.setAttribute('class', 'pl-award' + (level === 1 ? ' is-star' : ''));
    Object.assign(v.style, { width: size + 'px', height: size + 'px', left: r.left + r.width / 2 - size / 2 + 'px', top: (level === 1 ? r.top + r.height / 2 - size / 2 : r.top - size * 0.42) + 'px' });
    // Верхний слой: поверх карточки фильма, экрана актёра и всплывающей плитки
    const layer = document.createElement('div');
    layer.className = 'pl-layer'; layer.popover = 'manual'; layer.append(v); document.body.append(layer); layer.showPopover();
    const off = level === 0, ease = { easing: 'linear' };
    const keys = off
      ? [{ transform: 'none', opacity: 1 }, { transform: 'translateY(-14px) rotate(-14deg)', opacity: 1, offset: 0.25 }, { transform: `translate(${size * 0.9}px, ${r.height}px) rotate(150deg) scale(0.6)`, opacity: 0 }]
      : level === 2
        ? [{ transform: `translateY(${-size * 1.9}px) rotate(-28deg) scale(1.5)`, opacity: 0, easing: 'cubic-bezier(0.5, 0, 0.9, 0.6)' }, { opacity: 1, offset: 0.12 }, { transform: 'translateY(6px) rotate(4deg) scale(1.12, 0.78)', offset: 0.34, easing: 'cubic-bezier(0.2, 0.7, 0.4, 1)' }, { transform: `translateY(${-size * 0.34}px) rotate(-7deg) scale(0.97, 1.08)`, offset: 0.48, easing: 'cubic-bezier(0.5, 0, 0.9, 0.7)' }, { transform: 'translateY(3px) rotate(2deg) scale(1.05, 0.92)', offset: 0.6 }, { transform: 'none', opacity: 1, offset: 0.7 }, { transform: 'none', opacity: 1, offset: 0.88 }, { transform: 'scale(0.5)', opacity: 0 }]
        : [{ transform: 'scale(0) rotate(-150deg)', opacity: 1, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' }, { transform: 'scale(1.35) rotate(16deg)', offset: 0.34 }, { transform: 'scale(0.92) rotate(-5deg)', offset: 0.5 }, { transform: 'scale(1)', opacity: 1, offset: 0.62 }, { transform: 'scale(1)', opacity: 1, offset: 0.76 }, { transform: 'scale(0.3)', opacity: 0 }];
    v.animate(keys, { duration: off ? 620 : level === 2 ? 1250 : 940, ...ease }).finished.finally(() => layer.remove());
    const hitAt = off ? 0 : level === 2 ? 425 : 120;
    pic.animate(off ? [{ scale: 1 }, { scale: 0.95 }, { scale: 1 }] : [{ scale: '1 1', translate: '0 0' }, { scale: '1.12 0.84', translate: '0 7%', offset: 0.22 }, { scale: '0.94 1.09', translate: '0 -5%', offset: 0.48 }, { scale: '1.03 0.98', offset: 0.72 }, { scale: '1 1', translate: '0 0' }], { duration: 620, delay: hitAt, easing: 'ease-out' });
    if (!off) setTimeout(() => { if (pic.isConnected) window.StreamFx?.burst?.(pic, { n: level === 2 ? 30 : 16, far: Math.max(70, r.width * 1.1), colors: level === 2 ? ['#ffd76a', '#ffb52e', '#fff3c9', '#ffffff'] : ['#7fb4ff', '#ffd76a', '#ffffff'] }); }, hitAt);
  }

  // Отметили человека где угодно: награду получает каждое его лицо на экране
  addEventListener('stream-award', (e) => {
    const { name, level, was } = e.detail || {}, same = window.BAHTaste?.matchPerson || ((a, b) => a === b);
    const all = [...document.querySelectorAll('[data-face]')].filter((p) => p.getClientRects().length && same(p.dataset.face, name));
    const top = all.filter((p) => p.closest('[popover]'));
    for (const p of (top.length ? top : all).slice(0, 2)) award(p, level > was ? level : 0);
  });
  window.StreamPeopleLive = { bind, award };
})();
