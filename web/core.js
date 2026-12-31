// BAH STREAM на телефоне — данные: сведения о фильмах, личные отметки, обмен с компьютером. Экраны — ui.js.
(() => {
  'use strict';
  const cfg = window.STREAM_CONFIG;
  const native = window.BahAndroid || null;
  const IMG = 'https://image.tmdb.org/t/p/';
  const img = (p, size) => (p ? IMG + size + p : '');
  const KEY = 'bah-stream-mobile', OLD = 'bah_stream_android_v113';
  const ru = (s) => /[а-яё]/i.test(s || '');
  const today = () => new Date().toISOString().slice(0, 10);
  const yearOf = (d) => Number(String(d || '').slice(0, 4)) || null;
  const GENRES = { 28: 'боевик', 12: 'приключения', 16: 'мультфильм', 35: 'комедия', 80: 'криминал', 99: 'документальный', 18: 'драма', 10751: 'семейный', 14: 'фэнтези', 36: 'история', 27: 'ужасы', 10402: 'музыка', 9648: 'детектив', 10749: 'мелодрама', 878: 'фантастика', 53: 'триллер', 10752: 'военный', 37: 'вестерн', 10759: 'боевик', 10762: 'детский', 10765: 'фантастика', 10768: 'политика' };

  // ── Хранилище ──
  const read = (k) => { try { return JSON.parse((native?.readStorage?.(k)) || localStorage.getItem(k) || 'null'); } catch { return null; } };
  const write = (k, v) => { const raw = JSON.stringify(v); try { localStorage.setItem(k, raw); } catch {} try { native?.writeStorage?.(k, raw); } catch {} };
  const st = { doc: StreamSync.empty(), skin: 'coral', mode: 'light', min: 5.5, secret: null, at: 0, looks: {}, names: {}, resume: {}, size: 'compact', hint: true, ...(read(KEY) || migrate() || {}) };
  let ix = StreamSync.index(st.doc.films), timer = 0, syncing = null, syncError = '';
  const bus = new EventTarget();
  const emit = (n, detail) => bus.dispatchEvent(new CustomEvent(n, { detail }));
  function save() {
    clearTimeout(save.t);
    save.t = setTimeout(() => {
      const keys = Object.keys(st.looks);
      if (keys.length > 1500) for (const k of keys.slice(0, keys.length - 1200)) delete st.looks[k];
      write(KEY, st);
    }, 120);
  }
  addEventListener('pagehide', () => write(KEY, st));

  // Отметки из прежней версии приложения (1.1.3) переезжают один раз.
  function migrate() {
    const o = read(OLD);
    if (!o) return null;
    const films = new Map(), looks = {};
    const rec = (k) => {
      const c = o.cache?.[k];
      if (!c) return null;
      if (!films.has(k)) {
        films.set(k, { k: c.mediaType === 'tv' ? 's' : 'f', t: c.title, o: c.origTitle || undefined, y: c.year, tm: c.id, g: (c.genres || []).join(', ').toLowerCase() });
        looks[(c.mediaType === 'tv' ? 's' : 'f') + c.id] = { ps: c.poster, bd: c.backdrop, r: c.rating };
      }
      return films.get(k);
    };
    for (const k of o.favorites || []) { const f = rec(k); if (f) f.fav = [1, 1]; }
    for (const k of o.watched || []) { const f = rec(k); if (f) f.seen = [1, 1]; }
    for (const k of o.hidden || []) { const f = rec(k); if (f) f.hide = [1, 1]; }
    for (const [k, v] of Object.entries(o.ratings || {})) { const f = rec(k); if (f) { f.rate = [v, 1]; f.seen = [1, 1]; f.dec = [verdict(v), 1]; } }
    const resume = {};
    for (const [k, r] of Object.entries(o.resumes || {})) { const f = rec(k); if (f && r.pos > 60 && r.dur) { f.pos = [[Math.round(r.pos), Math.round(r.dur)], r.updatedAt || 1]; resume[f.k + f.tm] = r; } }
    return { doc: { v: 1, films: [...films.values()], people: {} }, looks, resume, min: o.threshold || 5.5, size: o.sizeMode || 'compact', ...({ 'liquid-dark': { mode: 'dark' }, obsidian: { skin: 'obsidian' }, noir: { skin: 'dark' } }[o.theme] || {}) };
  }

  // ── Сведения о фильмах ──
  const mem = new Map();
  async function get(url, ms = 14000) {
    const hit = mem.get(url);
    if (hit && Date.now() - hit.at < 30 * 60000) return hit.job;
    const job = (async () => {
      for (let i = 0; ; i++) {
        try {
          const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
          if (r.status === 429 && i < 2) { await new Promise((z) => setTimeout(z, 1500 * (i + 1))); continue; }
          if (!r.ok) throw Error(r.status === 404 ? 'Не нашлось' : 'Сервер сведений ответил ' + r.status);
          return await r.json();
        } catch (e) { if (i < 1 && e.name !== 'Error') continue; throw e.name === 'Error' ? e : Error('Нет связи. Проверь интернет'); }
      }
    })();
    mem.set(url, { at: Date.now(), job });
    job.catch(() => mem.delete(url));
    if (mem.size > 300) mem.delete(mem.keys().next().value);
    return job;
  }
  const tmdb = (route, q = {}) => get(`${cfg.tmdb}${route}?${new URLSearchParams({ language: 'ru-RU', ...q })}`);
  const lookKey = (f) => f.k + (f.tm || f.im || f.kp || f.t + f.y);

  // Ответ каталога → фильм в том же виде, что и в отметках, плюс картинки
  function fromTmdb(r, kind) {
    if (!r?.id) return null;
    const tv = r.media_type ? r.media_type === 'tv' : kind === 's' || (!!r.first_air_date && !r.release_date);
    const date = r.release_date || r.first_air_date || '';
    return { k: tv ? 's' : 'f', tm: r.id, t: r.title || r.name || r.original_title || r.original_name, o: r.original_title || r.original_name || '', y: yearOf(date), date, g: (r.genre_ids || r.genres?.map((g) => g.id) || []).map((i) => GENRES[i]).filter(Boolean).filter((v, i, a) => a.indexOf(v) === i).join(', '), anim: (r.genre_ids || []).includes(16), r: r.vote_count >= 10 ? Math.round(r.vote_average * 10) / 10 : null, votes: r.vote_count || 0, ps: img(r.poster_path, 'w342'), bd: img(r.backdrop_path, 'w780'), ov: r.overview || '' };
  }
  const look = (f) => { const l = st.looks[lookKey(f)] || {}; return { ps: f.ps || l.ps || '', bd: f.bd || l.bd || '', r: f.r ?? l.r ?? null, ov: f.ov || '' }; };
  function remember(f) { if (f.ps || f.bd) st.looks[lookKey(f)] = { ps: f.ps, bd: f.bd, r: f.r ?? null }; }
  const kpPoster = (f) => (f.kp ? `https://st.kp.yandex.net/images/film_iphone/iphone360_${f.kp}.jpg` : '');

  // Фильм пришёл с компьютера с номером IMDb, но без номера каталога: узнаём его, когда он впервые понадобился.
  const finding = new Map();
  function locate(f) {
    if (f.tm) return Promise.resolve(f);
    const k = lookKey(f);
    if (!finding.has(k)) finding.set(k, (async () => {
      let hit = null;
      if (f.im) { const d = await tmdb('/find/' + f.im, { external_source: 'imdb_id' }); hit = d.movie_results?.[0] ? fromTmdb(d.movie_results[0], 'f') : d.tv_results?.[0] ? fromTmdb(d.tv_results[0], 's') : null; }
      if (!hit && f.y) {
        const tv = f.k === 's', d = await tmdb(tv ? '/search/tv' : '/search/movie', { query: f.o || f.t, [tv ? 'first_air_date_year' : 'year']: String(f.y) });
        hit = (d.results || []).map((r) => fromTmdb(r, f.k)).find((r) => [r.t, r.o].some((n) => [f.t, f.o].some((m) => m && StreamSync.norm(m) === StreamSync.norm(n)))) || null;
      }
      if (!hit) return f;
      const rec = ix.find(f);
      if (rec && rec.k === hit.k) { rec.tm = hit.tm; ix.put(rec); }
      const full = { ...f, k: hit.k, tm: hit.tm, date: hit.date, ps: hit.ps, bd: hit.bd, r: hit.r, ov: hit.ov };
      st.looks[k] = { ps: hit.ps, bd: hit.bd, r: hit.r }; remember(full); save();
      return full;
    })().catch((e) => { finding.delete(k); throw e; }));
    return finding.get(k);
  }

  // Имена людей каталог отдаёт латиницей: русские берём из Викиданных и помним.
  async function russian(people) {
    const need = people.filter((p) => p.id && !ru(p.name) && !(p.id in st.names)).slice(0, 40);
    if (need.length) {
      const w = 'https://www.wikidata.org/w/api.php?format=json&origin=*&';
      const ids = (await get(`${w}action=query&list=search&srnamespace=0&srlimit=50&srprop=&srsearch=${encodeURIComponent('haswbstatement:' + need.map((p) => 'P4985=' + p.id).join('|'))}`)).query?.search?.map((x) => x.title) || [];
      const ents = ids.length ? (await get(`${w}action=wbgetentities&props=claims|labels&languages=ru&ids=${ids.join('|')}`)).entities || {} : {};
      for (const e of Object.values(ents)) { const id = e.claims?.P4985?.[0]?.mainsnak?.datavalue?.value; if (id) st.names[id] = (e.labels?.ru?.value || '').replace(/\s*\([^)]*\)$/, '') || null; }
      for (const p of need) st.names[p.id] ??= null;
      save();
    }
  }
  const nameOf = (p) => (ru(p.name) ? p.name : st.names[p.id] || p.name);

  // Премии фильма из Викиданных: победы и номинации по одному названию.
  async function honors(im) {
    if (!im) return [];
    const w = 'https://www.wikidata.org/w/api.php?format=json&origin=*&';
    const q = (await get(`${w}action=query&list=search&srnamespace=0&srlimit=1&srprop=&srsearch=haswbstatement:P345%3D${im}`)).query?.search?.[0]?.title;
    if (!q) return [];
    const cl = (await get(`${w}action=wbgetentities&props=claims&ids=${q}`)).entities?.[q]?.claims || {};
    const ids = (p) => (cl[p] || []).map((c) => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
    const wins = ids('P166'), noms = ids('P1411'), all = [...new Set([...wins, ...noms])].slice(0, 50);
    if (!all.length) return [];
    const ents = (await get(`${w}action=wbgetentities&props=labels&languages=ru|en&ids=${all.join('|')}`)).entities || {};
    const by = new Map();
    const FEST = [[/оскар|academy award/i, 'Оскар'], [/золотой глобус|golden globe/i, 'Золотой глобус'], [/bafta|британск/i, 'BAFTA'], [/канн|cannes|пальмовая/i, 'Канны'], [/венеци|venice|золотой лев/i, 'Венеция'], [/берлин|berlin|золотой медведь/i, 'Берлинале'], [/эмми|emmy/i, 'Эмми'], [/сатурн|saturn/i, 'Сатурн'], [/ника/i, 'Ника'], [/золотой ор[её]л/i, 'Золотой орёл'], [/гильдии|guild/i, 'Гильдии'], [/сезар|césar/i, 'Сезар'], [/critics|критик/i, 'Выбор критиков'], [/хьюго|hugo/i, 'Хьюго']];
    const add = (id, win) => {
      const l = ents[id]?.labels, name = l?.ru?.value || l?.en?.value || '', i = FEST.findIndex((f) => f[0].test(name));
      if (i < 0) return;
      const g = by.get(i) || { t: FEST[i][1], wins: 0, noms: 0, i };
      if (win) g.wins++; else g.noms++;
      by.set(i, g);
    };
    wins.forEach((i) => add(i, true)); noms.filter((n) => !wins.includes(n)).forEach((i) => add(i, false));
    return [...by.values()].sort((a, b) => (b.wins > 0) - (a.wins > 0) || a.i - b.i);
  }

  async function details(film) {
    const f = await locate(film);
    if (!f.tm) return null;
    const tv = f.k === 's';
    const d = await tmdb(`/${tv ? 'tv' : 'movie'}/${f.tm}`, { append_to_response: (tv ? 'aggregate_credits,content_ratings' : 'credits,release_dates') + ',images,videos,external_ids,recommendations', include_image_language: 'ru,en,null', include_video_language: 'ru,en' });
    const cr = d.aggregate_credits || d.credits || {}, job = (p, j) => p.job === j || p.jobs?.some((x) => x.job === j);
    const uniq = (a) => [...new Map(a.map((p) => [p.id, p])).values()];
    const cast = (cr.cast || []).slice(0, 18).map((p) => ({ id: p.id, name: p.name, role: p.character || p.roles?.[0]?.character || '', ph: img(p.profile_path, 'w185') }));
    const man = (p) => ({ id: p.id, name: p.name, ph: img(p.profile_path, 'w185') });
    const dirs = tv && d.created_by?.length ? d.created_by.map(man) : uniq((cr.crew || []).filter((p) => job(p, 'Director'))).slice(0, 4).map(man);
    const dop = uniq((cr.crew || []).filter((p) => job(p, 'Director of Photography'))).slice(0, 2).map(man);
    const im = d.external_ids?.imdb_id || null;
    const base = fromTmdb({ ...d, media_type: tv ? 'tv' : 'movie' }, f.k);
    const vids = (d.videos?.results || []).filter((v) => v.site === 'YouTube' && /trailer|teaser/i.test(v.type)).sort((a, b) => (b.iso_639_1 === 'ru') - (a.iso_639_1 === 'ru') || (b.type === 'Trailer') - (a.type === 'Trailer'));
    const digital = (d.release_dates?.results || []).flatMap((r) => r.release_dates).filter((r) => r.type === 4 || r.type === 5).map((r) => r.release_date.slice(0, 10)).sort()[0] || null;
    const cinema = d.release_date || '', far = (Date.parse(digital) - Date.parse(cinema)) / 864e5; // «в цифре» на третий день после премьеры — ошибка каталога
    const ages = tv ? d.content_ratings?.results?.find((r) => r.iso_3166_1 === 'RU')?.rating : d.release_dates?.results?.find((r) => r.iso_3166_1 === 'RU')?.release_dates?.map((r) => r.certification).find(Boolean);
    const SHORT = { US: 'США', GB: 'Великобритания', KR: 'Южная Корея', AE: 'ОАЭ', CZ: 'Чехия' };
    const country = (d.production_countries || []).map((c) => { if (SHORT[c.iso_3166_1]) return SHORT[c.iso_3166_1]; try { return new Intl.DisplayNames(['ru'], { type: 'region' }).of(c.iso_3166_1); } catch { return c.name; } }).slice(0, 3).join(', ');
    const out = { ...base, im, kp: film.kp, g: (d.genres || []).map((g) => g.name.toLowerCase()).slice(0, 5).join(', ') || base.g, date: d.release_date || d.first_air_date || '', digital: far >= 14 ? digital : null, age: ages || '', country, min: d.runtime || d.episode_run_time?.[0] || null, budget: d.budget || 0, gross: d.revenue || 0, ended: tv ? d.status : '', cast, dirs, dop, trailer: vids[0]?.key || null, stills: (d.images?.backdrops || []).filter((i) => !i.iso_639_1).slice(0, 14).map((i) => ({ s: img(i.file_path, 'w300'), l: img(i.file_path, 'w1280') })), seasons: tv ? (d.seasons || []).filter((s) => s.season_number > 0).map((s) => ({ n: s.season_number, eps: s.episode_count, date: s.air_date || '' })) : [], more: (d.recommendations?.results || []).map((r) => fromTmdb(r, f.k)).filter((r) => r?.ps).slice(0, 12) };
    remember(out);
    const rec = ix.find(film) || ix.find(out);
    if (rec) { let ch = false; for (const k of ['im', 'tm']) if (!rec[k] && out[k]) { rec[k] = out[k]; ch = true; } if (ch) { ix.put(rec); save(); } }
    return out;
  }

  async function person(name, id) {
    if (!id) { const s = (await tmdb('/search/person', { query: name })).results || []; id = s.sort((a, b) => (b.popularity || 0) - (a.popularity || 0))[0]?.id; }
    if (!id) throw Error('Такого человека в каталоге нет');
    const d = await tmdb('/person/' + id, { append_to_response: 'combined_credits' });
    const by = new Map();
    const add = (r, role) => {
      const f = fromTmdb(r);
      if (!f?.t || !f.y || (f.votes < 8 && f.y < new Date().getFullYear() - 1) || (r.genre_ids || []).some((g) => [10767, 10763, 10764].includes(g))) return;
      const k = f.k + f.tm, o = by.get(k) || { ...f, roles: [] };
      if (!o.roles.includes(role)) o.roles.push(role);
      by.set(k, o);
    };
    for (const r of d.combined_credits?.cast || []) if (!/^(self|himself|herself)\b/i.test(r.character || '')) add(r, 'actor');
    for (const r of d.combined_credits?.crew || []) { if (r.job === 'Director') add(r, 'director'); if (r.job === 'Director of Photography') add(r, 'operator'); }
    await russian([{ id, name: d.name }]).catch(() => {});
    return { id, name: ru(name) ? name : nameOf({ id, name: d.name }), en: d.name, ph: img(d.profile_path, 'h632'), born: d.birthday, died: d.deathday, place: d.place_of_birth || '', films: [...by.values()] };
  }
  const season = async (f, n) => ((await tmdb(`/tv/${f.tm}/season/${n}`)).episodes || []).map((e) => ({ n: e.episode_number, t: e.name || 'Серия ' + e.episode_number, date: e.air_date || '' }));

  // ── Списки ──
  const good = (f) => f && f.ps && !(rec(f)?.hide?.[0]) && !(f.r && f.r < st.min);
  async function list(kind, { page = 1, sort = 'pop', genre = '' } = {}) {
    const tv = kind === 's', d1 = tv ? 'first_air_date' : 'primary_release_date', q = { page: String(page), sort_by: { pop: 'popularity.desc', top: 'vote_average.desc', new: d1 + '.desc', old: d1 + '.asc' }[sort], 'vote_count.gte': sort === 'top' ? '1500' : sort === 'pop' ? '40' : '25', [d1 + '.lte']: today() };
    const g = [genre, kind === 'm' ? '16' : ''].filter(Boolean).join(',');
    if (g) q.with_genres = g;
    if (kind !== 'm') q.without_genres = tv ? '16,10767,10763,10764,10766' : '16';
    const jobs = kind === 'm' ? [tmdb('/discover/movie', q), tmdb('/discover/tv', { ...q, ['first_air_date.lte']: today(), sort_by: q.sort_by.replace('primary_release_date', 'first_air_date') })] : [tmdb(tv ? '/discover/tv' : '/discover/movie', q)];
    const res = await Promise.all(jobs), rows = res.flatMap((d, i) => (d.results || []).map((r) => fromTmdb(r, i || tv ? 's' : 'f')));
    if (jobs.length > 1) rows.sort((a, b) => (sort === 'top' ? b.r - a.r : sort === 'new' ? (b.date > a.date ? 1 : -1) : sort === 'old' ? (a.date > b.date ? 1 : -1) : 0));
    return { films: rows.filter(good), more: res.some((d) => d.page < Math.min(d.total_pages, 40)) };
  }
  async function fresh(kind) {
    const tv = kind === 's', d = await tmdb(`/trending/${tv ? 'tv' : 'movie'}/week`);
    return (d.results || []).map((r) => fromTmdb(r, kind)).filter((f) => good(f) && !f.anim && f.date && f.date <= today() && !rec(f)?.seen?.[0]);
  }
  async function search(q) {
    const d = await tmdb('/search/multi', { query: q, include_adult: 'false' });
    const people = (d.results || []).filter((r) => r.media_type === 'person').slice(0, 6);
    await russian(people).catch(() => {});
    const films = (d.results || []).filter((r) => r.media_type !== 'person').map((r) => fromTmdb(r)).filter(Boolean);
    const n = StreamSync.norm(q); // свои отметки находятся и без сети каталога
    const mine = n.length > 1 ? st.doc.films.filter((f) => [f.t, f.o].some((t) => StreamSync.norm(t).includes(n)) && !films.some((x) => rec(x) === f)).slice(0, 8) : [];
    return { films: [...mine, ...films], people: people.map((p) => ({ id: p.id, name: nameOf(p), ph: img(p.profile_path, 'w185') })) };
  }
  // Советы: похожее на то, чему поставлены 9 и 10. Не зашло что-то близкое — вес уходит вниз.
  async function picks() {
    const seeds = st.doc.films.filter((f) => f.rate?.[0] >= 9 || f.rate?.[0] <= 5 && f.rate?.[0]).sort((a, b) => b.rate[1] - a.rate[1] || b.rate[0] - a.rate[0]);
    const use = [...seeds.filter((f) => f.rate[0] >= 9).slice(0, 14), ...seeds.filter((f) => f.rate[0] <= 5).slice(0, 5)];
    if (!use.some((f) => f.rate[0] >= 9)) return [];
    const by = new Map();
    await Promise.all(use.map(async (s) => {
      const f = await locate(s).catch(() => s);
      if (!f.tm) return;
      const d = await tmdb(`/${f.k === 's' ? 'tv' : 'movie'}/${f.tm}/recommendations`).catch(() => ({}));
      const w = s.rate[0] === 10 ? 3 : s.rate[0] === 9 ? 2.2 : -1.5;
      (d.results || []).slice(0, 20).forEach((r, n) => {
        const x = fromTmdb(r, f.k);
        if (!good(x) || !x.date || x.date > today() || x.votes < 300 || x.r < 6.9 || x.anim || rec(x)?.seen?.[0] || rec(x)?.fav?.[0]) return;
        const k = x.k + x.tm, o = by.get(k) || { ...x, pts: 0, from: [] };
        o.pts += w * (1 - n / 40);
        if (w > 0) o.from.push(s.t);
        by.set(k, o);
      });
    }));
    return [...by.values()].filter((o) => o.from.length).map((o) => ({ ...o, pts: o.pts + (o.r - 6.9) * 2 - (o.votes > 14000 ? 2.5 : 0) + (o.y >= new Date().getFullYear() - 5 ? 1.5 : 0) })).sort((a, b) => b.pts - a.pts).slice(0, 18);
  }

  // ── Личные отметки ──
  function verdict(n) { return !n ? '' : n <= 4 ? 'не понравился' : n <= 6 ? 'средний' : 'понравился'; }
  const rec = (f) => ix.find(f);
  const val = (f, k) => { const r = rec(f); return r?.[k]?.[0] ?? null; };
  function mark(f, patch) {
    let r = rec(f);
    const now = Date.now();
    if (!r) { r = { k: f.k, t: f.t }; st.doc.films.push(r); }
    for (const k of ['o', 'y', 'im', 'kp', 'tm', 'g']) if (!r[k] && f[k]) r[k] = f[k];
    ix.put(r); remember(f);
    const before = Object.fromEntries(StreamSync.FIELDS.map((k) => [k, r[k]]));
    const p = { ...patch };
    if ('rate' in p) { p.dec = verdict(p.rate); if (p.rate && f.k !== 's') p.seen = 1; }
    if (p.seen && r.fav?.[0] && !('fav' in p) && f.k !== 's') p.fav = 0; // посмотрел — в избранном ему больше не место, как и на компьютере
    if (p.seen && !r.dec?.[0] && !p.dec) p.dec = 'понравился';
    if (p.seen === 0 && !('dec' in p)) p.dec = '';
    for (const [k, v] of Object.entries(p)) if (JSON.stringify(r[k]?.[0] ?? null) !== JSON.stringify(v)) r[k] = [v, now];
    if (!r.im && r.tm) details(r).catch(() => {}); // номер IMDb нужен, чтобы компьютер узнал тот же фильм
    save(); emit('marks', r); later();
    return () => { const t = Date.now(); for (const k of StreamSync.FIELDS) if (JSON.stringify(r[k]) !== JSON.stringify(before[k])) r[k] = [before[k]?.[0] ?? (k === 'seas' ? [] : k === 'dec' ? '' : k === 'rate' ? null : 0), t]; save(); emit('marks', r); later(); };
  }
  const who = (role, n) => role + '|' + String(n).normalize('NFKC').replace(/ё/g, 'е').replace(/Ё/g, 'Е').replace(/\s+/g, ' ').trim();
  const level = (name, role) => { const p = st.doc.people; return Math.max(p[who(role === 'director' ? 'director' : 'actor', name)]?.[0] || 0, role ? 0 : p[who('director', name)]?.[0] || 0); };
  function setLevel(name, role, n) { st.doc.people[who(role === 'director' ? 'director' : 'actor', name)] = [n, Date.now()]; save(); emit('people'); later(); }

  // ── Обмен с другими устройствами ──
  const cl = StreamSync.client({ base: cfg.sync });
  function setDoc(doc) { st.doc = doc; ix = StreamSync.index(doc.films); st.at = Date.now(); save(); emit('marks'); emit('sync'); }
  function sync() {
    if (!st.secret) return Promise.resolve();
    return (syncing ??= cl.round(st.secret, st.doc).then((r) => { syncError = ''; setDoc(StreamSync.merge(st.doc, r.doc)); }).catch((e) => { syncError = e.message; emit('sync'); throw e; }).finally(() => { syncing = null; }));
  }
  const later = () => { if (!st.secret) return; clearTimeout(timer); timer = setTimeout(() => sync().catch(() => {}), 2500); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync().catch(() => {}); });
  setInterval(() => { if (!document.hidden) sync().catch(() => {}); }, 120000);
  const link = {
    state: () => ({ on: !!st.secret, at: st.at, error: syncError, busy: !!syncing }),
    async join(code) { const s = await cl.accept(code); st.secret = s; save(); await sync(); },
    async offer() { if (!st.secret) { st.secret = StreamSync.newSecret(); save(); } await sync(); return cl.offer(st.secret); },
    async wipe() { if (st.secret) await cl.wipe(st.secret); this.leave(); },
    leave() { st.secret = null; st.at = 0; save(); emit('sync'); }
  };

  // В приложении для Android чужие адреса без разрешения браузеру читает сама оболочка
  const nativeText = (url) => new Promise((ok, no) => {
    const id = 'n' + Date.now() + Math.random().toString(36).slice(2), was = window.__bahCb;
    window.__bahCb = (i, good, body) => { if (i !== id) { was?.(i, good, body); return; } window.__bahCb = was; if (good) ok(body); else no(Error('Адрес не отвечает')); };
    native.httpGetAsync(id, url);
  });

  window.App = { nativeText, cfg, st, native, bus, save, img, get, tmdb, details, person, season, list, fresh, search, picks, honors, russian, nameOf, locate, look, remember, kpPoster, lookKey, rec, val, mark, level, setLevel, verdict, sync, link, setDoc, today, GENRES };
})();
