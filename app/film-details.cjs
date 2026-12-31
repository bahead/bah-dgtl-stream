'use strict';
// Подробности фильма по требованию: год, описание, состав, режиссёры, награды и номинации. Зовёт main.js, когда карточку открыли.
// Кинопоиск (3 запроса, потом из кэша); нет лимита или сети — Wikidata и Википедия без ключа.
const fs = require('node:fs');
const path = require('node:path');
const kp = require('./kinopoisk-provider.cjs');
const { parseStaff, actorsLine } = require('./kp-cast.cjs');
const { AWARDS, kpNumber } = require('./film-facts.cjs');
const tmdb = require('./tmdb.cjs');

const UA = { 'User-Agent': 'BAH-STREAM/2.0 (personal-media-organizer)', Accept: 'application/json' };
const DAY = 86400000;
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) || {}; } catch { return {}; } };
const writeJson = (f, o) => { fs.writeFileSync(f + '.tmp', JSON.stringify(o)); fs.renameSync(f + '.tmp', f); };
const num = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : null);
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const ruText = (s) => /[а-яё]/i.test(s || '');

async function getJson(url, fetcher, headers = {}, ms = 9000) {
  const r = await fetcher(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw Object.assign(Error('HTTP ' + r.status), { httpStatus: r.status });
  return r.json();
}

// Кинопоиск пишет «Премия канала «MTV»» и «Премия Гильдии актеров» — приводим к именительному
const awardTitle = (name) => name.replace(/^Премия\s+/i, '').replace(/^канала\s+«?MTV»?$/i, 'MTV').replace(/^Гильдии акт[её]ров$/i, 'Гильдия актёров').replace(/^Золотой орел$/i, 'Золотой орёл');
// Награды Кинопоиска: победы и номинации по фестивалям, главные первыми.
function honorsOf(items) {
  const by = new Map();
  for (const a of items || []) {
    const name = str(a.name, 100), what = str(a.nominationName, 160);
    if (!name) continue;
    const known = AWARDS.find((w) => w[2].test(name)) || (/британск\S* академи/i.test(name) ? AWARDS.find((w) => w[0] === 'bafta') : null);
    const id = known ? known[0] : 'kp-' + awardTitle(name).toLowerCase();
    const g = by.get(id) || { id, title: known ? known[1] : awardTitle(name), wins: 0, noms: 0, items: [], rank: known ? AWARDS.indexOf(known) : 50 };
    if (a.win) g.wins++; else g.noms++;
    g.items.push({ win: !!a.win, text: what || (a.win ? 'победа' : 'номинация'), year: num(a.year) });
    by.set(id, g);
  }
  return [...by.values()]
    .map((g) => ({ ...g, items: g.items.sort((a, b) => Number(b.win) - Number(a.win)).slice(0, 16) }))
    .sort((a, b) => Number(b.wins > 0) - Number(a.wins > 0) || a.rank - b.rank || b.wins - a.wins || b.noms - a.noms)
    .slice(0, 8)
    .map(({ rank, ...g }) => g);
}

// Оценки Кинопоиска и IMDb открыты без ключа и без лимита.
async function openRating(id, fetcher) {
  const r = await fetcher(`https://rating.kinopoisk.ru/${Number(id)}.xml`, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(6000) });
  const t = r.ok ? await r.text() : '';
  const g = (n) => { const m = t.match(new RegExp(`<${n}_rating num_vote="(\\d+)">([\\d.]+)<`)); return m && Number(m[2]) > 0 ? { v: Math.round(Number(m[2]) * 10) / 10, n: Number(m[1]) } : null; };
  return { kp: g('kp'), imdb: g('imdb') };
}

let kpPause = 0; // лимит кончился — полчаса не стучимся, сразу идём к другим
const kpReady = (profile) => { const c = kp.resolveCreds(profile); return c.apiKey && c.provider === 'unofficial' && Date.now() > kpPause ? c.apiKey : null; };
const noteLimit = (e) => { if ([402, 429].includes(e?.httpStatus)) kpPause = Date.now() + 30 * 60000; };

async function fromKp({ id, profile, fetcher, now }) {
  const { provider, apiKey } = kp.resolveCreds(profile);
  if (!apiKey || provider !== 'unofficial' || !kpReady(profile)) return null;
  const base = kp.PROVIDERS.unofficial.baseUrl, h = { 'X-API-KEY': apiKey };
  const [film, staff, aw] = await Promise.all([
    getJson(`${base}/api/v2.2/films/${id}`, fetcher, h),
    getJson(`${base}/api/v1/staff?filmId=${id}`, fetcher, h).catch(() => null),
    getJson(`${base}/api/v2.2/films/${id}/awards`, fetcher, h).catch(() => null)
  ]);
  const s = parseStaff('unofficial', staff);
  const isSeries = film.serial === true || /SERIES|TV_SHOW/.test(film.type || '');
  return {
    kpId: String(id),
    imdbId: /^tt\d{7,9}$/.test(film.imdbId || '') ? film.imdbId : null,
    localizedTitle: str(film.nameRu, 300) || null,
    originalTitle: str(film.nameOriginal || film.nameEn, 300) || null,
    year: num(film.year), endYear: num(film.endYear),
    kind: isSeries ? 'Сериал' : 'Фильм',
    show: film.type === 'TV_SHOW',
    synopsis: str(film.description || film.shortDescription, 2000),
    genre: (film.genres || []).map((g) => str(g.genre, 40)).filter(Boolean).slice(0, 6).join(', '),
    country: (film.countries || []).map((c) => str(c.country, 60)).filter(Boolean).slice(0, 4).join(', '),
    durationMinutes: num(film.filmLength),
    kp: num(film.ratingKinopoisk), kpVotes: num(film.ratingKinopoiskVoteCount),
    imdb: num(film.ratingImdb), imdbVotes: num(film.ratingImdbVoteCount),
    ageLimit: num(String(film.ratingAgeLimits || '').match(/\d+/)?.[0]),
    castKp: s.cast, directorsKp: s.directorsKp, director: s.directors.join(', '), actors: actorsLine(s.cast),
    operators: s.operators,
    honors: aw ? honorsOf(aw.items) : null,
    provider: 'Кинопоиск', url: `https://www.kinopoisk.ru/film/${id}/`, at: now.toISOString()
  };
}

// Запасной путь без ключа: Wikidata знает год, людей и страну, Википедия — о чём фильм.
async function fromWiki({ kpId, imdbId, fetcher, now }) {
  const who = kpId ? `?f wdt:P2603 "${Number(kpId)}"` : `?f wdt:P345 "${imdbId}"`;
  const L = (p, k) => `{ ?f wdt:${p} ?x . ?x rdfs:label ?v FILTER(LANG(?v)="ru") BIND("${k}" AS ?k) }`;
  const q = `SELECT ?k ?v WHERE { hint:Query hint:optimizer "None" . ${who} . { ${[L('P57', 'dir'), L('P161', 'cast'), L('P495', 'country'), L('P136', 'genre'), L('P31', 'type'), '{ ?f wdt:P577 ?d BIND(STR(YEAR(?d)) AS ?v) BIND("year" AS ?k) }', '{ ?f wdt:P580 ?d BIND(STR(YEAR(?d)) AS ?v) BIND("year" AS ?k) }', '{ ?f wdt:P345 ?v BIND("imdb" AS ?k) }', '{ ?f wdt:P2603 ?v BIND("kp" AS ?k) }', '{ ?f wdt:P2047 ?m BIND(STR(?m) AS ?v) BIND("len" AS ?k) }', '{ ?f rdfs:label ?v FILTER(LANG(?v)="ru") BIND("ru" AS ?k) }', '{ ?f rdfs:label ?v FILTER(LANG(?v)="en") BIND("en" AS ?k) }', '{ ?w schema:about ?f ; schema:isPartOf <https://ru.wikipedia.org/> ; schema:name ?v BIND("wiki" AS ?k) }'].join(' UNION ')} } }`;
  const rows = (await getJson('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), fetcher, {}, 12000)).results.bindings;
  if (!rows.length) return null;
  const g = {};
  for (const r of rows) { const a = (g[r.k.value] ??= []); if (!a.includes(r.v.value)) a.push(r.v.value); }
  let synopsis = '', url = null;
  if (g.wiki?.[0]) {
    try {
      const w = await getJson('https://ru.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(g.wiki[0].replace(/ /g, '_')), fetcher);
      synopsis = str(w.extract, 2000).replace(/\s*\((?:англ|фр|исп|нем|итал|яп|кор)\.[^)]*\)/g, '');
      url = w.content_urls?.desktop?.page || null;
    } catch {}
  }
  const clean = (s) => s.replace(/\s*\([^)]*\)$/, '');
  const years = (g.year || []).map(Number).filter(Boolean);
  return {
    kpId: kpId ? String(kpId) : g.kp?.[0] || null, imdbId: g.imdb?.find((i) => /^tt\d{7,9}$/.test(i)) || null,
    localizedTitle: g.ru ? clean(g.ru[0]) : null, originalTitle: g.en ? clean(g.en[0]) : null,
    year: years.length ? Math.min(...years) : null, kind: /сериал|телешоу|телепередач/i.test((g.type || []).join(' ')) ? 'Сериал' : 'Фильм',
    show: /телепередач|ток-шоу|телешоу|скетч/i.test((g.type || []).join(' ')),
    synopsis, genre: (g.genre || []).slice(0, 5).join(', '), country: (g.country || []).slice(0, 3).join(', '), durationMinutes: num(g.len?.[0]),
    director: (g.dir || []).slice(0, 12).map(clean).join(', '), actors: (g.cast || []).slice(0, 10).map(clean).join(', '),
    castKp: null, directorsKp: null, honors: null, partial: true, provider: 'Википедия', url, at: now.toISOString()
  };
}

// Файл сведений весит полтора мегабайта: держим в памяти, на диск пишем в фоне.
const mem = new Map();
const cacheOf = (file) => { if (!mem.has(file)) mem.set(file, { data: readJson(file), timer: null }); return mem.get(file).data; };
function keep(file) {
  const m = mem.get(file);
  m.timer ??= setTimeout(() => { m.timer = null; fs.promises.writeFile(file + '.tmp', JSON.stringify(m.data)).then(() => fs.promises.rename(file + '.tmp', file)).catch(() => {}); }, 1500);
}

// onPart получает сведения по мере прихода: актёры и описание, оценки, русские имена. Каждый раз — всё, что уже известно.
const flight = new Map();
function filmDetails({ onPart, ...o }) {
  const k = o.kpId ? 'kp' + o.kpId : o.imdbId || (o.tmdbId ? 'tm' + o.tmdbId : o.title && o.year && tmdb.token(o.profile) ? `t:${o.title}|${o.year}|${o.kind}` : null);
  if (!k) return Promise.resolve(null);
  let f = flight.get(k);
  if (!f) {
    f = { subs: new Set(), known: null };
    const tell = (p) => { f.known = { partial: true, ...f.known, ...p }; for (const s of f.subs) try { s(f.known); } catch {} };
    f.job = load(o, k, tell).finally(() => flight.delete(k));
    flight.set(k, f);
  }
  if (onPart) { f.subs.add(onPart); if (f.known) onPart(f.known); }
  return f.job;
}
const LATE = 4000; // TMDB молчит дольше — параллельно спрашиваем Кинопоиск и Википедию
async function load({ profile, kpId, imdbId, tmdbId, title, originalTitle, year, kind, fetcher = fetch, now = new Date() }, k, tell) {
  const file = path.join(profile, 'film-details.json');
  const cache = cacheOf(file);
  const old = cache[k];
  const fresh = old && now.getTime() - Date.parse(old.at) < (old.partial || (old.releaseDate && Date.parse(old.releaseDate) > now.getTime() - 120 * DAY && !old.digitalReleaseDate) ? 1 : old.year >= now.getFullYear() - 1 ? 7 : 60) * DAY;
  const hasTm = !!tmdb.token(profile);
  // Ответ получен до ключа TMDB: спрашиваем заново один раз, там полнее и есть обложка.
  if (fresh && !(hasTm && (old.tmdbId ? old.sv !== 2 : !old.tmdbMiss))) return old;
  const apiKey = kpReady(profile), api = kp.PROVIDERS.unofficial.baseUrl, h = { 'X-API-KEY': apiKey };
  let tmdbMiss = false, main = false;
  // TMDB — главный: один запрос, без дневного лимита. С Кинопоиска тогда нужны только оценки и награды.
  const tm = hasTm ? tmdb.details({ profile, tmdbId, imdbId, title, originalTitle, year, kind, fetcher, now, onPart: (d) => { main = true; tell({ ...d, partial: false }); } }).then((d) => { tmdbMiss = !d; return d; }, () => null) : Promise.resolve(null);
  const number = (async () => {
    let id = num(kpId);
    const imdb = id ? null : imdbId || (await tm)?.imdbId;
    if (id || !imdb) return id;
    if (hasTm || !apiKey) id = num(await kpNumber(imdb, fetcher).catch(() => null)); // номер Кинопоиска из Wikidata
    if (!id && apiKey) try { id = num(((await getJson(`${api}/api/v2.2/films?imdbId=${imdb}`, fetcher, h)).items || []).find((f) => f.imdbId === imdb)?.kinopoiskId); } catch (e) { noteLimit(e); }
    return id;
  })();
  const rated = number.then((id) => (id ? openRating(id, fetcher) : null)).catch(() => null).then((r) => {
    const v = { ...(r?.kp && { kp: r.kp.v, kpVotes: r.kp.n }), ...(r?.imdb && { imdb: r.imdb.v, imdbVotes: r.imdb.n }) };
    if (v.kp || v.imdb) tell(v);
    return v;
  });
  const spare = async () => {
    const id = await number, imdb = imdbId || null;
    let d = null;
    try { if (id) d = await fromKp({ id, profile, fetcher, now }); } catch (e) { noteLimit(e); }
    if (!d && (id || imdb)) try { d = await fromWiki({ kpId: id, imdbId: imdb, fetcher, now }); } catch {}
    if (d && !main) tell(d);
    return d;
  };
  let timer;
  const first = await Promise.race([tm, new Promise((r) => { timer = setTimeout(r, LATE, LATE); })]);
  clearTimeout(timer);
  let out;
  if (first === LATE) { const s = spare(); out = (await tm) || (await s); } else out = first || (await spare());
  const id = await number;
  if (out?.provider === 'TMDB') {
    out.kpId = id ? String(id) : null;
    // Награды и описание не держат карточку: не успели за две секунды — придут следом и допишутся.
    const late = (p) => { let over = false, t; return Promise.race([p.then((v) => { clearTimeout(t); if (!v) return; Object.assign(out, v); if (over) { keep(file); tell({ ...v, late: true }); } }, () => {}), new Promise((r) => { t = setTimeout(() => { over = true; r(); }, 2000); })]); };
    if (old?.honors) out.honors = old.honors;
    await Promise.all([
      !out.honors && id && apiKey ? late(getJson(`${api}/api/v2.2/films/${id}/awards`, fetcher, h).then((a) => ({ honors: honorsOf(a.items) }), (e) => { noteLimit(e); if (!e.httpStatus) kpPause = Math.max(kpPause, Date.now() + 5 * 60000); })) : null,
      !out.synopsis && (id || out.imdbId) ? late(fromWiki({ kpId: id, imdbId: out.imdbId, fetcher, now }).then((d) => (d?.synopsis ? { synopsis: d.synopsis, synopsisFrom: { provider: d.provider, url: d.url } } : null))) : null
    ]);
  }
  if (out && id && !out.kp) Object.assign(out, await rated);
  if (tmdbMiss && (out || old)) (out || old).tmdbMiss = true;
  if (!out) return old || null;
  if (old && !old.partial && out.partial) return old;
  cache[k] = out;
  const keys = Object.keys(cache);
  if (keys.length > 1500) delete cache[keys[0]];
  keep(file);
  return out;
}

// Что дописать в карточку каталога. Личное не трогаем никогда: оценку, избранное, «смотрел».
function patchFor(x, d) {
  const p = {};
  const put = (k, v) => { if (v !== null && v !== undefined && v !== '' && JSON.stringify(x[k]) !== JSON.stringify(v)) p[k] = v; };
  const fill = (k, v) => { if (!x[k]) put(k, v); };
  fill('kpId', d.kpId); fill('imdbId', d.imdbId); fill('tmdbId', d.tmdbId); fill('year', d.year); fill('durationMinutes', d.durationMinutes);
  if (!d.partial) {
    if (d.castKp?.length) { put('castKp', d.castKp); put('actors', d.actors); }
    if (d.directorsKp?.length) { put('directorsKp', d.directorsKp); put('director', d.director); }
    put('genre', d.genre); put('country', d.country); put('ageLimit', d.ageLimit);
    if (d.honors) put('honors', d.honors);
    if (d.kp) { put('kp', d.kp); put('kpVotes', d.kpVotes); }
    if (d.imdb && !x.imdb) { put('imdb', d.imdb); put('imdbVotes', d.imdbVotes); }
  } else {
    for (const k of ['director', 'actors', 'genre', 'country']) fill(k, d[k]);
    if (d.kp) { put('kp', d.kp); put('kpVotes', d.kpVotes); }
    if (d.imdb && !x.imdb) { put('imdb', d.imdb); put('imdbVotes', d.imdbVotes); }
  }
  const own = x.synopsisProvenance?.provider === 'Кинопоиск';
  if (d.synopsis?.length >= 40 && (!own || !x.synopsis) && (!d.partial || !(x.synopsis || x.description))) {
    put('synopsis', d.synopsis);
    p.synopsisProvenance = { ...(d.synopsisFrom || { provider: d.provider, url: d.url }), checkedAt: d.at };
  }
  if (ruText(d.localizedTitle) && !ruText(x.localizedTitle || x.title)) put('localizedTitle', d.localizedTitle);
  if (d.originalTitle && (!x.originalTitle || (ruText(x.originalTitle) && !ruText(d.originalTitle)))) put('originalTitle', d.originalTitle);
  if (d.kind === 'Сериал' && x.kind !== 'Сериал' && (!d.partial || !x.year)) put('kind', 'Сериал');
  if (d.show) put('show', true);
  if (d.releaseDate) put('releaseDate', d.releaseDate);
  if (d.digitalReleaseDate) fill('digitalReleaseDate', d.digitalReleaseDate);
  p.detailsAt = d.at;
  if (!d.partial) p.detailsFull = true; // запасной ответ Википедии не считаем окончательным
  return p;
}

// Сборники вроде «Любовь, смерть и роботы»: кто снял какую серию (TVmaze, без ключа).
async function episodeCrew({ profile, tvmazeId, seasons, fetcher = fetch, now = new Date(), wait = 550 }) {
  const id = num(tvmazeId);
  if (!id) return null;
  const file = path.join(profile, 'episode-crew.json');
  const old = readJson(file)[id];
  if (old && now.getTime() - Date.parse(old.at) < 30 * DAY) return old.by;
  const eps = (await getJson(`https://api.tvmaze.com/shows/${id}/episodes`, fetcher, {}, 20000)).slice(0, 80);
  const by = {};
  let failed = 0;
  for (const e of eps) {
    try {
      for (const c of await getJson(`https://api.tvmaze.com/episodes/${e.id}/guestcrew`, fetcher)) {
        if (c.guestCrewType === 'Director') (by[c.person.name] ??= []).push({ s: e.season, e: e.number, name: e.name });
      }
    } catch { if (++failed > 5) break; }
    await new Promise((r) => setTimeout(r, wait)); // не больше 20 запросов за 10 секунд
  }
  if (failed <= 5) writeJson(file, { ...readJson(file), [id]: { at: now.toISOString(), by } });
  return by;
}

module.exports = { openRating, filmDetails, patchFor, honorsOf, episodeCrew };
