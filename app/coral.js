(() => {
  'use strict';
  // Скин «Коралл» по ролику «Lull, after dark» (vault/_refs/2026-12-24_stream-skin-reel): всё вылеплено из одного куска графита,
  // цвет один и он жидкий. Здесь две вещи: живая капля с кадром фильма на главном экране и «доска стекает в каплю и пружинит обратно».
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const mine = () => document.body.dataset.theme === 'coral';
  const isLight = () => document.body.dataset.coralMode === 'light';
  const $ = (s) => document.querySelector(s);

  /* ── Обложка стоит в лунке ровным прямоугольником, вокруг неё течёт лава ── */
  const well = document.createElement('div');
  well.className = 'coral-well';
  well.setAttribute('aria-hidden', 'true');
  const cv = document.createElement('canvas');
  well.append(cv);
  const FRAG = `precision highp float;
uniform vec2 r, half_; uniform vec3 b[5]; uniform float t, has, u_light; uniform sampler2D pic;
float smin(float a, float c, float k) { float h = max(k - abs(a - c), 0.0) / k; return min(a, c) - h * h * k * 0.25; }
float box(vec2 p, vec2 h, float c) { vec2 q = abs(p) - h + c; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - c; }
void main() {
  vec2 q = gl_FragCoord.xy / r, p = (q - 0.5) * vec2(r.x / r.y, 1.0);
  float d = box(p, half_ + 0.02 + 0.007 * sin(p.yx * 9.0 + t * vec2(1.1, 0.9)), 0.075);
  vec3 deepL = vec3(0.941, 0.353, 0.157), softL = vec3(1.0, 0.56, 0.38), paleL = vec3(1.0, 0.74, 0.61);
  vec3 deepD = vec3(0.18, 0.42, 0.96), softD = vec3(0.36, 0.60, 1.0), paleD = vec3(0.62, 0.78, 1.0);
  vec3 deep = mix(deepD, deepL, u_light), soft = mix(softD, softL, u_light), pale = mix(paleD, paleL, u_light);
  float w = exp(-max(d, 0.0) * 14.0) * 0.5, sum = w; vec3 col = mix(deep, soft, clamp(0.5 + p.y, 0.0, 1.0)) * w;
  for (int i = 0; i < 5; i++) {
    float e = length(p - b[i].xy) - b[i].z;
    d = smin(d, e, 0.17);
    float k = exp(-max(e, -0.1) * 14.0); col += (i == 1 ? pale : i == 3 ? soft : deep) * k; sum += k;
  }
  col /= sum;
  float px = 1.5 / r.y, body = smoothstep(px, -px, d);
  // Лава лежит в глубине: в светлом режиме мягкое жемчужное затенение, в тёмном — глубокая тень
  float shade = mix(0.34, 0.16, u_light);
  col *= 1.0 - shade * smoothstep(-0.05, 0.0, d) * clamp(0.5 - p.x + p.y, 0.0, 1.0);
  float inner = box(p, half_, 0.05);
  vec2 uv = p / (half_ * 2.0) + 0.5;
  vec3 shot = texture2D(pic, vec2(uv.x, 1.0 - uv.y)).rgb;
  shot *= 1.0 - mix(0.45, 0.18, u_light) * smoothstep(0.045, 0.0, min(p.x + half_.x, half_.y - p.y));
  col = mix(col, shot, has * smoothstep(px, -px, inner));
  gl_FragColor = vec4(col * body, body);
}`;
  let gl = null, u = {}, raf = 0, last = 0, clock = 3, touched = 0, pace = 1, has = 0, want = 0, shape = 1.78, kick = 0, src = '', aim = null;
  // Капли ходят по краю обложки с безопасным отступом от стенок лунки
  const drops = [[2.45, 0.42, 0.10], [0.62, 0.36, 0.12], [5.55, 0.44, 0.11], [3.95, 0.38, 0.08], [1.7, 0.55, 0.06]];
  const now = drops.map((d) => [0, 0, d[2]]);
  let half = [0.4, 0.3];

  function start() {
    gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: 'low-power' });
    if (!gl) return false;
    const part = (kind, code) => { const s = gl.createShader(kind); gl.shaderSource(s, code); gl.compileShader(s); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, part(gl.VERTEX_SHADER, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }'));
    gl.attachShader(p, part(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error('Коралл: капля не собралась', gl.getProgramInfoLog(p)); gl = null; return false; }
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(p, 'p');
    gl.enableVertexAttribArray(a); gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const n of ['r', 'b', 't', 'has', 'half_', 'pic', 'u_light']) u[n] = gl.getUniformLocation(p, n);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([32, 36, 44, 255]));
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return true;
  }
  function size() {
    const k = Math.min(devicePixelRatio || 1, 1.5), w = Math.round(well.clientWidth * k), h = Math.round(well.clientHeight * k);
    if (!w || !h || (cv.width === w && cv.height === h)) return;
    cv.width = w; cv.height = h; gl.viewport(0, 0, w, h);
  }
  function picture() {
    const img = $('.cinema-hero .hero-backdrop'), s = img?.currentSrc || img?.src || '';
    if (!s || s === src) return;
    src = s;
    if (has <= 0.2) want = 0;
    const im = new Image();
    if (/^https?:/.test(s)) im.crossOrigin = 'anonymous';
    im.onload = () => {
      if (src !== s || !gl) return;
      try { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im); } catch { return; }
      shape = im.naturalWidth / im.naturalHeight; want = 1; kick = 0; touched = performance.now(); wake();
    };
    im.src = s;
  }
  function draw() {
    const a = cv.width / cv.height, W = a * 0.68, H = 0.64, w = shape > W / H ? W : H * shape, to = [w / 2, w / shape / 2];
    half = half.map((v, i) => v + (to[i] - v) * 0.14);
    const edge = (v) => Math.max(-1, Math.min(1, v * 1.3));
    now.forEach((n, i) => {
      const o = drops[i], th = o[0] + Math.sin(clock * (0.32 + i * 0.07) + i * 1.9) * o[1];
      let x = edge(Math.cos(th)) * (half[0] + 0.03), y = edge(Math.sin(th)) * (half[1] + 0.03);
      if (aim) { const dx = aim[0] * a - x, dy = aim[1] - y, g = 0.5 * Math.exp(-(dx * dx + dy * dy) * 7); x += dx * g; y += dy * g; }
      x *= 1 - kick * 0.6; y *= 1 - kick * 0.6;
      const lim = o[2] + 0.02; x = Math.max(-a / 2 + lim, Math.min(a / 2 - lim, x)); y = Math.max(-0.5 + lim, Math.min(0.5 - lim, y)); // лава не уходит за край лунки
      n[0] += (x - n[0]) * 0.13; n[1] += (y - n[1]) * 0.13; n[2] = o[2] * (0.92 + 0.12 * Math.sin(clock * 0.8 + i));
    });
    gl.uniform2f(u.r, cv.width, cv.height); gl.uniform1f(u.t, clock); gl.uniform1f(u.has, has); gl.uniform1f(u.u_light, isLight() ? 1.0 : 0.0); gl.uniform2f(u.half_, half[0], half[1]);
    gl.uniform3fv(u.b, now.flat());
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const seen = () => well.isConnected && well.clientWidth && well.getBoundingClientRect().bottom > 0;
  function tick(time) {
    raf = 0;
    if (!mine() || document.hidden || !seen() || document.querySelector('dialog[open]')) return;
    if (time - last >= 32) {
      const dt = Math.min(0.06, (time - last) / 1000);
      last = time;
      pace += ((time - touched > 25000 ? 0 : 1) - pace) * dt * 1.2;
      clock += dt * pace; kick *= 1 - 2.6 * dt; has += (want - has) * Math.min(1, dt * 5);
      size(); draw();
      if (pace < 0.02 && Math.abs(want - has) < 0.01) return;
    }
    raf = requestAnimationFrame(tick);
  }
  const wake = () => { if (gl && !raf && mine()) { if (calm) { has = want; size(); draw(); } else raf = requestAnimationFrame(tick); } };
  document.addEventListener('pointermove', (e) => {
    if (!gl || !mine()) return;
    touched = performance.now();
    const b = well.isConnected && well.getBoundingClientRect();
    aim = b && e.clientX > b.left && e.clientX < b.right && e.clientY > b.top && e.clientY < b.bottom ? [(e.clientX - b.left) / b.width - 0.5, 0.5 - (e.clientY - b.top) / b.height] : null;
    wake();
  }, { passive: true });
  well.addEventListener('click', (e) => {
    const r = well.getBoundingClientRect();
    if (!r.width) { $('.cinema-hero .hero-secondary')?.click(); return; }
    const x = (e.clientX - r.left) / r.width;
    if (x < 0.25) {
      const prev = $('.cinema-hero .hero-prev-btn, .cinema-hero .hero-switch > button:first-child');
      if (prev) { prev.click(); return; }
    } else if (x > 0.75) {
      const next = $('.cinema-hero .hero-next-btn, .cinema-hero .hero-switch > button:nth-last-child(2)');
      if (next) { next.click(); return; }
    }
    $('.cinema-hero .hero-secondary')?.click();
  });
  document.addEventListener('visibilitychange', wake);
  $('main')?.addEventListener('scroll', wake, { passive: true });

  let hero = null;
  const watchHero = new MutationObserver(() => place());
  function place() {
    const h = $('.cinema-hero');
    if (!mine() || !h) { well.remove(); return; }
    if (hero !== h) { hero = h; watchHero.disconnect(); watchHero.observe(h, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] }); }
    if (well.parentElement !== h) h.append(well);
    if (!gl && !start()) { well.remove(); return; }
    picture(); wake();
  }

  /* ── Доска собирается из одной капли ── */
  const NS = 'http://www.w3.org/2000/svg';
  const defs = document.createElementNS(NS, 'svg');
  defs.setAttribute('width', '0'); defs.setAttribute('height', '0'); defs.style.position = 'absolute'; defs.setAttribute('aria-hidden', 'true');
  // coral-pit / coral-pit-light — жидкая лунка; coral-lava — сплавленная лава
  defs.innerHTML = '<filter id="coral-pit" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation="13"/><feColorMatrix values="0 0 0 0 .078  0 0 0 0 .090  0 0 0 0 .114  0 0 0 24 -10" result="g"/>' +
    '<feGaussianBlur in="g" stdDeviation="8"/><feOffset dx="8" dy="10" result="s1"/><feComposite in="g" in2="s1" operator="out"/><feColorMatrix values="0 0 0 0 .02  0 0 0 0 .03  0 0 0 0 .05  0 0 0 1.15 0" result="dark"/>' +
    '<feGaussianBlur in="g" stdDeviation="6"/><feOffset dx="-6" dy="-7" result="s2"/><feComposite in="g" in2="s2" operator="out"/><feColorMatrix values="0 0 0 0 .26  0 0 0 0 .29  0 0 0 0 .35  0 0 0 .9 0" result="light"/>' +
    '<feMerge><feMergeNode in="g"/><feMergeNode in="light"/><feMergeNode in="dark"/></feMerge></filter>' +
    '<filter id="coral-pit-light" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feGaussianBlur in="SourceAlpha" stdDeviation="13"/><feColorMatrix values="0 0 0 0 .827  0 0 0 0 .859  0 0 0 0 .835  0 0 0 24 -10" result="g"/>' +
    '<feGaussianBlur in="g" stdDeviation="8"/><feOffset dx="7" dy="9" result="s1"/><feComposite in="g" in2="s1" operator="out"/><feColorMatrix values="0 0 0 0 .50  0 0 0 0 .55  0 0 0 0 .52  0 0 0 .82 0" result="dark"/>' +
    '<feGaussianBlur in="g" stdDeviation="6"/><feOffset dx="-6" dy="-7" result="s2"/><feComposite in="g" in2="s2" operator="out"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 .95 0" result="light"/>' +
    '<feMerge><feMergeNode in="g"/><feMergeNode in="light"/><feMergeNode in="dark"/></feMerge></filter>' +
    '<filter id="coral-lava" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="9"/><feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 26 -11"/></filter>';
  document.body.append(defs);
  let busy = false;
  async function melt(whole) {
    if (calm || busy || document.hidden || document.querySelector('dialog[open]')) return;
    busy = true;
    const host = document.createElement('div');
    host.className = 'coral-melt' + (isLight() ? ' is-light' : '');
    const goo = document.createElement('div');
    host.append(goo);
    const main = $('main'), box = main.getBoundingClientRect(), frame = $('.app-frame').getBoundingClientRect();
    if (!whole) host.style.clipPath = `inset(${box.top - frame.top}px ${frame.right - box.right}px ${frame.bottom - box.bottom}px ${box.left - frame.left}px)`;
    $('.app-frame').append(host);
    const c = whole ? [frame.width * 0.5, frame.height * 0.44] : [box.left - frame.left + box.width * 0.42, box.top - frame.top + box.height * 0.4];
    const drop = document.createElement('i');
    goo.append(drop);
    const D = whole ? 120 : 84;
    Object.assign(drop.style, { left: c[0] - D / 2 + 'px', top: c[1] - D / 2 + 'px', width: D + 'px', height: D + 'px', borderRadius: '50%' });
    try {
      await host.animate([{ opacity: 0 }, { opacity: 1 }], { duration: whole ? 160 : 90, fill: 'forwards' }).finished;
      await drop.animate([{ transform: 'scale(0.5, 0.62)' }, { transform: 'scale(1.12, 0.9)' }, { transform: 'scale(0.94, 1.06)' }, { transform: 'none' }], { duration: whole ? 420 : 170, easing: 'ease-out' }).finished;
      const all = [...document.querySelectorAll((whole ? 'aside .brand, #nav, .theme-switch, ' : '') + '.coral-well, main .panel, main .media-cover, main .family-pic, main .resume-card, main .history-poster-card')];
      const spots = all.map((e) => [e.getBoundingClientRect(), getComputedStyle(e).borderRadius]).filter(([r]) => r.width > 30 && r.height > 24 && r.bottom > 0 && r.top < frame.bottom && r.right > 0).slice(0, 26);
      const jobs = spots.map(([r, round], i) => {
        const p = document.createElement('i'), x = r.left - frame.left, y = r.top - frame.top;
        Object.assign(p.style, { left: x + 'px', top: y + 'px', width: r.width + 'px', height: r.height + 'px', borderRadius: round });
        goo.append(p);
        const from = `translate(${c[0] - x - r.width / 2}px, ${c[1] - y - r.height / 2}px) scale(${D * 0.7 / r.width}, ${D * 0.7 / r.height})`;
        return p.animate([{ transform: from }, { transform: 'none' }], { duration: whole ? 620 : 380, delay: Math.min(i, 9) * (whole ? 22 : 10), easing: 'cubic-bezier(0.34, 1.32, 0.5, 1)', fill: 'both' }).finished;
      });
      drop.animate([{ transform: 'none' }, { transform: 'scale(0)' }], { duration: whole ? 380 : 220, fill: 'forwards', easing: 'ease-in' });
      await Promise.all(jobs);
      await host.animate([{ opacity: 1 }, { opacity: 0 }], { duration: whole ? 240 : 150, fill: 'forwards' }).finished;
    } catch {} finally { host.remove(); busy = false; }
  }
  // Переключение разделов и кнопок — чистое и мгновенное, без дёргающего оверлея melt и рыжей полоски pour.
  function pour() {}

  /* «Смотреть» — единственная залитая кнопка: лунка пуста, пока видео ищется, и наполняется, когда нашлось */
  const PLAY = '.hero-play, .cover-watch-btn, .film-play';
  let queued = false;
  function fill() {
    queued = false;
    for (const b of document.querySelectorAll(PLAY)) {
      const ready = mine() && !b.disabled && !b.classList.contains('film-wait-ru-btn') && /Смотреть|Продолжить/.test(b.textContent), had = b.classList.contains('is-lava');
      if (ready === had) continue;
      b.classList.toggle('is-lava', ready);
      if (!calm && ready && b.matches('.film-play')) pour(b, 'on');
    }
  }
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(fill); } };
  new MutationObserver((list) => { if (mine() && list.some((m) => !m.target.closest?.('.coral-run, .eq-stage, .player-controls'))) later(); }).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['disabled'] });

  /* ── Актёры: лава перетекает к тому, на кого навёл, и по дороге сплавляет соседей ── */
  function flow(row, pic) {
    let f = row.querySelector(':scope > .coral-flow');
    if (!f) { f = document.createElement('div'); f.className = 'coral-flow'; f.setAttribute('aria-hidden', 'true'); f.append(document.createElement('i'), document.createElement('i')); row.prepend(f); }
    const o = f.getBoundingClientRect(), r = pic.getBoundingClientRect(), [head, tail] = f.children, x = r.left - o.left, y = r.top - o.top;
    const first = !f.classList.contains('is-on');
    if (first) f.style.transition = 'none', head.style.transition = tail.style.transition = 'none';
    Object.assign(head.style, { width: r.width + 14 + 'px', height: r.height + 14 + 'px', transform: `translate(${x - 7}px, ${y - 7}px)` });
    Object.assign(tail.style, { width: '58px', height: '58px', transform: `translate(${x + r.width / 2 - 29}px, ${y + r.height / 2 - 29}px)` });
    if (first) { void f.offsetWidth; f.style.transition = head.style.transition = tail.style.transition = ''; }
    f.classList.add('is-on');
  }
  document.addEventListener('pointerover', (e) => {
    if (!mine()) return;
    const face = e.target.closest?.('.film-face'), row = face?.closest('.film-cast-row'), pic = face?.querySelector('.film-face-pic');
    for (const f of document.querySelectorAll('.coral-flow.is-on')) if (f.parentElement !== row && !f.parentElement.contains(e.target)) f.classList.remove('is-on');
    if (row && pic) flow(row, pic);
  }, { passive: true });

  /* Нажатие держим не меньше 130 мс: быстрый клик тоже успевает провалиться и выстрелить обратно */
  document.addEventListener('pointerdown', (e) => {
    const b = mine() && !e.button && e.target.closest?.('button, summary, .film-tool-pill');
    if (!b || b.disabled) return;
    const at = performance.now();
    b.classList.add('lx-in');
    const up = () => { removeEventListener('pointerup', up, true); removeEventListener('pointercancel', up, true); setTimeout(() => b.classList.remove('lx-in'), Math.max(0, 130 - (performance.now() - at))); };
    addEventListener('pointerup', up, true);
    addEventListener('pointercancel', up, true);
  }, { passive: true, capture: true });

  /* Меню: одна плашка лавы перетекает к выбранному пункту, вытягиваясь по дороге */
  const nav = $('#nav'), lava = document.createElement('i');
  lava.className = 'nav-lava';
  lava.setAttribute('aria-hidden', 'true');
  function glide() {
    const b = mine() && nav?.querySelector('button.active');
    // прежний пункт ещё перекрашивается, цвет покоя берём у другого
    if (!b || !b.offsetWidth) { lava.remove(); return; }
    const from = lava.isConnected ? lava.getBoundingClientRect() : null;
    if (!from) nav.prepend(lava);
    const css = { left: b.offsetLeft + 'px', top: b.offsetTop + 'px', width: b.offsetWidth + 'px', height: b.offsetHeight + 'px' };
    if (from && lava.style.top === css.top && lava.style.width === css.width) return;
    lava.getAnimations().forEach((a) => a.cancel());
    Object.assign(lava.style, css);
    if (!from || calm) { lava.last = b; return; }
    const to = lava.getBoundingClientRect(), d = from.top + from.height / 2 - to.top - to.height / 2;
    if (Math.abs(d) < 2) return;
    const long = Math.min(0.55, Math.abs(d) / to.height * 0.16);
    lava.animate([
      { transform: `translateY(${d}px)`, easing: 'cubic-bezier(0.45, 0, 0.7, 0.6)' },
      { transform: `translateY(${d * 0.42}px) scale(0.965, ${1 + long})`, offset: 0.38, easing: 'cubic-bezier(0.2, 0.6, 0.3, 1)' },
      { transform: `translateY(${-Math.sign(d) * 1.5}px) scale(1.012, 0.965)`, offset: 0.74, easing: 'ease-in-out' },
      { transform: 'none' }
    ], { duration: 460 });
    // Надпись белеет, когда лава уже под ней, а не заранее на белом
    const cold = [...nav.querySelectorAll('button')].find((e) => e !== b && e !== lava.last), ink = cold && getComputedStyle(cold).color;
    if (ink) for (const e of b.children) e.animate([{ color: ink }, { color: ink, offset: 0.42 }, { color: '#fff', offset: 0.66 }, { color: '#fff' }], 460);
    lava.last = b;
  }
  if (nav) { new MutationObserver(glide).observe(nav, { subtree: true, attributes: true, attributeFilter: ['class'] }); new ResizeObserver(glide).observe(nav); }

  let was = '', wasMode = '';
  function sync() {
    const t = document.body.dataset.theme;
    const m = document.body.dataset.coralMode || 'light';
    if (t === was && m === wasMode) return;
    const themeChanged = t !== was;
    const modeChanged = !themeChanged && m !== wasMode;
    was = t;
    wasMode = m;
    place();
    fill();
    glide();
    if (t === 'coral') {
      if (gl) { touched = performance.now(); wake(); }
    }
  }
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'data-coral-mode'] });
  const root = $('main');
  if (root) new MutationObserver(() => { if (mine() && (!hero?.isConnected || !well.isConnected)) place(); }).observe(root, { childList: true, subtree: true });
  sync();
})();
