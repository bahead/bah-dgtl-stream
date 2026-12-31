(() => {
  'use strict';
  // Экран «ТВ»: сетка каналов и эфир с пультом. Каналы и три вида эфира — tv.js, чужая страница без всего лишнего — tv-window.cjs.
  const api = window.streamTv, TV = window.StreamTV, Live = window.StreamTvLive, sec = document.getElementById('tv');
  if (!api || !TV || !sec) return;
  const make = (t, v, c) => { const e = document.createElement(t); if (v !== undefined) e.textContent = v; if (c) e.className = c; return e; };
  const button = (v, fn, c) => { const b = make('button', v, c); b.type = 'button'; b.onclick = fn; return b; };
  const icon = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS(s.namespaceURI, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', d); s.append(p); return s; };
  const STAR = 'M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.1 6.6 20l1-6.1-4.4-4.3 6.1-.9z';
  let st; try { st = JSON.parse(localStorage.getItem('stream-tv')) || {}; } catch { st = {}; }
  st = { list: [], fav: [], src: '', vol: 1, muted: false, ...st };
  const save = () => localStorage.setItem('stream-tv', JSON.stringify(st));
  let show = 'live', group = 'Все', now = null, hls = null;
  const OPEN = TV.CHANNELS.filter((c) => !c.drm);
  const key = (c) => c.id + c.name;

  function tile(ch, tap = launch) {
    const card = make('div', undefined, 'tv-card'), face = make('div', undefined, 'tv-face'), go = make('button', undefined, 'tv-go'), star = make('button', undefined, 'tv-star');
    go.type = star.type = 'button';
    if (ch.back) { card.style.setProperty('--back', ch.back); card.style.setProperty('--size', ch.size); } else card.style.setProperty('--hue', TV.hueOf(ch.name));
    card.classList.toggle('is-white', ch.back === '#ffffff');
    go.append(make('b', ch.name));
    if (ch.logo) { const im = new Image(); im.alt = ''; im.loading = 'lazy'; im.onload = () => go.classList.add('has-logo'); im.onerror = () => im.remove(); im.src = ch.logo; go.append(im); }
    go.setAttribute('aria-label', ch.name + ': смотреть эфир');
    go.onclick = () => tap(ch, face);
    star.append(icon(STAR));
    const paint = () => { const on = st.fav.includes(key(ch)); star.setAttribute('aria-pressed', on); star.title = on ? 'Убрать из любимых' : 'В любимые'; star.setAttribute('aria-label', star.title + ': ' + ch.name); };
    star.onclick = () => { const on = st.fav.includes(key(ch)); st.fav = on ? st.fav.filter((k) => k !== key(ch)) : [key(ch), ...st.fav]; if (!on) window.StreamFx?.burst(star); save(); paint(); };
    paint();
    face.append(go, star);
    Live.bind({ hit: go, face, ch });
    card.append(face, make('strong', ch.name), make('small', ch.group));
    return card;
  }

  // Плитка раскрывается в экран эфира: тот же фон и тот же логотип, пока канал грузится
  function launch(ch, face) {
    if (!document.startViewTransition || Live.calm() || document.hidden) return play(ch);
    window.StreamFx?.burst(face, { n: 20, far: 120, colors: [ch.back && ch.back !== '#ffffff' ? ch.back : '#f5b301', '#ffffff', '#ffd76a'] });
    face.style.viewTransitionName = 'tv-face';
    const vt = document.startViewTransition(() => { face.style.viewTransitionName = ''; play(ch, vt0); const s = sec.querySelector('.tv-stage'); if (s) s.style.viewTransitionName = 'tv-face'; });
    const vt0 = vt.finished.catch(() => {}).then(() => { const s = sec.querySelector('.tv-stage'); if (s) s.style.viewTransitionName = ''; });
  }

  // ── Эфир. engine — то, что сейчас играет: пауза и громкость у каждого вида свои, пульт один на всех
  let engine = null, full = false, ui = null, late = 0;
  const FAIL = 'Канал молчит. Включи другой или попробуй позже';
  const ICO = {
    back: 'M14.5 5.5 8 12l6.5 6.5', next: 'M9.5 5.5 16 12l-6.5 6.5', pause: 'M8.5 5.5v13M15.5 5.5v13', play: 'M8 5.2v13.6L18.6 12z',
    loud: 'M4 9.5v5h3.4L12 18.6V5.4L7.4 9.5zM15.6 9a4.2 4.2 0 0 1 0 6M18.2 6.4a8 8 0 0 1 0 11.2', mute: 'M4 9.5v5h3.4L12 18.6V5.4L7.4 9.5zM16 9.8l4.4 4.4M20.4 9.8 16 14.2',
    pip: 'M4 5.5h16v13H4zM12.5 12h5v4h-5z', full: 'M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15', small: 'M9 4.5V9H4.5M19.5 9H15V4.5M15 19.5V15h4.5M4.5 15H9v4.5', grid: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z'
  };
  const swap = (b, d, label) => { b.querySelector('path').setAttribute('d', ICO[d]); b.title = label; b.setAttribute('aria-label', label); };
  const key2 = (d, label, fn, c) => { const b = button('', fn, 'tv-key' + (c ? ' ' + c : '')); b.append(icon(ICO[d])); b.title = label; b.setAttribute('aria-label', label); return b; };
  const rect = (e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; };
  const place = () => { if (engine?.web && ui) void api.bounds(rect(ui.stage)); };

  function silence() {
    clearTimeout(late);
    engine?.end(); engine = null;
    void api.close(); void api.stream('');
  }
  function stop() {
    if (!now) return;
    now = null;
    silence();
    if (full) void setFull(false);
    fit.disconnect(); ui = null;
  }
  // Экран эфира помещается целиком: картинка забирает всё место, что осталось от пульта и полосы каналов
  const fit = new ResizeObserver(() => {
    if (!ui) return;
    if (!full) {
      const m = document.querySelector('main'), low = Math.min(innerHeight, m.getBoundingClientRect().bottom) - parseFloat(getComputedStyle(m).paddingBottom);
      const top = ui.stage.getBoundingClientRect().top + m.scrollTop, rest = ui.box.offsetHeight - ui.stage.offsetHeight;
      ui.stage.style.height = Math.max(260, Math.floor(low - top - rest)) + 'px';
    } else ui.stage.style.height = '';
    place();
  });
  // На весь экран эфир уходит в верхний слой: внутри раздела его держали бы рамки окна
  const lift = (on) => {
    document.body.classList.toggle('tv-full', on);
    if (!ui) return;
    if (on) { ui.box.popover = 'manual'; ui.box.showPopover(); } else if (ui.box.popover) { try { ui.box.hidePopover(); } catch {} ui.box.removeAttribute('popover'); }
  };
  async function setFull(on) {
    full = on;
    lift(on);
    if (ui) swap(ui.full, on ? 'small' : 'full', on ? 'Свернуть (F)' : 'На весь экран (F)');
    try { await window.streamWindow.fullscreen(on); } catch {}
    if (ui) { fit.unobserve(ui.stage); fit.observe(ui.stage); }
    wake();
  }
  // На весь экран пульт прячется сам и возвращается от движения мыши или у нижнего края
  let rest = 0;
  function wake() { if (!ui) return; ui.box.classList.remove('is-idle'); clearTimeout(rest); rest = setTimeout(() => { if (full && ui && !ui.deck.matches(':hover')) ui.box.classList.add('is-idle'); }, 2600); }

  function screen() {
    const box = make('div', undefined, 'tv-air'), stage = make('div', undefined, 'tv-stage'), deck = make('div', undefined, 'tv-deck'), strip = make('div', undefined, 'tv-strip');
    const name = make('strong'), live = make('span', 'В эфире', 'tv-live'), who = make('div', undefined, 'tv-who');
    who.append(name, live);
    const pause = key2('pause', 'Пауза (пробел)', () => { if (!engine?.pause) return; engine.pause(); }, 'tv-main');
    const loud = key2('loud', 'Выключить звук (M)', () => volume(null));
    const vol = make('input', undefined, 'tv-vol'); vol.type = 'range'; vol.min = 0; vol.max = 1; vol.step = 0.02; vol.setAttribute('aria-label', 'Громкость');
    vol.oninput = () => volume(+vol.value);
    const pip = key2('pip', 'Поверх других окон', () => { const v = stage.querySelector('video'); if (document.pictureInPictureElement) void document.exitPictureInPicture(); else v?.requestPictureInPicture().catch(() => {}); });
    const big = key2('full', 'На весь экран (F)', () => setFull(!full));
    deck.append(key2('grid', 'Все каналы (Esc)', () => { stop(); render(); }), who, key2('back', 'Предыдущий канал (←)', () => step(-1)), pause, key2('next', 'Следующий канал (→)', () => step(1)), loud, vol, pip, big);
    box.append(stage, deck, strip, make('i', undefined, 'tv-edge'));
    box.addEventListener('pointermove', wake); stage.addEventListener('dblclick', () => setFull(!full));
    ui = { box, stage, deck, strip, name, live, pause, loud, vol, pip, full: big };
    sec.replaceChildren(box);
    document.querySelector('main').scrollTop = 0;
    fit.observe(stage); fit.observe(document.querySelector('main')); fit.observe(strip);
  }
  function volume(v) {
    if (v === null) st.muted = !st.muted; else { st.vol = v; st.muted = v === 0; }
    if (!st.muted && !st.vol) st.vol = 0.5;
    save(); sound();
  }
  function sound() {
    if (!ui) return;
    const q = st.muted ? 0 : st.vol;
    ui.vol.value = q; ui.vol.style.setProperty('--fill', q * 100 + '%');
    swap(ui.loud, st.muted ? 'mute' : 'loud', st.muted ? 'Включить звук (M)' : 'Выключить звук (M)');
    engine?.volume(st.vol, st.muted);
  }
  const step = (d) => { const all = list(), i = all.findIndex((c) => key(c) === key(now)); play(all[(i + d + all.length) % all.length]); };

  // Полоса каналов под эфиром: два ряда без прокрутки, у длинного списка окно вокруг текущего
  function strip() {
    const all = list(), wide = Math.max(4, Math.floor((ui.strip.clientWidth + 10) / 88)), cols = all.length <= 28 && wide > 9 ? Math.ceil(all.length / 2) : wide, most = cols * 2, i = Math.max(0, all.findIndex((c) => key(c) === key(now)));
    const from = Math.max(0, Math.min(i - cols, all.length - most)), part = all.slice(from, from + most), id = part.map(key).join();
    if (ui.strip.dataset.id !== id) {
      ui.strip.dataset.id = id; ui.strip.style.setProperty('--cols', Math.min(cols, Math.ceil(part.length / Math.ceil(part.length / cols))));
      ui.strip.replaceChildren(...part.map((c) => { const t = tile(c, (x) => play(x)); t.dataset.key = key(c); t.title = c.name; return t; }));
    }
    for (const t of ui.strip.children) { const on = t.dataset.key === key(now); t.classList.toggle('is-on', on); t.querySelector('.tv-go').setAttribute('aria-current', on); }
  }

  function play(ch, ready = null) {
    if (now) silence(); else screen();
    now = ch;
    const { stage } = ui, note = make('p', 'Включаю…', 'tv-note'), wait = make('div', undefined, 'tv-wait');
    stage.className = 'tv-stage'; stage.style.setProperty('--back', ch.back || `oklch(0.3 0.07 ${TV.hueOf(ch.name)})`); stage.classList.toggle('is-white', ch.back === '#ffffff');
    if (ch.logo) { const im = new Image(); im.alt = ''; im.src = ch.logo; wait.append(im); } else wait.append(make('b', ch.name));
    wait.append(note);
    stage.replaceChildren(wait);
    ui.name.textContent = ch.name; ui.live.hidden = true;
    ui.pause.hidden = ui.vol.hidden = !!ch.web; ui.pip.hidden = !!(ch.web || ch.rt);
    swap(ui.pause, 'pause', 'Пауза (пробел)');
    strip();
    const spin = () => { if (now === ch && wait.isConnected && !stage.matches('.is-bad')) { const a = Live.trick(wait.firstChild, Live.moveOf(ch)); a ? a.finished.then(() => setTimeout(spin, 420), () => {}) : setTimeout(spin, 600); } };
    if (!Live.calm()) spin();
    const same = () => now === ch && wait.isConnected;
    const good = () => { if (!same()) return; clearTimeout(late); wait.remove(); stage.classList.add('is-on'); ui.live.hidden = false; };
    const bad = () => { if (!same()) return; clearTimeout(late); stage.classList.add('is-bad'); note.textContent = FAIL; note.append(button('Попробовать снова', () => play(ch))); };
    late = setTimeout(bad, 30000);
    void (ready || new Promise((r) => requestAnimationFrame(r))).then(() => { if (now === ch) (ch.web ? page : ch.rt ? frame : video)(ch, { stage, good, bad }); });
  }

  function video(ch, { stage, good, bad }) {
    const v = document.createElement('video'), src = ch.hls || ch.url;
    let hls = null, again = 0;
    v.autoplay = true;
    v.onplaying = good;
    v.onpause = v.onplay = () => ui && swap(ui.pause, v.paused ? 'play' : 'pause', v.paused ? 'Продолжить (пробел)' : 'Пауза (пробел)');
    stage.prepend(v);
    // После паузы возвращаемся в прямой эфир, а не туда, где остановились
    engine = { volume: (q, m) => { v.volume = q; v.muted = m; }, pause: () => { if (v.paused) { if (hls?.liveSyncPosition) v.currentTime = hls.liveSyncPosition; void v.play().catch(() => {}); } else v.pause(); }, end: () => { if (document.pictureInPictureElement === v) void document.exitPictureInPicture().catch(() => {}); hls?.destroy(); v.onpause = v.onplay = null; v.removeAttribute('src'); v.load(); } };
    sound();
    void (ch.hls ? Promise.resolve() : api.stream(ch.url)).then(() => {
      if (now !== ch) return;
      if (!/m3u8/i.test(src) || !window.Hls?.isSupported()) { v.onerror = bad; v.src = src; return; }
      hls = new window.Hls({ maxBufferLength: 20 });
      hls.on(window.Hls.Events.ERROR, (_e, d) => { if (!d.fatal) return; if (d.type === 'mediaError' && again++ < 2) hls.recoverMediaError(); else if (d.type === 'networkError' && again++ < 3) setTimeout(() => hls?.startLoad(), 900); else bad(); });
      hls.loadSource(src); hls.attachMedia(v);
    });
  }

  function frame(ch, { stage, good, bad }) {
    const f = document.createElement('iframe');
    f.allow = 'autoplay; encrypted-media'; f.title = ch.name;
    f.src = `https://rutube.ru/play/embed/${ch.rt}?skinColor=f05a28&getPlayOptions=`;
    const tell = (type, data = {}) => f.contentWindow?.postMessage(JSON.stringify({ type, data }), 'https://rutube.ru');
    let on = true;
    const hear = (e) => {
      if (e.source !== f.contentWindow) return;
      let m; try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
      if (m?.type === 'player:ready') { sound(); tell('player:play'); setTimeout(good, 1600); }
      if (m?.type === 'player:changeState') { on = m.data?.state === 'playing' || m.data?.state === 'play'; if (on) good(); if (ui) swap(ui.pause, on ? 'pause' : 'play', on ? 'Пауза (пробел)' : 'Продолжить (пробел)'); }
      if (m?.type === 'player:error') bad();
    };
    addEventListener('message', hear);
    engine = { volume: (q, m) => { tell('player:setVolume', { volume: q }); tell(m ? 'player:mute' : 'player:unMute'); }, pause: () => tell(on ? 'player:pause' : 'player:play'), end: () => { removeEventListener('message', hear); f.remove(); } };
    f.onerror = bad;
    stage.prepend(f);
  }

  function page(ch, { stage, good, bad }) {
    engine = { web: true, volume: (_q, m) => void api.mute(m), end: () => {} };
    sound();
    api.open(ch.id, rect(stage)).then((r) => { if (r) good(); }, bad);
  }

  api.onClose(() => { if (full) void setFull(false); else { stop(); render(); } });
  api.onFail(() => { void api.close(); if (now?.web && ui) { const n = ui.stage.querySelector('.tv-note'); if (n) n.textContent = FAIL; } });
  window.streamWindow?.onFullscreen((v) => { if (full && !v) { full = false; lift(false); if (ui) { swap(ui.full, 'full', 'На весь экран (F)'); fit.unobserve(ui.stage); fit.observe(ui.stage); } } });
  addEventListener('keydown', (e) => {
    if (!now || e.ctrlKey || e.altKey || e.metaKey || document.querySelector('dialog[open]') || e.target.matches?.('input:not([type="range"]), textarea')) return;
    const do1 = { ArrowLeft: () => step(-1), ArrowRight: () => step(1), Space: () => engine?.pause?.(), KeyF: () => setFull(!full), KeyM: () => volume(null), Escape: () => { if (full) void setFull(false); else { stop(); render(); } } }[e.code];
    if (!do1 || (e.code.startsWith('Arrow') && e.target.type === 'range')) return;
    e.preventDefault(); e.stopImmediatePropagation(); do1(); wake();
  }, true);

  function list() {
    const all = show === 'my' ? st.list : OPEN, fav = all.filter((c) => st.fav.includes(key(c)));
    return group === 'Любимые' ? fav : group === 'Все' ? [...fav, ...all.filter((c) => !fav.includes(c))] : all.filter((c) => c.group === group);
  }
  function take(text, src) {
    const l = TV.parse(text);
    if (!l.length) throw Error('Каналов в этом списке не нашлось');
    st.list = l; st.src = src; save(); show = 'my'; group = 'Все'; render();
    window.showAppToast?.('Каналов добавлено: ' + l.length, 'info', 2400);
  }
  // Свои каналы: плитка в конце сетки, а что это такое, объясняет окно
  function plus() {
    const card = make('div', undefined, 'tv-card tv-plus'), b = button('', own, 'tv-add');
    b.append(icon('M12 5v14M5 12h14')); b.setAttribute('aria-label', 'Свои каналы');
    card.append(b, make('strong', 'Свои каналы'), make('small', st.list.length ? 'Добавлено: ' + st.list.length : 'Если платишь за домашнее ТВ'));
    return card;
  }
  function own() {
    const d = make('dialog', undefined, 'stream-confirm tv-own'), form = make('form', undefined, 'tv-form'), url = make('input'), add = make('button', 'Добавить', 'primary'), file = make('input'), msg = make('p', '', 'tv-msg'), row = make('div', undefined, 'tv-own-row');
    const shut = () => d.close();
    d.onclose = () => d.remove(); d.onclick = (e) => { if (e.target === d) shut(); };
    url.type = 'url'; url.placeholder = 'Вставь ссылку сюда'; url.value = st.src; url.setAttribute('aria-label', 'Ссылка на список каналов');
    file.type = 'file'; file.accept = '.m3u,.m3u8'; file.hidden = true;
    file.onchange = async () => { try { take(await file.files[0].text(), ''); shut(); } catch (e) { msg.textContent = e.message; } };
    form.onsubmit = async (e) => { e.preventDefault(); add.disabled = true; msg.textContent = 'Загружаю каналы…'; try { take(await api.playlist(url.value.trim()), url.value.trim()); shut(); } catch (x) { msg.textContent = x.message; add.disabled = false; } };
    form.append(url, add, file);
    row.append(button('У меня файл', () => file.click()));
    if (st.list.length) row.append(button('Убрать мои каналы', () => { const was = { list: st.list, src: st.src }; st.list = []; st.src = ''; show = 'live'; group = 'Все'; save(); shut(); render(); window.showAppToast?.('Каналы убраны', 'info', 6000, { label: 'Вернуть', fn: () => { Object.assign(st, was); save(); render(); } }); }));
    row.append(button('Закрыть', shut));
    msg.setAttribute('role', 'status');
    d.append(make('h3', 'Свои каналы', 'stream-confirm-title'), make('p', 'Нужно, только если ты платишь за телевидение: домашнему провайдеру или сервису с каналами. Он даёт ссылку на список каналов, обычно в личном кабинете, она так и называется: M3U или «плейлист». Вставь её, и каналы встанут сюда плитками. Нет такой подписки, просто закрой окно', 'stream-confirm-msg'), form, msg, row);
    document.body.append(d); d.showModal(); url.focus();
  }
  function render() {
    const all = show === 'my' ? st.list : OPEN, bar = make('div', undefined, 'tv-tools'), seg = make('div', undefined, 'person-seg');
    const pick = (t, on, fn) => { const b = button(t, fn); b.setAttribute('aria-pressed', on); return b; };
    if (st.list.length) seg.append(pick('Открытые каналы', show === 'live', () => { show = 'live'; group = 'Все'; render(); }), pick('Мой плейлист', show === 'my', () => { show = 'my'; group = 'Все'; render(); }));
    const gs = make('div', undefined, 'tv-groups');
    for (const g of ['Все', ...(all.some((c) => st.fav.includes(key(c))) ? ['Любимые'] : []), ...new Set(all.map((c) => c.group))].slice(0, 40)) gs.append(pick(g, g === group, () => { group = g; render(); }));
    if (st.list.length) bar.append(seg);
    const grid = make('div', undefined, 'tv-grid'), l = list(), end = make('i');
    let i = 0;
    const more = () => { const t = l.slice(i, i += 80).map((c) => tile(c)); const p = grid.querySelector('.tv-plus'); p ? p.before(...t) : grid.append(...t); return t; };
    const first = more();
    new IntersectionObserver((es) => { if (es[0].isIntersecting && i < l.length) more(); }, { rootMargin: '800px' }).observe(end);
    if (show === 'live' && group === 'Все' || show === 'my') grid.append(plus());
    requestAnimationFrame(() => { Live.enter(first); Live.wall(grid, '.tv-face'); });
    sec.replaceChildren(bar, gs, grid, end);
  }

  const before = go;
  go = function (t) { stop(); const r = before(t); if (t === 'ТВ') render(); return r; };
  // Поверх эфира не должно лежать окно фильма: слой канала выше всего интерфейса
  new MutationObserver(() => { if (now?.web && document.querySelector('dialog[open]')) { stop(); render(); } }).observe(document.body, { subtree: true, attributes: true, attributeFilter: ['open'] });
})();
