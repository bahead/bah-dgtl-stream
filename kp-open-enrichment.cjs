'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { imdbId } = require('./metadata.cjs');
const { dimensions } = require('./poster-cache.cjs');
const { sameFilm } = require('./catalog-db.cjs');

const TTL = 24 * 3600000;
const MAX_JSON = 4 * 1024 * 1024;
const MAX_IMAGE = 4 * 1024 * 1024;

const SERIES_QIDS = new Set(['tvSeries', 'tvMiniSeries']);
const FILM_QIDS = new Set(['movie', 'tvMovie', 'short']);

const TRANSLIT_MAP = [
  ['shch', 'щ'], ['zh', 'ж'], ['kh', 'х'], ['ts', 'ц'], ['ch', 'ч'], ['sh', 'ш'],
  ['yu', 'ю'], ['ya', 'я'], ['yo', 'ё'], ['ye', 'е'], ['je', 'э'],
  ['a', 'а'], ['b', 'б'], ['v', 'в'], ['g', 'г'], ['d', 'д'], ['e', 'е'],
  ['z', 'з'], ['i', 'и'], ['y', 'ы'], ['j', 'й'], ['k', 'к'], ['l', 'л'],
  ['m', 'м'], ['n', 'н'], ['o', 'о'], ['p', 'п'], ['r', 'р'], ['s', 'с'],
  ['t', 'т'], ['u', 'у'], ['f', 'ф'], ['x', 'х'], ['c', 'к'], ['w', 'в'], ['h', 'х']
];

function untranslitRu(input) {
  let s = String(input || '').trim();
  if (!s || hasCyrillic(s)) return '';
  let out = '';
  let i = 0;
  const lower = s.toLowerCase();
  while (i < lower.length) {
    let matched = false;
    for (const [lat, cyr] of TRANSLIT_MAP) {
      if (lower.startsWith(lat, i)) {
        const up = s[i] !== lower[i];
        out += up ? cyr[0].toUpperCase() + cyr.slice(1) : cyr;
        i += lat.length;
        matched = true;
        break;
      }
    }
    if (!matched) {
      out += s[i];
      i++;
    }
  }
  return out
    .replace(/\bМй\b/g, 'Мы')
    .replace(/\bМы едем едем едем\b/i, 'Мы едем, едем, едем')
    .replace(/\bКсолостяк\b/i, 'Холостяк')
    .replace(/\bГоркое\b/g, 'Горькое')
    .replace(/\bХит\b/g, 'хит');
}

const KNOWN_TRANSLIT_RE = /(?:zhertva|gorkoe|rozhdestv|nastoyashch|my\s+edem|xolostyak|v\s+italii|eto\s+xit|obstoyatelstv|myatezh|detektivy)/i;

const normNoApos = (s) => norm(String(s || '').replace(/['’`´]/g, ''));

const hasCyrillic = (s) => /[а-яё]/i.test(String(s || ''));
const hasLatinName = (s) => /[A-Za-z]{2,}/.test(String(s || ''));
const peopleRuCache = new Map();
const PERSON_CINEMA_RE = /акт[её]р|актрис|режисс[её]р|кинематограф|сценарист|продюсер|комик|музыкант|певец|певиц|модел|человек|actor|actress|director|filmmaker|human|comedian/i;

async function localizePeopleNames(rawNames, fetcher, alive = () => true, maxCount = 8) {
  const parts = String(rawNames || '')
    .split(/[,;\n]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, maxCount);
  if (!parts.length || typeof fetcher !== 'function') return '';
  const out = [];
  const seen = new Set();
  for (const name of parts) {
    if (!hasLatinName(name)) {
      if (hasCyrillic(name)) {
        const key = norm(name);
        if (!seen.has(key)) {
          seen.add(key);
          out.push(name);
        }
      }
      continue;
    }
    const cacheKey = name.toLowerCase();
    let ruName = peopleRuCache.has(cacheKey) ? peopleRuCache.get(cacheKey) : undefined;
    if (ruName === undefined && alive()) {
      ruName = '';
      try {
        const url =
          'https://www.wikidata.org/w/api.php?action=wbsearchentities&search=' +
          encodeURIComponent(name) +
          '&language=en&uselang=ru&type=item&limit=5&format=json';
        const data = await readUrl(
          url,
          fetcher,
          { 'User-Agent': 'BAH-STREAM/2.0 (personal-media-organizer)', Accept: 'application/json' },
          MAX_JSON,
          'json',
          5000,
          alive
        );
        const items = Array.isArray(data?.search) ? data.search : [];
        const candidates = items.filter((r) => hasCyrillic(r?.label) && !hasLatinName(r?.label));
        const picked =
          candidates.find((r) => PERSON_CINEMA_RE.test(String(r.description || ''))) ||
          candidates[0] ||
          null;
        if (picked?.label) {
          ruName = String(picked.label).replace(/\s+\b(?:II|III|IV)\b$/i, '').trim();
        }
      } catch {}
      peopleRuCache.set(cacheKey, ruName);
    }
    if (ruName && hasCyrillic(ruName) && !hasLatinName(ruName)) {
      const key = norm(ruName);
      if (!seen.has(key)) {
        seen.add(key);
        out.push(ruName);
      }
    }
  }
  return out.join(', ');
}
const norm = (s) =>
  String(s ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

function readJsonSafe(file, maxBytes = 2 * 1024 * 1024) {
  try {
    const st = fs.statSync(file);
    if (st.size > maxBytes) return {};
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveJsonAtomic(file, obj) {
  const tmp = file + '.' + randomUUID() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 2), { flag: 'wx' });
  try {
    fs.renameSync(tmp, file);
  } catch (err) {
    try {
      fs.unlinkSync(tmp);
    } catch {}
    throw err;
  }
}

function extractKpIdFromSource(url) {
  const m = String(url || '').match(/kinopoisk\.ru\/(?:film|series)\/(\d{3,10})\b/i);
  return m ? m[1] : null;
}

function parseKpRatingXml(xml) {
  const raw = String(xml || '');
  const extractTag = (tag) => {
    const m = raw.match(new RegExp(`<${tag}(?:\\s+num_vote=["'](\\d+)["'])?[^>]*>([\\d.]+)<\\/${tag}>`, 'i'));
    if (!m) return null;
    const votes = m[1] ? Number(m[1]) : null;
    const val = Number(m[2]);
    if (!Number.isFinite(val) || val <= 0 || val > 10) return null;
    if (votes !== null && votes < 10) return null;
    return { rating: Math.round(val * 10) / 10, votes };
  };
  return {
    kp: extractTag('kp_rating'),
    imdb: extractTag('imdb_rating')
  };
}

function cleanWikiExtract(text) {
  let s = String(text || '')
    .replace(/\u0301/g, '')
    .replace(/\s*\((?:англ|фр|нем|исп|итал|кор|яп|дат|швед|норв|порт|польск|кит)\.[^)]*\)/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!s || s.length < 18) return '';
  if (s.length > 680) {
    const cut = s.slice(0, 677);
    const dot = cut.lastIndexOf('.');
    s = dot > 180 ? cut.slice(0, dot + 1) : cut.replace(/\s+\S*$/, '') + '…';
  }
  return s;
}

function capFirst(text) {
  const s = String(text || '').trim();
  if (!s) return '';
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function isWeakSynopsis(x) {
  const text = String(x?.synopsis || x?.description || '').trim();
  if (!text) return true;
  if (x?.synopsisProvenance?.provider === 'Wikidata') return true;
  return text.length < 65;
}

function splitLimitNames(raw, maxCount) {
  const parts = String(raw || '')
    .split(/,\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
  const seen = new Set();
  const out = [];
  for (const p of parts) {
    const k = norm(p);
    if (!k || seen.has(k)) continue;
    seen.add(k);
    out.push(p);
    if (out.length >= maxCount) break;
  }
  return out.join(', ');
}

async function readUrl(url, fetcher, headers, maxBytes, expectedKind, timeoutMs, alive) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    if (alive && !alive()) throw Error('Aborted');
    const r = await fetcher(url, { headers, signal: controller.signal });
    if (!r.ok) {
      const err = Error('HTTP ' + r.status);
      err.httpStatus = r.status;
      throw err;
    }
    const ct = r.headers?.get?.('content-type') || '';
    if (expectedKind === 'json' && !/json|sparql|javascript/i.test(ct)) {
      throw Error('Invalid JSON content-type: ' + ct);
    }
    if (expectedKind === 'xml' && !/xml|text/i.test(ct)) {
      throw Error('Invalid XML content-type: ' + ct);
    }
    if (expectedKind === 'image' && !/^image\//i.test(ct)) {
      throw Error('Invalid image content-type: ' + ct);
    }
    const cl = Number(r.headers?.get?.('content-length') || 0);
    if (cl > maxBytes) throw Error('Response limit');
    const buf =
      r.body && typeof r.body.getReader === 'function'
        ? await (async () => {
            const reader = r.body.getReader();
            const parts = [];
            let total = 0;
            try {
              for (;;) {
                const { done, value } = await reader.read();
                if (done) break;
                total += value.length;
                if (total > maxBytes) throw Error('Response limit');
                parts.push(Buffer.from(value));
              }
            } finally {
              await r.cancel?.().catch(() => {});
            }
            return Buffer.concat(parts);
          })()
        : Buffer.from(await r.arrayBuffer());
    if (buf.length > maxBytes) throw Error('Response limit');
    if (expectedKind === 'json') return JSON.parse(buf.toString('utf8'));
    if (expectedKind === 'xml') return buf.toString('utf8');
    return buf;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveImdbSuggest(item, fetcher, alive) {
  const ruGuess = !hasCyrillic(item.title) && KNOWN_TRANSLIT_RE.test(item.title) ? untranslitRu(item.title) : '';
  const rawQueries = [
    imdbId(item.imdbId) || '',
    item.originalTitle,
    item.title,
    item.localizedTitle,
    ruGuess
  ]
    .map((v) => String(v || '').trim())
    .filter((v) => v.length >= 2);
  const queries = [...new Set(rawQueries)];
  if (!queries.length) return null;

  const expectSeries = item.kind === 'Сериал';
  const expectedYear = Number.isSafeInteger(Number(item.year)) ? Number(item.year) : null;

  for (const q of queries) {
    const cleanQ = q.slice(0, 72);
    const isImdbLookup = /^tt\d{6,10}$/i.test(cleanQ);
    const first = cleanQ[0].toLowerCase();
    const bucket = isImdbLookup ? 't' : /^[a-z0-9]$/.test(first) ? first : 'x';
    const url = `https://v3.sg.media-imdb.com/suggestion/${bucket}/${encodeURIComponent(cleanQ)}.json`;
    let data;
    try {
      data = await readUrl(url, fetcher, { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' }, MAX_JSON, 'json', 6000, alive);
    } catch {
      continue;
    }

    const qNorm = norm(cleanQ);
    const qNormTight = normNoApos(cleanQ.replace(/['’`´]/g, ''));
    const qTokens = qNorm.split(' ').filter(Boolean);
    let best = null;
    let bestScore = 0;

    for (const d of data?.d || []) {
      if (!d || !/^tt\d{6,10}$/.test(d.id || '')) continue;
      const isSeries = SERIES_QIDS.has(d.qid);
      const isFilm = FILM_QIDS.has(d.qid);
      if (!isSeries && !isFilm) continue;

      if (isImdbLookup && d.id === cleanQ) {
        const rawImg = d.i?.imageUrl || '';
        const amazonImg = rawImg.includes('m.media-amazon.com/images/')
          ? rawImg.replace(/\.?_V1_\.jpg$/i, '._V1_UX480_.jpg')
          : null;
        return {
          imdbId: d.id,
          originalTitle: d.l || null,
          year: Number.isSafeInteger(Number(d.y)) ? Number(d.y) : null,
          actors: typeof d.s === 'string' ? d.s.trim() : '',
          imageUrl: amazonImg
        };
      }

      const candNorm = norm(d.l);
      const candTight = normNoApos(String(d.l || '').replace(/['’`´]/g, ''));
      if (!candNorm) continue;
      const candTokens = candNorm.split(' ').filter(Boolean);
      const exactTitle = candNorm === qNorm || candTight === qNormTight || candTokens.join('') === qTokens.join('');
      const overlap = qTokens.filter((t) => candTokens.includes(t)).length / Math.max(qTokens.length, candTokens.length, 1);
      if (!exactTitle && overlap < 0.7) continue;

      const candYear = Number.isSafeInteger(Number(d.y)) ? Number(d.y) : null;
      if (expectedYear && candYear && Math.abs(candYear - expectedYear) > 1) continue;

      const kindMatch = isSeries === expectSeries;
      if (!kindMatch && !(exactTitle && (!expectedYear || candYear === expectedYear))) continue;

      const score =
        (exactTitle ? 10 : overlap * 7) +
        (kindMatch ? 4 : 0) +
        (expectedYear && candYear === expectedYear ? 4 : expectedYear && candYear ? 2 : 0) +
        (d.i?.imageUrl ? 1 : 0);

      if (score > bestScore) {
        bestScore = score;
        const rawImg = d.i?.imageUrl || '';
        const amazonImg = rawImg.includes('m.media-amazon.com/images/')
          ? rawImg.replace(/\.?_V1_\.jpg$/i, '._V1_UX480_.jpg')
          : null;
        best = {
          imdbId: d.id,
          originalTitle: d.l || null,
          year: candYear,
          actors: typeof d.s === 'string' ? d.s.trim() : '',
          imageUrl: amazonImg
        };
      }
    }
    if (best) return best;
  }
  return null;
}

async function fetchWikidataBatch(imdbIds, fetcher, alive) {
  const map = new Map();
  if (!imdbIds.length) return map;
  const vals = imdbIds.map((id) => `"${id}"`).join(' ');
  const sparql = `SELECT ?item ?imdb ?kp ?rtSlug ?ruLabel ?ruDesc ?ruArticle (SAMPLE(?pubDate) AS ?releaseDate) (SAMPLE(?dur) AS ?duration) (SAMPLE(?yt) AS ?ytTrailer) (GROUP_CONCAT(DISTINCT ?cLabel; separator=", ") AS ?countries) (GROUP_CONCAT(DISTINCT ?gLabel; separator=", ") AS ?genres) (GROUP_CONCAT(DISTINCT ?dLabel; separator=", ") AS ?directors) (GROUP_CONCAT(DISTINCT ?aLabel; separator=", ") AS ?actors) WHERE {
    VALUES ?imdb { ${vals} }
    ?item wdt:P345 ?imdb .
    OPTIONAL { ?item wdt:P2603 ?kp }
    OPTIONAL { ?item wdt:P1258 ?rtSlug }
    OPTIONAL { ?item rdfs:label ?ruLabel FILTER(LANG(?ruLabel)="ru") }
    OPTIONAL { ?item schema:description ?ruDesc FILTER(LANG(?ruDesc)="ru") }
    OPTIONAL { ?ruArticle schema:about ?item ; schema:isPartOf <https://ru.wikipedia.org/> }
    OPTIONAL { ?item wdt:P495 ?c . ?c rdfs:label ?cLabel FILTER(LANG(?cLabel)="ru") }
    OPTIONAL { ?item wdt:P136 ?g . ?g rdfs:label ?gLabel FILTER(LANG(?gLabel)="ru") }
    OPTIONAL { ?item wdt:P57 ?d . ?d rdfs:label ?dLabel FILTER(LANG(?dLabel)="ru") }
    OPTIONAL { ?item wdt:P161 ?a . ?a rdfs:label ?aLabel FILTER(LANG(?aLabel)="ru") }
    OPTIONAL { ?item wdt:P577 ?pubDate }
    OPTIONAL { ?item wdt:P580 ?pubDate }
    OPTIONAL { ?item wdt:P2047 ?dur }
    OPTIONAL { ?item wdt:P1651 ?yt }
  } GROUP BY ?item ?imdb ?kp ?rtSlug ?ruLabel ?ruDesc ?ruArticle`;
  const url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(sparql);
  const data = await readUrl(
    url,
    fetcher,
    { 'User-Agent': 'BAH-STREAM/1.0', Accept: 'application/sparql-results+json' },
    MAX_JSON,
    'json',
    15000,
    alive
  );
  for (const b of data?.results?.bindings || []) {
    const id = b.imdb?.value;
    if (!id || map.has(id)) continue;
    const rawArticle = b.ruArticle?.value || '';
    let ruArticle = null;
    if (rawArticle.includes('/wiki/')) {
      try {
        ruArticle = decodeURIComponent(rawArticle.split('/wiki/')[1]);
      } catch {
        ruArticle = rawArticle.split('/wiki/')[1];
      }
    }
    const kpRaw = b.kp?.value && /^\d{3,10}$/.test(b.kp.value) ? b.kp.value : null;
    const durNum = Number(b.duration?.value);
    const durationMinutes = Number.isFinite(durNum) && durNum >= 10 && durNum <= 600 ? Math.round(durNum) : null;
    const ytRaw = String(b.ytTrailer?.value || '').trim();
    const trailerYoutubeId = /^[A-Za-z0-9_-]{11}$/.test(ytRaw) ? ytRaw : null;
    const itemUri = String(b.item?.value || '');
    const qidMatch = itemUri.match(/(Q\d+)$/);
    const rtSlugRaw = String(b.rtSlug?.value || '').trim();

    const rawDate = String(b.releaseDate?.value || '');
    const releaseDate = /^\+?\d{4}-\d{2}-\d{2}/.test(rawDate) ? rawDate.replace(/^\+/, '').slice(0, 10) : null;
    const rawGenres = splitLimitNames(b.genres?.value, 6) || null;
    let cleanGenres = rawGenres;
    try {
      const tasteMod = require('./taste.js');
      if (rawGenres && typeof tasteMod.normalizeGenres === 'function') {
        cleanGenres = tasteMod.normalizeGenres(rawGenres) || rawGenres;
      }
    } catch {}

    map.set(id, {
      qid: qidMatch ? qidMatch[1] : null,
      kpId: kpRaw,
      rtSlug: /^m\/[a-z0-9_-]+$/i.test(rtSlugRaw) || /^tv\/[a-z0-9_-]+$/i.test(rtSlugRaw) ? rtSlugRaw : null,
      rtScore: null,
      metacritic: null,
      ruLabel: b.ruLabel?.value || null,
      ruDesc: b.ruDesc?.value || null,
      ruArticle,
      releaseDate,
      countries: splitLimitNames(b.countries?.value, 6) || null,
      genres: cleanGenres,
      directors: splitLimitNames(b.directors?.value, 4) || null,
      actors: splitLimitNames(b.actors?.value, 8) || null,
      durationMinutes,
      trailerYoutubeId
    });
  }

  // Enrich real critic scores (Rotten Tomatoes P444 Q105584 & Metacritic P444 Q150248) via Wikidata wbgetentities
  const qids = [...new Set([...map.values()].map((v) => v.qid).filter(Boolean))];
  if (qids.length && alive()) {
    try {
      const entUrl =
        'https://www.wikidata.org/w/api.php?action=wbgetentities&ids=' +
        encodeURIComponent(qids.slice(0, 50).join('|')) +
        '&props=claims&format=json';
      const entData = await readUrl(
        entUrl,
        fetcher,
        { 'User-Agent': 'BAH-STREAM/2.0 (personal-media-organizer)' },
        MAX_JSON,
        'json',
        10000,
        alive
      );
      const qidToEntry = new Map();
      for (const entry of map.values()) {
        if (entry.qid) qidToEntry.set(entry.qid, entry);
      }
      for (const [qid, ent] of Object.entries(entData?.entities || {})) {
        const entry = qidToEntry.get(qid);
        if (!entry) continue;
        const claims = ent?.claims || {};
        if (!entry.rtSlug) {
          const p1258 = claims.P1258?.[0]?.mainsnak?.datavalue?.value;
          if (typeof p1258 === 'string' && /^(m|tv)\/[a-z0-9_-]+$/i.test(p1258)) entry.rtSlug = p1258;
        }
        for (const c of claims.P444 || []) {
          const rawVal = String(c?.mainsnak?.datavalue?.value || '').trim();
          const revBy = c?.qualifiers?.P447?.[0]?.mainsnak?.datavalue?.value?.id || '';
          const mPct = rawVal.match(/^(\d{1,3})%$/);
          const m100 = rawVal.match(/^(\d{1,3})\/100$/);
          const pct = mPct ? Number(mPct[1]) : m100 ? Number(m100[1]) : null;
          if (pct === null || pct < 0 || pct > 100) continue;
          if (revBy === 'Q105584' || (!revBy && mPct)) {
            if (entry.rtScore === null) entry.rtScore = pct;
          } else if (revBy === 'Q150248' || (!revBy && m100)) {
            if (entry.metacritic === null) entry.metacritic = pct;
          }
        }
      }
    } catch {}
  }
  return map;
}

async function fetchRuWikiExtracts(titles, fetcher, alive) {
  const map = new Map();
  const cleanTitles = [...new Set(titles.filter(Boolean))];
  if (!cleanTitles.length) return map;
  const url =
    'https://ru.wikipedia.org/w/api.php?action=query&prop=extracts&exintro=1&explaintext=1&exsentences=5&redirects=1&format=json&titles=' +
    encodeURIComponent(cleanTitles.join('|'));
  const data = await readUrl(
    url,
    fetcher,
    { 'User-Agent': 'BAH-STREAM/1.0', Accept: 'application/json' },
    MAX_JSON,
    'json',
    10000,
    alive
  );
  const normFrom = new Map();
  for (const n of data?.query?.normalized || []) normFrom.set(n.to, n.from);
  const redirFrom = new Map();
  for (const r of data?.query?.redirects || []) redirFrom.set(r.to, r.from);

  for (const page of Object.values(data?.query?.pages || {})) {
    const ex = cleanWikiExtract(page?.extract);
    if (!ex) continue;
    const t = page.title;
    if (t) map.set(t, ex);
    const viaRedir = redirFrom.get(t);
    if (viaRedir) map.set(viaRedir, ex);
    const viaNorm = normFrom.get(viaRedir || t);
    if (viaNorm) map.set(viaNorm, ex);
  }
  return map;
}

async function downloadPosterJpeg(imageUrl, fetcher, nativeImage, alive) {
  const raw = await readUrl(
    imageUrl,
    fetcher,
    { 'User-Agent': 'Mozilla/5.0', Accept: 'image/jpeg,image/*;q=0.9' },
    MAX_IMAGE,
    'image',
    7000,
    alive
  );
  const im = nativeImage.createFromBuffer(raw);
  const { width, height } = im.getSize();
  if (im.isEmpty() || width < 150 || height < 200 || width / height > 0.9 || width * height > 12e6) {
    return null;
  }
  const scale = Math.min(1, 480 / width, 720 / height);
  const jpeg = im
    .resize({ width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) })
    .toJPEG(82);
  if (!dimensions(jpeg) || jpeg.length > 500000) return null;
  return { jpeg, imageUrl };
}

async function downloadKpPosterJpeg(kpId, fetcher, nativeImage, alive) {
  if (!kpId || !/^\d{3,10}$/.test(kpId)) return null;
  const imageUrl = `https://st.kp.yandex.net/images/film_iphone/iphone360_${kpId}.jpg`;
  return downloadPosterJpeg(imageUrl, fetcher, nativeImage, alive);
}

async function enrichOpenRussian({
  db,
  profile,
  posterDir,
  nativeImage,
  fetcher = fetch,
  now = new Date(),
  alive = () => true,
  limit = 25
}) {
  const snap = db.load();
  if (!snap || !Array.isArray(snap.items) || !alive()) {
    return { status: 'kp-open-skipped', changed: false, updated: 0, posters: 0, ratings: 0, requests: 0 };
  }

  const cacheFile = path.join(profile, 'auto-refresh.json');
  const cache = readJsonSafe(cacheFile);
  const attempts = {
    ...(cache.openKpAttempts && typeof cache.openKpAttempts === 'object' ? cache.openKpAttempts : {})
  };
  const stamp = now.toISOString();
  const ms = now.getTime();

  const needsWork = (x) => {
    const missingKp = typeof x.kp !== 'number';
    const missingRu = !hasCyrillic(x.localizedTitle || x.title);
    const missingKpPoster = !x.posterDismissed && x.poster?.source !== 'Кинопоиск';
    const missingCredits = !x.director || !x.actors || hasLatinName(x.director) || hasLatinName(x.actors);
    const latinGenre = hasLatinName(x.genre);
    const missingRuntimeOrTrailer = !Number.isFinite(x.durationMinutes) || !x.trailerYoutubeId;
    return (
      !imdbId(x.imdbId) ||
      missingKp ||
      missingRu ||
      isWeakSynopsis(x) ||
      missingKpPoster ||
      missingCredits ||
      latinGenre ||
      missingRuntimeOrTrailer
    );
  };

  const curYear = now.getFullYear();
  const candPriority = (x) =>
    x.source === 'Новинки TMDB' || x.source === 'Новинки Кинопоиска'
      ? 0
      : Number(x.year) >= curYear - 1 && (typeof x.kp !== 'number' || typeof x.imdb !== 'number')
        ? 1
        : 2;
  const candidates = snap.items
    .filter((x) => {
      if (!x || !needsWork(x)) return false;
      const last = attempts[x.id];
      if (last && ms - Date.parse(last) >= 0 && ms - Date.parse(last) < TTL) return false;
      return Boolean(imdbId(x.imdbId) || x.kpId || extractKpIdFromSource(x.source) || (x.title && x.title.length >= 2));
    })
    .sort((a, b) => candPriority(a) - candPriority(b) || (Number(b.year) || 0) - (Number(a.year) || 0))
    .slice(0, limit);

  if (!candidates.length) {
    return { status: 'kp-open-cached', changed: false, updated: 0, posters: 0, ratings: 0, requests: 0 };
  }

  let requests = 0;
  const suggestMap = new Map();
  const needImdbLookup = candidates.filter((x) => (!imdbId(x.imdbId) && !x.kpId && !extractKpIdFromSource(x.source)) || (!x.poster && !x.posterDismissed));
  let sCursor = 0;
  const sWorkers = Math.min(4, needImdbLookup.length);
  await Promise.all(
    Array.from({ length: sWorkers }, async () => {
      while (sCursor < needImdbLookup.length && alive()) {
        const x = needImdbLookup[sCursor++];
        try {
          requests++;
          const res = await resolveImdbSuggest(x, fetcher, alive);
          if (res) suggestMap.set(x.id, res);
        } catch {}
      }
    })
  );

  // Добор QID через Wikidata / RU-Википедию для карточек без IMDb/постера/русского названия (в т.ч. «Лихие», локальный транслит)
  const fallbackWdByItem = new Map();
  const needWdSearch = candidates.filter((x) => {
    const hasSuggest = Boolean(imdbId(x.imdbId) || suggestMap.get(x.id)?.imdbId);
    return !hasSuggest || (!x.poster && !x.posterDismissed && !suggestMap.get(x.id)?.imageUrl && !x.kpId);
  });
  for (const x of needWdSearch.slice(0, 8)) {
    if (!alive()) break;
    const rawQ = String(x.localizedTitle || x.title || '').trim();
    const ruGuess = !hasCyrillic(rawQ) && KNOWN_TRANSLIT_RE.test(rawQ) ? untranslitRu(rawQ) : '';
    const tryQueries = [...new Set([rawQ, x.originalTitle, ruGuess].filter((q) => q && q.length >= 2))];
    for (const q of tryQueries) {
      try {
        requests++;
        const suffix = x.kind === 'Сериал' ? ' сериал' : ' фильм';
        const wdSearchUrl =
          'https://www.wikidata.org/w/api.php?action=wbsearchentities&search=' +
          encodeURIComponent(q) +
          '&language=' + (hasCyrillic(q) ? 'ru' : 'en') +
          '&uselang=ru&type=item&limit=5&format=json';
        const wdJson = await readUrl(wdSearchUrl, fetcher, { 'User-Agent': 'BAH-STREAM/2.0 (personal-media-organizer)' }, MAX_JSON, 'json', 5000, alive).catch(() => null);
        let qids = (wdJson?.search || [])
          .filter((r) => /фильм|сериал|кино|film|movie|series|драма|триллер|комедия/i.test(String(r.description || '')))
          .map((r) => r.id);

        if (!qids.length) {
          requests++;
          const wikiSearchUrl =
            'https://ru.wikipedia.org/w/api.php?action=query&list=search&srsearch=' +
            encodeURIComponent(q + (hasCyrillic(q) ? suffix : '')) +
            '&format=json&srlimit=3';
          const wJson = await readUrl(wikiSearchUrl, fetcher, { 'User-Agent': 'BAH-STREAM/2.0 (personal-media-organizer)' }, MAX_JSON, 'json', 5000, alive).catch(() => null);
          const titles = (wJson?.query?.search || []).map((r) => r.title).filter(Boolean);
          if (titles.length) {
            const ppUrl =
              'https://ru.wikipedia.org/w/api.php?action=query&prop=pageprops&ppprop=wikibase_item&titles=' +
              encodeURIComponent(titles.join('|')) +
              '&format=json';
            const ppJson = await readUrl(ppUrl, fetcher, { 'User-Agent': 'BAH-STREAM/2.0 (personal-media-organizer)' }, MAX_JSON, 'json', 5000, alive).catch(() => null);
            qids = Object.values(ppJson?.query?.pages || {})
              .map((p) => p?.pageprops?.wikibase_item)
              .filter(Boolean);
          }
        }
        if (!qids.length) continue;

        const entUrl =
          'https://www.wikidata.org/w/api.php?action=wbgetentities&ids=' +
          encodeURIComponent(qids.slice(0, 5).join('|')) +
          '&props=labels|descriptions|claims|sitelinks&languages=ru|en&format=json';
        const entJson = await readUrl(entUrl, fetcher, { 'User-Agent': 'BAH-STREAM/2.0 (personal-media-organizer)' }, MAX_JSON, 'json', 6000, alive).catch(() => null);
        for (const ent of Object.values(entJson?.entities || {})) {
          const claims = ent?.claims || {};
          const p31Ids = (claims.P31 || []).map((c) => c?.mainsnak?.datavalue?.value?.id).filter(Boolean);
          if (p31Ids.includes('Q5')) continue;
          const p345 = claims.P345?.[0]?.mainsnak?.datavalue?.value || null;
          const p2603 = claims.P2603?.[0]?.mainsnak?.datavalue?.value || null;
          const pubTime = claims.P577?.[0]?.mainsnak?.datavalue?.value?.time || claims.P580?.[0]?.mainsnak?.datavalue?.value?.time || '';
          const pubYear = pubTime ? Number(pubTime.slice(1, 5)) : null;
          if (x.year && pubYear && Math.abs(pubYear - Number(x.year)) > 2) continue;
          const validImdb = p345 && /^tt\d+$/.test(p345) ? p345 : null;
          if (validImdb || p2603) {
            fallbackWdByItem.set(x.id, {
              imdbId: validImdb,
              kpId: p2603 ? String(p2603) : null,
              ruLabel: ent.labels?.ru?.value || null,
              ruDesc: ent.descriptions?.ru?.value || null,
              ruArticle: ent.sitelinks?.ruwiki?.title || null
            });
            break;
          }
        }
        if (fallbackWdByItem.has(x.id)) break;
      } catch {}
    }
  }

  const wdMap = new Map();
  const uniqueImdbIds = [
    ...new Set(
      candidates
        .map((x) => imdbId(x.imdbId) || suggestMap.get(x.id)?.imdbId || fallbackWdByItem.get(x.id)?.imdbId)
        .filter(Boolean)
    )
  ];
  for (let i = 0; i < uniqueImdbIds.length && alive(); i += 25) {
    const chunk = uniqueImdbIds.slice(i, i + 25);
    try {
      requests++;
      const batch = await fetchWikidataBatch(chunk, fetcher, alive);
      for (const [k, v] of batch.entries()) wdMap.set(k, v);
    } catch {}
  }

  const articleSet = new Set();
  for (const x of candidates) {
    const effImdb = imdbId(x.imdbId) || suggestMap.get(x.id)?.imdbId || fallbackWdByItem.get(x.id)?.imdbId;
    const wd = (effImdb ? wdMap.get(effImdb) : null) || fallbackWdByItem.get(x.id) || null;
    if (isWeakSynopsis(x) && wd?.ruArticle) {
      articleSet.add(wd.ruArticle.replace(/_/g, ' '));
    }
  }
  const wikiMap = new Map();
  const articleList = [...articleSet];
  for (let i = 0; i < articleList.length && alive(); i += 30) {
    const chunk = articleList.slice(i, i + 30);
    try {
      requests++;
      const batch = await fetchRuWikiExtracts(chunk, fetcher, alive);
      for (const [k, v] of batch.entries()) wikiMap.set(k, v);
    } catch {}
  }

  const perItemUpdates = new Map();
  let cursor = 0;
  const workerCount = Math.min(4, candidates.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < candidates.length && alive()) {
        const x = candidates[cursor++];
        if (!x) continue;
        const suggest = suggestMap.get(x.id) || null;
        const fbWd = fallbackWdByItem.get(x.id) || null;
        const id = imdbId(x.imdbId) || suggest?.imdbId || fbWd?.imdbId || null;
        const wd = (id ? wdMap.get(id) : null) || fbWd || null;
        const kpId = String(x.kpId || wd?.kpId || fbWd?.kpId || extractKpIdFromSource(x.source) || '').trim() || null;
        const upd = { id, suggest, kpId, wd, xmlRatings: null, posterData: null };

        if (kpId && (typeof x.kp !== 'number' || typeof x.imdb !== 'number')) {
          try {
            requests++;
            const xml = await readUrl(
              `https://rating.kinopoisk.ru/${kpId}.xml`,
              fetcher,
              { 'User-Agent': 'Mozilla/5.0', Accept: 'text/xml,application/xml,*/*' },
              65536,
              'xml',
              6000,
              alive
            );
            upd.xmlRatings = parseKpRatingXml(xml);
          } catch {}
        }

        if (kpId && !x.posterDismissed && x.poster?.source !== 'Кинопоиск' && alive()) {
          try {
            requests++;
            const kpPoster = await downloadKpPosterJpeg(kpId, fetcher, nativeImage, alive);
            if (kpPoster) upd.posterData = { ...kpPoster, source: 'Кинопоиск' };
          } catch {}
        }

        if (!upd.posterData && suggest?.imageUrl && !x.poster && !x.posterDismissed && alive()) {
          try {
            requests++;
            const amzPoster = await downloadPosterJpeg(suggest.imageUrl, fetcher, nativeImage, alive);
            if (amzPoster) upd.posterData = { ...amzPoster, source: 'IMDb' };
          } catch {}
        }

        if (!x.actors && !(wd?.actors && hasCyrillic(wd.actors)) && suggest?.actors && alive()) {
          try {
            requests++;
            upd.localizedSuggestActors = await localizePeopleNames(suggest.actors, fetcher, alive);
          } catch {}
        }

        perItemUpdates.set(x.id, upd);
      }
    })
  );

  let posters = 0;
  let ratingsCount = 0;
  let updated = 0;
  const createdFiles = [];

  if (alive()) {
    fs.mkdirSync(posterDir, { recursive: true });
    const s = db.load();
    if (s && Array.isArray(s.items)) {
      try {
        for (const x of s.items) {
          const upd = perItemUpdates.get(x.id);
          if (!upd) continue;
          const prior = JSON.stringify(x);
          const { id: resolvedImdb, suggest, kpId, wd, xmlRatings, posterData } = upd;

          if (resolvedImdb && !x.imdbId) x.imdbId = resolvedImdb;
          if (suggest?.originalTitle && !x.originalTitle) x.originalTitle = suggest.originalTitle;
          if (suggest?.year && !x.year) x.year = suggest.year;
          if (kpId && !x.kpId) x.kpId = kpId;

          if (wd?.ruLabel && hasCyrillic(wd.ruLabel) && !hasCyrillic(x.localizedTitle || x.title)) {
            if (!x.originalTitle && !hasCyrillic(x.title)) x.originalTitle = x.title;
            x.localizedTitle = wd.ruLabel;
          } else if (!hasCyrillic(x.localizedTitle || x.title) && KNOWN_TRANSLIT_RE.test(x.title)) {
            const tr = untranslitRu(x.title);
            if (tr && hasCyrillic(tr)) {
              if (!x.originalTitle) x.originalTitle = x.title;
              x.localizedTitle = tr;
            }
          }
          if (!x.country && wd?.countries) x.country = wd.countries;
          if (!x.genre && wd?.genres) x.genre = wd.genres;
          if (hasLatinName(x.genre)) {
            try {
              const tasteMod = require('./taste.js');
              if (typeof tasteMod.normalizeGenres === 'function') {
                x.genre = tasteMod.normalizeGenres(x.genre);
              }
            } catch {}
          }
          if (!x.releaseDate && wd?.releaseDate) x.releaseDate = wd.releaseDate;
          if (wd?.directors && hasCyrillic(wd.directors) && (!x.director || hasLatinName(x.director))) {
            x.director = wd.directors;
          }
          if (wd?.actors && hasCyrillic(wd.actors) && (!x.actors || hasLatinName(x.actors))) {
            x.actors = wd.actors;
          } else if (!x.actors && upd.localizedSuggestActors) {
            x.actors = upd.localizedSuggestActors;
          }
          if (!Number.isFinite(x.durationMinutes) && wd?.durationMinutes) {
            x.durationMinutes = wd.durationMinutes;
          }
          if (!x.trailerYoutubeId && wd?.trailerYoutubeId) {
            x.trailerYoutubeId = wd.trailerYoutubeId;
          }
          if (!x.rtSlug && wd?.rtSlug) x.rtSlug = wd.rtSlug;
          if (typeof x.rtScore !== 'number' && typeof wd?.rtScore === 'number') {
            x.rtScore = wd.rtScore;
            x.rtProvenance = { provider: 'Wikidata (Rotten Tomatoes)', url: x.rtSlug ? `https://www.rottentomatoes.com/${x.rtSlug}` : 'https://www.wikidata.org/', checkedAt: stamp };
          }
          if (typeof x.metacritic !== 'number' && typeof wd?.metacritic === 'number') {
            x.metacritic = wd.metacritic;
            x.metacriticProvenance = { provider: 'Wikidata (Metacritic)', url: 'https://www.wikidata.org/', checkedAt: stamp };
          }

          if (isWeakSynopsis(x)) {
            const artKey = wd?.ruArticle ? wd.ruArticle.replace(/_/g, ' ') : '';
            const wikiText = (artKey && wikiMap.get(artKey)) || (wd?.ruArticle && wikiMap.get(wd.ruArticle));
            if (wikiText) {
              x.synopsis = wikiText;
              x.synopsisProvenance = {
                provider: 'Википедия',
                url: 'https://ru.wikipedia.org/wiki/' + encodeURIComponent(wd.ruArticle),
                checkedAt: stamp
              };
            } else if (!(x.synopsis || x.description) && wd?.ruDesc && wd.ruDesc.length >= 8 && hasCyrillic(wd.ruDesc)) {
              x.synopsis = capFirst(wd.ruDesc) + '.';
              x.synopsisProvenance = {
                provider: 'Wikidata',
                url: 'https://www.wikidata.org/',
                checkedAt: stamp
              };
            }
          }

          if (xmlRatings?.kp && typeof x.kp !== 'number') {
            x.kp = xmlRatings.kp.rating;
            x.kpVotes = xmlRatings.kp.votes;
            x.kpRatingProvenance = {
              provider: 'Кинопоиск',
              url: `https://www.kinopoisk.ru/film/${kpId}/`,
              checkedAt: stamp
            };
            ratingsCount++;
          }
          if (xmlRatings?.imdb && typeof x.imdb !== 'number') {
            x.imdb = xmlRatings.imdb.rating;
            x.imdbVotes = xmlRatings.imdb.votes;
            x.imdbRatingProvenance = {
              provider: 'Кинопоиск (IMDb)',
              url: `https://www.kinopoisk.ru/film/${kpId}/`,
              checkedAt: stamp
            };
            ratingsCount++;
          }

          const canUpgradePoster =
            !x.posterDismissed &&
            (posterData?.source === 'Кинопоиск' ? x.poster?.source !== 'Кинопоиск' : !x.poster);

          if (posterData?.jpeg && canUpgradePoster) {
            const fileId = randomUUID();
            const filePath = path.join(posterDir, fileId + '.jpg');
            fs.writeFileSync(filePath, posterData.jpeg, { flag: 'wx' });
            createdFiles.push(filePath);
            x.poster = {
              id: fileId,
              source: posterData.source || 'Кинопоиск',
              sourcePage: kpId
                ? `https://www.kinopoisk.ru/film/${kpId}/`
                : resolvedImdb
                  ? `https://www.imdb.com/title/${resolvedImdb}/`
                  : '',
              imageUrl: posterData.imageUrl,
              importedAt: stamp,
              personalOnly: true
            };
            posters++;
          }

          if (JSON.stringify(x) !== prior) updated++;
        }

        if (updated > 0 || posters > 0 || ratingsCount > 0) {
          db.save(s, s.revision);
        }
      } catch (e) {
        for (const f of createdFiles) {
          try {
            fs.unlinkSync(f);
          } catch {}
        }
        throw e;
      }
    }
  }

  for (const x of candidates) attempts[x.id] = stamp;
  const freshCache = readJsonSafe(cacheFile);
  saveJsonAtomic(cacheFile, {
    ...freshCache,
    openKpAttempts: {
      ...(freshCache.openKpAttempts && typeof freshCache.openKpAttempts === 'object' ? freshCache.openKpAttempts : {}),
      ...attempts
    }
  });

  return {
    status: updated || posters || ratingsCount ? 'kp-open-updated' : 'kp-open-cached',
    changed: updated > 0 || posters > 0 || ratingsCount > 0,
    updated,
    posters,
    ratings: ratingsCount,
    requests
  };
}

async function lookupOnline({ query, fetcher = fetch }) {
  const q = String(query || '').trim().slice(0, 80);
  if (q.length < 2) return [];
  const first = q[0].toLowerCase();
  const bucket = /^[a-z0-9]$/.test(first) ? first : 'x';
  const suggestUrl = `https://v3.sg.media-imdb.com/suggestion/${bucket}/${encodeURIComponent(q)}.json`;
  const data = await readUrl(
    suggestUrl,
    fetcher,
    { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' },
    MAX_JSON,
    'json',
    7000
  );
  const rawList = (data?.d || [])
    .filter((d) => d && /^tt\d{6,10}$/.test(d.id || '') && (SERIES_QIDS.has(d.qid) || FILM_QIDS.has(d.qid)))
    .slice(0, 6);
  if (!rawList.length) return [];

  let wdMap = new Map();
  try {
    wdMap = await fetchWikidataBatch(rawList.map((d) => d.id), fetcher);
  } catch {}

  const articleList = [...new Set([...wdMap.values()].map((v) => v.ruArticle?.replace(/_/g, ' ')).filter(Boolean))];
  let wikiMap = new Map();
  if (articleList.length) {
    try {
      wikiMap = await fetchRuWikiExtracts(articleList, fetcher);
    } catch {}
  }

  const results = await Promise.all(
    rawList.map(async (d) => {
      const wd = wdMap.get(d.id) || null;
      const kpId = wd?.kpId || null;
      let kp = null;
      let imdb = null;
      if (kpId) {
        try {
          const xml = await readUrl(
            `https://rating.kinopoisk.ru/${kpId}.xml`,
            fetcher,
            { 'User-Agent': 'Mozilla/5.0', Accept: 'text/xml,application/xml,*/*' },
            65536,
            'xml',
            5000
          );
          const parsed = parseKpRatingXml(xml);
          kp = parsed.kp?.rating ?? null;
          imdb = parsed.imdb?.rating ?? null;
        } catch {}
      }
      const artKey = wd?.ruArticle ? wd.ruArticle.replace(/_/g, ' ') : '';
      const synopsis =
        (artKey && wikiMap.get(artKey)) ||
        (wd?.ruDesc && hasCyrillic(wd.ruDesc) ? capFirst(wd.ruDesc) + '.' : '');
      const localizedTitle = wd?.ruLabel && hasCyrillic(wd.ruLabel) ? wd.ruLabel : null;
      const isSeries = SERIES_QIDS.has(d.qid);
      const rawImg = d.i?.imageUrl || '';
      const amazonImg = rawImg.includes('m.media-amazon.com/images/')
        ? rawImg.replace(/\.?_V1_\.jpg$/i, '._V1_UX480_.jpg')
        : null;
      const ruActors =
        wd?.actors && hasCyrillic(wd.actors) && !hasLatinName(wd.actors)
          ? wd.actors
          : d.s
            ? await localizePeopleNames(d.s, fetcher, () => true)
            : '';
      return {
        imdbId: d.id,
        kpId,
        title: localizedTitle || d.l,
        localizedTitle,
        originalTitle: d.l,
        year: Number.isSafeInteger(Number(d.y)) ? Number(d.y) : null,
        kind: isSeries ? 'Сериал' : 'Фильм',
        imdb,
        kp,
        synopsis,
        country: wd?.countries || '',
        genre: wd?.genres || '',
        director: wd?.directors || '',
        actors: ruActors,
        durationMinutes: wd?.durationMinutes || null,
        trailerYoutubeId: wd?.trailerYoutubeId || null,
        imageUrl: amazonImg
      };
    })
  );
  return results;
}

// Обложка для карточки, у которой её нет. Возвращает запись poster или null.
async function savePoster({ posterDir, nativeImage, kpId, fetcher = fetch }) {
  const r = await downloadKpPosterJpeg(String(kpId || ''), fetcher, nativeImage).catch(() => null);
  if (!r?.jpeg) return null;
  fs.mkdirSync(posterDir, { recursive: true });
  const id = randomUUID();
  fs.writeFileSync(path.join(posterDir, id + '.jpg'), r.jpeg, { flag: 'wx' });
  return { id, source: r.source || 'Кинопоиск', sourcePage: `https://www.kinopoisk.ru/film/${kpId}/`, imageUrl: r.imageUrl, importedAt: new Date().toISOString(), personalOnly: true };
}

// Обложка с TMDB, когда Кинопоиск её не отдал.
async function savePosterFrom({ posterDir, nativeImage, url, page, source, fetcher = fetch }) {
  if (!/^https:\/\/image\.tmdb\.org\/t\/p\//.test(url || '')) return null;
  try {
    const r = await fetcher(url, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) return null;
    const im = nativeImage.createFromBuffer(Buffer.from(await r.arrayBuffer()));
    const { width, height } = im.getSize();
    if (im.isEmpty() || width < 150 || width / height > 0.9) return null;
    const k = Math.min(1, 480 / width, 720 / height);
    const id = randomUUID();
    fs.mkdirSync(posterDir, { recursive: true });
    fs.writeFileSync(path.join(posterDir, id + '.jpg'), im.resize({ width: Math.round(width * k), height: Math.round(height * k) }).toJPEG(84), { flag: 'wx' });
    return { id, source, sourcePage: page, imageUrl: url, importedAt: new Date().toISOString(), personalOnly: true };
  } catch { return null; }
}

async function addLookupItem({ db, posterDir, nativeImage, candidate, fetcher = fetch }) {
  if (!candidate || !candidate.title) throw Error('Пустые данные карточки');
  const s = db.load();
  const cImdb = imdbId(candidate.imdbId);
  const wanted = { ...candidate, title: candidate.originalTitle || candidate.title, kind: candidate.kind === 'Сериал' ? 'Сериал' : 'Фильм' };
  const existing = s.items.find(
    (x) =>
      (cImdb && x.imdbId === cImdb) ||
      (candidate.kpId && String(x.kpId || x.kinopoiskId || '') === String(candidate.kpId)) ||
      (x.kind === candidate.kind &&
        Number(x.year) === Number(candidate.year) &&
        norm(x.localizedTitle || x.title) === norm(candidate.localizedTitle || candidate.title)) ||
      sameFilm(x, wanted)
  );
  // Удаляли раньше — возвращаем ту же карточку с оценкой и отметками, а не заводим пустую.
  const old = existing ? null : (s.trash || []).find((t) => sameFilm(t, wanted));
  if (old) return { existing: true, restored: true, item: db.restore(old.id).item };
  if (existing) {
    // Карточка-пустышка из раздачи: дописываем то, что знает поиск.
    const patch = {};
    for (const k of ['localizedTitle', 'originalTitle', 'imdbId', 'kpId', 'tmdbId', 'imdb', 'kp', 'synopsis', 'country', 'genre', 'director', 'actors', 'durationMinutes', 'trailerYoutubeId']) {
      const empty = existing[k] === undefined || existing[k] === null || existing[k] === '';
      if (empty && candidate[k] !== undefined && candidate[k] !== null && candidate[k] !== '') patch[k] = candidate[k];
    }
    if (!existing.poster && !existing.posterDismissed && candidate.kpId) {
      const p = await savePoster({ posterDir, nativeImage, kpId: candidate.kpId, fetcher });
      if (p) patch.poster = p;
    }
    return { existing: true, item: Object.keys(patch).length ? db.patchItem(existing.id, patch).item : existing };
  }

  const stamp = new Date().toISOString();
  let posterObj = null;
  const createdFiles = [];

  try {
    let posterRes = null;
    if (candidate.kpId) {
      try {
        posterRes = await downloadKpPosterJpeg(candidate.kpId, fetcher, nativeImage);
      } catch {}
    }
    if (!posterRes && candidate.imageUrl && candidate.imageUrl.startsWith('https://m.media-amazon.com/images/')) {
      try {
        const amz = await downloadPosterJpeg(candidate.imageUrl, fetcher, nativeImage);
        if (amz) posterRes = { ...amz, source: 'IMDb' };
      } catch {}
    }
    if (posterRes?.jpeg) {
      fs.mkdirSync(posterDir, { recursive: true });
      const fileId = randomUUID();
      const filePath = path.join(posterDir, fileId + '.jpg');
      fs.writeFileSync(filePath, posterRes.jpeg, { flag: 'wx' });
      createdFiles.push(filePath);
      posterObj = {
        id: fileId,
        source: posterRes.source || 'Кинопоиск',
        sourcePage: candidate.kpId
          ? `https://www.kinopoisk.ru/film/${candidate.kpId}/`
          : `https://www.imdb.com/title/${cImdb}/`,
        imageUrl: posterRes.imageUrl,
        importedAt: stamp,
        personalOnly: true
      };
    }

    const item = {
      id: randomUUID(),
      title: candidate.originalTitle || candidate.title,
      localizedTitle: candidate.localizedTitle || candidate.title,
      originalTitle: candidate.originalTitle || candidate.title,
      year: candidate.year || null,
      kind: candidate.kind === 'Сериал' ? 'Сериал' : 'Фильм',
      imdbId: cImdb || null,
      kpId: candidate.kpId || null,
      imdb: typeof candidate.imdb === 'number' ? candidate.imdb : null,
      kp: typeof candidate.kp === 'number' ? candidate.kp : null,
      synopsis: candidate.synopsis || '',
      country: candidate.country || '',
      genre: candidate.genre || '',
      director: candidate.director || '',
      actors: candidate.actors || '',
      durationMinutes: Number.isFinite(candidate.durationMinutes) ? candidate.durationMinutes : null,
      trailerYoutubeId: candidate.trailerYoutubeId || null,
      poster: posterObj
    };
    s.items.unshift(item);
    db.save(s, s.revision);
    return { added: true, item };
  } catch (e) {
    for (const f of createdFiles) {
      try {
        fs.unlinkSync(f);
      } catch {}
    }
    throw e;
  }
}

async function fetchJsonWithUa(fetcher, url, headers = {}) {
  const res = await fetcher(url, {
    headers: {
      'User-Agent': 'BAH-STREAM/2.0 (personal-media-organizer)',
      ...headers
    }
  });
  if (!res || !res.ok) return null;
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function searchPeopleOnline({ query, fetcher }) {
  const q = String(query || '').trim();
  if (q.length < 2 || typeof fetcher !== 'function') return [];
  const url =
    'https://www.wikidata.org/w/api.php?action=wbsearchentities&search=' +
    encodeURIComponent(q) +
    '&language=ru&uselang=ru&type=item&limit=10&format=json';
  const json = await fetchJsonWithUa(fetcher, url).catch(() => null);
  const raw = Array.isArray(json?.search) ? json.search : [];
  const cinemaRe = /акт[её]р|актрис|режисс[её]р|кинематограф|сценарист|продюсер|кино|фильм|actor|actress|director|filmmaker/i;
  const scored = raw
    .map((r) => {
      const name = String(r.label || r.match?.text || '').trim();
      const desc = String(r.description || '').trim();
      const isCinema = cinemaRe.test(desc);
      return {
        qid: String(r.id || ''),
        name,
        description: desc,
        isCinema,
        roleHint: /режисс|кинематограф|director|filmmaker/i.test(desc) ? 'director' : 'actor'
      };
    })
    .filter((r) => r.qid && r.name);

  const cinemaOnly = scored.filter((r) => r.isCinema);
  const chosen = cinemaOnly.length ? cinemaOnly : scored;
  chosen.sort((a, b) => Number(hasCyrillic(b.name)) - Number(hasCyrillic(a.name)));
  return chosen.slice(0, 6).map(({ qid, name, description, roleHint }) => ({ qid, name, description, roleHint }));
}

async function discoverByPerson({ db, posterDir, nativeImage, person, role = 'actor', fetcher, limit = 3 }) {
  const name = String(person || '').trim();
  if (!name || typeof fetcher !== 'function') return { addedCount: 0, addedTitles: [] };

  const people = await searchPeopleOnline({ query: name, fetcher }).catch(() => []);
  const match = people.find((p) => norm(p.name) === norm(name)) || people[0];
  let candidates = [];
  const currentYear = new Date().getFullYear();

  if (match?.qid) {
    const prop = role === 'director' ? 'wdt:P57' : 'wdt:P161';
    const sparql = `SELECT ?imdb (MAX(?year) AS ?y) WHERE {
      ?film ${prop} wd:${match.qid} ;
            wdt:P345 ?imdb .
      OPTIONAL { ?film wdt:P577 ?pub . BIND(YEAR(?pub) AS ?year) }
      FILTER(STRSTARTS(?imdb, "tt"))
    } GROUP BY ?imdb ORDER BY DESC(?y) LIMIT 12`;
    const sparqlUrl = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(sparql);
    const data = await fetchJsonWithUa(fetcher, sparqlUrl, { Accept: 'application/sparql-results+json' }).catch(() => null);
    const bindings = Array.isArray(data?.results?.bindings) ? data.results.bindings : [];
    const snap = db.load();
    const existingImdb = new Set((snap?.items || []).map((x) => x.imdbId).filter(Boolean));
    const newIds = [];
    for (const row of bindings) {
      const id = row?.imdb?.value;
      const y = Number(row?.y?.value) || 0;
      if (!id || existingImdb.has(id)) continue;
      if (y && y > currentYear + 1) continue;
      if (newIds.length < limit * 2) newIds.push(id);
    }
    let wdBatch = new Map();
    if (newIds.length) {
      wdBatch = await fetchWikidataBatch(newIds, fetcher, () => true).catch(() => new Map());
    }
    for (const id of newIds) {
      const wd = wdBatch.get(id) || null;
      const looked = await lookupOnline({ query: id, fetcher }).catch(() => []);
      const cand = looked[0];
      if (!cand) continue;
      if (wd) {
        if (wd.kpId && !cand.kpId) cand.kpId = wd.kpId;
        if (wd.ruLabel && hasCyrillic(wd.ruLabel)) cand.localizedTitle = wd.ruLabel;
        if (wd.actors && hasCyrillic(wd.actors)) cand.actors = wd.actors;
        if (wd.directors && hasCyrillic(wd.directors)) cand.director = wd.directors;
        if (wd.countries && !cand.country) cand.country = wd.countries;
        if (wd.genres && !cand.genre) cand.genre = wd.genres;
      }
      if (/^untitled\b/i.test(String(cand.originalTitle || cand.title || ''))) continue;
      const cy = Number(cand.year) || 0;
      if (cy > currentYear + 1) continue;
      if (cy > currentYear && !cand.imageUrl && !cand.kpId) continue;
      candidates.push(cand);
    }
  }

  if (!candidates.length) {
    const fallback = await lookupOnline({ query: name, fetcher }).catch(() => []);
    candidates = fallback
      .filter((c) => {
        if (/^untitled\b/i.test(String(c.originalTitle || c.title || ''))) return false;
        const cy = Number(c.year) || 0;
        if (cy > currentYear + 1) return false;
        if (cy > currentYear && !c.imageUrl && !c.kpId) return false;
        return true;
      })
      .slice(0, limit);
  }

  const addedTitles = [];
  for (const c of candidates) {
    if (addedTitles.length >= limit) break;
    try {
      const res = await addLookupItem({ db, posterDir, nativeImage, candidate: c, fetcher });
      if (res?.added && res?.item) {
        addedTitles.push(res.item.localizedTitle || res.item.title);
      }
    } catch {}
  }
  return { addedCount: addedTitles.length, addedTitles };
}

const personCardCache = new Map();
async function fetchPersonCard({ name, fetcher = fetch } = {}) {
  const q = String(name || '').trim();
  if (q.length < 2 || typeof fetcher !== 'function') return null;
  const key = q.toLowerCase();
  if (personCardCache.has(key)) return personCardCache.get(key);
  const fetchSum = async (titleStr) => {
    const u = 'https://ru.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(String(titleStr).replace(/ /g, '_'));
    try {
      const r = await fetcher(u, { headers: { 'User-Agent': 'BAH-STREAM/2.0', Accept: 'application/json' }, signal: AbortSignal.timeout(5000) });
      if (!r?.ok) return null;
      return await r.json().catch(() => null);
    } catch {
      return null;
    }
  };
  let sum = await fetchSum(q);
  const goodSum = (s) => s && s.type !== 'disambiguation' && s.type !== 'no-extract' && !/страница значений/i.test(String(s.description || ''));
  if (!goodSum(sum) || !(sum?.thumbnail?.source || sum?.originalimage?.source)) {
    try {
      const su =
        'https://ru.wikipedia.org/w/api.php?action=query&list=search&srlimit=4&format=json&srsearch=' +
        encodeURIComponent(`${q} актёр OR актриса OR режиссёр`);
      const sr = await fetcher(su, { headers: { 'User-Agent': 'BAH-STREAM/2.0', Accept: 'application/json' }, signal: AbortSignal.timeout(5000) }).catch(() => null);
      if (sr?.ok) {
        const sj = await sr.json().catch(() => null);
        const hits = Array.isArray(sj?.query?.search) ? sj.query.search : [];
        const surname = q.split(/\s+/).slice(-1)[0].toLowerCase();
        for (const h of hits) {
          const ht = String(h?.title || '');
          const snip = String(h?.snippet || '');
          if (!ht.toLowerCase().includes(surname)) continue;
          if (!/акт[её]р|актрис|режисс[её]р|кино|фильм|сценарист|продюсер/i.test(snip + ' ' + ht)) continue;
          const cand = await fetchSum(ht);
          if (goodSum(cand)) {
            sum = cand;
            if (cand?.thumbnail?.source) break;
          }
        }
      }
    } catch {}
  }
  const result = goodSum(sum)
    ? {
        name: q,
        photoUrl: sum.thumbnail?.source || sum.originalimage?.source || null,
        description: String(sum.description || '').slice(0, 120),
        wikiUrl: sum.content_urls?.desktop?.page || null
      }
    : { name: q, photoUrl: null, description: '', wikiUrl: null };
  personCardCache.set(key, result);
  return result;
}

module.exports = {
  savePoster,
  savePosterFrom,
  extractKpIdFromSource,
  parseKpRatingXml,
  enrichOpenRussian,
  lookupOnline,
  addLookupItem,
  searchPeopleOnline,
  discoverByPerson,
  localizePeopleNames,
  fetchPersonCard
};
