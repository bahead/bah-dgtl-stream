(() => {
  'use strict';
  // Фон скина «Обсидиан»: тёмное жидкое стекло со светло-голубым (циан/лёд) светом. Мышь оставляет след, нажатие — круги.
  // Видеокарту бережём: картинка маленькая и растянута, 30 кадров, через 25 секунд без мыши поток замирает.
  // В других скинах, под открытой карточкой и под плеером не рисует ничего.
  const frame = document.querySelector('.app-frame');
  if (!frame) return;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cv = document.createElement('canvas');
  cv.className = 'liquid';
  cv.setAttribute('aria-hidden', 'true');
  let gl = null, u = {}, raf = 0, last = 0, clock = 40, pace = 1, touched = performance.now(), mouse = [0.5, 0.8], aim = [0.5, 0.8], stir = 0, drops = [];

  const FRAG = `precision highp float;
uniform vec2 r; uniform float t; uniform vec2 m; uniform float s; uniform vec3 d[4];
float field(vec2 q) {
  vec2 a = vec2(r.x / r.y, 1.0), p = q * a * 2.1;
  vec2 away = (q - m) * a;
  p += away * s * 1.6 * exp(-dot(away, away) * 26.0);
  for (int i = 1; i < 6; i++) { float k = float(i); p += 0.62 / k * sin(k * 1.25 * p.yx + t * (0.16 + 0.03 * k) + vec2(1.7, 4.2) * k); }
  float h = 0.5 + 0.5 * sin(p.x * 1.15 + p.y * 0.8);
  for (int i = 0; i < 4; i++) { float g = d[i].z, l = length((q - d[i].xy) * a); h += 0.16 * sin(l * 46.0 - g * 13.0) * exp(-l * 5.0 - g * 2.2) * step(l, g * 0.55 + 0.02) * step(0.0, g); }
  return h;
}
void main() {
  vec2 q = gl_FragCoord.xy / r; float e = 0.006, h = field(q);
  vec3 n = normalize(vec3((h - field(q + vec2(e, 0.0))) / e, (h - field(q + vec2(0.0, e))) / e, 3.4));
  float edge = pow(1.0 - n.z, 1.6);
  float cyan = pow(max(dot(n, normalize(vec3(-0.62, 0.55, 0.62))), 0.0), 11.0), ice = pow(max(dot(n, normalize(vec3(0.78, -0.18, 0.52))), 0.0), 18.0);
  vec3 c = vec3(0.014, 0.024, 0.038) + vec3(0.24, 0.84, 1.0) * (cyan * 0.78 + edge * 0.16) + vec3(0.68, 0.95, 1.0) * ice * 0.56;
  c += vec3(1.0) * pow(cyan, 5.0) * 0.30;
  // Под текстом темнее, свет живёт у краёв и сверху
  float quiet = smoothstep(0.1, 0.95, length((q - vec2(0.5, 0.36)) * vec2(1.05, 1.25)));
  c *= mix(0.42, 1.0, quiet);
  c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.99, 78.23))) * 43758.5) - 0.5) / 160.0;
  gl_FragColor = vec4(c, 1.0);
}`;

  function start() {
    gl = cv.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
    if (!gl) return false;
    const make = (kind, src) => { const s = gl.createShader(kind); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const p = gl.createProgram();
    gl.attachShader(p, make(gl.VERTEX_SHADER, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }'));
    gl.attachShader(p, make(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error('Обсидиан: фон не собрался', gl.getProgramInfoLog(p)); gl = null; return false; }
    gl.useProgram(p);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(p, 0, 'p');
    gl.vertexAttribPointer(gl.getAttribLocation(p, 'p'), 2, gl.FLOAT, false, 0, 0);
    for (const n of ['r', 't', 'm', 's', 'd']) u[n] = gl.getUniformLocation(p, n);
    return true;
  }
  function size() {
    const w = frame.clientWidth, h = frame.clientHeight, k = Math.min(1, 620 / Math.max(w, 1));
    if (!w || !h) return;
    cv.width = Math.round(w * k); cv.height = Math.round(h * k);
    gl.viewport(0, 0, cv.width, cv.height);
  }
  function draw() {
    gl.uniform2f(u.r, cv.width, cv.height);
    gl.uniform1f(u.t, clock);
    gl.uniform2f(u.m, mouse[0], mouse[1]);
    gl.uniform1f(u.s, stir);
    gl.uniform3fv(u.d, Array.from({ length: 4 }, (_, i) => drops[i] || [0, 0, -1]).flat());
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const mine = () => document.body.dataset.theme === 'obsidian';
  function tick(now) {
    raf = 0;
    if (!mine() || document.hidden || document.querySelector('dialog[open]')) return;
    if (now - last >= 32) {
      const dt = Math.min(0.06, (now - last) / 1000);
      last = now;
      pace += ((now - touched > 25000 ? 0 : 1) - pace) * dt * 1.2;
      clock += dt * pace;
      stir *= 1 - 1.8 * dt;
      mouse = mouse.map((v, i) => v + (aim[i] - v) * Math.min(1, dt * 7));
      drops = drops.map(([x, y, a]) => [x, y, a + dt]).filter((p) => p[2] < 2.4);
      draw();
      if (pace < 0.02 && !drops.length) return;
    }
    raf = requestAnimationFrame(tick);
  }
  const wake = () => { if (gl && !raf && !calm && mine()) raf = requestAnimationFrame(tick); };
  const at = (e) => { const b = frame.getBoundingClientRect(); return [(e.clientX - b.left) / b.width, 1 - (e.clientY - b.top) / b.height]; };
  document.addEventListener('pointermove', (e) => { if (!gl || !mine()) return; touched = performance.now(); aim = at(e); stir = Math.min(1, stir + 0.05); wake(); }, { passive: true });
  document.addEventListener('pointerdown', (e) => { if (!gl || !mine() || e.button) return; touched = performance.now(); drops = [[...at(e), 0], ...drops].slice(0, 4); wake(); }, { passive: true });
  document.addEventListener('visibilitychange', wake);

  function sync() {
    if (!mine()) { cv.remove(); return; }
    if (!cv.isConnected) frame.prepend(cv);
    if (!gl && !start()) { cv.remove(); return; }
    size(); draw(); touched = performance.now(); wake();
  }
  new ResizeObserver(() => { if (gl && mine()) { size(); draw(); } }).observe(frame);
  new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['data-theme'] });
  sync();
})();
