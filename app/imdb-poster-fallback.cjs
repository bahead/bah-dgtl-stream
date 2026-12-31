'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { imdbId } = require('./metadata.cjs');
const { dimensions } = require('./poster-cache.cjs');

const TTL = 24 * 3600000;
const MAX_JSON = 2 * 1024 * 1024;
const MAX_IMAGE = 4 * 1024 * 1024;

const SERIES_QIDS = new Set(['tvSeries', 'tvMiniSeries']);
const FILM_QIDS = new Set(['movie', 'tvMovie']);

const norm = (s) =>
  String(s ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const hasCyrillic = (s) => /[а-яё]/i.test(String(s || ''));
const isLatinOnly = (s) => /[a-z]/i.test(String(s || '')) && !hasCyrillic(s);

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

function buildSuggestUrl(query) {
  const q = String(query || '').trim().slice(0, 60);
  if (!q) return null;
  if (/^tt\d{6,10}$/.test(q)) {
    return `https://v3.sg.media-imdb.com/suggestion/${q[0]}/${q}.json`;
  }
  const first = q[0].toLowerCase();
  const bucket = /^[a-z0-9]$/.test(first) ? first : 'x';
  return `https://v3.sg.media-imdb.com/suggestion/${bucket}/${encodeURIComponent(q)}.json`;
}

function normalizeImageUrl(raw) {
  if (typeof raw !== 'string') return null;
  let u;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' || u.hostname !== 'm.media-amazon.com' || !u.pathname.startsWith('/images/')) {
    return null;
  }
  if (/\.?_V1_\.jpg$/i.test(u.pathname)) {
    u.pathname = u.pathname.replace(/\.?_V1_\.jpg$/i, '._V1_UX480_.jpg');
  }
  return u.href;
}

function isKindAllowed(itemKind, qid) {
  if (!qid) return true;
  if (itemKind === 'Сериал') return SERIES_QIDS.has(qid);
  return FILM_QIDS.has(qid);
}

function pickMatch(item, entries, queryUsed, matchedById) {
  if (!Array.isArray(entries) || !entries.length) return null;
  const targetId = imdbId(item?.imdbId);
  const itemYear = Number(item?.year);
  const hasItemYear = Number.isSafeInteger(itemYear) && itemYear >= 1888 && itemYear <= 2100;

  if (matchedById && targetId) {
    for (const d of entries) {
      if (d?.id !== targetId) continue;
      if (!isKindAllowed(item.kind, d.qid)) continue;
      if (hasItemYear && Number.isSafeInteger(Number(d.y)) && Math.abs(itemYear - Number(d.y)) > 1) continue;
      if (d.i?.width && d.i?.height && d.i.width / d.i.height > 0.9) continue;
      const imageUrl = normalizeImageUrl(d.i?.imageUrl);
      if (imageUrl) return { entry: d, imageUrl };
    }
    return null;
  }

  const q = String(queryUsed || '').trim();
  const qNorm = norm(q);
  const cyrQuery = hasCyrillic(q);

  for (const d of entries) {
    if (!d || typeof d.id !== 'string' || !/^tt\d{6,10}$/.test(d.id)) continue;
    if (!isKindAllowed(item.kind, d.qid)) continue;
    const dy = Number(d.y);
    const hasDy = Number.isSafeInteger(dy) && dy >= 1888 && dy <= 2100;
    if (hasItemYear && hasDy && Math.abs(itemYear - dy) > 1) continue;

    if (cyrQuery && isLatinOnly(d.l)) {
      if (!hasItemYear || !hasDy || !d.qid) continue;
      if (Math.abs(itemYear - dy) > 1) continue;
    } else {
      const lNorm = norm(d.l);
      if (!qNorm || lNorm !== qNorm) continue;
    }

    if (d.i?.width && d.i?.height && d.i.width / d.i.height > 0.9) continue;
    const imageUrl = normalizeImageUrl(d.i?.imageUrl);
    if (imageUrl) return { entry: d, imageUrl };
  }
  return null;
}

async function readUrl(url, fetcher, headers, maxBytes, expectedKind, timeoutMs, alive) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    if (alive && !alive()) throw Error('Aborted');
    const r = await fetcher(url, {
      headers,
      redirect: 'error',
      signal: controller.signal
    });
    if (!r.ok) {
      const err = Error('HTTP ' + r.status);
      err.httpStatus = r.status;
      throw err;
    }
    const ct = r.headers?.get?.('content-type') || '';
    if (expectedKind === 'json' && !/json|javascript/i.test(ct)) {
      throw Error('Invalid content-type');
    }
    if (expectedKind === 'image' && !/^image\//i.test(ct)) {
      throw Error('Invalid image content-type');
    }
    const cl = Number(r.headers?.get?.('content-length') || 0);
    if (cl > maxBytes) throw Error('Response limit');
    const buf = r.body && typeof r.body.getReader === 'function'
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
    return buf;
  } finally {
    clearTimeout(timer);
  }
}

async function enrichMissingPosters({
  db,
  profile,
  posterDir,
  nativeImage,
  fetcher = fetch,
  now = new Date(),
  alive = () => true,
  limit = 100
}) {
  const snap = db.load();
  if (!snap || !Array.isArray(snap.items) || !alive()) {
    return { status: 'imdb-posters-skipped', changed: false, updated: 0, posters: 0, requests: 0 };
  }

  const cacheFile = path.join(profile, 'auto-refresh.json');
  const cache = readJsonSafe(cacheFile);
  const attempts = { ...(cache.imdbPosterAttempts && typeof cache.imdbPosterAttempts === 'object' ? cache.imdbPosterAttempts : {}) };
  const stamp = now.toISOString();
  const ms = now.getTime();

  const candidates = snap.items
    .filter((x) => {
      if (!x || x.poster?.id || x.posterDismissed) return false;
      const last = attempts[x.id];
      if (last && ms - Date.parse(last) >= 0 && ms - Date.parse(last) < TTL) return false;
      return Boolean(imdbId(x.imdbId) || x.originalTitle || x.title || x.localizedTitle);
    })
    .sort((a, b) => {
      const score = (x) =>
        (imdbId(x.imdbId) ? 100 : 0) +
        (typeof x.imdb === 'number' ? x.imdb * 3 : 0) +
        (typeof x.kp === 'number' ? x.kp * 2 : 0);
      return score(b) - score(a);
    })
    .slice(0, limit);

  if (!candidates.length) {
    return { status: 'imdb-posters-cached', changed: false, updated: 0, posters: 0, requests: 0 };
  }

  const headers = { 'User-Agent': 'Mozilla/5.0', Accept: 'application/json' };
  const imgHeaders = { 'User-Agent': 'Mozilla/5.0', Accept: 'image/jpeg,image/*;q=0.9' };

  let requests = 0;
  let rateLimited = false;
  const staged = [];
  const checkedIds = [];

  async function processOne(item) {
    if (!alive() || rateLimited) return;
    checkedIds.push(item.id);
    const id = imdbId(item.imdbId);
    const queries = [];
    if (id) queries.push({ q: id, byId: true });
    else {
      const q1 = String(item.originalTitle || item.title || '').trim();
      if (q1) queries.push({ q: q1, byId: false });
      const q2 = String(item.localizedTitle || '').trim();
      if (q2 && norm(q2) !== norm(q1)) queries.push({ q: q2, byId: false });
    }

    let match = null;
    for (const { q, byId } of queries) {
      if (!alive() || rateLimited) return;
      const url = buildSuggestUrl(q);
      if (!url) continue;
      try {
        requests++;
        const json = await readUrl(url, fetcher, headers, MAX_JSON, 'json', 6000, alive);
        match = pickMatch(item, json?.d, q, byId);
        if (match) break;
      } catch (e) {
        if (e.httpStatus === 429 || e.httpStatus === 403) {
          rateLimited = true;
          return;
        }
      }
    }
    if (!match || !alive() || rateLimited) return;

    try {
      requests++;
      const rawImg = await readUrl(match.imageUrl, fetcher, imgHeaders, MAX_IMAGE, 'image', 8000, alive);
      const im = nativeImage.createFromBuffer(rawImg);
      const { width, height } = im.getSize();
      if (im.isEmpty() || width < 150 || height < 200 || width / height > 0.9 || width * height > 12e6) {
        return;
      }
      const scale = Math.min(1, 480 / width, 720 / height);
      const jpeg = im
        .resize({ width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) })
        .toJPEG(82);
      if (!dimensions(jpeg) || jpeg.length > 500000) return;
      staged.push({
        itemId: item.id,
        matchedId: match.entry.id,
        imageUrl: match.imageUrl,
        jpeg
      });
    } catch (e) {
      if (e.httpStatus === 429 || e.httpStatus === 403) {
        rateLimited = true;
      }
    }
  }

  let cursor = 0;
  const workerCount = Math.min(4, candidates.length);
  await Promise.all(
    Array.from({ length: workerCount }, async () => {
      while (cursor < candidates.length && alive() && !rateLimited) {
        const next = candidates[cursor++];
        if (next) await processOne(next);
      }
    })
  );

  for (const id of checkedIds) {
    attempts[id] = stamp;
  }

  let posters = 0;
  const createdFiles = [];
  if (staged.length && alive()) {
    fs.mkdirSync(posterDir, { recursive: true });
    const s = db.load();
    if (s && Array.isArray(s.items)) {
      const usedImdbIds = new Set(s.items.map((x) => imdbId(x.imdbId)).filter(Boolean));
      try {
        for (const st of staged) {
          const x = s.items.find((i) => i.id === st.itemId);
          if (!x || x.poster?.id || x.posterDismissed) continue;
          const fileId = randomUUID();
          const filePath = path.join(posterDir, fileId + '.jpg');
          fs.writeFileSync(filePath, st.jpeg, { flag: 'wx' });
          createdFiles.push(filePath);
          x.poster = {
            id: fileId,
            source: 'IMDb',
            sourcePage: `https://www.imdb.com/title/${st.matchedId}/`,
            imageUrl: st.imageUrl,
            importedAt: stamp,
            personalOnly: true
          };
          if (!x.imdbId && st.matchedId && !usedImdbIds.has(st.matchedId)) {
            x.imdbId = st.matchedId;
            usedImdbIds.add(st.matchedId);
          }
          posters++;
        }
        if (posters > 0) {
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

  const freshCache = readJsonSafe(cacheFile);
  saveJsonAtomic(cacheFile, {
    ...freshCache,
    imdbPosterAttempts: {
      ...(freshCache.imdbPosterAttempts && typeof freshCache.imdbPosterAttempts === 'object'
        ? freshCache.imdbPosterAttempts
        : {}),
      ...attempts
    }
  });

  return {
    status: posters > 0 ? 'imdb-posters-updated' : 'imdb-posters-cached',
    changed: posters > 0,
    updated: posters,
    posters,
    requests
  };
}

module.exports = {
  enrichMissingPosters,
  pickMatch,
  buildSuggestUrl,
  normalizeImageUrl
};
