(() => {
  'use strict';

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  const activeSprings = new Map();
  let rafId = 0;

  function tickSprings() {
    let anyActive = false;
    for (const [el, s] of activeSprings.entries()) {
      if (!el.isConnected) {
        activeSprings.delete(el);
        continue;
      }
      s.rx += (s.trx - s.rx) * 0.18;
      s.ry += (s.try - s.ry) * 0.18;
      s.mx += (s.tmx - s.mx) * 0.22;
      s.my += (s.tmy - s.my) * 0.22;

      el.style.setProperty('--rx', s.rx.toFixed(2) + 'deg');
      el.style.setProperty('--ry', s.ry.toFixed(2) + 'deg');
      el.style.setProperty('--mx', s.mx.toFixed(1) + '%');
      el.style.setProperty('--my', s.my.toFixed(1) + '%');

      const settled =
        !s.hover &&
        Math.abs(s.rx) < 0.04 &&
        Math.abs(s.ry) < 0.04;

      if (settled) {
        el.style.removeProperty('--rx');
        el.style.removeProperty('--ry');
        el.style.removeProperty('--mx');
        el.style.removeProperty('--my');
        activeSprings.delete(el);
      } else {
        anyActive = true;
      }
    }
    if (anyActive) {
      rafId = requestAnimationFrame(tickSprings);
    } else {
      rafId = 0;
    }
  }

  function ensureSpring(el) {
    let s = activeSprings.get(el);
    if (!s) {
      s = { rx: 0, ry: 0, mx: 50, my: 30, trx: 0, try: 0, tmx: 50, tmy: 30, hover: true };
      activeSprings.set(el, s);
    }
    return s;
  }

  function kickRaf() {
    if (!rafId) rafId = requestAnimationFrame(tickSprings);
  }

  if (!reducedMotion) {
    document.addEventListener(
      'pointermove',
      (e) => {
        if (document.querySelector('dialog[open]')) return;
        const target = e.target?.closest?.('.taste-list[data-layout="grid"] .media-cover, .hero-visual');
        if (!target) return;
        const rect = target.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const nx = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
        const ny = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));

        const s = ensureSpring(target);
        s.hover = true;
        s.trx = (0.5 - ny) * 7;
        s.try = (nx - 0.5) * 9;
        s.tmx = nx * 100;
        s.tmy = ny * 100;
        kickRaf();
      },
      { passive: true }
    );

    document.addEventListener(
      'pointerout',
      (e) => {
        if (document.querySelector('dialog[open]')) return;
        const target = e.target?.closest?.('.taste-list[data-layout="grid"] .media-cover, .hero-visual');
        if (!target) return;
        if (e.relatedTarget && target.contains(e.relatedTarget)) return;
        const s = activeSprings.get(target);
        if (!s) return;
        s.hover = false;
        s.trx = 0;
        s.try = 0;
        s.tmx = 50;
        s.tmy = 30;
        kickRaf();
      },
      { passive: true }
    );
  }

  function applyStagger() {
    if (reducedMotion) return;
    const cards = document.querySelectorAll('#taste .taste-list[data-layout="grid"] .taste-card');
    for (let i = 0; i < cards.length && i < 14; i++) {
      const c = cards[i];
      if (!c.hasAttribute('data-stagger')) {
        c.dataset.stagger = String(i);
        c.style.setProperty('--stagger', String(i));
      }
    }
  }

  const tasteRoot = document.getElementById('taste');
  if (tasteRoot && !reducedMotion) {
    let staggerScheduled = false;
    const obs = new MutationObserver((mutations) => {
      if (staggerScheduled) return;
      const relevant = mutations.some((m) =>
        [...m.addedNodes].some((n) => n.nodeType === 1 && (n.classList?.contains('taste-card') || n.classList?.contains('taste-list')))
      );
      if (!relevant) return;
      staggerScheduled = true;
      queueMicrotask(() => {
        staggerScheduled = false;
        applyStagger();
      });
    });
    const listRoot = tasteRoot.querySelector('.taste-list');
    obs.observe(listRoot || tasteRoot, { childList: true, subtree: !listRoot });
    applyStagger();
  }

  window.addEventListener('stream-catalog-refresh', applyStagger);
})();
