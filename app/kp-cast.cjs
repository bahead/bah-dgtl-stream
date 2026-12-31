'use strict';
// Актёры с Кинопоиска: состав и порядок ролей (нужен ключ), фото при наведении (ключ не нужен), описание фильма вместо чужих источников.
// Зовут main.js (kp:local, personCard) и auto-refresh.cjs. Дневной лимит бесплатного ключа — 500 запросов, поэтому порциями.
const fs = require('node:fs');
const path = require('node:path');
const kp = require('./kinopoisk-provider.cjs');

const UA = { 'User-Agent': 'BAH-STREAM/2.0 (personal-media-organizer)', Accept: 'application/json' };
const TTL = 90 * 86400000;
const photoById = (id) => (/^\d{1,9}$/.test(String(id)) ? `https://st.kp.yandex.net/images/actor_iphone/iphone360_${id}.jpg` : null);
const key = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const str = (v, n) => (typeof v === 'string' ? v.trim().slice(0, n) : '');
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) || {}; } catch { return {}; } };
const writeJson = (f, o) => { fs.writeFileSync(f + '.tmp', JSON.stringify(o)); fs.renameSync(f + '.tmp', f); };
const kpIdOf = (x) => { const n = Number(x.kinopoiskId || x.kpId); return Number.isSafeInteger(n) && n > 0 ? n : null; };

async function getJson(url, fetcher, apiKey, ms = 9000) {
  const r = await fetcher(url, { headers: apiKey ? { ...UA, 'X-API-KEY': apiKey } : UA, signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw Object.assign(Error('HTTP ' + r.status), { httpStatus: r.status });
  return r.json();
}

// Порядок в ответе Кинопоиска = порядок ролей на странице фильма: главные первыми.
function parseStaff(provider, raw) {
  const rows = (provider === 'poiskkino' ? raw?.persons || [] : Array.isArray(raw) ? raw : []).map((p) => ({
    id: Number(p.staffId || p.id),
    name: str(p.nameRu || p.name || p.nameEn || p.enName, 100),
    en: str(p.nameEn || p.enName, 100),
    role: str(p.description, 80),
    job: String(p.professionKey || p.enProfession || '').toUpperCase()
  })).filter((p) => p.name && Number.isSafeInteger(p.id));
  const uniq = (job, n) => { const seen = new Set(); return rows.filter((p) => p.job === job && !seen.has(p.id) && seen.add(p.id)).slice(0, n); };
  return { cast: uniq('ACTOR', 12).map(({ id, name, role }) => ({ id, name, role })), directors: uniq('DIRECTOR', 40).slice(0, 12).map((p) => p.name), directorsKp: uniq('DIRECTOR', 40).map(({ id, name, en }) => ({ id, name, ...(en && en !== name ? { en } : {}) })), operators: uniq('OPERATOR', 2).map((p) => p.name) };
}

// Кинопоиск отдаёт состав без портретов: найденные раньше фото переносим в новый список.
const keepFaces = (fresh, old) => fresh.map((p) => { const was = old?.find((o) => key(o.name) === key(p.name)); return was ? { ...(was.photo && { photo: was.photo }), ...(was.en && { en: was.en }), ...(was.tmdb && { tmdb: was.tmdb }), ...p } : p; });

// Имена без русского перевода не показываем, если по-русски набралось хотя бы трое.
function actorsLine(cast) {
  const ru = cast.filter((p) => !/[a-z]/i.test(p.name));
  return (ru.length >= 3 ? ru : cast).slice(0, 10).map((p) => p.name).join(', ');
}

async function refreshCast({ db, profile, fetcher = fetch, now = new Date(), alive = () => true, limit = 60 }) {
  const st = db.load();
  let tidy = 0;
  for (const x of st?.items || []) if (x.castKp?.length && /[a-z]/i.test(x.actors || '') && actorsLine(x.castKp) !== x.actors) { x.actors = actorsLine(x.castKp); tidy++; }
  if (tidy) db.save(st, st.revision);
  const { provider, apiKey } = kp.resolveCreds(profile);
  const done = (status, updated = 0, requests = 0, left = 0) => ({ status, changed: updated > 0, updated, requests, left });
  if (!apiKey) return done('no-key');
  const file = path.join(profile, 'kp-cast.json');
  const cache = readJson(file);
  const ms = now.getTime();
  if (ms < Date.parse(cache.retryAfter || 0)) return done('kp-retry-later');
  const tried = { ...(cache.tried || {}) };
  const todo = (db.load()?.items || [])
    .filter((x) => (kpIdOf(x) || (provider === 'unofficial' && /^tt\d{7,9}$/.test(x.imdbId || ''))) && !(ms - Date.parse(tried[x.id] || 0) < TTL))
    .sort((a, b) => Number(!!b.favorite) - Number(!!a.favorite) || Number(!!a.watched) - Number(!!b.watched) || (Number(b.year) || 0) - (Number(a.year) || 0));
  const base = kp.PROVIDERS[provider].baseUrl;
  const got = [];
  let requests = 0, stop = null;
  // 280 запросов из 500 в день оставляем открытым карточкам: подробности, награды, кадры, фильмы актёра.
  const day = now.toISOString().slice(0, 10), used = cache.day === day ? cache.used || 0 : 0;
  for (const x of todo.slice(0, limit)) {
    if (!alive()) break;
    if (provider === 'unofficial' && used + requests >= 220) { stop = 'day'; break; }
    let id = kpIdOf(x);
    try {
      if (!id) { // номера нет — Кинопоиск сам находит фильм по коду IMDb
        requests++;
        const hits = (await getJson(`${base}/api/v2.2/films?imdbId=${x.imdbId}`, fetcher, apiKey)).items || [];
        id = kpIdOf({ kpId: hits.find((h) => h.imdbId === x.imdbId)?.kinopoiskId });
        if (!id) { tried[x.id] = now.toISOString(); continue; }
      }
      let film = null, staff;
      if (provider === 'poiskkino') { requests++; staff = film = await getJson(`${base}/v1.4/movie/${id}`, fetcher, apiKey); }
      else {
        requests++; staff = await getJson(`${base}/api/v1/staff?filmId=${id}`, fetcher, apiKey);
        if (x.synopsisProvenance?.provider !== 'Кинопоиск' || !/[а-яё]/i.test(x.localizedTitle || x.title)) { requests++; film = await getJson(`${base}/api/v2.2/films/${id}`, fetcher, apiKey).catch((e) => { if (e.httpStatus && e.httpStatus !== 404) throw e; return null; }); }
      }
      got.push({ itemId: x.id, id, ...parseStaff(provider, staff), synopsis: str(film?.description, 2000), title: str(film?.nameRu || film?.name, 300), country: (film?.countries || []).map((c) => str(c.country || c.name, 60)).filter(Boolean).slice(0, 4).join(', '), genre: (film?.genres || []).map((g) => str(g.genre || g.name, 40)).filter(Boolean).slice(0, 6).join(', '), age: Number(String(film?.ratingAgeLimits || film?.ageRating || '').match(/\d+/)?.[0] ?? NaN) });
      tried[x.id] = now.toISOString();
    } catch (e) {
      if ([401, 402, 403, 429].includes(e.httpStatus)) { stop = e.httpStatus; break; }
      if (e.httpStatus === 404) tried[x.id] = now.toISOString();
    }
    if (provider !== 'poiskkino') await new Promise((r) => setTimeout(r, fetcher.instant ? 0 : 120)); // лимит API — 10 запросов в секунду
  }
  let updated = 0;
  if (got.length && alive()) {
    const s = db.load();
    const byId = new Map(s.items.map((x) => [x.id, x]));
    for (const g of got) {
      const x = byId.get(g.itemId);
      if (!x || (kpIdOf(x) && kpIdOf(x) !== g.id)) continue;
      const before = JSON.stringify(x);
      if (!kpIdOf(x)) x.kpId = String(g.id);
      const prov = { provider: 'Кинопоиск', url: `https://www.kinopoisk.ru/film/${g.id}/`, checkedAt: now.toISOString() };
      if (g.cast.length) {
        x.castKp = keepFaces(g.cast, x.castKp);
        x.actors = actorsLine(g.cast);
        x.factsProvenance = { ...x.factsProvenance, actors: prov };
      }
      if (g.directors.length) { x.director = g.directors.join(', '); x.directorsKp = keepFaces(g.directorsKp, x.directorsKp); }
      if (g.synopsis.length >= 40) { x.synopsis = g.synopsis; x.synopsisProvenance = prov; }
      if (g.genre) x.genre = g.genre;
      if (g.country) x.country = g.country;
      if (Number.isFinite(g.age)) x.ageLimit = g.age;
      if ((g.genre || Number.isFinite(g.age)) && x.facts) x.facts.checkedAt = null; // пересчитать, детский это фильм или нет
      if (/[а-яё]/i.test(g.title) && !/[а-яё]/i.test(x.localizedTitle || x.title)) x.localizedTitle = g.title;
      if (JSON.stringify(x) !== before) updated++;
    }
    if (updated) db.save(s, s.revision);
  }
  writeJson(file, { ...cache, tried, day, used: used + requests, retryAfter: stop === 402 || stop === 429 ? new Date(ms + (stop === 402 ? 6 : 0.5) * 3600000).toISOString() : undefined, lastStatus: stop || 'ok' });
  return done(stop === 'day' ? 'kp-day' : stop === 401 || stop === 403 ? 'kp-bad-key' : stop ? 'kp-limit' : 'kp-cast', updated, requests, todo.length - got.length);
}

// Пока нет ключа: двух главных актёров называет IMDb, русское имя и номер на Кинопоиске берём из справочника.
// Без этого в карточку попадали случайные 8 имён, и главных могло не быть вовсе.
const plain = (s) => key(String(s ?? '').normalize('NFD').replace(/\p{M}+/gu, ''));
function leadFirst(actors, leads) {
  const old = String(actors || '').split(',').map((v) => v.trim()).filter(Boolean);
  const top = new Set(leads.map(key));
  return [...leads, ...old.filter((n) => !top.has(key(n)))].slice(0, 10).join(', ');
}

async function refreshLeads({ db, profile, fetcher = fetch, now = new Date(), alive = () => true, limit = 700, batch = 30 }) {
  const file = path.join(profile, 'kp-leads.json');
  const tried = readJson(file);
  const ms = now.getTime();
  const todo = (db.load()?.items || []).filter((x) => !x.castKp && /^tt\d{7,9}$/.test(x.imdbId || '') && !(ms - Date.parse(tried[x.id] || 0) < TTL)).slice(0, limit);
  let updated = 0, failed = 0, silent = 0;
  for (let at = 0; at < todo.length && alive(); at += batch) {
    const part = todo.slice(at, at + batch);
    const stars = new Map();
    const queue = [...part];
    await Promise.all([1, 2, 3, 4].map(async () => {
      for (let x; (x = queue.shift());) {
        try {
          const r = await getJson(`https://v3.sg.media-imdb.com/suggestion/t/${x.imdbId}.json`, fetcher);
          stars.set(x.id, str(r.d?.find((d) => d.id === x.imdbId)?.s, 200).split(',').map((v) => v.trim()).filter(Boolean));
        } catch { failed++; }
      }
    }));
    if (!stars.size) { if (++silent > 1) break; continue; } // одна осечка сети — дальше, две подряд — до следующего раза
    silent = 0;
    let rows;
    try {
      const q = `SELECT ?imdb ?en ?ru ?kp WHERE { hint:Query hint:optimizer "None" . VALUES ?imdb { ${part.map((x) => `"${x.imdbId}"`).join(' ')} } ?f wdt:P345 ?imdb ; wdt:P161 ?a . ?a rdfs:label ?en FILTER(LANG(?en)="en") ?a rdfs:label ?ru FILTER(LANG(?ru)="ru") OPTIONAL { ?a wdt:P2604 ?kp } }`;
      rows = (await getJson('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), fetcher, null, 25000)).results.bindings;
    } catch { failed += part.length; continue; }
    const people = readJson(path.join(profile, 'kp-people.json'));
    const cast = new Map();
    for (const r of rows) {
      const ru = r.ru.value.replace(/\s*\([^)]*\)$/, '');
      if (!/[а-яё]/i.test(ru)) continue;
      cast.set(r.imdb.value + '|' + plain(r.en.value), ru);
      if (/^\d+$/.test(r.kp?.value || '')) people[key(ru)] ??= Number(r.kp.value);
    }
    if (!alive()) break;
    writeJson(path.join(profile, 'kp-people.json'), people);
    const s = db.load();
    const byId = new Map(s.items.map((x) => [x.id, x]));
    let changed = 0;
    for (const [id, names] of stars) {
      tried[id] = now.toISOString();
      const x = byId.get(id);
      const leads = names.map((n) => cast.get(x?.imdbId + '|' + plain(n))).filter(Boolean);
      if (!x || x.castKp || !leads.length) continue;
      const next = leadFirst(x.actors, leads);
      if (next !== x.actors) { x.actors = next; changed++; }
    }
    if (changed) db.save(s, s.revision);
    updated += changed;
    writeJson(file, tried);
  }
  return { status: 'leads', changed: updated > 0, updated, failed, checked: todo.length };
}

async function hasPhoto(id, fetcher) {
  try {
    const r = await fetcher(photoById(id), { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(2500) });
    const to = r.headers.get('location') || '';
    if (/no-poster/.test(to)) return false;
    if (r.status >= 300 && r.status < 400) return true;
  } catch {}
  try { // окно Electron переходы наружу не отдаёт: узнаём заглушку по размеру файла
    const r = await fetcher(photoById(id), { signal: AbortSignal.timeout(6000) });
    if (/no-poster/.test(r.url || '')) return false;
    return (await r.arrayBuffer()).byteLength !== 2401;
  } catch { return true; }
}
async function otherPhoto(nm, id, fetcher) {
  const q = `SELECT ?i ?nm WHERE { ?p wdt:P2604 "${Number(id)}" . OPTIONAL { ?p wdt:P18 ?i } OPTIONAL { ?p wdt:P345 ?nm } } LIMIT 1`;
  const b = (await getJson('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q), fetcher, null, 8000)).results.bindings[0];
  const nmId = b?.nm?.value;
  if (/^nm\d{7,9}$/.test(nmId || '')) {
    const m = (await getJson(`https://v3.sg.media-imdb.com/suggestion/n/${nmId}.json`, fetcher)).d?.find((d) => d.id === nmId)?.i?.imageUrl;
    if (/^https:\/\/m\.media-amazon\.com\/images\/.+\._V1_\.jpg$/.test(m || '')) return m.replace('._V1_.jpg', '._V1_UX360_.jpg');
  }
  return null;
}

// Карточка актёра при наведении. Номер на Кинопоиске: состав фильма → поиск по ключу → справочник номеров. Фото всегда с Кинопоиска.
const mem = new Map();
// Имя → номер на Кинопоиске по всем карточкам. Пересобираем не чаще раза в минуту.
let index = { at: 0, db: null, by: null };
function castIndex(db) {
  if (index.db !== db || Date.now() - index.at > 60000) {
    const by = new Map();
    for (const x of db.load()?.items || []) for (const c of x.castKp || []) if (c.id && !by.has(key(c.name))) by.set(key(c.name), c.id);
    index = { at: Date.now(), db, by };
  }
  return index.by;
}
async function personCard({ db, profile, name, fetcher = fetch }) {
  const nm = str(name, 100), k = key(nm);
  if (k.length < 2) return null;
  if (mem.has(k)) return mem.get(k);
  const file = path.join(profile, 'kp-people.json');
  const people = readJson(file);
  let id = people[k] || null;
  id ||= castIndex(db).get(k) || null;
  const { provider, apiKey } = kp.resolveCreds(profile);
  let failed = false, imdbPhoto = null;
  if (!id && apiKey && provider === 'unofficial') {
    try {
      const r = await getJson(`${kp.PROVIDERS.unofficial.baseUrl}/api/v1/persons?name=${encodeURIComponent(nm)}`, fetcher, apiKey);
      id = (r.items || []).find((p) => key(p.nameRu) === k || key(p.nameEn) === k)?.kinopoiskId || null;
    } catch { failed = true; }
  }
  if (!id) {
    try {
      const w = 'https://www.wikidata.org/w/api.php?format=json&';
      const s = await getJson(`${w}action=wbsearchentities&language=ru&uselang=ru&type=item&limit=6&search=${encodeURIComponent(nm)}`, fetcher);
      const ids = (s.search || []).map((x) => x.id);
      if (ids.length) {
        const e = await getJson(`${w}action=wbgetentities&props=claims&ids=${ids.join('|')}`, fetcher);
        id = ids.map((q) => e.entities?.[q]?.claims?.P2604?.[0]?.mainsnak?.datavalue?.value).find((v) => /^\d+$/.test(v || '')) || null; // P2604 — код человека на Кинопоиске
        const nmId = !id && ids.map((q) => e.entities?.[q]?.claims?.P345?.[0]?.mainsnak?.datavalue?.value).find((v) => /^nm\d{7,9}$/.test(v || ''));
        if (nmId) { // номера Кинопоиска нет — фото с IMDb
          const m = (await getJson(`https://v3.sg.media-imdb.com/suggestion/n/${nmId}.json`, fetcher)).d?.find((d) => d.id === nmId)?.i?.imageUrl;
          if (/^https:\/\/m\.media-amazon\.com\/images\/.+\._V1_\.jpg$/.test(m || '')) imdbPhoto = m.replace('._V1_.jpg', '._V1_UX360_.jpg');
        }
      }
      failed = false;
    } catch { failed = true; }
  }
  // Нет портрета — Кинопоиск молча отдаёт свой логотип. Чужую заглушку не показываем: пробуем IMDb и Викисклад.
  if (id && !(await hasPhoto(id, fetcher))) {
    if (!imdbPhoto) imdbPhoto = await otherPhoto(nm, id, fetcher).catch(() => null);
    const kpUrl = `https://www.kinopoisk.ru/name/${id}/`;
    const bare = { name: nm, photoUrl: imdbPhoto, description: '', kpUrl };
    mem.set(k, bare);
    if (!people[k]) { try { writeJson(file, { ...readJson(file), [k]: Number(id) }); } catch {} }
    return bare;
  }
  const card = { name: nm, photoUrl: photoById(id) || imdbPhoto, description: '', kpUrl: id ? `https://www.kinopoisk.ru/name/${id}/` : null };
  if (id && !people[k]) { try { writeJson(file, { ...readJson(file), [k]: Number(id) }); } catch {} }
  if (id || !failed) mem.set(k, card); // сбой сети не запоминаем
  return card;
}

module.exports = { parseStaff, actorsLine, leadFirst, refreshCast, refreshLeads, personCard, photoById };
