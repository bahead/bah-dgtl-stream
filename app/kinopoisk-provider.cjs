'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { imdbId } = require('./metadata.cjs');
const { dimensions } = require('./poster-cache.cjs');
const { evaluate } = require('./taste.js');

const PROVIDERS = {
  unofficial: {
    id: 'unofficial',
    label: 'Kinopoisk API Unofficial (500/день бесплатно)',
    baseUrl: 'https://kinopoiskapiunofficial.tech',
    testPath: '/api/v2.2/films/301',
    signupUrl: 'https://kinopoiskapiunofficial.tech/'
  },
  poiskkino: {
    id: 'poiskkino',
    label: 'PoiskKino / KinopoiskDev EU (200/день через бота)',
    baseUrl: 'https://eu-api.poiskkino.dev',
    testPath: '/v1.4/movie/301',
    signupUrl: 'https://t.me/poiskkinodev_bot'
  }
};

const TTL = 24 * 3600000;
const RETRY = 30 * 60000;
const MAX_JSON = 2 * 1024 * 1024;
const MAX_IMAGE = 8 * 1024 * 1024;

const norm = (s) =>
  String(s ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const text = (s, n = 400) => (typeof s === 'string' ? s.trim().slice(0, n) : '');
const vacant = (v) => v === undefined || v === null || v === '';
const validRating = (v) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 10 ? Math.round(v * 10) / 10 : null;
const validYear = (v) => {
  const n = Number(v);
  return Number.isSafeInteger(n) && n >= 1888 && n <= 2100 ? n : null;
};

function readJsonSafe(file, maxBytes = 1024 * 1024) {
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

function configPath(profile) {
  return path.join(profile, 'provider-config.json');
}

function cachePath(profile) {
  return path.join(profile, 'kp-cache.json');
}

function resolveCreds(profile) {
  const cfg = profile ? readJsonSafe(configPath(profile)) : {};
  const savedProvider = PROVIDERS[cfg.provider] ? cfg.provider : 'unofficial';
  const savedKey = text(cfg.apiKey, 256);
  if (savedKey) {
    return { provider: savedProvider, apiKey: savedKey, source: 'profile' };
  }
  const envUnofficial = text(process.env.KINOPOISK_API_KEY || process.env.KP_API_KEY, 256);
  if (envUnofficial) {
    return { provider: savedProvider === 'poiskkino' ? 'poiskkino' : 'unofficial', apiKey: envUnofficial, source: 'env' };
  }
  const envPoisk = text(process.env.POISKKINO_API_KEY, 256);
  if (envPoisk) {
    return { provider: 'poiskkino', apiKey: envPoisk, source: 'env' };
  }
  return { provider: savedProvider, apiKey: '', source: 'none' };
}

function maskKey(k) {
  if (!k) return '';
  if (k.length <= 8) return '***' + k.slice(-2);
  return k.slice(0, 4) + '…' + k.slice(-4);
}

function hasKey(profile) {
  return Boolean(resolveCreds(profile).apiKey);
}

function status(profile) {
  const creds = resolveCreds(profile);
  const cache = profile ? readJsonSafe(cachePath(profile)) : {};
  return {
    configured: Boolean(creds.apiKey),
    provider: creds.provider,
    providerLabel: PROVIDERS[creds.provider].label,
    source: creds.source,
    keyPreview: maskKey(creds.apiKey),
    lastTestedAt: cache.lastTestedAt || null,
    lastStatus: cache.lastStatus || null,
    lastError: cache.lastError || null,
    providers: Object.values(PROVIDERS).map(({ id, label, signupUrl }) => ({ id, label, signupUrl }))
  };
}

function saveConfig(profile, payload = {}) {
  if (!profile) throw Error('Profile required');
  const current = readJsonSafe(configPath(profile));
  const provider = PROVIDERS[payload.provider] ? payload.provider : PROVIDERS[current.provider] ? current.provider : 'unofficial';
  if (payload.clear) {
    saveJsonAtomic(configPath(profile), { provider, apiKey: '', updatedAt: new Date().toISOString() });
    return status(profile);
  }
  const incomingKey = typeof payload.apiKey === 'string' ? payload.apiKey.trim() : '';
  if (incomingKey && (incomingKey.length < 8 || incomingKey.length > 256 || /\s/.test(incomingKey))) {
    throw Error('Некорректный формат API-ключа Кинопоиска');
  }
  const nextKey = incomingKey || text(current.apiKey, 256);
  saveJsonAtomic(configPath(profile), {
    provider,
    apiKey: nextKey,
    updatedAt: new Date().toISOString()
  });
  return status(profile);
}

async function fetchJson(url, fetcher, apiKey, counters, signal) {
  counters.requests++;
  const res = await fetcher(url, {
    headers: {
      Accept: 'application/json',
      'X-API-KEY': apiKey
    },
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)])
  });
  if (res.status === 429) {
    const err = Error('HTTP 429');
    err.httpStatus = 429;
    err.retryAfter = res.headers?.get?.('retry-after') || '';
    throw err;
  }
  if (!res.ok) {
    const err = Error('HTTP ' + res.status);
    err.httpStatus = res.status;
    throw err;
  }
  const ct = res.headers?.get?.('content-type') || '';
  if (ct && !/json/i.test(ct)) throw Error('Некорректный тип ответа');
  const len = Number(res.headers?.get?.('content-length') || 0);
  if (len > MAX_JSON) throw Error('Ответ превышает лимит');
  return res.json();
}

async function fetchPosterBuffer(url, fetcher, counters, signal) {
  if (typeof url !== 'string' || !/^https:\/\//i.test(url)) return null;
  counters.requests++;
  const res = await fetcher(url, {
    headers: { Accept: 'image/jpeg,image/png,image/webp,image/*' },
    redirect: 'follow',
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)])
  });
  if (!res.ok) return null;
  const ct = res.headers?.get?.('content-type') || '';
  if (ct && !/^image\/(jpeg|jpg|png|webp)\b/i.test(ct)) return null;
  const len = Number(res.headers?.get?.('content-length') || 0);
  if (len > MAX_IMAGE) return null;
  const ab = await res.arrayBuffer();
  if (ab.byteLength > MAX_IMAGE || ab.byteLength < 512) return null;
  return Buffer.from(ab);
}

function normalizeUnofficialFilm(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const kpId = Number(raw.kinopoiskId || raw.filmId);
  if (!Number.isSafeInteger(kpId) || kpId <= 0) return null;
  const typeRaw = String(raw.type || '').toUpperCase();
  const kind = /SERIES|SHOW|MINI_SERIES/.test(typeRaw) || raw.serial === true ? 'Сериал' : 'Фильм';
  const y = validYear(raw.year);
  const localizedTitle = text(raw.nameRu, 300);
  const originalTitle = text(raw.nameOriginal || raw.nameEn, 300);
  const title = localizedTitle || originalTitle;
  if (!title) return null;
  const posterUrl = text(raw.posterUrl || raw.posterUrlPreview, 600);
  const countries = Array.isArray(raw.countries) ? raw.countries.map((c) => text(c.country || c.name, 80)).filter(Boolean) : [];
  const genres = Array.isArray(raw.genres) ? raw.genres.map((g) => text(g.genre || g.name, 80)).filter(Boolean) : [];
  return {
    kinopoiskId: kpId,
    imdbId: imdbId(raw.imdbId),
    title,
    localizedTitle: localizedTitle || null,
    originalTitle: originalTitle || null,
    year: y,
    kind,
    kp: validRating(raw.ratingKinopoisk ?? (typeof raw.rating === 'string' ? Number(raw.rating) : null)),
    imdb: validRating(raw.ratingImdb),
    posterUrl: /^https:\/\//i.test(posterUrl) ? posterUrl : null,
    synopsis: text(raw.description || raw.shortDescription, 2000) || null,
    country: countries.join(', ') || null,
    genre: genres.join(', ') || null,
    durationMinutes:
      Number.isSafeInteger(raw.filmLength) && raw.filmLength > 0 && raw.filmLength <= 1000 ? raw.filmLength : null,
    sourceUrl: 'https://www.kinopoisk.ru/' + (kind === 'Сериал' ? 'series' : 'film') + '/' + kpId + '/'
  };
}

function normalizePoiskkinoFilm(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const kpId = Number(raw.id);
  if (!Number.isSafeInteger(kpId) || kpId <= 0) return null;
  const typeRaw = String(raw.type || '').toLowerCase();
  const kind = raw.isSeries === true || /series|tv-series|mini-series|anime|animated-series/.test(typeRaw) ? 'Сериал' : 'Фильм';
  const y = validYear(raw.year);
  const localizedTitle = text(raw.name, 300);
  const originalTitle = text(raw.alternativeName || raw.enName, 300);
  const title = localizedTitle || originalTitle;
  if (!title) return null;
  const posterUrl = text(raw.poster?.url || raw.poster?.previewUrl, 600);
  const countries = Array.isArray(raw.countries) ? raw.countries.map((c) => text(c.name, 80)).filter(Boolean) : [];
  const genres = Array.isArray(raw.genres) ? raw.genres.map((g) => text(g.name, 80)).filter(Boolean) : [];
  const persons = Array.isArray(raw.persons) ? raw.persons : [];
  const director = persons
    .filter((p) => p.enProfession === 'director' || p.profession === 'режиссеры')
    .slice(0, 4)
    .map((p) => text(p.name || p.enName, 100))
    .filter(Boolean)
    .join(', ');
  const actors = persons
    .filter((p) => p.enProfession === 'actor' || p.profession === 'актеры')
    .slice(0, 6)
    .map((p) => text(p.name || p.enName, 100))
    .filter(Boolean)
    .join(', ');
  return {
    kinopoiskId: kpId,
    imdbId: imdbId(raw.externalId?.imdb),
    title,
    localizedTitle: localizedTitle || null,
    originalTitle: originalTitle || null,
    year: y,
    kind,
    kp: validRating(raw.rating?.kp),
    imdb: validRating(raw.rating?.imdb),
    posterUrl: /^https:\/\//i.test(posterUrl) ? posterUrl : null,
    synopsis: text(raw.description || raw.shortDescription, 2000) || null,
    country: countries.join(', ') || null,
    genre: genres.join(', ') || null,
    director: director || null,
    actors: actors || null,
    durationMinutes:
      Number.isSafeInteger(raw.movieLength) && raw.movieLength > 0 && raw.movieLength <= 1000 ? raw.movieLength : null,
    sourceUrl: 'https://www.kinopoisk.ru/' + (kind === 'Сериал' ? 'series' : 'film') + '/' + kpId + '/'
  };
}

function matchesItemStrict(item, cand) {
  if (!cand || cand.kind !== item.kind) return false;
  if (item.kinopoiskId && cand.kinopoiskId && Number(item.kinopoiskId) === Number(cand.kinopoiskId)) return true;
  if (item.imdbId && cand.imdbId && item.imdbId === cand.imdbId) return true;
  const itemNames = [item.localizedTitle, item.title, item.originalTitle].map(norm).filter(Boolean);
  const candNames = [cand.localizedTitle, cand.title, cand.originalTitle].map(norm).filter(Boolean);
  const nameHit = itemNames.some((a) => candNames.includes(a));
  if (!nameHit) return false;
  if (item.year && cand.year) {
    return Math.abs(Number(item.year) - Number(cand.year)) <= 1;
  }
  return true;
}

async function lookupFilm({ provider, apiKey, item, fetcher, counters, signal }) {
  const base = PROVIDERS[provider].baseUrl;
  const imdb = imdbId(item.imdbId);
  if (provider === 'poiskkino') {
    if (item.kinopoiskId) {
      const raw = await fetchJson(`${base}/v1.4/movie/${item.kinopoiskId}`, fetcher, apiKey, counters, signal);
      return normalizePoiskkinoFilm(raw);
    }
    if (imdb) {
      const data = await fetchJson(
        `${base}/v1.4/movie?externalId.imdb=${encodeURIComponent(imdb)}&limit=3`,
        fetcher,
        apiKey,
        counters,
        signal
      );
      const docs = Array.isArray(data?.docs) ? data.docs : [];
      const hit = docs.map(normalizePoiskkinoFilm).find((c) => matchesItemStrict(item, c));
      if (hit) return hit;
    }
    const q = item.localizedTitle || item.title || item.originalTitle;
    if (!q) return null;
    const data = await fetchJson(
      `${base}/v1.4/movie/search?page=1&limit=5&query=${encodeURIComponent(q)}`,
      fetcher,
      apiKey,
      counters,
      signal
    );
    const docs = Array.isArray(data?.docs) ? data.docs : [];
    const hit = docs.map(normalizePoiskkinoFilm).find((c) => matchesItemStrict(item, c));
    if (!hit) return null;
    if (!hit.director && !hit.actors) {
      try {
        const detail = await fetchJson(`${base}/v1.4/movie/${hit.kinopoiskId}`, fetcher, apiKey, counters, signal);
        return normalizePoiskkinoFilm(detail) || hit;
      } catch {
        return hit;
      }
    }
    return hit;
  }

  // Unofficial Kinopoisk API
  if (item.kinopoiskId) {
    const raw = await fetchJson(`${base}/api/v2.2/films/${item.kinopoiskId}`, fetcher, apiKey, counters, signal);
    return normalizeUnofficialFilm(raw);
  }
  if (imdb) {
    const data = await fetchJson(
      `${base}/api/v2.2/films?imdbId=${encodeURIComponent(imdb)}`,
      fetcher,
      apiKey,
      counters,
      signal
    );
    const rows = Array.isArray(data?.items) ? data.items : [];
    const hit = rows.map(normalizeUnofficialFilm).find((c) => matchesItemStrict(item, c));
    if (hit) return hit;
  }
  const q = item.localizedTitle || item.title || item.originalTitle;
  if (!q) return null;
  const kw = await fetchJson(
    `${base}/api/v2.1/films/search-by-keyword?keyword=${encodeURIComponent(q)}&page=1`,
    fetcher,
    apiKey,
    counters,
    signal
  );
  const films = Array.isArray(kw?.films) ? kw.films : [];
  const prelim = films.map(normalizeUnofficialFilm).find((c) => matchesItemStrict(item, c));
  if (!prelim) return null;
  try {
    const full = await fetchJson(`${base}/api/v2.2/films/${prelim.kinopoiskId}`, fetcher, apiKey, counters, signal);
    return normalizeUnofficialFilm(full) || prelim;
  } catch {
    return prelim;
  }
}

async function decodeAndResizePoster(buf, nativeImage) {
  if (!buf || !nativeImage) return null;
  const im = nativeImage.createFromBuffer(buf);
  if (!im || im.isEmpty()) return null;
  const { width, height } = im.getSize();
  if (!width || !height || width < 150 || height < 200 || width / height > 0.92 || width * height > 16e6) {
    return null;
  }
  const scale = Math.min(1, 480 / width, 720 / height);
  const jpeg = im
    .resize({
      width: Math.max(1, Math.round(width * scale)),
      height: Math.max(1, Math.round(height * scale))
    })
    .toJPEG(84);
  if (!dimensions(jpeg) || jpeg.length > 500000) return null;
  return jpeg;
}

async function testConnection({ profile, fetcher = fetch }) {
  const creds = resolveCreds(profile);
  if (!creds.apiKey) throw Error('Сначала сохрани API-ключ Кинопоиска');
  const p = PROVIDERS[creds.provider];
  const counters = { requests: 0 };
  const signal = AbortSignal.timeout(10000);
  const cache = readJsonSafe(cachePath(profile));
  try {
    const raw = await fetchJson(p.baseUrl + p.testPath, fetcher, creds.apiKey, counters, signal);
    const sample = creds.provider === 'poiskkino' ? normalizePoiskkinoFilm(raw) : normalizeUnofficialFilm(raw);
    if (!sample) throw Error('Неожиданный ответ API Кинопоиска');
    saveJsonAtomic(cachePath(profile), {
      ...cache,
      lastTestedAt: new Date().toISOString(),
      lastStatus: 'ok',
      lastError: null
    });
    return {
      ok: true,
      provider: creds.provider,
      sampleTitle: sample.localizedTitle || sample.title,
      kp: sample.kp,
      requests: counters.requests
    };
  } catch (err) {
    saveJsonAtomic(cachePath(profile), {
      ...cache,
      lastTestedAt: new Date().toISOString(),
      lastStatus: 'error',
      lastError: String(err.message || err)
    });
    throw err;
  }
}

async function enrichCatalog({
  db,
  profile,
  posterDir,
  nativeImage,
  fetcher = fetch,
  now = new Date(),
  alive = () => true,
  limit = 24,
  force = false
}) {
  const creds = resolveCreds(profile);
  if (!creds.apiKey) {
    return { status: 'no-key', changed: false, updated: 0, posters: 0, ratings: 0, requests: 0 };
  }
  const snap = db.load();
  if (!snap || !alive()) {
    return { status: 'not-ready', changed: false, updated: 0, posters: 0, ratings: 0, requests: 0 };
  }

  const cache = readJsonSafe(cachePath(profile));
  const ms = now.getTime();
  if (Number.isFinite(Date.parse(cache.retryAfter)) && ms < Date.parse(cache.retryAfter)) {
    return { status: 'kp-retry-later', changed: false, updated: 0, posters: 0, ratings: 0, requests: 0 };
  }

  const currentYear = now.getUTCFullYear();
  const effLimit = force ? Math.max(limit, 36) : limit;
  const isFreshItem = (x) =>
    x.source === 'Новинки TMDB' || x.source === 'Новинки Кинопоиска' || Number(x.year) >= currentYear - 1;
  const perItem = cache.items && typeof cache.items === 'object' ? { ...cache.items } : {};
  const candidates = snap.items
    .filter((x) => {
      const needPoster = !x.poster && !x.posterDismissed;
      const needKp = x.kp === null || x.kp === undefined;
      const needImdb = x.imdb === null || x.imdb === undefined;
      if (!needPoster && !needKp && !(isFreshItem(x) && needImdb)) return false;
      const prev = perItem[x.id];
      if (!prev) return true;
      const elapsed = ms - Date.parse(prev.at || '');
      if (force && isFreshItem(x) && (needKp || needImdb) && elapsed >= 3600000) return true;
      if (elapsed >= 0 && elapsed < TTL) return false;
      return true;
    })
    .sort((a, b) => {
      const af = isFreshItem(a) && (a.kp == null || a.imdb == null) ? 0 : a.imdbId ? 1 : 2;
      const bf = isFreshItem(b) && (b.kp == null || b.imdb == null) ? 0 : b.imdbId ? 1 : 2;
      return af - bf || (Number(b.year) || 0) - (Number(a.year) || 0);
    })
    .slice(0, effLimit);

  if (!candidates.length) {
    return { status: 'kp-cached', changed: false, updated: 0, posters: 0, ratings: 0, requests: 0 };
  }

  const counters = { requests: 0 };
  const signal = AbortSignal.timeout(45000);
  const staged = [];
  let rateLimited = false;
  let retryAfterIso = null;

  for (const item of candidates) {
    if (!alive()) break;
    try {
      const match = await lookupFilm({
        provider: creds.provider,
        apiKey: creds.apiKey,
        item,
        fetcher,
        counters,
        signal
      });
      if (!match) {
        perItem[item.id] = { at: now.toISOString(), status: 'not-found' };
        continue;
      }
      let jpeg = null;
      if (!item.poster && !item.posterDismissed && match.posterUrl && alive()) {
        try {
          const buf = await fetchPosterBuffer(match.posterUrl, fetcher, counters, signal);
          jpeg = await decodeAndResizePoster(buf, nativeImage);
        } catch {
          jpeg = null;
        }
      }
      perItem[item.id] = { at: now.toISOString(), status: 'matched', kpId: match.kinopoiskId };
      staged.push({ itemId: item.id, match, jpeg });
    } catch (err) {
      if (err.httpStatus === 429) {
        rateLimited = true;
        const raw = err.retryAfter || '';
        const nextMs = /^\d+$/.test(raw) ? ms + Number(raw) * 1000 : ms + RETRY;
        retryAfterIso = new Date(Math.max(ms + RETRY, nextMs)).toISOString();
        break;
      }
      perItem[item.id] = { at: now.toISOString(), status: 'error' };
    }
  }

  let updated = 0;
  let posters = 0;
  let ratingsCount = 0;
  const createdFiles = [];

  if (staged.length && alive()) {
    const fresh = db.load();
    try {
      for (const { itemId, match, jpeg } of staged) {
        const x = fresh.items.find((i) => i.id === itemId);
        if (!x) continue;
        const before = JSON.stringify(x);
        const prov = { provider: 'Кинопоиск', url: match.sourceUrl, checkedAt: now.toISOString() };
        for (const field of [
          'kinopoiskId',
          'imdbId',
          'localizedTitle',
          'originalTitle',
          'director',
          'actors',
          'genre',
          'country',
          'synopsis',
          'durationMinutes'
        ]) {
          if (vacant(x[field]) && !vacant(match[field])) {
            x[field] = match[field];
            if (field === 'synopsis') x.synopsisProvenance = prov;
            else x.factsProvenance = { ...x.factsProvenance, [field]: prov };
          }
        }
        if (vacant(x.kp) && match.kp !== null) {
          x.kp = match.kp;
          x.kpRatingProvenance = prov;
          ratingsCount++;
        }
        if (vacant(x.imdb) && match.imdb !== null) {
          x.imdb = match.imdb;
          x.imdbRatingProvenance = prov;
          ratingsCount++;
        }
        if (jpeg && !x.poster && !x.posterDismissed) {
          const posterId = randomUUID();
          const out = path.join(posterDir, posterId + '.jpg');
          fs.writeFileSync(out, jpeg, { flag: 'wx' });
          createdFiles.push(out);
          x.poster = {
            id: posterId,
            source: 'Кинопоиск',
            sourcePage: match.sourceUrl,
            imageUrl: match.posterUrl,
            importedAt: now.toISOString(),
            personalOnly: true
          };
          posters++;
        }
        if (JSON.stringify(x) !== before) updated++;
      }
      if (updated || posters || ratingsCount) {
        db.save(fresh, fresh.revision);
      }
    } catch (err) {
      for (const f of createdFiles) {
        try {
          fs.unlinkSync(f);
        } catch {}
      }
      throw err;
    }
  }

  saveJsonAtomic(cachePath(profile), {
    ...cache,
    lastEnrichAt: now.toISOString(),
    lastStatus: rateLimited ? 'kp-rate-limited' : updated || posters ? 'kp-updated' : 'kp-checked',
    retryAfter: retryAfterIso || undefined,
    items: perItem
  });

  return {
    status: rateLimited ? 'kp-rate-limited' : updated || posters ? 'kp-updated' : 'kp-cached',
    changed: updated > 0 || posters > 0 || ratingsCount > 0,
    updated,
    posters,
    ratings: ratingsCount,
    requests: counters.requests
  };
}

async function discoverNew({
  db,
  profile,
  posterDir,
  nativeImage,
  fetcher = fetch,
  now = new Date(),
  alive = () => true,
  limit = 16,
  force = false
}) {
  const creds = resolveCreds(profile);
  if (!creds.apiKey) {
    return { status: 'no-key', changed: false, added: 0, posters: 0, requests: 0 };
  }
  const snap = db.load();
  if (!snap || !alive()) {
    return { status: 'not-ready', changed: false, added: 0, posters: 0, requests: 0 };
  }

  const cache = readJsonSafe(cachePath(profile));
  const ms = now.getTime();
  if (!force && cache.lastDiscoverAt && ms - Date.parse(cache.lastDiscoverAt) >= 0 && ms - Date.parse(cache.lastDiscoverAt) < 6 * 3600000) {
    return { status: 'kp-discover-cached', changed: false, added: 0, posters: 0, requests: 0 };
  }

  const base = PROVIDERS[creds.provider].baseUrl;
  const counters = { requests: 0 };
  const signal = AbortSignal.timeout(45000);
  const yearNow = now.getUTCFullYear();
  let rawList = [];

  try {
    if (creds.provider === 'poiskkino') {
      const url =
        `${base}/v1.4/movie?page=1&limit=25&sortField=votes.kp&sortType=-1` +
        `&year=${yearNow - 1}-${yearNow}&rating.kp=${Number(snap.threshold || 5.5)}-10`;
      const data = await fetchJson(url, fetcher, creds.apiKey, counters, signal);
      rawList = (Array.isArray(data?.docs) ? data.docs : []).map(normalizePoiskkinoFilm).filter(Boolean);
    } else {
      const types = ['POPULAR_SERIES', 'TOP_POPULAR_MOVIES', 'TOP_POPULAR_ALL'];
      const settled = await Promise.allSettled(
        types.map((t) => fetchJson(`${base}/api/v2.2/films/collections?type=${t}&page=1`, fetcher, creds.apiKey, counters, signal))
      );
      const seenKp = new Set();
      for (const s of settled) {
        if (s.status !== 'fulfilled') continue;
        for (const row of (Array.isArray(s.value?.items) ? s.value.items : [])) {
          const n = normalizeUnofficialFilm(row);
          if (!n || seenKp.has(n.kinopoiskId)) continue;
          seenKp.add(n.kinopoiskId);
          rawList.push(n);
        }
      }
      if (!rawList.length) throw Error('KP collections empty');
    }
  } catch (err) {
    return {
      status: err.httpStatus === 429 ? 'kp-rate-limited' : 'kp-discover-unavailable',
      changed: false,
      added: 0,
      posters: 0,
      requests: counters.requests
    };
  }

  const existingRemoved = new Set(
    (snap.history || []).filter((h) => h.action === 'removed').map((h) => norm(h.title))
  );
  const staged = [];

  for (let cand of rawList) {
    if (staged.length >= limit || !alive()) break;
    if (!cand.year || cand.year < yearNow - 1) continue;
    if (/россия|индия|ссср/i.test(cand.country || '')) continue;
    if (/мультфильм|аниме/i.test(cand.genre || '') && /япония/i.test(cand.country || '')) continue;
    if (existingRemoved.has(norm(cand.title)) || existingRemoved.has(norm(cand.originalTitle))) continue;
    if (snap.items.some((x) => matchesItemStrict(x, cand))) continue;

    // Догружаем полные детали для новинки (описание, imdbId, рейтинги КП/IMDb)
    if (creds.provider === 'unofficial' && (cand.kp === null || !cand.synopsis || !cand.imdbId)) {
      try {
        const detail = await fetchJson(`${base}/api/v2.2/films/${cand.kinopoiskId}`, fetcher, creds.apiKey, counters, signal);
        const full = normalizeUnofficialFilm(detail);
        if (full) cand = { ...cand, ...full, posterUrl: full.posterUrl || cand.posterUrl };
      } catch {}
    }
    if (cand.kp === null || cand.imdb === null) {
      try {
        const xr = await fetcher(`https://rating.kinopoisk.ru/${cand.kinopoiskId}.xml`, {
          headers: { 'User-Agent': 'Mozilla/5.0', Accept: 'text/xml,application/xml,*/*' },
          signal: AbortSignal.any([signal, AbortSignal.timeout(5000)])
        });
        if (xr?.ok) {
          const parsed = require('./kp-open-enrichment.cjs').parseKpRatingXml(await xr.text());
          if (cand.kp === null && parsed.kp?.rating) cand.kp = parsed.kp.rating;
          if (cand.imdb === null && parsed.imdb?.rating) cand.imdb = parsed.imdb.rating;
        }
      } catch {}
    }

    const preview = { ...cand };
    const tasteEval = evaluate(preview, snap.tasteProfile, {
      filmMinimum: snap.threshold,
      seriesMinimum: snap.seriesMin
    });
    if (tasteEval.lane === 'reject') continue;

    let jpeg = null;
    if (cand.posterUrl && alive()) {
      try {
        const buf = await fetchPosterBuffer(cand.posterUrl, fetcher, counters, signal);
        jpeg = await decodeAndResizePoster(buf, nativeImage);
      } catch {
        jpeg = null;
      }
    }
    staged.push({ cand, jpeg });
  }

  let added = 0;
  let posters = 0;
  const createdFiles = [];
  const addedTitles = [];

  if (staged.length && alive()) {
    const fresh = db.load();
    try {
      for (const { cand, jpeg } of staged) {
        if (fresh.items.some((x) => matchesItemStrict(x, cand))) continue;
        if (fresh.items.length >= 10000) break;
        const prov = { provider: 'Кинопоиск', url: cand.sourceUrl, checkedAt: now.toISOString() };
        const entry = {
          id: randomUUID(),
          kinopoiskId: cand.kinopoiskId,
          kpId: String(cand.kinopoiskId),
          imdbId: cand.imdbId || undefined,
          title: cand.title,
          localizedTitle: cand.localizedTitle || undefined,
          originalTitle: cand.originalTitle || undefined,
          year: cand.year,
          kind: cand.kind,
          imdb: cand.imdb,
          kp: cand.kp,
          country: cand.country || undefined,
          genre: cand.genre || undefined,
          director: cand.director || undefined,
          actors: cand.actors || undefined,
          synopsis: cand.synopsis || undefined,
          durationMinutes: cand.durationMinutes || undefined,
          source: 'Новинки Кинопоиска',
          newReleaseAt: now.toISOString(),
          kpRatingProvenance: cand.kp !== null ? prov : undefined,
          imdbRatingProvenance: cand.imdb !== null ? prov : undefined,
          synopsisProvenance: cand.synopsis ? prov : undefined
        };
        if (jpeg) {
          const posterId = randomUUID();
          const out = path.join(posterDir, posterId + '.jpg');
          fs.writeFileSync(out, jpeg, { flag: 'wx' });
          createdFiles.push(out);
          entry.poster = {
            id: posterId,
            source: 'Кинопоиск',
            sourcePage: cand.sourceUrl,
            imageUrl: cand.posterUrl,
            importedAt: now.toISOString(),
            personalOnly: true
          };
          posters++;
        }
        fresh.items.unshift(entry);
        added++;
        if (addedTitles.length < 5) addedTitles.push(entry.localizedTitle || entry.title);
      }
      if (added) db.save(fresh, fresh.revision);
    } catch (err) {
      for (const f of createdFiles) {
        try {
          fs.unlinkSync(f);
        } catch {}
      }
      throw err;
    }
  }

  saveJsonAtomic(cachePath(profile), {
    ...readJsonSafe(cachePath(profile)),
    lastDiscoverAt: now.toISOString(),
    lastDiscoverStatus: added ? 'kp-discovered' : 'kp-discover-empty'
  });

  return {
    status: added ? 'kp-discovered' : 'kp-discover-cached',
    changed: added > 0,
    added,
    posters,
    addedTitles,
    requests: counters.requests
  };
}

module.exports = {
  PROVIDERS,
  resolveCreds,
  status,
  saveConfig,
  hasKey,
  testConnection,
  enrichCatalog,
  discoverNew,
  normalizeUnofficialFilm,
  normalizePoiskkinoFilm
};
