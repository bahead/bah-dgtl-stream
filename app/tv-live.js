// Живые каналы: одни и те же движения на компьютере и на телефоне. Плитка наклоняется за рукой, у логотипа свой трюк по смыслу канала.
(() => {
  'use strict';
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const P = 'perspective(700px) ', f = (transform, offset, more) => ({ transform, ...(offset === undefined ? {} : { offset }), ...more });
  const MOVES = {
    coin: [1050, f(P + 'rotateY(0)'), f(P + 'rotateY(388deg) scale(1.08)', 0.62), f(P + 'rotateY(351deg)', 0.82), f(P + 'rotateY(360deg)')],
    flip: [1000, f(P + 'rotateX(0)'), f(P + 'rotateX(-386deg) scale(1.08)', 0.62), f(P + 'rotateX(-352deg)', 0.82), f(P + 'rotateX(-360deg)')],
    wheel: [1250, f('rotate(0)'), f('rotate(-24deg)', 0.16), f('rotate(382deg) scale(1.1)', 0.7), f('rotate(353deg)', 0.86), f('rotate(360deg)')],
    kick: [900, f('none'), f('translateX(-13%) rotate(-9deg) scale(0.94)', 0.2), f('translate(24%, -12%) rotate(13deg) scale(1.12)', 0.42), f('translateX(-7%) rotate(-4deg)', 0.66), f('translateX(3%)', 0.84), f('none')],
    bounce: [1100, f('none'), f('scale(1.14, 0.8) translateY(8%)', 0.12), f('scale(0.94, 1.1) translateY(-26%)', 0.34), f('scale(1.16, 0.82) translateY(6%)', 0.54), f('scale(0.98, 1.04) translateY(-11%)', 0.72), f('scale(1.05, 0.95)', 0.88), f('none')],
    wipe: [820, f('none'), f('translateX(135%) skewX(-14deg)', 0.4), f('translateX(-135%) skewX(-14deg)', 0.401), f('translateX(7%) skewX(4deg)', 0.78), f('none')],
    lift: [860, f('none'), f('translateY(-135%) scaleY(1.2)', 0.4), f('translateY(135%) scaleY(1.2)', 0.401), f('translateY(-8%) scaleY(0.95)', 0.78), f('none')],
    beat: [1100, f('none'), f('scale(1.24)', 0.14), f('scale(0.95)', 0.28), f('scale(1.18)', 0.42), f('scale(0.97)', 0.58), f('scale(1.08)', 0.72), f('none')],
    jelly: [980, f('none'), f('scale(0.8, 1.24)', 0.18), f('scale(1.22, 0.8)', 0.38), f('scale(0.92, 1.1)', 0.58), f('scale(1.05, 0.96)', 0.78), f('none')],
    swing: [1300, ...[0, 22, -18, 13, -8, 4, 0].map((d) => f(`translateY(-50%) rotate(${d}deg) translateY(50%)`))],
    glitch: [720, f('none'), f('translate(-7%, 3%) skewX(16deg)', 0.12), f('translate(6%, -4%) skewX(-12deg) scale(1.08)', 0.26), f('translate(-4%, -2%) scaleY(1.2)', 0.4), f('translate(8%, 2%) skewX(9deg)', 0.54), f('scale(1.1)', 0.7), f('none')],
    ghost: [1200, f('none', 0, { opacity: 1 }), f('scale(1.5)', 0.36, { opacity: 0 }), f('scale(0.66)', 0.37, { opacity: 0 }), f('scale(1.07)', 0.76, { opacity: 1 }), f('none', 1, { opacity: 1 })],
    dance: [1150, f('none'), f('translateY(-9%) rotate(-13deg)', 0.16), f('rotate(0) scale(1.05, 0.94)', 0.3), f('translateY(-9%) rotate(13deg)', 0.46), f('rotate(0) scale(1.05, 0.94)', 0.62), f('translateY(-6%) rotate(-7deg)', 0.78), f('none')]
  };
  const OWN = { '1tv': 'coin', r1: 'wipe', r24: 'wipe', rk: 'lift', match: 'kick', ntv: 'bounce', '5tv': 'flip', karusel: 'wheel', otr: 'beat', tvc: 'coin', ren: 'glitch', spas: 'ghost', ctc: 'jelly', dom: 'swing', tv3: 'ghost', friday: 'dance', muz: 'beat', tnt: 'jelly', m24: 'lift', iz: 'wipe', zvezda: 'coin', mir: 'wheel', tnt4: 'dance', '2x2': 'flip', subbota: 'bounce' };
  const names = Object.keys(MOVES);
  const moveOf = (ch) => OWN[ch.id] || names[window.StreamTV.hueOf(ch.name) % names.length];
  const busy = new WeakMap();
  // Пока трюк идёт, второй не начинаем: логотип не должен дёргаться на полпути
  function trick(el, name, { loop = false, rate = 1 } = {}) {
    if (calm.matches || !el || busy.get(el)?.playState === 'running') return null;
    const [ms, ...k] = MOVES[name], a = el.animate(k, { duration: ms, easing: 'cubic-bezier(0.45, 0.05, 0.35, 1)', iterations: loop ? Infinity : 1 });
    a.playbackRate = rate; busy.set(el, a);
    return a;
  }

  // face — сама плитка, hit — где ловим руку, mark() — что крутится: логотип или название
  function bind({ hit, face, ch }) {
    const mark = () => face.querySelector('.has-logo img, img.is-in') || (face.matches('.has-logo') ? face.querySelector('img') : null) || face.querySelector('b');
    const name = moveOf(ch);
    let raf = 0;
    const lean = (e) => {
      if (calm.matches || raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        // Меряем неподвижную обёртку: сама плитка уже наклонена, от неё наклон дрожал бы
        const r = face.parentElement.getBoundingClientRect(), x = Math.min(1, Math.max(0, (e.clientX - r.left) / face.offsetWidth)), y = Math.min(1, Math.max(0, (e.clientY - r.top) / face.offsetHeight)), s = face.style;
        s.setProperty('--tv-ry', ((x - 0.5) * 22).toFixed(1) + 'deg'); s.setProperty('--tv-rx', ((0.5 - y) * 18).toFixed(1) + 'deg');
        s.setProperty('--tv-px', ((x - 0.5) * 14).toFixed(1) + 'px'); s.setProperty('--tv-py', ((y - 0.5) * 10).toFixed(1) + 'px');
        s.setProperty('--tv-gx', (x * 100).toFixed(0) + '%'); s.setProperty('--tv-gy', (y * 100).toFixed(0) + '%');
      });
    };
    const rest = () => { cancelAnimationFrame(raf); raf = 0; face.classList.remove('is-live', 'is-down'); for (const n of ['--tv-rx', '--tv-ry', '--tv-px', '--tv-py']) face.style.removeProperty(n); };
    // Наклон ловим всей плиткой вместе со звездой, нажатие только каналом
    face.addEventListener('pointerenter', (e) => { face.classList.add('is-live'); lean(e); if (e.pointerType === 'mouse') trick(mark(), name); });
    face.addEventListener('pointermove', lean, { passive: true });
    hit.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      face.classList.add('is-live', 'is-down'); lean(e);
      if (calm.matches) return;
      const r = face.getBoundingClientRect(), w = document.createElement('i'), d = Math.hypot(r.width, r.height) * 2;
      w.className = 'tv-wave';
      Object.assign(w.style, { width: d + 'px', height: d + 'px', left: e.clientX - r.left - d / 2 + 'px', top: e.clientY - r.top - d / 2 + 'px' });
      (face.querySelector('.tv-go') || face).append(w);
      w.animate([{ transform: 'scale(0)', opacity: 0.55 }, { transform: 'scale(1)', opacity: 0 }], { duration: 700, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' }).finished.finally(() => w.remove());
    }, { passive: true });
    for (const n of ['pointerleave', 'pointercancel']) face.addEventListener(n, rest);
    hit.addEventListener('pointerup', (e) => { face.classList.remove('is-down'); if (e.pointerType !== 'mouse') { trick(mark(), name); setTimeout(rest, 260); } });
    hit.addEventListener('focus', () => { if (hit.matches(':focus-visible')) trick(mark(), name); });
    face.tvTrick = (o) => trick(mark(), name, o);
    return face;
  }

  // Вход: плитки вырастают волной от левого верхнего угла. Масштаб, а не прозрачность: застрявшая анимация не спрячет канал.
  function enter(tiles) {
    if (calm.matches) return;
    tiles.slice(0, 24).forEach((t, i) => t.animate([{ transform: P + 'translateY(34px) rotateX(-38deg) scale(0.72)' }, { transform: P + 'translateY(-5px) rotateX(7deg) scale(1.035)', offset: 0.6 }, { transform: 'none' }], { duration: 620, delay: i * 26, easing: 'cubic-bezier(0.25, 0.8, 0.35, 1)', fill: 'backwards' }));
  }
  // Стена живёт сама: раз в пару секунд один видимый канал показывает свой трюк. Экран скрыт или рука на плитке — тишина.
  let timer = 0;
  function wall(root, sel) {
    clearInterval(timer);
    let last = null;
    timer = setInterval(() => {
      if (!root.isConnected) return clearInterval(timer);
      if (document.hidden || calm.matches || !root.getClientRects().length || root.querySelector('.is-live')) return;
      const see = [...root.querySelectorAll(sel)].filter((t) => { const r = t.getBoundingClientRect(); return t !== last && r.width && r.top > 40 && r.bottom < innerHeight - 40; });
      last = see[Math.floor(Math.random() * see.length)];
      last?.tvTrick?.();
    }, 1900);
  }
  window.StreamTvLive = { bind, enter, wall, trick, moveOf, calm: () => calm.matches };
})();
