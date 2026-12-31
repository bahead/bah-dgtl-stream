// BAH STREAM на телефоне — экраны. Данные и отметки — core.js, запуск просмотра — watch.js (свой у каждой сборки).
(() => {
  'use strict';
  const A = window.App, { st, bus } = A, W = window.StreamWatch;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const plural = (n, a, b, c) => (n % 10 === 1 && n % 100 !== 11 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? b : c);
  const films = (n) => `${n} ${plural(n, 'фильм', 'фильма', 'фильмов')}`;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const day = (d) => { try { return new Date(d + 'T12:00').toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }).replace(' г.', ''); } catch { return d; } };
  const clock = (s) => { s = Math.floor(s || 0); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60, p = (n) => String(n).padStart(2, '0'); return h ? `${h}:${p(m)}:${p(s % 60)}` : `${m}:${p(s % 60)}`; };
  const buzz = (n = 8) => { try { navigator.vibrate?.(n); } catch {} };

  const I = {
    home: window.StreamIcons.nav['Подборка'], films: window.StreamIcons.nav['Новинки'], tv: window.StreamIcons.nav['ТВ'], series: window.StreamIcons.nav['Сериалы'], bear: window.StreamIcons.nav['Мультики'], mine: window.StreamIcons.nav['Избранное'], hist: window.StreamIcons.nav['История'], gear: window.StreamIcons.nav['Настройки'], taste: window.StreamIcons.nav['Мой вкус'], old: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><path d="M8 5v14M16 5v14M3.5 12h17"/>',
    star: '<path d="M12 3.2l2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17.1 6.6 20l1-6.1-4.4-4.3 6.1-.9z"/>', clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    more: '<circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    back: '<path d="M14.5 5.5 8 12l6.5 6.5"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>', plus: '<path d="M12 5v14M5 12h14"/>', play: '<path d="M8 5.5l11 6.5-11 6.5z" fill="currentColor"/>', film: '<rect x="4" y="6" width="16" height="12" rx="2.5"/><path d="m10.5 9.5 4 2.5-4 2.5z"/>',
    check: '<path d="M5 12.5l4.8 4.8L19.5 7"/>', crown: '<path d="M4 17.5h16M4.5 15 3.5 7.5l5 3.5L12 5.5l3.5 5.5 5-3.5-1 7.5z"/>', no: '<circle cx="12" cy="12" r="8.5"/><path d="m6.2 6.2 11.6 11.6"/>', cup: '<path d="M8 4.5h8V10a4 4 0 0 1-8 0zM8 6H4.5c0 3 1.2 4.6 3.5 4.8M16 6h3.5c0 3-1.2 4.6-3.5 4.8M12 14v3M8.5 19.5h7"/>',
    phone: '<rect x="7" y="3" width="10" height="18" rx="2.5"/><path d="M11 18h2"/>', drop: '<path d="M12 3.5c3.5 4.2 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2-5.8 5.5-10z"/>', heart: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.500 10c0 5.400-7.500 10-7.500 10z"/>', box: '<path d="M4 8.500 12 4l8 4.500v7L12 20l-8-4.500z"/><path d="m4 8.500 8 4.500 8-4.500M12 13v7"/>', slide: '<path d="M4 8h10M18 8h2M4 16h2M10 16h10"/><circle cx="16" cy="8" r="2"/><circle cx="8" cy="16" r="2"/>', info: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5M12 8v.1"/>', right: '<path d="m9.500 5.500 6.500 6.500-6.500 6.500"/>', share: '<path d="M12 15V4M8.500 7 12 3.500 15.500 7M7 11H5.500v9h13v-9H17"/>'
  };
  const ic = (n, c = '') => `<svg class="ic ${c}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[n]}</svg>`;

  // ── Уведомление с отменой ──
  function toast(text, undo) {
    $('.toast')?.remove();
    const t = el(`<div class="toast" role="status"><span>${esc(text)}</span>${undo ? '<button type="button">Вернуть</button>' : ''}</div>`);
    if (undo) $('button', t).onclick = () => { undo(); t.remove(); buzz(); };
    document.body.append(t);
    setTimeout(() => { t.classList.add('is-out'); setTimeout(() => t.remove(), 260); }, undo ? 5200 : 2600);
  }

  // ── Стопка экранов: назад — всегда на шаг, жестом, кнопкой телефона или стрелкой ──
  const stack = [];
  const root = $('#app'), dock = $('#dock');
  const TABS = { home: ['Подборка', 'home'], films: ['Каталог', 'films'], tv: ['ТВ', 'tv'], mine: ['Моё', 'mine'], more: ['Ещё', 'gear'] };
  let part = 'fav'; // «Моё»: избранное или история
  let tab = 'home';
  const pages = {};
  function showTab(name) {
    if (stack.length) { history.go(-stack.length); while (stack.length) { const { node } = stack.pop(); node.onleave?.(); node.remove(); } rest(false); }
    if (name === tab && pages[name]) { pages[name].scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }); return; }
    tab = name;
    for (const [k, p] of Object.entries(pages)) p.hidden = k !== name;
    if (!pages[name]) { pages[name] = el(`<main class="page" data-page="${name}"></main>`); root.append(pages[name]); SCREENS[name](pages[name]); }
    else if (name === 'mine' || name === 'more') SCREENS[name](pages[name]);
    for (const b of dock.querySelectorAll('button')) b.setAttribute('aria-current', b.dataset.tab === name ? 'page' : 'false');
    moveLava();
  }
  // Пока сверху лежит карточка, лава и жидкий фон под ней спят: файлы с компьютера смотрят на открытый dialog.
  const veil = document.createElement('dialog'); veil.style.display = 'none';
  function rest(on) { document.body.classList.toggle('is-over', on); if (on) { if (!veil.isConnected) { veil.setAttribute('open', ''); document.body.append(veil); } } else if (veil.isConnected) { veil.remove(); document.dispatchEvent(new Event('visibilitychange')); } }
  // Значок пункта проигрывает свою сценку: хлопушка хлопает, антенны качаются, шестерня крутится
  const play = (b) => { if (calm || !b) return; b.classList.remove('is-tap'); void b.offsetWidth; b.classList.add('is-tap'); clearTimeout(b.tapT); b.tapT = setTimeout(() => b.classList.remove('is-tap'), 760); };
  const spark = (e, opt) => window.StreamFx?.burst(e, opt);
  function moveLava() { const i = Object.keys(TABS).indexOf(tab); const was = Number(dock.style.getPropertyValue('--at')) || 0; dock.style.setProperty('--at', i); if (!calm && was !== i) { const l = $('.lava', dock); l.getAnimations().forEach((a) => a.id === 'pull' && a.cancel()); const a = l.animate([{ scale: '1 1' }, { scale: `${1 + Math.min(0.5, Math.abs(i - was) * 0.16)} .9`, offset: 0.36 }, { scale: '.97 1.03', offset: 0.72 }, { scale: '1 1' }], { duration: 460, easing: 'ease-in-out' }); a.id = 'pull'; } }
  function push(cls, build, flown) {
    const node = el(`<section class="page over ${cls}"></section>`);
    root.append(node); rest(true);
    if (!calm && !flown) node.animate([{ transform: 'translateY(28px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2,.9,.25,1)' });
    stack.push({ node });
    history.pushState({ depth: stack.length }, '');
    build(node);
    let y0 = 0;
    node.addEventListener('scroll', () => { const y = node.scrollTop; if (Math.abs(y - y0) < 10) return; node.classList.toggle('is-down', y > y0 && y > 120); y0 = y; }, { passive: true });
    return node;
  }
  addEventListener('popstate', (e) => {
    if ($('.sheet')) { closeSheet(true); return; }
    const depth = e.state?.depth || 0;
    while (stack.length > depth) {
      const { node } = stack.pop();
      node.onleave?.();
      if (calm || stack.length > depth) node.remove(); else node.animate([{ transform: 'none', opacity: 1 }, { transform: 'translateY(24px)', opacity: 0 }], { duration: 170, easing: 'ease-in' }).onfinish = () => node.remove();
    }
    if (!stack.length) { rest(false); if (tab === 'mine') SCREENS.mine(pages.mine, true); }
  });
  const back = () => history.back();
  window.__bahBack = () => { if ($('.sheet') || stack.length) { back(); return true; } if (tab !== 'home') { showTab('home'); return true; } return false; };

  const renew = (...ks) => { for (const k of ks) if (pages[k]) SCREENS[k](pages[k]); };

  let sheetPushed = false;
  function sheet(html, ready) {
    closeSheet(true);
    const s = el(`<div class="sheet"><div class="sheet-back"></div><div class="sheet-card" role="dialog" aria-modal="true"><i class="sheet-grip"></i>${html}</div></div>`);
    document.body.append(s);
    $('.sheet-back', s).onclick = back;
    history.pushState({ depth: stack.length, sheet: 1 }, ''); sheetPushed = true;
    if (!calm) $('.sheet-card', s).animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.2,.9,.25,1)' });
    ready?.(s);
    return s;
  }
  function closeSheet(fromHistory) { const s = $('.sheet'); if (!s) return; s.onleave?.(); s.remove(); if (!fromHistory && sheetPushed) history.back(); sheetPushed = false; }

  const chipRow = (list, cur, fn) => { const c = el('<div class="chips"></div>'); for (const [k, t, n] of list) { const b = el(`<button type="button" class="chip" aria-pressed="${k === cur}">${esc(t)}${n ? `<small>${n}</small>` : ''}</button>`); b.onclick = () => { buzz(5); fn(k); }; c.append(b); } return c; };

  // ── Плитка ──
  const tint = (t) => { let h = 0; for (const c of t || '') h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  function tile(f, { sub, wide } = {}) {
    const l = A.look(f), r = A.rec(f), rate = r?.rate?.[0], score = f.ri || f.rk || l.r;
    const flag = rate ? `<b class="t-mine">${rate}</b>` : r?.fav?.[0] ? `<b class="t-flag">${ic('star', 'is-full')}</b>` : r?.seen?.[0] ? `<b class="t-flag">${ic('check')}</b>` : '';
    const pos = r?.pos?.[0];
    const b = el(`<button type="button" class="tile film-open${wide ? ' is-wide' : ''}" style="--h:${tint(f.t)}" aria-label="${esc(f.t)}${f.y ? ', ' + f.y : ''}"><span class="t-pic"><span class="t-name">${esc(f.t)}</span><img alt="" loading="lazy" decoding="async">${score ? `<i class="t-score">${Number(score).toFixed(1)}</i>` : ''}${flag}${pos ? `<u class="t-bar" style="--p:${Math.min(1, pos[0] / pos[1])}"></u>` : ''}</span><span class="t-t">${esc(f.t)}</span><span class="t-s">${esc(sub ?? [f.y, f.k === 's' ? 'сериал' : (f.g || '').split(',')[0]].filter(Boolean).join(' · '))}</span></button>`);
    // Обложка: своя, потом с Кинопоиска по номеру, и только если обеих нет — спрашиваем каталог
    const im = $('img', b), chain = [wide ? l.bd || l.ps : l.ps, A.kpPoster(f)].filter(Boolean);
    let asked = false;
    const next = () => { const u = chain.shift(); if (u) im.src = u; else if (asked || f.tm) im.remove(); else { asked = true; A.locate(f).then((x) => { const v = wide ? x.bd || x.ps : x.ps; if (v) im.src = v; else im.remove(); }).catch(() => im.remove()); } };
    im.onload = () => im.classList.add('is-on'); im.onerror = next;
    if (chain.length) next(); else { lazy.set(b, next); seer.observe(b); }
    b.onclick = () => openFilm(f, $('img', b));
    return b;
  }
  const lazy = new WeakMap();
  const seer = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { seer.unobserve(e.target); lazy.get(e.target)?.(); } }, { rootMargin: '300px' });
  const grid = (list, opt) => { const g = el('<div class="grid"></div>'); g.append(...list.map((f) => tile(f, opt))); return g; };
  const skeleton = (n = 9) => el(`<div class="grid is-wait" aria-hidden="true">${'<span class="tile"><span class="t-pic"></span></span>'.repeat(n)}</div>`);
  function shelf(title, hint, list, opt) {
    const s = el(`<section class="shelf"><h2>${esc(title)}</h2>${hint ? `<p>${esc(hint)}</p>` : ''}<div class="row"></div></section>`);
    $('.row', s).append(...list.map((f) => tile(f, opt)));
    return s;
  }
  const fail = (e, again) => { const n = el(`<div class="empty"><strong>${esc(e.message || e)}</strong><button type="button" class="btn">Повторить</button></div>`); $('button', n).onclick = again; return n; };
  const empty = (t, s) => el(`<div class="empty"><strong>${esc(t)}</strong><span>${esc(s)}</span></div>`);

  // Шапка вкладки: название и поиск. Поиск открывается отдельным экраном с клавиатурой.
  const top = (title, right = true) => { const h = el(`<header class="top"><h1>${title}</h1>${right ? `<button type="button" class="round" aria-label="Поиск">${ic('search')}</button>` : ''}</header>`); if (right) $('button', h).onclick = openSearch; return h; };

  // Логотип тот же, что на компьютере: знак, BAH.DGTL и надпись своего скина. Нажал — буквы сыграли своё движение.
  function brand() {
    const b = el(`<button type="button" class="brand film-open" aria-label="BAH.DGTL STREAM: наверх"><span class="brand-mark">${window.StreamIcons.brand}</span><span class="brand-copy"><small>${[...'BAH.DGTL'].map((c) => `<i>${c}</i>`).join('')}</small><b></b></span></button>`);
    b.onclick = () => { buzz(); play(b); pages.home?.scrollTo({ top: 0, behavior: calm ? 'auto' : 'smooth' }); };
    drawWord(b); setTimeout(() => play(b), 500);
    return b;
  }
  function drawWord(host = $('.brand')) {
    const w = window.StreamWordmark?.[st.skin], b = host && $('b', host);
    if (!w || !b || b.dataset.theme === st.skin) return;
    b.dataset.theme = st.skin;
    const width = Math.min({ cyber: 66, fog: 128, obsidian: 56, coral: 116 }[st.skin] || 104, w.w * 0.34); // выше шапки надпись не бывает
    b.innerHTML = `<svg class="wm-${w.a}" viewBox="0 0 ${w.w} 100" style="width:${width}px;height:${(width / w.w * 100).toFixed(2)}px" aria-hidden="true">${w.l.map(([n, x, y, d]) => `<path style="--i:${n};--x:${x}px;--y:${y}px${x || y ? '' : ';--o:1'}" d="${d}"/>`).join('')}</svg>`;
  }
  const SVC = { kp: ['is-kp', window.StreamIcons.kp], im: ['is-imdb', 'IMDb'], tm: ['is-tm', 'TMDB'] };
  const score = (k, v) => `<span class="score"><i class="svc-mark ${SVC[k][0]}">${SVC[k][1]}</i>${Number(v).toFixed(1)}</span>`;

  const SCREENS = {
    async home(p) {
      const head = top('', true); head.firstElementChild.replaceWith(brand()); p.replaceChildren(head);
      const body = el('<div class="stack"></div>');
      p.append(body);
      installHint(body);
      const wait = skeleton(6); body.append(wait);
      const slot = () => { const d = el('<div class="slot"></div>'); body.append(d); return d; };
      const hero = slot(), go = slot(), rec = slot(), s1 = slot(), s2 = slot(), s3 = slot();
      const cont = st.doc.films.filter((f) => f.pos?.[0] && !f.seen?.[0]).sort((a, b) => b.pos[1] - a.pos[1]).slice(0, 8);
      if (cont.length) go.append(shelf('Продолжить', '', cont, { wide: true }));
      try {
        const [m, s] = await Promise.all([A.fresh('f'), A.fresh('s')]);
        wait.remove();
        const out = st.doc.films.filter((f) => f.fav?.[0] && !f.seen?.[0] && f.k === 'f').slice(0, 60);
        const mine = out.filter((f) => m.some((x) => A.rec(x) === f)).map((f) => m.find((x) => A.rec(x) === f));
        hero.append(heroOf([...mine, ...m.filter((x) => !mine.includes(x))].slice(0, 5)));
        s1.append(shelf('Новинки кино', '', m.slice(0, 14)));
        s2.append(shelf('Сериалы', '', s.slice(0, 14)));
      } catch (e) { wait.replaceWith(fail(e, () => SCREENS.home(p))); return; }
      A.picks().then((l) => {
        if (l.length >= 4) { rec.append(shelf('Тебе понравится', 'Похоже на то, чему ты поставил 9 и 10', l)); return; }
        if (!st.doc.films.some((f) => f.rate?.[0])) rec.append(el('<section class="shelf"><h2>Тебе понравится</h2><p>Поставь оценки нескольким фильмам, и здесь появятся советы под твой вкус</p></section>'));
      }).catch(() => {});
      A.list('m').then((r) => s3.append(shelf('Мультфильмы', '', r.films.slice(0, 14)))).catch(() => {});
    },

    films(p) {
      p.looker?.disconnect();
      const q = { kind: 'f', sort: 'pop', genre: '', page: 0, more: true, busy: false, seen: new Set() };
      const GEN = { f: [28, 35, 80, 18, 27, 878, 53, 9648, 12, 14, 10749, 10752, 36, 37, 99], s: [10759, 35, 80, 18, 10765, 9648, 10768, 99], m: [12, 35, 14, 10751, 28, 878] };
      const SORT = [['pop', 'Популярные', ''], ['top', 'Лучшие', ''], ['new', 'По годам', 'новые ↑'], ['old', 'По годам', 'старые ↓']];
      p.replaceChildren(top('Каталог'));
      const seg = el('<div class="seg" role="tablist"><button type="button" data-k="f">' + ic('films') + '<span>Фильмы</span></button><button type="button" data-k="s">' + ic('series') + '<span>Сериалы</span></button><button type="button" data-k="m">' + ic('bear') + '<span>Мульты</span></button></div>');
      const sort = el('<div class="chips"></div>'), gen = el('<div class="chips is-soft"></div>'), body = el('<div class="grid"></div>'), end = el('<div class="end"></div>');
      p.append(seg, sort, gen, body, end);
      const chip = (t0, on, fn, hint) => { const t = t0[0].toUpperCase() + t0.slice(1); const b = el(`<button type="button" class="chip" aria-pressed="${on}">${esc(t)}${hint ? `<small>${hint}</small>` : ''}</button>`); b.onclick = () => { buzz(5); fn(); }; return b; };
      const paint = () => {
        for (const b of seg.children) b.setAttribute('aria-selected', b.dataset.k === q.kind);
        const yr = q.sort === 'old' ? SORT[3] : SORT[2];
        sort.replaceChildren(...[SORT[0], SORT[1], yr].map(([k, t, h]) => chip(t, q.sort === k, () => { q.sort = k === q.sort && k === 'new' ? 'old' : k === q.sort && k === 'old' ? 'new' : k; reset(); }, h)));
        gen.replaceChildren(chip('Все жанры', !q.genre, () => { q.genre = ''; reset(); }), ...GEN[q.kind].map((g) => chip(A.GENRES[g], q.genre === String(g), () => { q.genre = q.genre === String(g) ? '' : String(g); reset(true); })));
      };
      const reset = (keep) => { const x = gen.scrollLeft; Object.assign(q, { page: 0, more: true, seen: new Set() }); body.replaceChildren(); paint(); if (keep) gen.scrollLeft = x; void load(); };
      async function load() {
        if (q.busy || !q.more) return;
        q.busy = true;
        const at = JSON.stringify([q.kind, q.sort, q.genre]);
        const wait = skeleton(q.page ? 3 : 9); end.replaceChildren(wait);
        try {
          const r = await A.list(q.kind, { page: q.page + 1, sort: q.sort, genre: q.genre });
          if (at !== JSON.stringify([q.kind, q.sort, q.genre])) { q.busy = false; return load(); }
          q.page++; q.more = r.more;
          body.append(...r.films.filter((f) => !q.seen.has(f.k + f.tm) && q.seen.add(f.k + f.tm)).map((f) => tile(f)));
          end.replaceChildren(...(body.childElementCount || q.more ? [] : [empty('Ничего не подошло', 'Попробуй другой жанр или порядок')]));
        } catch (e) { end.replaceChildren(fail(e, load)); q.busy = false; return; }
        q.busy = false;
        if (q.more && end.getBoundingClientRect().top < innerHeight * 2) void load();
      }
      seg.onclick = (e) => { const k = e.target.closest('button')?.dataset.k; if (!k || k === q.kind) return; buzz(5); play(e.target.closest('button')); q.kind = k; q.genre = ''; gen.scrollLeft = 0; reset(); };
      p.looker = new IntersectionObserver((es) => { if (es[0].isIntersecting) void load(); }, { root: p, rootMargin: '900px' }); p.looker.observe(end);
      paint(); void load();
    },

    mine(p, keep) {
      const one = part === 'fav' ? ['fav', (f) => f.fav?.[0], 'fav', [['all', 'Все', () => true], ['f', 'Фильмы', (f) => f.k === 'f'], ['s', 'Сериалы', (f) => f.k === 's']], 'Пока пусто', 'Нажми звезду в карточке фильма, и он появится здесь'] : ['seen', (f) => f.seen?.[0] || f.rate?.[0], 'seen', [['all', 'Все', () => true], ['up', 'Понравились', (f) => f.dec?.[0] === 'понравился' || f.rate?.[0] >= 7], ['mid', 'Средние', (f) => f.rate?.[0] === 5 || f.rate?.[0] === 6 || (f.dec?.[0] === 'средний' && !f.rate?.[0])], ['no', 'Не моё', (f) => f.dec?.[0] === 'не понравился'], ['s', 'Сериалы', (f) => f.k === 's']], 'История пуста', 'Отмечай просмотренное или подключи компьютер: «Ещё» → «Устройства»'];
      mine(p, keep, ...one);
    },
    tv: (p) => window.StreamTvScreen(p),

    more(p) {
      const s = A.link.state(), ppl = Object.entries(st.doc.people).filter(([, v]) => v[0]);
      const skin = SKINS.find((x) => x[0] === st.skin);
      const row = (icon, t, sub, fn) => { const b = el(`<button type="button" class="item">${ic(icon)}<span><b>${t}</b><small>${esc(sub)}</small></span>${ic('right', 'is-go')}</button>`); b.onclick = fn; return b; };
      const list = el('<div class="items"></div>');
      list.append(row('phone', 'Устройства', s.on ? 'История общая с компьютером' : 'Связать с компьютером, без регистрации', openLink), row('drop', 'Скин', skin[1] + (st.skin === 'coral' ? (st.mode === 'dark' ? ', тёмный' : ', светлый') : ''), openSkins), row('heart', 'Любимые люди', ppl.length ? `${ppl.length} ${plural(ppl.length, 'человек', 'человека', 'человек')}` : 'Отмечай актёров и режиссёров в карточках', openPeople), row('film', 'Моё видео', 'Открыть файл с телефона', () => W.pickFile()), row('slide', 'Подборка', `Рейтинг от ${st.min.toFixed(1)}`, openTune), ...(W.settings ? [W.settings(row, sheet)] : []), row('box', 'Копия данных', 'Сохранить или вернуть отметки файлом', openCopy), row('info', 'О приложении', 'Версия ' + A.cfg.version, openAbout));
      p.replaceChildren(top('Ещё', false), list);
    }
  };

  function mine(p, keep, name, has, stamp, filters, e1, e2) {
    if (p.name !== name) { p.name = name; p.filter = 'all'; keep = false; }
    const y = keep ? p.scrollTop : 0, cur = p.filter, all = st.doc.films.filter(has).sort((a, b) => ((b[stamp] || b.rate)?.[1] || 0) - ((a[stamp] || a.rate)?.[1] || 0) || (b.y || 0) - (a.y || 0));
    const seg = el(`<div class="seg" role="tablist"><button type="button" data-p="fav" aria-selected="${name === 'fav'}">${ic('mine')}<span>Избранное</span></button><button type="button" data-p="seen" aria-selected="${name === 'seen'}">${ic('hist')}<span>История</span></button></div>`);
    seg.onclick = (e) => { const b = e.target.closest('button'); if (!b || b.dataset.p === part) return; buzz(5); part = b.dataset.p; SCREENS.mine(p); play($(`[data-p="${part}"]`, p)); };
    p.replaceChildren(top('Моё'), seg);
    if (!all.length) { p.append(empty(e1, e2)); return; }
    const chips = el('<div class="chips"></div>');
    for (const [k, t, fn] of filters) { const n = all.filter(fn).length; if (!n && k !== 'all') continue; const b = el(`<button type="button" class="chip" aria-pressed="${k === cur}">${t}<small>${n}</small></button>`); b.onclick = () => { buzz(5); p.filter = k; mine(p, false, name, has, stamp, filters, e1, e2); }; chips.append(b); }
    const list = all.filter((filters.find((f) => f[0] === cur) || filters[0])[2]), g = el('<div class="grid"></div>'), end = el('<div class="end"></div>');
    p.append(chips, g, end);
    let i = 0;
    const add = () => { g.append(...list.slice(i, i += 30).map((f) => tile(f))); };
    add(); while (y && g.scrollHeight < y + innerHeight && i < list.length) add();
    new IntersectionObserver((es) => { if (es[0].isIntersecting && i < list.length) add(); }, { root: p, rootMargin: '900px' }).observe(end);
    p.scrollTop = y;
  }

  // Главный фильм — как на компьютере: в Liquid обложка лежит в лунке, вокруг течёт лава (coral.js); листается пальцем и стрелками.
  function heroOf(list) {
    const h = el(`<section class="cinema-hero" aria-label="Главное сегодня"><img class="hero-backdrop" alt="" crossorigin="anonymous"><div class="hero-copy"><span class="hero-why"></span><h2></h2><div class="hero-line"></div><div class="hero-go"><button type="button" class="btn is-main">${ic('play')}<span>Смотреть</span></button><button type="button" class="btn hero-secondary">Подробнее</button></div><div class="hero-switch"><button type="button" class="round hero-prev-btn" aria-label="Предыдущий">${ic('back')}</button><i class="hero-dots"></i><button type="button" class="round hero-next-btn" aria-label="Следующий">${ic('right')}</button></div></div></section>`), img = $('.hero-backdrop', h), dots = $('.hero-dots', h), copy = $('.hero-copy', h);
    let i = 0;
    dots.innerHTML = list.map(() => '<u></u>').join('');
    const show = (n, dir = 0) => {
      i = (n + list.length) % list.length;
      const f = list[i], coral = st.skin === 'coral', paint = () => {
        img.src = (coral ? f.ps.replace('/w342/', '/w500/') : (f.bd || f.ps).replace('/w780/', '/w1280/'));
        $('.hero-why', h).textContent = A.val(f, 'fav') ? 'Из избранного · уже вышел' : 'Сейчас смотрят';
        $('h2', h).textContent = f.t;
        const r = A.rec(f) || {};
        $('.hero-line', h).innerHTML = `<b>${f.y}</b>${r.rk ? score('kp', r.rk) : ''}${r.ri ? score('im', r.ri) : f.r ? score('tm', f.r) : ''}<span>${esc(f.g.split(', ').slice(0, 2).join(', '))}</span>`;
        [...dots.children].forEach((d, k) => d.classList.toggle('is-on', k === i));
      };
      paint();
      if (dir && !calm) for (const [k, x] of [...copy.children].slice(0, 3).entries()) x.animate([{ opacity: 0, transform: `translateX(${dir * 34}px)` }, { opacity: 1, transform: 'none' }], { duration: 420, delay: k * 40, fill: 'backwards', easing: 'cubic-bezier(.2,1.1,.3,1)' });
    };
    h.repaint = () => show(i);
    $('.hero-prev-btn', h).onclick = () => { buzz(5); show(i - 1, -1); }; $('.hero-next-btn', h).onclick = () => { buzz(5); show(i + 1, 1); };
    $('.hero-secondary', h).onclick = () => openFilm(list[i]);
    $('.btn.is-main', h).onclick = () => W.open(list[i], { sheet, toast, clock });
    img.onclick = () => openFilm(list[i], img);
    let x0 = null, y0 = 0;
    h.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    h.addEventListener('touchend', (e) => { if (x0 === null) return; const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null; if (Math.abs(dx) > 46 && Math.abs(dx) > Math.abs(dy) * 1.6) { buzz(5); show(i - Math.sign(dx), -Math.sign(dx)); } }, { passive: true });
    show(0);
    return h;
  }

  // ── Фильм ──
  // Обложка перелетает из плитки в карточку
  function openFilm(f0, from) {
    if (!from?.isConnected || !from.complete || !from.naturalWidth || calm || !document.startViewTransition) { filmPage(f0); return; }
    from.style.viewTransitionName = 'poster';
    const vt = document.startViewTransition(() => {
      from.style.viewTransitionName = '';
      const p = filmPage(f0, from.currentSrc || from.src), po = $('.f-poster', p);
      po.style.viewTransitionName = 'poster';
      vt.finished.finally(() => { po.style.viewTransitionName = ''; });
    });
  }
  function filmPage(f0, flown) {
    return push('film', (p) => {
      const paintHead = (f) => {
        const l = A.look(f);
        const pic = $('.f-back img', p), src = l.bd || l.ps || A.kpPoster(f);
        if (src && pic.getAttribute('src') !== src) pic.src = src;
        const po = $('.f-poster', p), ps = l.ps || A.kpPoster(f);
        if (ps && po.getAttribute('src') !== ps && !(flown && po.src)) po.src = ps;
        $('.f-meta', p).textContent = [f.k === 's' ? 'Сериал' : 'Фильм', f.y, f.country, f.min && f.min + ' мин', f.age && (/\d$/.test(f.age) ? f.age + '+' : f.age)].filter(Boolean).join(' · ');
        const o = $('.f-orig', p); o.textContent = f.o && f.o !== f.t ? f.o : ''; o.hidden = !o.textContent;
        const r = A.rec(f) || {}; $('.f-scores', p).innerHTML = [['kp', f.rk ?? r.rk], ['im', f.ri ?? r.ri], ['tm', (f.ri ?? r.ri) ? null : l.r]].filter((x) => x[1]).map(([k, v]) => score(k, v)).join('');
      };
      p.innerHTML = `<div class="f-back"><img alt=""><button type="button" class="round f-close" aria-label="Назад">${ic('back')}</button></div>
        <div class="f-head"><img class="f-poster" alt=""><div><h1>${esc(f0.t)}</h1><p class="f-orig" hidden></p><p class="f-meta"></p></div></div>
        <div class="f-scores"></div><div class="f-cups"></div>
        <button type="button" class="btn is-main f-play"></button>
        <div class="f-acts"><button type="button" data-a="trailer" hidden>${ic('film')}<span>Трейлер</span></button><button type="button" data-a="fav">${ic('star')}<span>Избранное</span></button><button type="button" data-a="seen">${ic('check')}<span>Смотрел</span></button><button type="button" data-a="no">${ic('no')}<span>Не моё</span></button></div>
        <section class="f-rate"><header><h2>Твоя оценка</h2><b></b></header><div class="eq" role="slider" tabindex="0" aria-label="Твоя оценка" aria-valuemin="1" aria-valuemax="10"></div></section>
        <p class="f-text"></p><div class="f-rest"></div>`;
      $('.f-close', p).onclick = back;
      for (const im of p.querySelectorAll('img')) { im.onload = () => im.classList.add('is-on'); im.onerror = () => im.classList.remove('is-on'); }
      let f = { ...f0 };
      if (flown) { const po = $('.f-poster', p); po.src = flown; po.classList.add('is-on'); }
      paintHead(f);
      $('.f-text', p).textContent = f.ov || '';
      const eq = equalizer($('.eq', p), (n) => { const undo = A.mark(f, { rate: n }); toast(n ? `Твоя оценка: ${n} из 10` : 'Оценка снята', undo); });
      const btn = (a) => $(`[data-a="${a}"]`, p);
      const paint = () => {
        const v = (k) => A.val(f, k);
        for (const [a, on, t] of [['fav', v('fav'), 'Избранное'], ['seen', v('seen'), 'Смотрел'], ['no', v('dec') === 'не понравился', 'Не моё']]) { btn(a).setAttribute('aria-pressed', !!on); $('span', btn(a)).textContent = t; }
        eq.set(v('rate') || 0);
        const pos = v('pos');
        $('.f-play', p).innerHTML = ic('play') + `<span>${esc(W.label(f, pos))}</span>`;
      };
      btn('fav').onclick = () => { buzz(); const on = !A.val(f, 'fav'); if (on) spark(btn('fav')); pop(btn('fav')); const undo = A.mark(f, { fav: on ? 1 : 0 }); toast(on ? 'В избранном' : 'Убрано из избранного', undo); };
      btn('seen').onclick = () => { buzz(); const on = !A.val(f, 'seen'); if (on) spark(btn('seen'), { colors: ['#4fd69c', '#9ff0c8', '#ffffff'], n: 10, far: 36 }); pop(btn('seen')); const undo = A.mark(f, on ? { seen: 1 } : { seen: 0, rate: null }); toast(on ? 'Отмечено: смотрел' : 'Отметка снята', undo); };
      btn('no').onclick = () => { buzz(); const on = A.val(f, 'dec') !== 'не понравился'; pop(btn('no'), true); const undo = A.mark(f, on ? { dec: 'не понравился', seen: 1, fav: 0 } : { dec: '', seen: 0 }); toast(on ? 'Больше не предложу' : 'Отметка снята', undo); };
      $('.f-play', p).onclick = () => { buzz(); W.open(f, { sheet, toast, clock }); };
      bus.addEventListener('marks', paint); p.onleave = () => { bus.removeEventListener('marks', paint); W.leave?.(); };
      paint();

      const rest = $('.f-rest', p);
      rest.append(skeleton(3));
      const load = async () => {
        let d;
        try { d = await A.details(f0); } catch (e) { rest.replaceChildren(fail(e, load)); return; }
        if (!p.isConnected) return;
        if (!d) { rest.replaceChildren(empty('Подробностей пока нет', 'Каталог не узнал этот фильм')); return; }
        f = { ...f0, ...d, t: f0.t || d.t, kp: f0.kp || A.rec(d)?.kp, ri: f0.ri, rk: f0.rk };
        paintHead(f); paint();
        const text = $('.f-text', p); text.textContent = d.ov || f0.ov || 'Описания на русском пока нет';
        if (text.scrollHeight > text.clientHeight + 4) { text.classList.add('is-cut'); text.onclick = () => text.classList.remove('is-cut'); }
        btn('trailer').hidden = !d.trailer; btn('trailer').onclick = () => trailer(f);
        const out = [];
        if (W.panel) { const w = W.panel(f, { sheet, toast, clock }); if (w) out.push(w); }
        if (d.seasons.length) out.push(seasons(f, d));
        const face = (x, role) => { const lv = A.level(x.name, role), b = el(`<button type="button" class="face film-face"><span class="face-pic" style="--h:${tint(x.name)}">${esc(A.nameOf(x).split(/\s+/).map((w) => w[0]).slice(0, 2).join(''))}${x.ph ? `<img alt="" loading="lazy" src="${esc(x.ph)}">` : ''}${lv ? `<i>${ic(lv === 2 ? 'crown' : 'star', 'is-full')}</i>` : ''}</span><b>${esc(A.nameOf(x))}</b><small>${esc(role === 'actor' ? x.role : { director: f.k === 's' ? 'автор' : 'режиссёр', operator: 'оператор' }[role])}</small></button>`); $('img', b)?.addEventListener('error', (e) => e.target.remove()); b.onclick = () => openPerson(A.nameOf(x), role, x.id); window.StreamPeopleLive.bind($('.face-pic', b), b); return b; };
        const people = () => { const s = el('<section class="shelf"><h2>Люди</h2><div class="row"></div></section>'); $('.row', s).append(...d.dirs.map((x) => face(x, 'director')), ...d.cast.map((x) => face(x, 'actor')), ...d.dop.map((x) => face(x, 'operator'))); return s; };
        let pp = null;
        if (d.cast.length || d.dirs.length) out.push(pp = people());
        if (d.stills.length) { const s = el('<section class="shelf"><h2>Кадры</h2><div class="row is-stills"></div></section>'); $('.row', s).append(...d.stills.map((x, i) => { const b = el(`<button type="button" class="still film-open" aria-label="Кадр ${i + 1}"><img alt="" loading="lazy" src="${esc(x.s)}"></button>`); b.onclick = () => gallery(d.stills, i); return b; })); out.push(s); }
        const facts = [['Премьера', d.date && day(d.date)], ['В цифре', d.digital && day(d.digital)], ['Жанр', d.g], ['Бюджет', money(d.budget)], ['Сборы', money(d.gross)], ['Статус', { Ended: 'завершён', Canceled: 'закрыт', 'Returning Series': 'продолжается', 'In Production': 'снимается' }[d.ended]]].filter((x) => x[1]);
        if (facts.length) out.push(el(`<section class="facts"><h2>Подробности</h2><dl>${facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></section>`));
        if (d.more.length) out.push(shelf('Похожее', '', d.more));
        rest.replaceChildren(...out);
        A.russian([...d.dirs, ...d.cast, ...d.dop]).then(() => { if (pp?.isConnected) { const n = people(), x = $('.row', pp).scrollLeft; pp.replaceWith(n); pp = n; $('.row', n).scrollLeft = x; } }).catch(() => {});
        bus.addEventListener('people', () => { if (pp?.isConnected) { const n = people(), x = $('.row', pp).scrollLeft; pp.replaceWith(n); pp = n; $('.row', n).scrollLeft = x; } });
        A.honors(d.im).then((h) => { if (p.isConnected) $('.f-cups', p).replaceChildren(...h.slice(0, 6).map((g) => el(`<span class="cup${g.wins ? '' : ' is-nom'}">${ic('cup')}${esc(g.t)}<small>${g.wins ? (g.wins > 1 ? '×' + g.wins : '') : 'номинация'}</small></span>`))); }).catch(() => {});
      };
      void load();
    }, flown);
  }
  const money = (n) => (n >= 1e9 ? '$' + (n / 1e9).toFixed(2).replace('.', ',') + ' млрд' : n >= 1e6 ? '$' + Math.round(n / 1e6) + ' млн' : n >= 1e4 ? '$' + Math.round(n / 1e3) + ' тыс.' : '');

  const pop = (b, no) => { if (!calm) $('svg', b)?.animate(no ? [0, -6, 5, -3, 0].map((x) => ({ transform: `translateX(${x}px)` })) : [{ transform: 'scale(.4) rotate(-40deg)' }, { transform: 'scale(1.35) rotate(12deg)', offset: 0.6 }, { transform: 'none' }], { duration: no ? 320 : 520, easing: 'cubic-bezier(.34,1.56,.64,1)' }); };

  // Оценка: десять столбиков растут к десятке. Ведёшь пальцем — горят, отпустил — записано.
  function equalizer(box, save) {
    // Шкала — equalizer.js с компьютера: столбики дышат, под пальцем горб, на оценку волна и осколки
    const q = window.StreamEqualizer.mount(box), out = box.parentElement.querySelector('b'), WORD = ['', 'Ужас', 'Плохо', 'Слабо', 'Так себе', 'Средне', 'Нормально', 'Хорошо', 'Отлично', 'Великолепно', 'Шедевр'];
    let val = 0, ghost = null, was = 0;
    const paint = () => { const v = ghost ?? val; out.innerHTML = v ? `<small>${WORD[v]}</small>${v === 10 ? ic('crown', 'is-full') : ''}${v}` : '<small>Проведи по шкале</small>'; out.classList.toggle('is-gold', v === 10); box.setAttribute('aria-valuenow', v); };
    const pos = (e) => { const r = box.getBoundingClientRect(); return Math.max(0, Math.min(0.999, (e.clientX - r.left) / r.width)); }, at = (e) => Math.floor(pos(e) * 10) + 1;
    box.onpointerdown = (e) => { box.setPointerCapture(e.pointerId); was = val; ghost = at(e); q.preview(ghost, pos(e)); buzz(5); paint(); };
    box.onpointermove = (e) => { if (ghost === null) return; const n = at(e); if (n !== ghost) { ghost = n; buzz(4); paint(); } q.preview(ghost, pos(e)); };
    box.onpointerup = () => { if (ghost === null) return; const n = ghost; ghost = null; buzz(n === 10 ? 30 : 14); save(n === was ? null : n); q.set(n === was ? 0 : n, true); out.animate?.([{ scale: 0.6 }, { scale: 1.3, offset: 0.5 }, { scale: 1 }], { duration: 520, easing: 'cubic-bezier(.34,1.56,.64,1)' }); if (n >= 9 && n !== was) window.StreamFx?.burst(box, { x: (n - 0.5) / 10, n: n === 10 ? 30 : 18, far: n === 10 ? 96 : 64, colors: ['#3fd8f4', '#9b72ff', '#ffd76a', '#ffffff'] }); };
    box.onpointercancel = () => { ghost = null; q.preview(null); paint(); };
    box.onkeydown = (e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); save(Math.max(1, Math.min(10, val + d))); } };
    return { set(n) { if (n !== val || !n) q.set(n); val = n; if (ghost === null) paint(); } };
  }

  function seasons(f, d) {
    const s = el('<section class="seasons"><h2>Сезоны</h2><div class="items"></div></section>'), box = $('.items', s);
    const paint = () => {
      const done = new Set(A.val(f, 'seas') || []);
      box.replaceChildren(...d.seasons.map((x) => {
        const soon = !x.date || x.date > A.today(), r = el(`<div class="season"><button type="button" class="season-t"><b>Сезон ${x.n}</b><small>${soon ? (x.date ? 'выйдет ' + day(x.date) : 'дата не объявлена') : `${x.eps} ${plural(x.eps, 'серия', 'серии', 'серий')} · ${x.date.slice(0, 4)}`}</small></button><button type="button" class="tick" aria-pressed="${done.has(x.n)}" aria-label="Сезон ${x.n}: смотрел" ${soon ? 'disabled' : ''}>${ic('check')}</button></div>`);
        $('.tick', r).onclick = () => {
          buzz(); pop($('.tick', r));
          const now = new Set(A.val(f, 'seas') || []); if (!now.has(x.n)) spark($('.tick', r), { colors: ['#4fd69c', '#9ff0c8', '#ffffff'], n: 10, far: 36 });
          if (now.has(x.n)) now.delete(x.n); else now.add(x.n);
          const out = d.seasons.filter((q) => q.date && q.date <= A.today()).map((q) => q.n), all = out.length && out.every((n) => now.has(n));
          A.mark(f, { seas: [...now].sort((a, b) => a - b), ...(all ? { seen: 1 } : A.val(f, 'seen') ? { seen: 0, dec: A.val(f, 'dec') || '' } : {}) });
        };
        $('.season-t', r).onclick = async () => {
          const old = r.querySelector('ol');
          if (old) { old.remove(); return; }
          const ol = el('<ol><li>Загружаю серии…</li></ol>'); r.append(ol);
          try { ol.replaceChildren(...(await A.season(d, x.n)).map((e) => el(`<li><b>${e.n}</b><span>${esc(e.t)}</span><small>${e.date ? day(e.date) : ''}</small></li>`))); } catch (e) { ol.replaceChildren(el(`<li>${esc(e.message)}</li>`)); }
        };
        return r;
      }));
    };
    bus.addEventListener('marks', () => { if (s.isConnected && !box.querySelector('ol')) paint(); else if (s.isConnected) { const done = new Set(A.val(f, 'seas') || []); box.querySelectorAll('.tick').forEach((t, i) => t.setAttribute('aria-pressed', done.has(d.seasons[i].n))); } });
    paint();
    return s;
  }

  function trailer(f) {
    const s = sheet(`<h2>Трейлер</h2><div class="video"><iframe title="Трейлер" src="https://www.youtube-nocookie.com/embed/${esc(f.trailer)}?autoplay=1&playsinline=1&rel=0" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div><p class="hint">Не играет? Попробуй на Rutube</p><button type="button" class="btn">Найти на Rutube</button>`);
    $('.btn', s).onclick = () => W.away(`https://rutube.ru/search/?query=${encodeURIComponent(`${f.t} ${f.y || ''} трейлер`)}`);
  }
  function gallery(list, i) {
    push('gallery', (p) => {
      p.innerHTML = `<div class="g-row">${list.map((x) => `<div><img alt="" loading="lazy" src="${esc(x.l)}"></div>`).join('')}</div><button type="button" class="round g-close" aria-label="Закрыть">${ic('x')}</button><span class="g-n"></span>`;
      const row = $('.g-row', p), n = $('.g-n', p), paint = () => { n.textContent = `${Math.round(row.scrollLeft / Math.max(1, row.clientWidth)) + 1} из ${list.length}`; };
      row.scrollLeft = row.clientWidth * i; row.onscroll = paint; paint();
      $('.g-close', p).onclick = back;
    });
  }

  // ── Человек ──
  const ROLE = { actor: ['Актёр', 'Роли'], director: ['Режиссёр', 'Режиссура'], operator: ['Оператор', 'Камера'] };
  function openPerson(name, role = 'actor', id) {
    push('person', (p) => {
      p.innerHTML = `<button type="button" class="round f-close" aria-label="Назад">${ic('back')}</button><header class="p-head"><span class="p-pic" style="--h:${tint(name)}">${esc(name.split(/\s+/).map((w) => w[0]).slice(0, 2).join(''))}</span><div><h1>${esc(name)}</h1><p>Собираю фильмы…</p></div></header><div class="p-marks"><button type="button" data-l="1">${ic('star')}<span>Отметить</span></button><button type="button" data-l="2">${ic('crown')}<span>Любимый</span></button></div><div class="p-body"></div>`;
      $('.f-close', p).onclick = back;
      window.StreamPeopleLive.bind($('.p-pic', p));
      const body = $('.p-body', p);
      const marks = () => { const lv = A.level(name, role); for (const b of p.querySelectorAll('.p-marks button')) { b.setAttribute('aria-pressed', lv === Number(b.dataset.l)); } };
      for (const b of p.querySelectorAll('.p-marks button')) b.onclick = () => { buzz(); const n = Number(b.dataset.l), now = A.level(name, role); window.StreamPeopleLive.award($('.p-pic', p), now === n ? 0 : n); pop(b); A.setLevel(name, role, now === n ? 0 : n); marks(); toast(now === n ? 'Отметка снята' : n === 2 ? 'В любимых: ' + name : 'Отмечен: ' + name); };
      marks();
      const load = async () => {
        body.replaceChildren(skeleton(9));
        let d;
        try { d = await A.person(name, id); } catch (e) { body.replaceChildren(fail(e, load)); return; }
        if (!p.isConnected) return;
        if (d.ph) { const im = el(`<img alt="" src="${esc(d.ph)}">`); im.onerror = () => im.remove(); $('.p-pic', p).append(im); }
        const roles = ['actor', 'director', 'operator'].filter((r) => d.films.some((f) => f.roles.includes(r)));
        const q = { role: roles.includes(role) ? role : roles[0], sort: 'year', year: null };
        const chips = el('<div class="chips"></div>'), scale = el('<div class="scale"></div>'), g = el('<div></div>');
        const paint = () => {
          const all = d.films.filter((f) => f.roles.includes(q.role)), seen = (f) => A.val(f, 'seen') || A.val(f, 'rate'), n = all.filter(seen).length;
          const age = d.born ? Math.floor((new Date(d.died || Date.now()) - new Date(d.born)) / 31557600000) : 0;
          $('.p-head p', p).textContent = [ROLE[q.role]?.[0], age && `${age} ${plural(age, 'год', 'года', 'лет')}`, `${films(all.length)}, видел\u00a0${n}`].filter(Boolean).join(' · ');
          chips.replaceChildren(...[...(roles.length > 1 ? roles.map((r) => [ROLE[r][1], q.role === r, () => { q.role = r; q.year = null; }]) : []), ['По годам', q.sort === 'year', () => { q.sort = 'year'; }], ['Лучшие', q.sort === 'top', () => { q.sort = 'top'; }]].map(([t, on, fn]) => { const b = el(`<button type="button" class="chip" aria-pressed="${on}">${t}</button>`); b.onclick = () => { buzz(5); fn(); paint(); }; return b; }));
          // Шкала лет: столбик на год, светлая часть — сколько видел. Нажал — подъехал к этому году.
          const by = new Map(); for (const f of all) { const y = by.get(f.y) || [0, 0]; y[0]++; if (seen(f)) y[1]++; by.set(f.y, y); }
          const ys = [...by.keys()].sort((a, b) => a - b), max = Math.max(...[...by.values()].map((v) => v[0]));
          scale.replaceChildren(...(ys.length > 3 ? ys.map((y, i) => { const [c, s] = by.get(y), b = el(`<button type="button" aria-label="${y}: ${films(c)}" style="--c:${c / max};--s:${s / c}"><i></i><small>${i === 0 || i === ys.length - 1 || (y % 10 === 0) ? y : ''}</small></button>`); b.onclick = () => { q.sort = 'year'; paint(); g.querySelector(`[data-y="${y}"]`)?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' }); }; return b; }) : []));
          const top = (f) => (f.votes * (f.r || 0) + 500 * 6.2) / (f.votes + 500);
          const list = [...all].sort(q.sort === 'top' ? (a, b) => top(b) - top(a) : (a, b) => (b.date > a.date ? 1 : b.date < a.date ? -1 : 0));
          const box = grid(list); if (q.sort === 'year') { let last = 0; list.forEach((f, i) => { if (f.y !== last) { box.children[i].dataset.y = last = f.y; } }); }
          g.replaceChildren(box);
        };
        body.replaceChildren(chips, scale, g); paint();
      };
      void load();
    });
  }

  // ── Поиск ──
  function openSearch() {
    push('search', (p) => {
      p.innerHTML = `<form class="find"><button type="button" class="round" aria-label="Назад">${ic('back')}</button><label>${ic('search')}<input type="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" placeholder="Фильм, сериал или человек" aria-label="Поиск"><button type="button" class="wipe" aria-label="Стереть" hidden>${ic('x')}</button></label></form><div class="found"></div>`;
      const i = $('input', p), out = $('.found', p), wipe = $('.wipe', p);
      let t = 0, my = 0;
      $('.round', p).onclick = back;
      $('form', p).onsubmit = (e) => { e.preventDefault(); i.blur(); clearTimeout(t); void run(); };
      wipe.onclick = () => { i.value = ''; wipe.hidden = true; out.replaceChildren(); i.focus(); };
      const run = async () => {
        const q = i.value.trim(), n = ++my;
        if (q.length < 2) { out.replaceChildren(); return; }
        if (!out.childElementCount) out.append(skeleton(6));
        try {
          const r = await A.search(q);
          if (n !== my) return;
          const kids = [];
          if (r.people.length) { const s = el('<section class="shelf"><h2>Люди</h2><div class="row"></div></section>'); $('.row', s).append(...r.people.map((x) => { const b = el(`<button type="button" class="face film-face"><span class="face-pic" style="--h:${tint(x.name)}">${esc(x.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join(''))}${x.ph ? `<img alt="" src="${esc(x.ph)}">` : ''}</span><b>${esc(x.name)}</b></button>`); b.onclick = () => openPerson(x.name, 'actor', x.id); return b; })); kids.push(s); }
          if (r.films.length) kids.push(grid(r.films));
          out.replaceChildren(...(kids.length ? kids : [empty('Ничего не нашлось', 'Проверь название или попробуй на языке оригинала')]));
        } catch (e) { if (n === my) out.replaceChildren(fail(e, run)); }
      };
      i.oninput = () => { wipe.hidden = !i.value; clearTimeout(t); t = setTimeout(run, 350); };
      setTimeout(() => i.focus(), 60);
    });
  }

  // ── Ещё ──
  const SKINS = [['coral', 'Liquid', 'linear-gradient(145deg,#f8703f,#cf400f)'], ['obsidian', 'Обсидиан', 'radial-gradient(circle at 32% 28%,#cbf7ff,#3ed6ff 46%,#091724 82%)'], ['cyber', 'Ультра', 'linear-gradient(135deg,#9b72ff,#38e8ff)'], ['fog', 'Рубин', '#e35d73'], ['dark', 'Янтарь', '#e5b567'], ['graphite', 'Нуар', 'linear-gradient(135deg,#fff 50%,#16161a 50%)'], ['light', 'Светлая', '#f5f7fa']];
  function applySkin() {
    document.body.dataset.theme = st.skin; document.body.dataset.coralMode = st.mode; drawWord(); $('.cinema-hero')?.repaint?.();
    requestAnimationFrame(() => { const c = getComputedStyle(document.body).getPropertyValue('--bg').trim(); $('meta[name=theme-color]')?.setAttribute('content', c); A.native?.setBarColor?.(c); });
  }
  function openSkins() {
    const s = sheet(`<h2>Скин</h2><div class="skins">${SKINS.map(([k, t, c]) => `<button type="button" data-k="${k}"><i style="background:${c}"></i><span>${t}</span></button>`).join('')}</div><div class="seg skin-mode"><button type="button" data-m="light">Светлый</button><button type="button" data-m="dark">Тёмный</button></div>`);
    const paint = () => { for (const b of s.querySelectorAll('[data-k]')) b.setAttribute('aria-pressed', b.dataset.k === st.skin); for (const b of s.querySelectorAll('[data-m]')) b.setAttribute('aria-selected', b.dataset.m === st.mode); $('.skin-mode', s).hidden = st.skin !== 'coral'; };
    s.addEventListener('click', (e) => { const b = e.target.closest('[data-k],[data-m]'); if (!b) return; buzz(); if (b.dataset.k) st.skin = b.dataset.k; else st.mode = b.dataset.m; const go = () => { applySkin(); paint(); play($('.brand')); }; if (document.startViewTransition && !calm) document.startViewTransition(go); else go(); A.save(); });
    s.onleave = () => { if (tab === 'more') SCREENS.more(pages.more); };
    paint();
  }
  function openTune() {
    const s = sheet(`<h2>Подборка</h2><p class="hint">Не предлагать фильмы с рейтингом ниже</p><div class="tune"><input type="range" min="4" max="8" step="0.5" value="${st.min}" aria-label="Рейтинг от"><b>${st.min.toFixed(1)}</b></div>`);
    $('input', s).oninput = (e) => { st.min = Number(e.target.value); $('b', s).textContent = st.min.toFixed(1); A.save(); };
    s.onleave = () => { renew('home', 'films'); if (tab === 'more') SCREENS.more(pages.more); };
  }
  function openPeople() {
    push('people', (p) => {
      const paint = () => {
        p.replaceChildren(el(`<header class="top"><button type="button" class="round" aria-label="Назад">${ic('back')}</button><h1>Любимые люди</h1></header>`));
        $('.round', p).onclick = back;
        const all = Object.entries(st.doc.people).filter(([, v]) => v[0]).map(([k, v]) => ({ role: k.split('|')[0], name: k.slice(k.indexOf('|') + 1), lv: v[0] }));
        if (!all.length) { p.append(empty('Пока никого', 'Открой фильм, нажми на актёра или режиссёра и поставь звезду')); return; }
        for (const [t, fn] of [['Любимые', (x) => x.lv === 2], ['Режиссёры', (x) => x.lv === 1 && x.role === 'director'], ['Актёры', (x) => x.lv === 1 && x.role === 'actor']]) {
          const l = all.filter(fn).sort((a, b) => a.name.localeCompare(b.name));
          if (!l.length) continue;
          const s = el(`<section class="names"><h2>${t}<small>${l.length}</small></h2><div></div></section>`);
          $('div', s).append(...l.map((x) => { const b = el(`<button type="button" class="chip">${x.lv === 2 ? ic('crown', 'is-full') : ''}${esc(x.name)}</button>`); b.onclick = () => openPerson(x.name, x.role); return b; }));
          p.append(s);
        }
      };
      bus.addEventListener('people', paint); p.onleave = () => bus.removeEventListener('people', paint);
      paint();
    });
  }
  function openLink() {
    push('link', (p) => {
      let tick = 0;
      const paint = (offer) => {
        clearInterval(tick);
        const s = A.link.state(), n = st.doc.films.filter((f) => f.seen?.[0] || f.fav?.[0] || f.rate?.[0]).length;
        p.innerHTML = `<header class="top"><button type="button" class="round" aria-label="Назад">${ic('back')}</button><h1>Устройства</h1></header>`;
        $('.round', p).onclick = back;
        if (s.on) {
          p.append(el(`<section class="link-card"><h2>История общая</h2><p>${films(n)} с твоими отметками${s.at ? `, обмен в ${new Date(s.at).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' })}` : ''}</p>${s.error ? `<p class="bad">${esc(s.error)}</p>` : ''}</section>`));
        } else {
          p.append(el(`<section class="link-card"><h2>Введи код с компьютера</h2><p>На компьютере открой «Настройки» → «Устройства» → «Подключить телефон»</p><form><input class="code" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="9" placeholder="0000 0000" aria-label="Код"><button class="btn is-main">Связать</button></form><p class="bad" role="status" hidden></p></section>`));
          const i = $('.code', p), bad = $('.bad', p), b = $('form .btn', p);
          i.oninput = () => { const c = StreamSync.cleanCode(i.value).slice(0, 8); i.value = c.length > 4 ? c.slice(0, 4) + ' ' + c.slice(4) : c; bad.hidden = true; };
          $('form', p).onsubmit = async (e) => { e.preventDefault(); b.disabled = true; b.textContent = 'Связываю…'; try { await A.link.join(i.value); buzz(20); toast('Готово, история общая'); renew('home', 'mine'); paint(); } catch (x) { bad.textContent = x.message; bad.hidden = false; b.disabled = false; b.textContent = 'Связать'; } };
        }
        if (offer) {
          const c = el(`<section class="link-card"><p>Код для другого устройства</p><strong class="big">${offer.code}</strong><p class="left"></p></section>`), show = () => { const l = Math.round((offer.until - Date.now()) / 1000); if (l <= 0) return paint(); $('.left', c).textContent = `Действует ещё ${clock(l)}, срабатывает один раз`; };
          p.append(c); show(); tick = setInterval(show, 1000);
        }
        const row = el('<div class="col"></div>');
        const add = (t, fn, cls = '') => { const b = el(`<button type="button" class="btn ${cls}">${t}</button>`); b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { toast(e.message); } if (b.isConnected) b.disabled = false; }; row.append(b); };
        if (!offer) add(s.on ? 'Подключить ещё устройство' : 'Показать код здесь', async () => paint(await A.link.offer()));
        if (s.on) { add('Обменяться сейчас', async () => { await A.sync(); paint(offer); toast('Готово'); }); add('Разорвать связь', async () => { const q = sheet('<h2>Разорвать связь?</h2><p class="hint">Отметки останутся на обоих устройствах, но перестанут ходить между ними. Копия на сервере сотрётся</p><div class="col"><button type="button" class="btn is-main">Разорвать</button><button type="button" class="btn">Оставить</button></div>'); const [y, no] = q.querySelectorAll('.btn'); no.onclick = back; y.onclick = async () => { y.disabled = true; try { await A.link.wipe(); back(); paint(); } catch (e) { y.disabled = false; toast(e.message); } }; }); }
        p.append(row, el('<p class="hint">Регистрации нет. На сервере лежит зашифрованная копия, и прочитать её могут только твои устройства</p>'));
      };
      const re = () => { if (!$('.code', p) && !$('.big', p)) paint(); };
      bus.addEventListener('sync', re); p.onleave = () => { clearInterval(tick); bus.removeEventListener('sync', re); if (tab === 'more') SCREENS.more(pages.more); };
      paint();
    });
  }
  function openCopy() {
    const s = sheet('<h2>Копия данных</h2><p class="hint">Файл со всеми отметками. Пригодится при смене телефона, если нет второго устройства</p><div class="col"><button type="button" class="btn is-main">Сохранить файл</button><label class="btn">Вернуть из файла<input type="file" accept="application/json,.json" hidden></label></div>');
    $('.btn.is-main', s).onclick = async () => {
      const file = new File([JSON.stringify({ app: 'bah-stream', at: new Date().toISOString(), doc: st.doc })], `stream-${A.today()}.json`, { type: 'application/json' });
      if (A.native?.saveText) { A.native.saveText(file.name, await file.text()); return; }
      if (navigator.canShare?.({ files: [file] })) { navigator.share({ files: [file] }).catch(() => {}); return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    };
    $('input', s).onchange = async (e) => {
      try {
        const d = JSON.parse(await e.target.files[0].text());
        if (d.app !== 'bah-stream' || !Array.isArray(d.doc?.films)) throw 0;
        A.setDoc(StreamSync.merge(st.doc, d.doc)); A.sync().catch(() => {}); back(); toast('Отметки вернулись: ' + films(d.doc.films.length));
      } catch { toast('Это не файл STREAM'); }
    };
  }
  function openAbout() {
    sheet(`<div class="about">${window.StreamIcons.brand}<h2>BAH.DGTL STREAM</h2><p>Версия ${A.cfg.version}</p><p class="hint">${esc(W.about)}</p><p class="hint">Сведения и картинки: TMDB. Приложение использует TMDB API, но не одобрено и не сертифицировано TMDB. Имена и премии: Викиданные</p><p class="hint">Автор: <a href="https://t.me/sergeybah" target="_blank" rel="noopener">Сергей Бах</a></p></div>`);
  }

  // Открыли в браузере, а не с домашнего экрана: один раз подсказываем, как поставить.
  let prompt = null;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); prompt = e; });
  function installHint(box) {
    if (A.native || !st.hint || matchMedia('(display-mode: standalone)').matches || navigator.standalone) return;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    const c = el(`<section class="install"><div><b>Поставь на телефон</b><p>${ios ? `Нажми ${ic('share')} внизу Safari, затем «На экран Домой»` : 'Откроется с иконки, как обычное приложение'}</p></div>${ios ? '' : '<button type="button" class="btn is-main">Поставить</button>'}<button type="button" class="wipe" aria-label="Скрыть">${ic('x')}</button></section>`);
    $('.wipe', c).onclick = () => { st.hint = false; A.save(); c.remove(); };
    if (!ios) $('.btn', c).onclick = async () => { if (prompt) { prompt.prompt(); if ((await prompt.userChoice).outcome === 'accepted') c.remove(); } else if (A.cfg.apk) location.href = A.cfg.apk; else toast('Открой меню браузера и выбери «Установить приложение»'); };
    box.append(c);
  }

  dock.innerHTML = '<i class="lava" aria-hidden="true"></i>' + Object.entries(TABS).map(([k, [t, i]]) => `<button type="button" data-tab="${k}">${ic(i)}<span>${t}</span></button>`).join('');
  dock.onclick = (e) => { const b = e.target.closest('button'); if (b) { buzz(5); play(b); showTab(b.dataset.tab); } };
  // Кнопка чувствует палец: вдавилась, отпустил — выстрелила. Прокрутка пальцем по кнопке нажатием не считается.
  addEventListener('pointerdown', (e) => { const b = e.target.closest?.('button, .btn'); if (b && !b.disabled) { b.classList.add('is-in'); const off = () => { b.classList.remove('is-in'); removeEventListener('pointerup', off); removeEventListener('pointercancel', off); }; addEventListener('pointerup', off); addEventListener('pointercancel', off); } }, { passive: true });
  history.replaceState({ depth: 0 }, '');
  let fresh = 0;
  bus.addEventListener('marks', () => { clearTimeout(fresh); fresh = setTimeout(() => { if (!stack.length && tab === 'mine') SCREENS.mine(pages.mine, true); }, 80); });
  window.UI = { play, spark, empty, fail, chipRow, top, sheet, toast, ic, el, esc, clock, push, back, buzz, showTab, openFilm, openPerson, openLink };
  applySkin();
  tab = ''; showTab('home');
  if (A.link.state().on) A.sync().catch(() => {});
  if ('serviceWorker' in navigator && location.protocol === 'https:' && !A.native) navigator.serviceWorker.register('sw.js').catch(() => {});
})();
