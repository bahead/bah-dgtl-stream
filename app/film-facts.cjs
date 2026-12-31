'use strict';
// Факты о фильме (награды, сборы, оператор, анимация и возраст), фильмографии людей и подборка мультфильмов для семьи.
// Зовёт main.js. Источники: Wikidata (без ключа), рейтинги IMDb из локального набора, Кинопоиск — если есть ключ и лимит.
const fs = require('node:fs');
const path = require('node:path');
const kp = require('./kinopoisk-provider.cjs');
const { ratings } = require('./metadata.cjs');
const tmdb = require('./tmdb.cjs');

const UA = { 'User-Agent': 'BAH-STREAM/2.0 (personal-media-organizer)', Accept: 'application/json' };
const DAY = 86400000;
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) || {}; } catch { return {}; } };
const writeJson = (f, o) => { fs.writeFileSync(f + '.tmp', JSON.stringify(o)); fs.renameSync(f + '.tmp', f); };
const norm = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

async function getJson(url, fetcher, headers = {}, ms = 25000) {
  const r = await fetcher(url, { headers: { ...UA, ...headers }, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw Object.assign(Error('HTTP ' + r.status), { httpStatus: r.status });
  return r.json();
}
const sparql = async (q, fetcher, ms) => (await getJson('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), fetcher, {}, ms)).results.bindings;
const HINT = 'hint:Query hint:optimizer "None" . ';

// Порядок = важность: первая награда попадает на обложку.
const AWARDS = [
  ['oscar', 'Оскар', /оскар/i],
  ['cannes', 'Канны', /каннск|пальмовая ветвь/i],
  ['venice', 'Венеция', /венецианск|золотой лев|серебр\S* лев|кубок вольпи/i],
  ['berlin', 'Берлинале', /берлинск|(золот|серебр)\S* медвед/i],
  ['sundance', 'Сандэнс', /сандэнс|санденс/i],
  ['globe', 'Золотой глобус', /глобус/i],
  ['bafta', 'BAFTA', /bafta/i],
  ['emmy', 'Эмми', /эмми/i],
  ['cesar', 'Сезар', /сезар/i],
  ['saturn', 'Сатурн', /сатурн/i],
  ['critics', 'Выбор критиков', /выбор критиков|critics/i],
  ['annie', 'Энни', /«энни»/i]
];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function groupAwards(names) {
  const out = [];
  const uniq = [...new Map(names.map((n) => [norm(n), n])).values()];
  for (const [id, title, re] of AWARDS) {
    const hit = uniq.filter((n) => re.test(n));
    if (hit.length) out.push({ id, title, count: hit.length, items: hit.map(cap).slice(0, 12) });
  }
  const rest = uniq.filter((n) => !AWARDS.some((a) => a[2].test(n)));
  if (rest.length) out.push({ id: 'other', title: 'Другие награды', count: rest.length, items: rest.map(cap).slice(0, 12) });
  return out;
}

const ANIM = /мультфильм|мультсериал|анимац|аниме|мультипликац/i;
const ADULT = /ужас|триллер|чёрный юмор|черный юмор|эротич|для взрослых|криминал|боевик-?триллер|слэшер|адалт/i;
const KIDS = /семейн|детск|сказк/i;
// family — можно с ребёнком; adult-animation — анимация для взрослых, живёт среди обычных фильмов и сериалов.
function audienceOf({ types = [], genres = [], ages = [], kpAge = null }) {
  const all = [...types, ...genres].join(' | ');
  const animated = ANIM.test(all);
  const age = kpAge ?? Math.max(-1, ...ages.map((a) => Number(String(a).match(/^(\d{1,2})\+$/)?.[1] ?? -1)));
  const adult = age >= 16 || ADULT.test(all);
  // Мультсериал или аниме без пометки «детский/семейный» — для взрослых: «Секретный уровень», «Любовь, смерть и роботы».
  if (animated) return adult || (/сериал|аниме/i.test(all) && !KIDS.test(all)) ? 'adult-animation' : 'family';
  return !adult && KIDS.test(all) && age < 13 ? 'family' : null;
}

async function refreshFacts({ db, fetcher = fetch, now = new Date(), alive = () => true, batch = 40, ttl = 30 * DAY }) {
  const ms = now.getTime();
  const todo = (db.load()?.items || []).filter((x) => /^tt\d{7,9}$/.test(x.imdbId || '') && !(ms - Date.parse(x.facts?.checkedAt || 0) < ttl));
  let updated = 0, failed = 0;
  const L = (p, k) => `{ ?f wdt:${p} ?x . ?x rdfs:label ?v FILTER(LANG(?v)="ru") BIND("${k}" AS ?k) }`;
  for (let at = 0; at < todo.length && alive(); at += batch) {
    const ids = [...new Set(todo.slice(at, at + batch).map((x) => x.imdbId))];
    let rows;
    try {
      rows = await sparql(`SELECT ?imdb ?k ?v WHERE { ${HINT} VALUES ?imdb { ${ids.map((i) => `"${i}"`).join(' ')} } ?f wdt:P345 ?imdb . ${[L('P166', 'award'), L('P31', 'type'), L('P136', 'genre'), L('P344', 'dop'), L('P3834', 'age'), '{ ?f wdt:P2142 ?v BIND("box" AS ?k) }'].join(' UNION ')} }`, fetcher);
    } catch { if (++failed > 1) break; continue; }
    const by = {};
    for (const r of rows) ((by[r.imdb.value] ??= {})[r.k.value] ??= []).push(r.v.value);
    if (!alive()) break;
    const s = db.load();
    const want = new Set(ids);
    for (const x of s.items) {
      if (!want.has(x.imdbId)) continue;
      const g = by[x.imdbId] || {};
      const box = Math.max(0, ...(g.box || []).map(Number).filter((n) => Number.isFinite(n) && n < 5e9));
      x.facts = {
        awards: groupAwards(g.award || []),
        dop: [...new Set(g.dop || [])].slice(0, 2).join(', ') || null,
        box: box >= 1e6 ? Math.round(box) : null,
        audience: audienceOf({ types: g.type, genres: [...(g.genre || []), ...String(x.genre || '').split(',')], ages: g.age, kpAge: x.ageLimit ?? null }),
        animated: ANIM.test([...(g.type || []), ...(g.genre || []), x.genre || ''].join(' ')),
        checkedAt: now.toISOString()
      };
      updated++;
    }
    db.save(s, s.revision);
  }
  return { status: failed ? 'partial' : 'ok', updated, changed: updated > 0 };
}

// Рейтинги IMDb для списка номеров — из набора, который приложение и так держит на диске.
async function imdbRatings(profile, ids) {
  const good = [...new Set(ids.filter((i) => /^tt\d{7,9}$/.test(i || '')))];
  if (!good.length) return {};
  try { return (await ratings(path.join(profile, 'imdb-auto-ratings.tsv.gz'), good)).matches || {}; } catch { return {}; }
}

const ROLES = [['actor', 'P161'], ['director', 'P57'], ['operator', 'P344']];
const KP_ROLE = { ACTOR: 'actor', DIRECTOR: 'director', OPERATOR: 'operator' };
const SHOW = /телепередач|ток-шоу|телешоу|скетч|церемони|вечернее шоу|варьете/i;
const SKIP = /короткометраж|список|эпизод|серия телесериала|музыкальн\S* видео/i;
const flight = new Map();

// Все фильмы человека. Сначала кэш, потом Wikidata + рейтинги IMDb; с ключом добавляем названия и оценки Кинопоиска.
function personFilms(opts) {
  if (opts.quick) return quickPerson(opts);
  const k = norm(opts.name);
  if (!flight.has(k)) flight.set(k, loadPerson(opts).finally(() => flight.delete(k)));
  return flight.get(k);
}
// Запасной путь мимо сервера запросов Wikidata (он часто молчит по 20 секунд): поиск по свойствам + карточки пачками по 50.
const WD = 'https://www.wikidata.org/w/api.php?format=json&';
const T_SERIES = new Set(['Q5398426', 'Q1259759', 'Q581714', 'Q63952888', 'Q117467246', 'Q526877', 'Q3464665']);
const T_SHOW = new Set(['Q15416', 'Q622812', 'Q1407245', 'Q2431196', 'Q1555508', 'Q7725634', 'Q858330', 'Q4676866']);
const T_SKIP = new Set(['Q24862', 'Q21191270', 'Q193977', 'Q17517379', 'Q13406463', 'Q1983062', 'Q336144', 'Q20667187']);
async function wdEntities(statement, fetcher, limit = 300) {
  const found = (await getJson(`${WD}action=query&list=search&srnamespace=0&srlimit=${limit}&srprop=&srsearch=${encodeURIComponent('haswbstatement:' + statement)}`, fetcher, {}, 9000)).query?.search?.map((x) => x.title) || [];
  const packs = [];
  for (let i = 0; i < found.length; i += 50) packs.push(found.slice(i, i + 50));
  const all = await Promise.all(packs.map((p) => getJson(`${WD}action=wbgetentities&props=claims|labels&languages=ru|en&ids=${p.join('|')}`, fetcher, {}, 12000)));
  const vals = (e, p) => (e.claims?.[p] || []).map((c) => c.mainsnak?.datavalue?.value).filter(Boolean);
  return all.flatMap((r) => Object.values(r.entities || {})).map((e) => {
    const types = vals(e, 'P31').map((v) => v.id);
    const years = [...vals(e, 'P577'), ...vals(e, 'P580')].map((v) => Number(String(v.time).match(/^\+(\d{4})/)?.[1])).filter(Boolean);
    return { imdb: vals(e, 'P345').find((v) => /^tt\d{7,9}$/.test(v)) || null, kp: vals(e, 'P2603').map(String), ru: e.labels?.ru?.value || '', en: e.labels?.en?.value || '', year: years.length ? Math.min(...years) : null, series: types.some((t) => T_SERIES.has(t)), show: types.some((t) => T_SHOW.has(t)), skip: types.some((t) => T_SKIP.has(t)), has: (p, q) => vals(e, p).some((v) => v.id === q) };
  });
}
const kpNumber = async (imdb, fetcher) => (await wdEntities('P345=' + imdb, fetcher, 2))[0]?.kp[0] || null;
async function peopleFilmsBySearch(qid, fetcher) {
  const films = new Map();
  for (const e of await wdEntities(ROLES.map(([, p]) => `${p}=${qid}`).join('|'), fetcher)) {
    if (!e.imdb) continue;
    films.set(e.imdb, { imdbId: e.imdb, kpId: e.kp[0] || null, title: e.ru.replace(/\s*\((?:теле|мульт|мини-)?(?:фильм|сериал)[^)]*\)$/i, ''), original: e.en, year: e.year, kind: e.series ? 'Сериал' : 'Фильм', roles: ROLES.filter(([, p]) => e.has(p, qid)).map(([r]) => r), imdb: null, votes: 0, kp: null, skip: e.skip, ...(e.show ? { show: true } : {}) });
  }
  if (!films.size) throw Error('пусто');
  return films;
}

async function fromWikidata({ name, pid, fetcher }) {
  const w = 'https://www.wikidata.org/w/api.php?format=json&';
  let qid = null;
  if (pid) { // номер Кинопоиска точнее имени: «Нинэ» и «Нине» — один человек
    qid = (await getJson(`${w}action=query&list=search&srnamespace=0&srlimit=1&srprop=&srsearch=${encodeURIComponent('haswbstatement:P2604=' + Number(pid))}`, fetcher, {}, 8000)).query?.search?.[0]?.title || null;
  }
  if (!qid) {
    const found = await getJson(`${w}action=wbsearchentities&language=ru&uselang=ru&type=item&limit=6&search=${encodeURIComponent(name)}`, fetcher, {}, 8000);
    const ids = (found.search || []).map((x) => x.id);
    if (ids.length) {
      const e = (await getJson(`${w}action=wbgetentities&props=claims&ids=${ids.join('|')}`, fetcher, {}, 8000)).entities || {};
      const val = (q, p) => e[q]?.claims?.[p]?.[0]?.mainsnak?.datavalue?.value;
      qid = ids.find((q) => val(q, 'P2604') || /^nm/.test(val(q, 'P345') || '')) || null;
    }
  }
  const films = new Map();
  if (!qid) return { films };
  // Два пути разом, берём первый ответивший.
  const bySparql = async () => {
  const rows = await sparql(`SELECT ?imdb ?role ?kp ?ru ?en ?y ?t WHERE { { SELECT ?f ?role (MIN(YEAR(?d)) AS ?y) WHERE { ${ROLES.map(([r, p]) => `{ ?f wdt:${p} wd:${qid} BIND("${r}" AS ?role) }`).join(' UNION ')} OPTIONAL { ?f wdt:P577 ?d } } GROUP BY ?f ?role } ?f wdt:P345 ?imdb . OPTIONAL { ?f wdt:P2603 ?kp } OPTIONAL { ?f rdfs:label ?ru FILTER(LANG(?ru)="ru") } OPTIONAL { ?f rdfs:label ?en FILTER(LANG(?en)="en") } OPTIONAL { ?f wdt:P31 ?ty . ?ty rdfs:label ?t FILTER(LANG(?t)="ru") } }`, fetcher, 15000);
  for (const r of rows) {
    const id = r.imdb.value;
    if (!/^tt\d{7,9}$/.test(id)) continue;
    const f = films.get(id) || { imdbId: id, kpId: null, title: '', original: '', year: null, kind: 'Фильм', roles: [], imdb: null, votes: 0, kp: null, skip: false };
    f.kpId ??= r.kp?.value || null;
    f.title ||= (r.ru?.value || '').replace(/\s*\((?:теле|мульт|мини-)?(?:фильм|сериал)[^)]*\)$/i, '');
    f.original ||= r.en?.value || '';
    f.year ??= Number(r.y?.value) || null;
    if (/сериал/i.test(r.t?.value || '')) f.kind = 'Сериал';
    if (SKIP.test(r.t?.value || '')) f.skip = true;
    if (SHOW.test(r.t?.value || '')) f.show = true;
    if (!f.roles.includes(r.role.value)) f.roles.push(r.role.value);
    films.set(id, f);
  }
  if (!films.size) throw Error('пусто');
  return films;
  };
  return { films: await Promise.any([bySparql(), peopleFilmsBySearch(qid, fetcher)]).catch((e) => { if (e.errors?.every((x) => x.message === 'пусто')) return films; throw e; }) };
}
const cleanTitle = (t) => String(t || '').replace(/\s*\((?:\d{4}, )?(?:теле|мульт|мини-)?(?:фильм|сериал)[^)]*\)$/i, '');
const cleanCached = (c) => ({ ...c, films: c.films.map((f) => ({ ...f, title: cleanTitle(f.title) })) });
// Первый ответ за секунду: кэш или список Кинопоиска как есть. Годы и рейтинги IMDb приходят вторым ответом.
async function quickPerson({ profile, name, person, fetcher = fetch, now = new Date() }) {
  const c = readJson(path.join(profile, 'people-films.json'))[norm(name)];
  if (c?.v === 2) return { ...cleanCached(c), done: now.getTime() - Date.parse(c.at) < 14 * DAY };
  const { provider, apiKey } = kp.resolveCreds(profile);
  if (tmdb.token(profile)) { const t = await tmdb.personFilms({ profile, name, fetcher }).catch(() => null); if (t?.films.length) return { name, films: t.films, done: false }; }
  if (!person?.kpId || !apiKey || provider !== 'unofficial') return null;
  return { name, films: kpFilms(await staffOf(profile, person.kpId, fetcher, apiKey)), done: false };
}
const staffMem = new Map();
function staffOf(profile, pid, fetcher, apiKey) {
  if (!staffMem.has(pid)) staffMem.set(pid, getJson(`${kp.PROVIDERS.unofficial.baseUrl}/api/v1/staff/${pid}`, fetcher, { 'X-API-KEY': apiKey }, 9000).catch((e) => { staffMem.delete(pid); throw e; }));
  return staffMem.get(pid);
}
function kpFilms(raw) {
  const by = new Map();
  for (const r of raw?.films || []) {
    const role = KP_ROLE[r.professionKey], id = String(r.filmId);
    if (!role || !r.nameRu || !(Number(r.rating) >= 5)) continue;
    const f = by.get(id);
    if (f) { if (!f.roles.includes(role)) f.roles.push(role); }
    else by.set(id, { imdbId: null, kpId: id, title: r.nameRu, original: r.nameEn || '', year: null, kind: 'Фильм', roles: [role], imdb: null, votes: 0, kp: Number(r.rating) });
  }
  return [...by.values()];
}

async function loadPerson({ profile, name, person, fetcher = fetch, now = new Date() }) {
  const k = norm(name);
  if (k.length < 2) return null;
  const file = path.join(profile, 'people-films.json');
  const cache = readJson(file);
  if (cache[k]?.v === 2 && now.getTime() - Date.parse(cache[k].at) < 14 * DAY) return cleanCached(cache[k]);
  const pid = person?.kpId || null;
  const { provider, apiKey } = kp.resolveCreds(profile);
  // Два независимых источника параллельно: один не ответил — экран всё равно откроется.
  const [wd, ks, tm] = await Promise.allSettled([
    fromWikidata({ name, pid, fetcher }),
    pid && apiKey && provider === 'unofficial' ? staffOf(profile, pid, fetcher, apiKey) : Promise.resolve(null),
    tmdb.token(profile) ? tmdb.personFilms({ profile, name, fetcher }) : Promise.resolve(null)
  ]);
  if (wd.status === 'rejected' && !ks.value && !tm.value) { if (cache[k]) return cache[k]; throw Error('Источники фильмографии не ответили'); }
  const films = wd.value?.films || new Map();
  const rate = await imdbRatings(profile, [...films.keys()]);
  for (const f of films.values()) { f.imdb = rate[f.imdbId]?.rating ?? null; f.votes = rate[f.imdbId]?.votes ?? 0; }
  let list = [...films.values()].filter((f) => !f.skip);
  const byKp = new Map(list.filter((f) => f.kpId).map((f) => [String(f.kpId), f]));
  for (const r of ks.value?.films || []) {
    const role = KP_ROLE[r.professionKey];
    if (!role) continue;
    const f = byKp.get(String(r.filmId));
    if (f) { f.kp = Number(r.rating) || f.kp; f.title ||= r.nameRu || ''; if (!f.roles.includes(role)) f.roles.push(role); }
    else if (r.nameRu && Number(r.rating) >= 5) {
      const add = { imdbId: null, kpId: String(r.filmId), title: r.nameRu, original: r.nameEn || '', year: null, kind: 'Фильм', roles: [role], imdb: null, votes: 0, kp: Number(r.rating) };
      byKp.set(add.kpId, add);
      list.push(add);
    }
  }
  // TMDB: то же самое кино узнаём по названию и году, новое добавляем.
  for (const t of tm.value?.films || []) {
    const same = list.find((f) => (norm(f.title) === norm(t.title) || (t.original && norm(f.original) === norm(t.original))) && (!f.year || !t.year || Math.abs(f.year - t.year) <= 1));
    if (same) { same.year ??= t.year; same.tmdbId = t.tmdbId; same.poster ??= t.poster; same.tm = t.tm; if (t.kind === 'Сериал') same.kind = 'Сериал'; if (t.show) same.show = true; for (const r of t.roles) if (!same.roles.includes(r)) same.roles.push(r); }
    else list.push(t);
  }
  // Кинопоиск в фильмографии не пишет год и тип: добираем пачкой по его же номерам.
  const bare = list.filter((f) => !f.year && f.kpId).slice(0, 150);
  if (bare.length) {
    try {
      for (let i = 0; i < bare.length; i += 40) {
        for (const e of await wdEntities(bare.slice(i, i + 40).map((f) => 'P2603=' + Number(f.kpId)).join('|'), fetcher, 60)) {
          for (const id of e.kp) {
            const f = byKp.get(id);
            if (!f) continue;
            f.year ??= e.year;
            f.imdbId ??= e.imdb;
            f.original ||= e.en;
            if (e.series) f.kind = 'Сериал';
            if (e.show) f.show = true;
          }
        }
      }
      const more = await imdbRatings(profile, bare.map((f) => f.imdbId));
      for (const f of bare) if (f.imdbId && more[f.imdbId]) { f.imdb ??= more[f.imdbId].rating; f.votes ||= more[f.imdbId].votes; }
    } catch {}
  }
  for (const f of list) f.title = cleanTitle(f.title);
  // Без русского названия и без оценок карточка бесполезна.
  list = list.filter((f) => f.title && (f.votes >= 200 || f.kp || f.tm || f.year >= now.getFullYear() - 1)).map(({ skip, ...f }) => f);
  // Неполный ответ держим сутки, полный — две недели.
  const out = { v: 2, name, kpId: pid, films: list, at: new Date(now.getTime() - (wd.status === 'fulfilled' ? 0 : 13 * DAY)).toISOString() };
  if (list.length) { const c = readJson(file); c[k] = out; const keys = Object.keys(c); if (keys.length > 300) delete c[keys[0]]; writeJson(file, c); }
  return out;
}

// Лучшие мультфильмы, которых ещё нет в каталоге. Раз в 14 дней, по 24 штуки за раз.
async function familyPicks({ db, profile, fetcher = fetch, now = new Date(), limit = 120 }) {
  const file = path.join(profile, 'family-picks.json');
  const cache = readJson(file);
  let rows = cache.rows;
  if (!rows || now.getTime() - Date.parse(cache.at || 0) > 14 * DAY) {
    const b = await sparql('SELECT ?imdb ?ru ?en ?kp (MIN(YEAR(?d)) AS ?y) WHERE { VALUES ?t { wd:Q202866 wd:Q29168811 } ?f wdt:P31 ?t ; wikibase:sitelinks ?n ; wdt:P345 ?imdb ; wdt:P2603 ?kp ; rdfs:label ?ru . FILTER(?n>30 && LANG(?ru)="ru") OPTIONAL { ?f rdfs:label ?en FILTER(LANG(?en)="en") } OPTIONAL { ?f wdt:P577 ?d } FILTER NOT EXISTS { ?f wdt:P136 wd:Q200092 } } GROUP BY ?imdb ?ru ?en ?kp LIMIT 700', fetcher);
    const rate = await imdbRatings(profile, b.map((r) => r.imdb.value));
    rows = b.map((r) => ({ imdbId: r.imdb.value, kpId: r.kp.value, title: r.ru.value.replace(/\s*\(мультфильм[^)]*\)$/i, ''), original: r.en?.value || '', year: Number(r.y?.value) || null, imdb: rate[r.imdb.value]?.rating ?? null, votes: rate[r.imdb.value]?.votes ?? 0 }))
      .filter((f) => f.imdb >= 7.2 && f.votes >= 40000 && f.year)
      .sort((a, c) => (c.imdb + Math.min(1, c.votes / 8e5)) - (a.imdb + Math.min(1, a.votes / 8e5)));
    writeJson(file, { at: now.toISOString(), rows });
  }
  const s = db.load();
  const have = new Set(s.items.flatMap((x) => [x.imdbId, x.kpId && 'kp' + x.kpId]));
  const removed = new Set((s.history || []).filter((h) => h.action === 'removed').map((h) => norm(h.title)));
  return rows.filter((f) => !have.has(f.imdbId) && !have.has('kp' + f.kpId) && !removed.has(norm(f.title))).slice(0, limit);
}

// Кадры и трейлеры с Кинопоиска для открытой карточки (2 запроса, потом из кэша).
async function kpMedia({ profile, kpId, fetcher = fetch, now = new Date() }) {
  const id = Number(kpId);
  const { provider, apiKey } = kp.resolveCreds(profile);
  if (!(id > 0)) return null;
  const file = path.join(profile, 'kp-media.json');
  const cache = readJson(file);
  if (cache[id] && now.getTime() - Date.parse(cache[id].at) < 60 * DAY) return cache[id];
  if (!apiKey || provider !== 'unofficial') return null;
  const base = `${kp.PROVIDERS.unofficial.baseUrl}/api/v2.2/films/${id}`;
  const h = { 'X-API-KEY': apiKey };
  const [im, vi] = await Promise.all([
    getJson(`${base}/images?type=STILL&page=1`, fetcher, h, 9000),
    getJson(`${base}/videos`, fetcher, h, 9000).catch(() => ({ items: [] }))
  ]);
  const https = (u) => (/^https:\/\//.test(u || '') ? u : null);
  const yt = (vi.items || []).filter((v) => /youtu/.test(v.url || '')).map((v) => ({ id: v.url.match(/(?:v=|youtu\.be\/|\/v\/|embed\/)([\w-]{11})/)?.[1], name: String(v.name || '') })).filter((v) => v.id);
  const ru = (v) => Number(/дубл/i.test(v.name)) * 2 + Number(/рус|трейлер/i.test(v.name));
  const out = { at: now.toISOString(), stills: (im.items || []).slice(0, 12).map((i) => ({ full: https(i.imageUrl), thumb: https(i.previewUrl) || https(i.imageUrl) })).filter((i) => i.full), trailer: yt.sort((a, b) => ru(b) - ru(a))[0]?.id || null };
  writeJson(file, { ...readJson(file), [id]: out });
  return out;
}

// Трейлер с Rutube: открывается без VPN и на русском. Берём только короткий ролик с точным названием.
function pickTrailer(rows, { title, year }) {
  const words = norm(title).split(' ').filter(Boolean);
  const y = Number(year) || null;
  const score = (v) => {
    const name = String(v.title || ''), n = norm(name);
    if (!/^https:\/\/rutube\.ru\/play\/embed\/[0-9a-f]{32}\/?$/.test(v.embed_url || '') || v.is_adult) return -1;
    if (!(v.duration >= 40 && v.duration <= 300) || !/трейлер/i.test(name)) return -1;
    if (/обзор|реакция|разбор|пародия|фан(?:атск|мейд)|концепт|нейросет/i.test(name)) return -1;
    const at = (' ' + n + ' ').indexOf(' ' + words.join(' ') + ' ');
    if (at < 0) return -1;
    // «Интерстеллар 2» — другой фильм: цифра сразу после названия.
    const next = (' ' + n + ' ').slice(at + words.join(' ').length + 2).split(' ')[0];
    if (/^([2-9]|ii|iii|iv)$/.test(next)) return -1;
    const years = (name.match(/\b(?:19|20)\d{2}\b/g) || []).map(Number).filter((q) => !words.includes(String(q)));
    if (y && years.length && !years.some((q) => Math.abs(q - y) <= 1)) return -1;
    if (y && !years.length && words.length < 2) return -1;
    return (years.length ? 40 : 0) + (/дубл/i.test(name) ? 14 : 0) + (/русск/i.test(name) ? 8 : 0) + (/официальн|финальн/i.test(name) ? 5 : 0) - (/тизер/i.test(name) ? 10 : 0) + Math.log10((v.hits || 0) + 1);
  };
  return rows.map((v) => [score(v), v]).filter((p) => p[0] >= 0).sort((a, b) => b[0] - a[0])[0]?.[1] || null;
}
async function rutubeTrailer({ profile, title, year, kind, fetcher = fetch, now = new Date() }) {
  if (norm(title).length < 2) return null;
  const file = path.join(profile, 'trailers.json');
  const cache = readJson(file);
  const k = norm(title) + '|' + (year || '');
  const old = cache[k];
  if (old && now.getTime() - Date.parse(old.at) < (old.url ? 60 : 3) * DAY) return old.url;
  const q = `${title} ${year || ''} ${kind === 'Сериал' ? 'сериал ' : ''}трейлер`;
  const d = await getJson('https://rutube.ru/api/search/video/?format=json&query=' + encodeURIComponent(q), fetcher, {}, 9000);
  const url = pickTrailer(d.results || [], { title, year })?.embed_url || null;
  writeJson(file, { ...readJson(file), [k]: { url, at: now.toISOString() } });
  return url;
}

// Место в «250 лучших» Кинопоиска: 13 запросов раз в 30 дней.
async function refreshTop250({ db, profile, fetcher = fetch, now = new Date() }) {
  const { provider, apiKey } = kp.resolveCreds(profile);
  const file = path.join(profile, 'kp-top250.json');
  let c = readJson(file);
  if (!c.at || now.getTime() - Date.parse(c.at) > 30 * DAY) {
    if (!apiKey || provider !== 'unofficial') return { status: 'no-key', changed: false };
    const ids = [];
    for (let p = 1; p <= 13; p++) {
      const d = await getJson(`${kp.PROVIDERS.unofficial.baseUrl}/api/v2.2/films/collections?type=TOP_250_MOVIES&page=${p}`, fetcher, { 'X-API-KEY': apiKey }, 9000);
      ids.push(...(d.items || []).map((f) => String(f.kinopoiskId)));
      if (p >= (d.totalPages || 13)) break;
    }
    if (ids.length < 200) return { status: 'short', changed: false };
    writeJson(file, c = { at: now.toISOString(), ids });
  }
  const place = new Map(c.ids.map((id, i) => [id, i + 1]));
  const s = db.load();
  let n = 0;
  for (const x of s.items) { const p = place.get(String(x.kpId)) ?? null; if ((x.top250 ?? null) !== p) { x.top250 = p; n++; } }
  if (n) db.save(s, s.revision);
  return { status: 'ok', changed: n > 0 };
}

module.exports = { cleanTitle, kpNumber, AWARDS, pickTrailer, rutubeTrailer, kpMedia, refreshTop250, groupAwards, audienceOf, refreshFacts, personFilms, familyPicks };
