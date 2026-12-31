'use strict';
// TMDB: подробности, кадры, состав и фильмографии по-русски, без дневного лимита. Нужен личный бесплатный ключ (вставляет владелец).
// Зовут film-details.cjs, film-facts.cjs и main.js (tmdb:local). Данные: The Movie Database, приложение ею не одобрено и не проверено.
const fs = require('node:fs');
const path = require('node:path');

const API = 'https://api.themoviedb.org/3';
const DEFAULT_PROXY = process.env.BAH_STREAM_TMDB_PROXY || 'https://stream.195-10-205-24.sslip.io/tmdb';
const IMG = 'https://image.tmdb.org/t/p/';
const file = (profile) => path.join(profile, 'tmdb-config.json');
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) || {}; } catch { return {}; } };
const str = (v, n = 2000) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const ru = (s) => /[а-яё]/i.test(s || '');
const yearOf = (d) => Number(String(d || '').slice(0, 4)) || null;
const img = (p, size) => (/^\/[\w-]+\.(?:jpg|png|webp)$/.test(p || '') ? IMG + size + p : null);

const token = (profile) => str(readJson(file(profile)).token, 600);
const valid = (t) => /^[0-9a-f]{32}$/i.test(t) || /^eyJ[\w-]+\.[\w-]+\.[\w-]+$/.test(t);
function save(profile, value) {
  const t = str(value, 600);
  if (t && !valid(t)) throw Error('Это не похоже на ключ TMDB: нужен «API Key» (32 знака) или «Read Access Token»');
  fs.writeFileSync(file(profile), JSON.stringify(t ? { token: t } : {}));
  return { configured: !!t };
}
async function call(profile, route, query, fetcher, ms = 9000) {
  const t = token(profile);
  const q = new URLSearchParams({ language: 'ru-RU', ...query });
  const headers = { Accept: 'application/json' };
  let base = API;
  if (t) {
    if (/^eyJ/.test(t)) headers.Authorization = 'Bearer ' + t; else q.set('api_key', t);
  } else {
    base = DEFAULT_PROXY;
  }
  for (let i = 0; ; i++) {
    const r = await fetcher(`${base}${route}?${q}`, { headers, signal: AbortSignal.timeout(ms) });
    if (r.status === 429 && i < 2) { await new Promise((ok) => setTimeout(ok, 1200 * (i + 1))); continue; }
    if (!r.ok) throw Object.assign(Error(r.status === 401 ? 'TMDB не принял ключ' : 'TMDB: HTTP ' + r.status), { httpStatus: r.status });
    return r.json();
  }
}
const test = (profile, fetcher) => call(profile, '/movie/157336', {}, fetcher).then((d) => ({ ok: true, title: d.title }));

// Имена людей TMDB отдаёт латиницей. Русские берём из Wikidata по номеру TMDB и помним навсегда.
async function russianNames(profile, people, fetcher) {
  const f = path.join(profile, 'names-ru.json');
  const known = readJson(f);
  const need = people.filter((p) => p.id && !ru(p.name) && !(p.id in known)).slice(0, 40);
  if (need.length) {
    try {
      const w = 'https://www.wikidata.org/w/api.php?format=json&';
      const get = async (u) => { const r = await fetcher(u, { headers: { 'User-Agent': 'BAH-STREAM/2.0 (personal-media-organizer)' }, signal: AbortSignal.timeout(9000) }); if (!r.ok) throw Error('HTTP ' + r.status); return r.json(); };
      const found = (await get(`${w}action=query&list=search&srnamespace=0&srlimit=50&srprop=&srsearch=${encodeURIComponent('haswbstatement:' + need.map((p) => 'P4985=' + p.id).join('|'))}`)).query?.search?.map((x) => x.title) || [];
      const ents = found.length ? (await get(`${w}action=wbgetentities&props=claims|labels&languages=ru&ids=${found.join('|')}`)).entities || {} : {};
      for (const e of Object.values(ents)) {
        const id = e.claims?.P4985?.[0]?.mainsnak?.datavalue?.value;
        if (id) known[id] = (e.labels?.ru?.value || '').replace(/\s*\([^)]*\)$/, '') || null;
      }
      for (const p of need) known[p.id] ??= null;
      fs.writeFileSync(f, JSON.stringify(known));
    } catch {}
  }
  // Wikidata человека не знает — у TMDB бывают написания на других языках, среди них русское. '' = спросили, нет.
  const rest = people.filter((p) => p.id && !ru(p.name) && known[p.id] === null).slice(0, 14);
  if (rest.length) {
    await Promise.all(rest.map(async (p) => {
      try {
        const aka = (await call(profile, '/person/' + p.id, {}, fetcher)).also_known_as || [];
        known[p.id] = aka.map((s) => s.trim()).find((s) => /^[А-ЯЁ][а-яё.'-]*(?: [А-ЯЁ][а-яё.'-]*){1,3}$/.test(s)) || '';
      } catch {}
    }));
    try { fs.writeFileSync(f, JSON.stringify(known)); } catch {}
  }
  return (p) => (ru(p.name) ? p.name : known[p.id] || p.name);
}

async function resolve(profile, { tmdbId, imdbId, title, originalTitle, year, kind }, fetcher) {
  if (tmdbId) return { id: Number(tmdbId), tv: kind === 'Сериал' };
  if (/^tt\d{7,9}$/.test(imdbId || '')) {
    const d = await call(profile, '/find/' + imdbId, { external_source: 'imdb_id' }, fetcher);
    if (d.movie_results?.[0]) return { id: d.movie_results[0].id, tv: false };
    if (d.tv_results?.[0]) return { id: d.tv_results[0].id, tv: true };
  }
  const name = originalTitle || title;
  if (!name || !year) return null; // без года легко взять однофамильца
  const tv = kind === 'Сериал';
  const d = await call(profile, tv ? '/search/tv' : '/search/movie', { query: name, [tv ? 'first_air_date_year' : 'year']: String(year) }, fetcher);
  const norm = (s) => String(s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const hit = (d.results || []).find((r) => [r.title, r.name, r.original_title, r.original_name].some((t) => norm(t) === norm(name) || norm(t) === norm(title)) && Math.abs((yearOf(r.release_date || r.first_air_date) || 0) - year) <= 1);
  return hit ? { id: hit.id, tv } : null;
}

async function details({ profile, fetcher = fetch, now = new Date(), onPart, ...q }) {
  const at = await resolve(profile, q, fetcher);
  if (!at) return null;
  const d = await call(profile, `/${at.tv ? 'tv' : 'movie'}/${at.id}`, { append_to_response: (at.tv ? 'aggregate_credits,content_ratings' : 'credits,release_dates') + ',images,videos,external_ids', include_image_language: 'ru,en,null', include_video_language: 'ru,en' }, fetcher);
  const cr = d.aggregate_credits || d.credits || {};
  const cast = (cr.cast || []).slice(0, 12), crew = cr.crew || [];
  const job = (p, j) => p.job === j || p.jobs?.some((x) => x.job === j);
  const dirs = [...new Map([...crew.filter((p) => job(p, 'Director')), ...(at.tv ? [] : [])].map((p) => [p.id, p])).values()].slice(0, 40);
  const dop = crew.filter((p) => job(p, 'Director of Photography')).slice(0, 2);
  const known = onPart ? readJson(path.join(profile, 'names-ru.json')) : {};
  const yt = (d.videos?.results || []).filter((v) => v.site === 'YouTube' && /trailer|teaser/i.test(v.type)).sort((a, b) => Number(b.iso_639_1 === 'ru') - Number(a.iso_639_1 === 'ru') || Number(b.type === 'Trailer') - Number(a.type === 'Trailer'))[0]?.key;
  const date = d.release_date || d.first_air_date;
  const digital = (d.release_dates?.results || []).flatMap((r) => r.release_dates || []).filter((r) => r.type === 4 || r.type === 5).map((r) => String(r.release_date).slice(0, 10)).sort()[0] || null;
  const build = (name) => {
  const row = (p) => ({ id: null, tmdb: p.id, name: name(p), ...(ru(p.name) ? {} : { en: p.name }), photo: img(p.profile_path, 'h632') });
  return {
    tmdbId: at.id, kpId: null, imdbId: /^tt\d{7,9}$/.test(d.external_ids?.imdb_id || d.imdb_id || '') ? d.external_ids?.imdb_id || d.imdb_id : q.imdbId || null,
    localizedTitle: ru(d.title || d.name) ? str(d.title || d.name, 300) : null, originalTitle: str(d.original_title || d.original_name, 300) || null,
    releaseDate: /^\d{4}-\d\d-\d\d$/.test(date || '') ? date : null, digitalReleaseDate: digital,
    year: yearOf(date), kind: at.tv ? 'Сериал' : 'Фильм', show: /talk|reality|news/i.test(d.type || ''),
    synopsis: ru(d.overview) ? str(d.overview) : '', genre: (d.genres || []).map((g) => str(g.name, 40).toLowerCase()).filter(Boolean).slice(0, 6).join(', '),
    country: (d.production_countries || []).map((c) => { try { return new Intl.DisplayNames(['ru'], { type: 'region' }).of(c.iso_3166_1); } catch { return c.name; } }).slice(0, 4).join(', '),
    durationMinutes: d.runtime || d.episode_run_time?.[0] || null, tmdbScore: d.vote_count >= 20 ? d.vote_average : null,
    castKp: cast.map((p) => ({ ...row(p), role: str(p.character || p.roles?.[0]?.character, 80) })), directorsKp: dirs.map(row), operators: dop.map(name),
    director: dirs.slice(0, 12).map(name).join(', '), actors: cast.slice(0, 10).map(name).join(', '),
    stills: (d.images?.backdrops || []).filter((i) => !i.iso_639_1).slice(0, 12).map((i) => ({ full: img(i.file_path, 'w1280'), thumb: img(i.file_path, 'w300') })).filter((i) => i.full),
    trailer: /^[\w-]{11}$/.test(yt || '') ? yt : null, posterUrl: img(d.poster_path, 'w500'), honors: null,
    sv: 2, provider: 'TMDB', url: `https://www.themoviedb.org/${at.tv ? 'tv' : 'movie'}/${at.id}`, at: now.toISOString()
  };
  };
  onPart?.(build((p) => (ru(p.name) ? p.name : known[p.id] || p.name)));
  return build(await russianNames(profile, [...cast, ...dirs, ...dop], fetcher));
}

// Все работы человека одним запросом, сразу с годами и русскими названиями.
async function personFilms({ profile, name, en, fetcher = fetch }) {
  const s = await call(profile, '/search/person', { query: name }, fetcher);
  let who = (s.results || []).sort((a, b) => (b.popularity || 0) - (a.popularity || 0))[0];
  if (!who && en) who = (await call(profile, '/search/person', { query: en }, fetcher)).results?.[0];
  if (!who) return null;
  const d = await call(profile, `/person/${who.id}/combined_credits`, {}, fetcher);
  const by = new Map();
  const add = (r, role) => {
    const title = str(r.title || r.name, 300), year = yearOf(r.release_date || r.first_air_date);
    if (!title || (r.vote_count || 0) < 8 && !(year >= new Date().getFullYear() - 1)) return;
    const k = r.media_type + r.id;
    const f = by.get(k) || { tmdbId: r.id, imdbId: null, kpId: null, title, original: str(r.original_title || r.original_name, 300), year, kind: r.media_type === 'tv' ? 'Сериал' : 'Фильм', roles: [], imdb: null, votes: 0, kp: null, tm: r.vote_count >= 20 ? Math.round(r.vote_average * 10) / 10 : null, poster: img(r.poster_path, 'w342') };
    if ((r.genre_ids || []).some((g) => g === 10767 || g === 10763 || g === 10764)) f.show = true;
    if (!f.roles.includes(role)) f.roles.push(role);
    by.set(k, f);
  };
  for (const r of d.cast || []) if (!/^(self|himself|herself)\b/i.test(r.character || '')) add(r, 'actor');
  for (const r of d.crew || []) { if (r.job === 'Director') add(r, 'director'); if (r.job === 'Director of Photography') add(r, 'operator'); }
  return { photoUrl: img(who.profile_path, 'h632'), films: [...by.values()] };
}

// Похожее на любимое. Ответ TMDB по каждому фильму помним 30 дней, поэтому новая оценка пересчитывает подбор сразу.
const REC_WEIGHT = (n) => (n >= 10 ? 3 : n === 9 ? 2.2 : n === 8 ? 0.8 : n === 7 ? 0 : n >= 5 ? -1.2 : -2.5);
const recKey = (s) => s.imdbId || s.title + '|' + s.year;
const stemOf = (t) => String(t || '').toLowerCase().replace(/ё/g, 'е').split(/[:.\u2014]| \d+$/)[0].trim();
let recJob = null;
async function recommend({ profile, seeds, fetcher = fetch, now = new Date() }) {
  const f = path.join(profile, 'tmdb-recs.json');
  const known = readJson(f);
  const stale = (s) => {
    const entry = known[recKey(s)];
    if (!entry || !(now.getTime() - (entry.at || 0) < 30 * 864e5)) return true;
    return Array.isArray(entry.rows) && entry.rows.some((r) => typeof r.anim !== 'boolean');
  };
  const fill = async (list) => {
    let i = 0, n = 0;
    const work = async () => {
      while (i < list.length) {
        const s = list[i++];
        try {
          const at = await resolve(profile, s, fetcher);
          const d = at ? await call(profile, `/${at.tv ? 'tv' : 'movie'}/${at.id}/recommendations`, {}, fetcher) : { results: [] };
          known[recKey(s)] = { at: Date.now(), rows: (d.results || []).slice(0, 20).map((r) => { const tv = r.media_type ? r.media_type === 'tv' : at.tv, g = r.genre_ids || []; return { tmdbId: r.id, title: str(r.title || r.name, 300), original: str(r.original_title || r.original_name, 300), date: r.release_date || r.first_air_date || '', kind: tv ? 'Сериал' : 'Фильм', tm: r.vote_average, votes: r.vote_count, poster: img(r.poster_path, 'w342'), family: g.includes(10751) && g.includes(16), anim: g.includes(16), genres: g }; }) };
          if (++n % 12 === 0) fs.writeFileSync(f, JSON.stringify(known));
        } catch (e) { if (e.httpStatus === 401) throw e; }
      }
    };
    await Promise.all([work(), work(), work(), work()]);
    if (n) fs.writeFileSync(f, JSON.stringify(known));
  };
  const need = seeds.filter((s) => REC_WEIGHT(s.score) && stale(s));
  const main = need.filter((s) => s.score >= 9), rest = need.filter((s) => s.score < 9);
  if (main.length) await fill(main);
  if (rest.length && !recJob) recJob = fill(rest).catch(() => {}).finally(() => { recJob = null; }); // слабые оценки доучиваем фоном
  const by = new Map(), today = now.toISOString().slice(0, 10), year = now.getFullYear();
  for (const s of seeds) {
    const w = REC_WEIGHT(s.score);
    if (w) (known[recKey(s)]?.rows || []).forEach((r, n) => {
      const minVote = r.kind === 'Сериал' ? 7.5 : 6.9;
      if (!r.title || !(r.votes >= 400) || !(r.tm >= minVote) || !r.date || r.date > today || r.family || r.anim) return;
      const k = r.kind + r.tmdbId, o = by.get(k) || { ...r, tm: Math.round(r.tm * 10) / 10, year: yearOf(r.date), from: [], pts: 0 };
      o.pts += w * (1 - n / 40);
      if (w >= 2) o.from.push(s.name);
      by.set(k, o);
    });
  }
  // Не зашла одна часть — остальные не предлагаем
  const cold = new Set(seeds.filter((s) => s.score && s.score <= 6).flatMap((s) => [s.title, s.originalTitle].map(stemOf)).filter((t) => t.length > 4));
  return [...by.values()].filter((o) => o.from.length && !cold.has(stemOf(o.title)) && !cold.has(stemOf(o.original)))
    // Хиты на 10+ тысяч голосов человек почти наверняка видел: вперёд идёт менее заезженное и более свежее
    .map((o) => ({ ...o, pts: o.pts + (o.tm - 6.9) * 2.2 - (o.votes > 14000 ? 3.5 : o.votes > 8000 ? 1.6 : 0) + (o.year >= year - 4 ? 2.0 : o.year >= year - 8 ? 1.0 : 0) }))
    .filter((o) => o.pts > 1.5).sort((a, b) => b.pts - a.pts).slice(0, 240);
}
const personPhoto = async (profile, name, fetcher) => {
  const r = (await call(profile, '/search/person', { query: name }, fetcher)).results || [];
  return img(r.sort((a, b) => (b.popularity || 0) - (a.popularity || 0))[0]?.profile_path, 'h632');
};

const GENRE_RU = {
  12: 'приключения', 14: 'фэнтези', 16: 'мультфильм', 18: 'драма', 27: 'ужасы',
  28: 'боевик', 35: 'комедия', 36: 'история', 37: 'вестерн', 53: 'триллер',
  80: 'криминал', 99: 'документальный', 878: 'фантастика', 9648: 'детектив',
  10402: 'музыка', 10749: 'мелодрама', 10751: 'семейный', 10752: 'военный',
  10759: 'боевик', 10765: 'фантастика', 10768: 'военный'
};
const mapGenres = (ids) => [...new Set((Array.isArray(ids) ? ids : []).map((id) => GENRE_RU[id]).filter(Boolean))].slice(0, 5).join(', ');
const mapOrigin = (arr) => {
  const dn = new Intl.DisplayNames(['ru'], { type: 'region' });
  return (Array.isArray(arr) ? arr : []).map((c) => {
    if (c === 'US') return 'США';
    if (c === 'KR') return 'Южная Корея';
    if (c === 'RU') return 'Россия';
    try { return dn.of(c); } catch { return c; }
  }).filter(Boolean).join(', ');
};

async function discoverFresh({ profile, fetcher = fetch, now = new Date() }) {
  const yr = now.getFullYear();
  const from = `${yr - 1}-01-01`;
  const today = now.toISOString().slice(0, 10);
  const feeds = await Promise.allSettled([
    call(profile, '/trending/tv/week', {}, fetcher),
    call(profile, '/tv/on_the_air', { page: '1' }, fetcher),
    call(profile, '/discover/tv', { sort_by: 'popularity.desc', 'first_air_date.gte': from, 'first_air_date.lte': today, 'vote_count.gte': '25', 'vote_average.gte': '6.8', without_genres: '10767,10763,10764', page: '1' }, fetcher),
    call(profile, '/discover/tv', { sort_by: 'popularity.desc', 'first_air_date.gte': from, 'first_air_date.lte': today, 'vote_count.gte': '25', 'vote_average.gte': '6.8', without_genres: '10767,10763,10764', page: '2' }, fetcher),
    call(profile, '/trending/movie/week', {}, fetcher),
    call(profile, '/movie/now_playing', { page: '1' }, fetcher),
    call(profile, '/discover/movie', { sort_by: 'popularity.desc', 'primary_release_date.gte': from, 'primary_release_date.lte': today, 'vote_count.gte': '40', 'vote_average.gte': '5.8', without_genres: '16', include_adult: 'false', page: '1' }, fetcher),
    call(profile, '/discover/movie', { sort_by: 'popularity.desc', 'primary_release_date.gte': from, 'primary_release_date.lte': today, 'vote_count.gte': '40', 'vote_average.gte': '5.8', without_genres: '16', include_adult: 'false', page: '2' }, fetcher),
    call(profile, '/discover/movie', { with_genres: '16', sort_by: 'popularity.desc', 'primary_release_date.gte': from, 'primary_release_date.lte': today, 'vote_count.gte': '30', 'vote_average.gte': '6.2', include_adult: 'false', page: '1' }, fetcher),
  ]);
  const pick = (i) => (feeds[i].status === 'fulfilled' && Array.isArray(feeds[i].value?.results) ? feeds[i].value.results : []);
  const normRow = (r, forcedKind) => {
    const kind = forcedKind || (r.media_type === 'tv' ? 'Сериал' : 'Фильм');
    const g = Array.isArray(r.genre_ids) ? r.genre_ids : [];
    const oc = Array.isArray(r.origin_country) ? r.origin_country : [];
    const lang = String(r.original_language || '').toLowerCase();
    const isAnim = g.includes(16);
    if (r.adult) return null;
    if (isAnim && (oc.includes('JP') || lang === 'ja')) return null; // аниме исключено
    if (oc.includes('RU') || oc.includes('IN') || lang === 'hi' || lang === 'ru') return null;
    if (/[\u0900-\u097F]/.test(String(r.title || r.name || ''))) return null; // индийские релизы без origin_country
    if (g.some((x) => x === 10767 || x === 10763 || x === 10764)) return null; // ток-шоу/новости/реалити
    const vc = Number(r.vote_count || 0), va = Number(r.vote_average || 0);
    if (vc < 15 || va < (kind === 'Сериал' ? 6.8 : 5.5)) return null; // отсеиваем шум из trending
    if (kind === 'Сериал' && oc.some((c) => ['KR', 'CN', 'TH', 'JP', 'TR', 'BR', 'GR'].includes(c)) && (va < 7.8 || vc < 40)) return null;
    const date = r.release_date || r.first_air_date || '';
    const y = yearOf(date);
    if (!y || y < yr - 1) return null;
    const title = str(r.title || r.name, 300);
    const originalTitle = str(r.original_title || r.original_name, 300);
    if (!title) return null;
    return {
      tmdbId: Number(r.id),
      title,
      localizedTitle: ru(title) ? title : null,
      originalTitle: originalTitle || title,
      year: y,
      releaseDate: /^\d{4}-\d\d-\d\d$/.test(date) ? date : null,
      kind,
      tmdbRating: typeof r.vote_average === 'number' && r.vote_count > 0 ? Math.round(r.vote_average * 10) / 10 : null,
      tmdbVotes: Number(r.vote_count || 0),
      posterPath: /^\/[A-Za-z0-9_-]+\.jpg$/.test(r.poster_path || '') ? r.poster_path : null,
      synopsis: ru(r.overview) ? str(r.overview, 1600) : '',
      genre: mapGenres(g),
      country: mapOrigin(oc),
      isCartoon: isAnim,
      genreIds: g,
    };
  };
  const dedupe = (rows, limit) => {
    const seen = new Set();
    const out = [];
    for (const r of rows) {
      if (!r || !r.tmdbId) continue;
      const k = r.kind + ':' + r.tmdbId;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(r);
      if (out.length >= limit) break;
    }
    return out;
  };
  const tvRows = dedupe([...pick(0), ...pick(1), ...pick(2), ...pick(3)].map((r) => normRow(r, 'Сериал')), 18);
  const movieRows = dedupe([...pick(4), ...pick(5), ...pick(6), ...pick(7)].map((r) => normRow(r, 'Фильм')).filter((r) => r && !r.isCartoon), 18);
  const toonRows = dedupe(pick(8).map((r) => normRow(r, 'Фильм')).filter((r) => r && r.isCartoon), 8);
  return { tv: tvRows, movies: movieRows, cartoons: toonRows, items: [...tvRows, ...movieRows, ...toonRows] };
}

async function externalIds({ profile, tmdbId, kind, fetcher = fetch }) {
  const tv = kind === 'Сериал';
  const d = await call(profile, `/${tv ? 'tv' : 'movie'}/${Number(tmdbId)}/external_ids`, {}, fetcher, 6000);
  return /^tt\d{7,9}$/.test(d?.imdb_id || '') ? d.imdb_id : null;
}

module.exports = { recommend, discoverFresh, externalIds, personPhoto, token, valid, save, test, details, personFilms, status: (p) => ({ configured: !!token(p), proxyReady: !!DEFAULT_PROXY, tail: token(p).slice(-4) }) };
