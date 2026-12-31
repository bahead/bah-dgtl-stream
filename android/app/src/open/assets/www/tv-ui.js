// Раздел «ТВ» на телефоне: эфир с пультом и каналами под ним. Каналы и виды эфира — tv.js.
(() => {
  'use strict';
  const A = window.App, { st } = A, W = window.StreamWatch, TV = window.StreamTV;
  st.tv ??= { list: [], fav: [], last: '', src: '' };
  let group = 'all', open = 'live', page = null;
  const save = () => A.save();

  function tile(ch, U) {
    const on = st.tv.fav.includes(ch.id + ch.name);
    const b = U.el(`<div class="ch${ch.back === '#ffffff' ? ' is-white' : ''}" style="${ch.back ? `--back:${ch.back};--size:${ch.size}` : `--hue:${TV.hueOf(ch.name)}`}"><button type="button" class="ch-go film-open"><span class="ch-pic">${ch.logo ? `<img alt="" loading="lazy" src="${U.esc(ch.logo)}">` : ''}<b>${U.esc(ch.name)}</b></span><strong>${U.esc(ch.name)}</strong><small>${U.esc(ch.group)}</small></button><button type="button" class="ch-star" aria-pressed="${on}" aria-label="${U.esc(ch.name)}: в любимые">${U.ic('star')}</button></div>`);
    b.querySelector('img')?.addEventListener('load', (e) => e.target.closest('.ch-pic').classList.add('has-logo'));
    b.querySelector('img')?.addEventListener('error', (e) => e.target.remove());
    const pic = b.querySelector('.ch-pic');
    window.StreamTvLive.bind({ hit: b.querySelector('.ch-go'), face: pic, ch });
    b.querySelector('.ch-go').onclick = () => {
      U.buzz(12); st.tv.last = ch.id + ch.name; save();
      U.spark(pic, { n: 18, far: 90, colors: [ch.back && ch.back !== '#ffffff' ? ch.back : '#f5b301', '#ffffff', '#ffd76a'] });
      // В приложении даём трюку доиграть; сайту ждать нельзя: браузер не пустит вкладку, открытую не сразу
      if (air || !A.native) play(ch, U); else setTimeout(() => play(ch, U), 340);
    };
    b.querySelector('.ch-star').onclick = (e) => { U.buzz(); const k = ch.id + ch.name, s = e.currentTarget, now = !st.tv.fav.includes(k); st.tv.fav = now ? [k, ...st.tv.fav] : st.tv.fav.filter((x) => x !== k); s.setAttribute('aria-pressed', now); if (now) U.spark(s); save(); };
    return b;
  }

  // Каналы, чей эфир живёт только на странице канала, показывает приложение (PageActivity). В браузере телефона их не предлагаем
  const OPEN = TV.CHANNELS.filter((c) => !c.web || A.native?.openSolo);
  const PAUSE = '<path d="M8.5 5.5v13M15.5 5.5v13"/>', FULL = '<path d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15"/>';
  const svg = (d) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  let air = null;

  function play(ch, U) {
    if (ch.web) { air?.close?.(); A.native.openSolo(ch.web, ch.name, ch.back || '#000000'); return; }
    if (!ch.hls && !ch.rt && A.native?.openLive) { A.native.openLive(ch.url, ch.name); return; }
    if (air) { air.tune(ch); return; }
    U.push('air', (p) => {
      p.innerHTML = `<div class="air-stage"></div><div class="air-deck"><button type="button" class="round" data-a="back" aria-label="Все каналы">${U.ic('back')}</button><div class="air-who"><strong></strong><span class="air-live" hidden>В эфире</span></div><button type="button" class="round" data-a="pause" aria-label="Пауза">${svg(PAUSE)}</button><button type="button" class="round" data-a="full" aria-label="На весь экран">${svg(FULL)}</button></div><div class="chs"></div>`;
      const stage = p.querySelector('.air-stage'), pause = p.querySelector('[data-a=pause]'), live = p.querySelector('.air-live');
      let eng = null, late = 0, on = true;
      const mark = (v) => { on = v; pause.innerHTML = v ? svg(PAUSE) : U.ic('play'); pause.setAttribute('aria-label', v ? 'Пауза' : 'Продолжить'); };
      const near = () => { const all = open === 'my' ? st.tv.list : OPEN; return [...all.filter((c) => st.tv.fav.includes(c.id + c.name)), ...all.filter((c) => !st.tv.fav.includes(c.id + c.name))].slice(0, 60); };
      const tune = (c) => {
        clearTimeout(late); eng?.end(); eng = null; mark(true); live.hidden = true;
        p.querySelector('strong').textContent = c.name;
        for (const t of p.querySelectorAll('.ch')) t.classList.toggle('is-on', t.dataset.k === c.id + c.name);
        const wait = U.el(`<div class="air-wait${c.back === '#ffffff' ? ' is-white' : ''}" style="background:${c.back || '#15161c'}">${c.logo ? `<img alt="" src="${U.esc(c.logo)}">` : `<b>${U.esc(c.name)}</b>`}<p>Включаю…</p></div>`);
        stage.replaceChildren(wait);
        const spin = () => { if (wait.isConnected && !wait.matches('.is-bad')) { const a = window.StreamTvLive.trick(wait.firstChild, window.StreamTvLive.moveOf(c)); a ? a.finished.then(() => setTimeout(spin, 420), () => {}) : setTimeout(spin, 700); } };
        if (!window.StreamTvLive.calm()) spin();
        const good = () => { if (!wait.isConnected) return; clearTimeout(late); wait.remove(); live.hidden = false; };
        const bad = () => { if (!wait.isConnected) return; clearTimeout(late); wait.classList.add('is-bad'); const b = U.el('<button type="button" class="btn">Попробовать снова</button>'); b.onclick = () => tune(c); wait.querySelector('p').replaceChildren('Канал молчит. Включи другой', b); };
        late = setTimeout(bad, 25000);
        eng = (c.rt ? frame : video)(c, { stage, good, bad, mark });
      };
      p.querySelector('[data-a=back]').onclick = U.back;
      pause.onclick = () => { U.buzz(); eng?.pause(on); };
      p.querySelector('[data-a=full]').onclick = async () => { U.buzz(); const v = stage.querySelector('video'); try { if (document.fullscreenElement) await document.exitFullscreen(); else if (stage.requestFullscreen) { await stage.requestFullscreen(); await screen.orientation?.lock?.('landscape').catch(() => {}); } else v?.webkitEnterFullscreen?.(); } catch {} };
      const g = p.querySelector('.chs');
      g.append(...near().map((c) => { const t = tile(c, U); t.dataset.k = c.id + c.name; return t; }));
      requestAnimationFrame(() => window.StreamTvLive.enter([...g.children].map((c) => c.querySelector('.ch-pic'))));
      p.onleave = () => { clearTimeout(late); eng?.end(); eng = null; air = null; };
      air = { tune, close: U.back };
      tune(ch);
    });
  }

  function video(c, { stage, good, bad, mark }) {
    const v = document.createElement('video'), src = c.hls || c.url;
    let hls = null, again = 0, dead = false;
    v.autoplay = true; v.playsInline = true; v.onplaying = good; v.onpause = () => mark(false); v.onplay = () => mark(true);
    stage.prepend(v);
    const go = () => { if (dead) return; hls = new window.Hls({ maxBufferLength: 20 }); hls.on(window.Hls.Events.ERROR, (_e, d) => { if (!d.fatal) return; if (d.type === 'mediaError' && again++ < 2) hls.recoverMediaError(); else if (d.type === 'networkError' && again++ < 3) setTimeout(() => hls?.startLoad(), 900); else bad(); }); hls.loadSource(src); hls.attachMedia(v); };
    if (!/m3u8/i.test(src) || (v.canPlayType('application/vnd.apple.mpegurl') && !window.MediaSource)) { v.onerror = bad; v.src = src; }
    else if (window.Hls) go(); else { const s = document.createElement('script'); s.src = 'hls.light.min.js'; s.onload = go; s.onerror = bad; document.head.append(s); }
    return { pause: (on) => { if (on) v.pause(); else { if (hls?.liveSyncPosition) v.currentTime = hls.liveSyncPosition; void v.play().catch(() => {}); } }, end: () => { dead = true; hls?.destroy(); v.onpause = v.onplay = null; v.pause(); v.removeAttribute('src'); v.load(); } };
  }
  function frame(c, { stage, good, bad, mark }) {
    const f = document.createElement('iframe');
    f.allow = 'autoplay; encrypted-media; fullscreen'; f.title = c.name; f.src = `https://rutube.ru/play/embed/${c.rt}?skinColor=f05a28`;
    const tell = (type) => f.contentWindow?.postMessage(JSON.stringify({ type, data: {} }), 'https://rutube.ru');
    const hear = (e) => {
      if (e.source !== f.contentWindow) return;
      let m; try { m = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; } catch { return; }
      if (m?.type === 'player:ready') { tell('player:play'); setTimeout(good, 1600); }
      if (m?.type === 'player:changeState') { const s = m.data?.state; if (s === 'playing') { good(); mark(true); } else if (s === 'paused' || s === 'pause') mark(false); }
      if (m?.type === 'player:error') bad();
    };
    addEventListener('message', hear); stage.prepend(f);
    return { pause: (on) => tell(on ? 'player:pause' : 'player:play'), end: () => { removeEventListener('message', hear); f.remove(); } };
  }

  function add(U) {
    const s = U.sheet(`<h2>Свои каналы</h2><p class="hint">Нужно, только если ты платишь за телевидение: домашнему провайдеру или сервису с каналами. Он даёт ссылку на список, обычно в личном кабинете, она называется M3U или «плейлист». Вставь её, и каналы встанут сюда плитками</p><form class="col"><input class="field" type="url" inputmode="url" placeholder="Вставь ссылку сюда" value="${U.esc(st.tv.src)}" aria-label="Ссылка на плейлист"><button class="btn is-main">Добавить каналы</button><label class="btn">У меня файл<input type="file" accept=".m3u,.m3u8,audio/x-mpegurl,application/vnd.apple.mpegurl,text/plain" hidden></label></form><p class="bad" role="status" hidden></p>`);
    const bad = s.querySelector('.bad'), b = s.querySelector('.btn.is-main');
    const take = (text, src) => {
      const list = TV.parse(text);
      if (!list.length) throw Error('Каналов в этом списке не нашлось');
      st.tv.list = list; st.tv.src = src; save(); open = 'my'; group = 'all'; U.back(); render(); U.toast('Каналов добавлено: ' + list.length);
    };
    const fail = (e) => { bad.textContent = e.message; bad.hidden = false; b.disabled = false; b.textContent = 'Добавить каналы'; };
    s.querySelector('form').onsubmit = async (e) => {
      e.preventDefault();
      const url = s.querySelector('.field').value.trim();
      if (!/^https?:\/\//i.test(url)) return fail(Error('Нужна ссылка, которая начинается с http'));
      b.disabled = true; b.textContent = 'Загружаю…';
      try { take(await (A.native?.httpGetAsync ? A.nativeText(url) : fetch(url, { signal: AbortSignal.timeout(20000) }).then((r) => { if (!r.ok) throw Error('Сервер ответил ' + r.status); return r.text(); }, () => { throw Error('Провайдер не отдаёт список в браузер. Скачай файл и выбери его здесь'); })), url); } catch (x) { fail(x); }
    };
    s.querySelector('input[type=file]').onchange = async (e) => { try { take(await e.target.files[0].text(), ''); } catch (x) { fail(x); } };
  }

  function render() {
    const U = window.UI, p = page, my = st.tv.list, all = open === 'my' ? my : OPEN;
    p.replaceChildren(U.top('ТВ', false));
    const plus = U.el(`<button type="button" class="round" aria-label="Добавить свои каналы">${U.ic('plus')}</button>`);
    plus.onclick = () => { U.buzz(); add(U); };
    p.firstElementChild.append(plus);
    if (my.length) {
      const seg = U.el(`<div class="seg" role="tablist"><button type="button" data-o="live" aria-selected="${open === 'live'}">Открытые каналы</button><button type="button" data-o="my" aria-selected="${open === 'my'}">Мой плейлист</button></div>`);
      seg.onclick = (e) => { const o = e.target.closest('button')?.dataset.o; if (o && o !== open) { U.buzz(5); open = o; group = 'all'; render(); } };
      p.append(seg);
    }
    const key = (c) => c.id + c.name, fav = all.filter((c) => st.tv.fav.includes(key(c)));
    const gs = [...new Set(all.map((c) => c.group))];
    p.append(U.chipRow([['all', 'Все', all.length], ...(fav.length ? [['fav', 'Любимые', fav.length]] : []), ...gs.slice(0, 40).map((g) => [g, g])], group, (g) => { group = g; render(); }));
    const list = group === 'fav' ? fav : group === 'all' ? [...fav, ...all.filter((c) => !fav.includes(c))] : all.filter((c) => c.group === group);
    const g = U.el('<div class="chs"></div>'), end = U.el('<div class="end"></div>');
    let i = 0; const more = () => g.append(...list.slice(i, i += 60).map((c) => tile(c, U)));
    more(); p.append(g, end);
    requestAnimationFrame(() => { window.StreamTvLive.enter([...g.children].map((c) => c.querySelector('.ch-pic'))); window.StreamTvLive.wall(g, '.ch-pic'); });
    new IntersectionObserver((es) => { if (es[0].isIntersecting && i < list.length) more(); }, { root: p, rootMargin: '800px' }).observe(end);
    if (open === 'my') { const off = U.el('<button type="button" class="btn">Убрать плейлист</button>'); off.onclick = () => { const was = st.tv.list; st.tv.list = []; open = 'live'; group = 'all'; save(); render(); U.toast('Плейлист убран', () => { st.tv.list = was; save(); render(); }); }; p.append(off); }
  }
  window.StreamTvScreen = (p) => { page = p; render(); };
})();
