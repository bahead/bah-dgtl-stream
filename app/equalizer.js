(() => {
  'use strict';
  // Оценка 1–10 эквалайзером, как в MIRA VALE HUB: тонкие столбики вокруг средней линии, горят слева направо до оценки.
  // Мышь поднимает столбики под собой, нажатие пускает волну от точки, осколки столбиков разлетаются во все стороны.
  // Зовёт film-screen.js: const q = StreamEqualizer.mount(box); q.set(9, true); q.preview(7, 0.65); q.preview(null).
  const N = 70, PER = N / 10, PAD = 64;
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgb = (css, back) => { probe.clearRect(0, 0, 1, 1); probe.fillStyle = back; probe.fillStyle = css; probe.fillRect(0, 0, 1, 1); return [...probe.getImageData(0, 0, 1, 1).data].slice(0, 3); };
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

  function mount(box) {
    const cv = document.createElement('canvas');
    cv.className = 'eq-canvas';
    cv.setAttribute('aria-hidden', 'true');
    box.append(cv);
    const g = cv.getContext('2d');
    // У каждого столбика свой характер: рост, темп и фаза
    const bars = Array.from({ length: N }, (_, i) => ({ k: 0.42 + 0.58 * Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.61 + 1)), f: 1.5 + (i * 7 % 5) * 0.34, p: i * 0.9, h: 0.06, v: 0, on: 0 }));
    let w = 0, h = 0, val = 0, ghost = null, at = null, waves = [], bits = [], raf = 0, last = 0, clock = 0, seen = true, from = [150, 150, 170], to = from, dim = from, low = from, gold = from;

    const paintColors = () => {
      const s = getComputedStyle(box);
      from = rgb(s.getPropertyValue('--eq-from'), '#9b72ff');
      to = rgb(s.getPropertyValue('--eq-to'), '#38e8ff');
      low = rgb(s.getPropertyValue('--eq-low'), '#e55365');
      gold = rgb(s.getPropertyValue('--crown'), '#ffd35c');
      dim = rgb(s.getPropertyValue('--subtle'), '#6c6c72');
    };
    const size = () => {
      const k = Math.min(devicePixelRatio || 1, 2);
      w = box.clientWidth; h = box.clientHeight;
      if (!w || !h) return;
      cv.width = Math.round((w + PAD * 2) * k); cv.height = Math.round((h + PAD * 2) * k);
      cv.style.width = w + PAD * 2 + 'px'; cv.style.height = h + PAD * 2 + 'px';
      g.setTransform(k, 0, 0, k, PAD * k, PAD * k);
      paintColors();
      wake();
    };
    const x = (i) => (i + 0.5) * w / N;
    // Цвет по ходу шкалы: приглушённый → цвет скина → яркий, последний десяток золотой
    const tone = (i) => { const p = i / (N - 1); return p < 0.45 ? mix(low, from, p / 0.45) : p < 0.88 ? mix(from, to, (p - 0.45) / 0.43) : mix(to, gold, Math.min(1, (p - 0.88) / 0.05)); };

    function frame(t) {
      raf = 0;
      if (!cv.isConnected) return stop();
      const dt = Math.min(0.033, (t - last) / 1000 || 0.016), cur = ghost ?? val;
      last = t; clock += dt; t /= 1000;
      const loud = cur ? 0.62 + 0.38 * cur / 10 : 0.2;
      bars.forEach((b, i) => {
        const lit = i < cur * PER;
        b.on += ((lit ? 1 : 0) - b.on) * Math.min(1, dt * 14);
        // Слева тихо и узко, к десятке столбики в полный рост; дышат неровно, каждый в своём темпе
        const rise = 0.16 + 0.84 * ((i + 1) / N) ** 1.25;
        let goal = lit ? rise * (0.55 + 0.45 * b.k) * loud * (0.7 + 0.3 * Math.sin(clock * b.f * 2 + b.p) * (0.6 + 0.4 * Math.sin(clock * 0.9 + i * 0.35))) : 0.03 + 0.05 * rise;
        if (at !== null) goal += 0.42 * Math.exp(-(((i + 0.5) / N - at) ** 2) / 0.0016); // горб под мышью
        for (const s of waves) { const d = Math.abs(i / N - s.x), p = (t - s.t) * 1.5; if (p > d && p - d < 0.12) b.v += s.power * (1 - d * 0.6) * dt; }
        b.v += ((Math.min(1, goal) - b.h) * 210 - b.v * 15) * dt; // пружина с перелётом
        b.h = Math.max(0.03, Math.min(1.25, b.h + b.v * dt));
      });
      waves = waves.filter((s) => t - s.t < 1);
      bits = bits.filter((p) => (p.life -= dt / p.long) > 0);
      for (const p of bits) { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 1 - 2.4 * dt; p.vy *= 1 - 2.4 * dt; p.a += p.spin * dt; }
      draw();
      if (seen && !document.hidden && !still.matches) raf = requestAnimationFrame(frame);
    }
    function draw() {
      const mid = h / 2, thick = Math.max(2, Math.min(4, w / N * 0.42));
      g.clearRect(-PAD, -PAD, w + PAD * 2, h + PAD * 2);
      g.lineCap = 'round'; g.lineWidth = thick;
      bars.forEach((b, i) => {
        const half = Math.max(0.6, b.h * (h - thick) / 2);
        g.strokeStyle = css(mix(dim, tone(i), b.on), 0.3 + 0.7 * b.on);
        g.lineWidth = thick * (0.7 + 0.6 * i / N);
        g.beginPath(); g.moveTo(x(i), mid - half); g.lineTo(x(i), mid + half); g.stroke();
      });
      for (const p of bits) {
        const dx = Math.cos(p.a) * p.len / 2, dy = Math.sin(p.a) * p.len / 2;
        g.strokeStyle = css(p.c, Math.min(1, p.life * 1.6)); g.lineWidth = thick * (0.5 + p.life * 0.5);
        g.beginPath(); g.moveTo(p.x - dx, p.y - dy); g.lineTo(p.x + dx, p.y + dy); g.stroke();
      }
    }
    const wake = () => { if (!raf && w) { last = performance.now(); raf = requestAnimationFrame(frame); } };

    function boom(v) {
      const cx = (v - 0.5) / 10, t = performance.now() / 1000, px = cx * w, mid = h / 2;
      waves.push({ x: cx, t, power: 60 + v * 14 });
      if (still.matches || document.body.dataset.theme === 'coral') return;
      // Осколки: больше балл — больше и дальше
      const n = 8 + v * 5;
      for (let i = 0; i < n; i++) {
        const near = bars[Math.max(0, Math.min(N - 1, Math.round(cx * N + (Math.random() - 0.5) * (6 + v * 3))))], j = bars.indexOf(near);
        const a = i / n * 6.283 + Math.random() * 0.3, speed = (90 + v * 26) * (0.45 + Math.random() * 0.8);
        bits.push({ x: x(j), y: mid + (Math.random() - 0.5) * near.h * h, vx: Math.cos(a) * speed + (x(j) - px) * 1.4, vy: Math.sin(a) * speed * 0.8, a, spin: (Math.random() - 0.5) * 9, len: 5 + Math.random() * 11, long: 0.55 + Math.random() * 0.5, life: 1, c: tone(j) });
      }
    }

    const ro = new ResizeObserver(() => requestAnimationFrame(size)), io = new IntersectionObserver((r) => { seen = r[0].isIntersecting; if (seen) wake(); });
    const skin = new MutationObserver(() => { paintColors(); wake(); });
    ro.observe(box); io.observe(box); skin.observe(document.body, { attributes: true, attributeFilter: ['data-theme'] });
    document.addEventListener('visibilitychange', wake);
    function stop() { ro.disconnect(); io.disconnect(); skin.disconnect(); document.removeEventListener('visibilitychange', wake); }
    return {
      set(v, pop) { val = v || 0; ghost = null; paintColors(); if (pop && val) boom(val); wake(); },
      preview(v, pos = null) { ghost = v; at = pos; paintColors(); wake(); }
    };
  }
  window.StreamEqualizer = { mount };
})();
