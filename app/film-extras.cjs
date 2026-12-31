'use strict';
// Кадры сериалов и сезоны из TVmaze.
const stillsCache = new Map();

async function fetchStills({ title = '', originalTitle = '', imdbId = '', year = null, kind = 'Фильм', fetcher = fetch } = {}) {
  const cacheKey = `${kind}|${imdbId}|${title}|${originalTitle}|${year || ''}`.toLowerCase();
  if (stillsCache.has(cacheKey)) return { stills: stillsCache.get(cacheKey) };

  const out = [];
  const seenFull = new Set();
  const pushUnique = (entry) => {
    if (!entry || out.length >= 6) return;
    const rawFull = typeof entry === 'string' ? entry : entry.full || entry.thumb;
    const rawThumb = typeof entry === 'string' ? entry : entry.thumb || entry.full;
    const full = String(rawFull || '').trim();
    const thumb = String(rawThumb || full).trim();
    if (!/^https?:\/\//i.test(full) || seenFull.has(full)) return;
    seenFull.add(full);
    out.push({ thumb, full });
  };

  try {
    if (kind === 'Сериал') {
      let show = null;
      if (imdbId && /^tt\d{6,10}$/i.test(imdbId)) {
        const r = await fetcher(`https://api.tvmaze.com/lookup/shows?imdb=${encodeURIComponent(imdbId)}`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
        if (r?.ok) show = await r.json().catch(() => null);
      }
      if (!show?.id && (originalTitle || title)) {
        const q = originalTitle || title;
        const r = await fetcher(`https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(q)}&embed=images`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
        if (r?.ok) show = await r.json().catch(() => null);
      }
      if (show?.id) {
        let imgs = show?._embedded?.images;
        if (!Array.isArray(imgs)) {
          const ri = await fetcher(`https://api.tvmaze.com/shows/${show.id}/images`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
          if (ri?.ok) imgs = await ri.json().catch(() => []);
        }
        for (const im of (imgs || []).filter((x) => x?.type === 'background')) {
          const full = im?.resolutions?.original?.url || im?.resolutions?.medium?.url;
          const thumb = im?.resolutions?.medium?.url || full;
          if (full) pushUnique({ thumb, full });
        }
        // Fallback for series without TVmaze background art (e.g. The Gentlemen): evenly-spaced episode stills
        if (!out.length) {
          const re = await fetcher(`https://api.tvmaze.com/shows/${show.id}/episodes`, { signal: AbortSignal.timeout(5500) }).catch(() => null);
          if (re?.ok) {
            const eps = (await re.json().catch(() => [])).filter((ep) => ep?.image?.original || ep?.image?.medium);
            if (eps.length) {
              const step = Math.max(1, Math.floor(eps.length / 6));
              for (let i = 0; i < eps.length && out.length < 6; i += step) {
                const im = eps[i].image;
                const full = im.original || im.medium;
                const thumb = im.medium || full;
                pushUnique({ thumb, full });
              }
            }
          }
        }
      }
    }
  } catch {}

  stillsCache.set(cacheKey, out);
  return { stills: out };
}

const seasonsCache = new Map();

async function fetchSeriesSeasons({ imdbId = '', tvmazeId = null, title = '', originalTitle = '', fetcher = fetch } = {}) {
  const cacheKey = `${tvmazeId || ''}|${imdbId || ''}|${originalTitle || ''}|${title || ''}`.toLowerCase();
  if (seasonsCache.has(cacheKey)) return { seriesMeta: seasonsCache.get(cacheKey) };

  try {
    let show = null;
    if (Number.isFinite(Number(tvmazeId)) && Number(tvmazeId) > 0) {
      const r = await fetcher(`https://api.tvmaze.com/shows/${Number(tvmazeId)}`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
      if (r?.ok) show = await r.json().catch(() => null);
    }
    if (!show?.id && imdbId && /^tt\d{6,10}$/i.test(imdbId)) {
      const r = await fetcher(`https://api.tvmaze.com/lookup/shows?imdb=${encodeURIComponent(imdbId)}`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
      if (r?.ok) show = await r.json().catch(() => null);
    }
    if (!show?.id && (originalTitle || title)) {
      const q = originalTitle || title;
      const r = await fetcher(`https://api.tvmaze.com/singlesearch/shows?q=${encodeURIComponent(q)}`, { signal: AbortSignal.timeout(5000) }).catch(() => null);
      if (r?.ok) show = await r.json().catch(() => null);
    }
    if (!show?.id) return { seriesMeta: null };

    const [rs, re] = await Promise.all([
      fetcher(`https://api.tvmaze.com/shows/${show.id}/seasons`, { signal: AbortSignal.timeout(5500) }).catch(() => null),
      fetcher(`https://api.tvmaze.com/shows/${show.id}/episodes`, { signal: AbortSignal.timeout(6500) }).catch(() => null)
    ]);
    const rawSeasons = rs?.ok ? await rs.json().catch(() => []) : [];
    const rawEpisodes = re?.ok ? await re.json().catch(() => []) : [];
    const todayIso = new Date().toISOString().slice(0, 10);
    const epsBySeason = new Map();
    for (const ep of Array.isArray(rawEpisodes) ? rawEpisodes : []) {
      const sn = Number(ep?.season);
      const en = Number(ep?.number);
      if (!Number.isInteger(sn) || sn < 1 || !Number.isInteger(en) || en < 1) continue;
      const airdate = typeof ep.airdate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(ep.airdate) ? ep.airdate : null;
      const list = epsBySeason.get(sn) || [];
      list.push({
        number: en,
        name: String(ep.name || `Серия ${en}`).slice(0, 120),
        airdate,
        runtime: Number.isFinite(Number(ep.runtime)) ? Number(ep.runtime) : null,
        released: Boolean(airdate && airdate <= todayIso)
      });
      epsBySeason.set(sn, list);
    }
    const seasons = (Array.isArray(rawSeasons) ? rawSeasons : [])
      .filter((s) => Number.isFinite(Number(s?.number)) && Number(s.number) >= 1)
      .map((s) => {
        const num = Number(s.number);
        const premiereDate = typeof s.premiereDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.premiereDate) ? s.premiereDate : null;
        const endDate = typeof s.endDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.endDate) ? s.endDate : null;
        const episodesList = (epsBySeason.get(num) || []).sort((a, b) => a.number - b.number);
        const released = Boolean((premiereDate && premiereDate <= todayIso) || episodesList.some((e) => e.released));
        return {
          number: num,
          year: premiereDate ? Number(premiereDate.slice(0, 4)) : null,
          premiereDate,
          endDate,
          episodes: Number.isFinite(Number(s.episodeOrder)) ? Number(s.episodeOrder) : (episodesList.length || null),
          released,
          episodesList
        };
      })
      .sort((a, b) => a.number - b.number);

    const releasedSeasons = seasons.filter((s) => s.released);
    const upcomingSeason = seasons.find((s) => !s.released) || null;
    const startYear = releasedSeasons[0]?.year || (show.premiered ? Number(String(show.premiered).slice(0, 4)) : null);
    const lastReleasedYear = releasedSeasons.length ? releasedSeasons[releasedSeasons.length - 1].year : null;
    const lastEndYear = releasedSeasons.length && releasedSeasons[releasedSeasons.length - 1].endDate
      ? Number(releasedSeasons[releasedSeasons.length - 1].endDate.slice(0, 4))
      : lastReleasedYear;
    const status = String(show.status || '').trim() || 'Unknown';
    let yearRange = startYear ? String(startYear) : '';
    if (startYear) {
      if (status === 'Running' && upcomingSeason) {
        yearRange = `${startYear}–н.в.`;
      } else if (lastEndYear && lastEndYear > startYear) {
        yearRange = `${startYear}–${lastEndYear}`;
      }
    }

    const seriesMeta = {
      tvmazeId: show.id,
      status,
      seasons,
      totalSeasons: releasedSeasons.length || seasons.length,
      announcedSeasons: seasons.length,
      yearRange,
      nextSeasonNumber: upcomingSeason ? upcomingSeason.number : null,
      nextSeasonDate: upcomingSeason ? upcomingSeason.premiereDate : null,
      checkedAt: new Date().toISOString()
    };
    seasonsCache.set(cacheKey, seriesMeta);
    return { seriesMeta };
  } catch {
    return { seriesMeta: null };
  }
}

async function checkTrackedSeriesSeasons({ db, fetcher = fetch, alive = () => true, now = new Date(), force = false } = {}) {
  const result = { changed: false, updated: 0, checked: 0, newSeasonReadyTitles: [] };
  if (!db) return result;
  const snap = db.load();
  if (!snap || !Array.isArray(snap.items)) return result;
  const ms = now.getTime();
  const candidates = snap.items
    .filter((x) => x && x.kind === 'Сериал' && (x.trackNewSeasons === true || x.favorite === true))
    .slice(0, 10);

  for (const x of candidates) {
    if (alive() === false) break;
    const prevChecked = x.seriesMeta?.checkedAt ? Date.parse(x.seriesMeta.checkedAt) : 0;
    if (!force && prevChecked && ms - prevChecked < 6 * 3600000) continue;
    result.checked += 1;
    const prevTotal = Number(x.seriesMeta?.totalSeasons || 0);
    const { seriesMeta } = await fetchSeriesSeasons({
      imdbId: x.imdbId || '',
      tvmazeId: x.tvmazeId || x.seriesMeta?.tvmazeId || null,
      title: x.localizedTitle || x.title || '',
      originalTitle: x.originalTitle || '',
      fetcher
    });
    if (!seriesMeta) continue;
    const nextTotal = Number(seriesMeta.totalSeasons || 0);
    const changedMeta = JSON.stringify(x.seriesMeta || null) !== JSON.stringify(seriesMeta);
    x.seriesMeta = seriesMeta;
    if (!x.tvmazeId && seriesMeta.tvmazeId) x.tvmazeId = seriesMeta.tvmazeId;
    if (prevTotal > 0 && nextTotal > prevTotal) {
      x.watched = false;
      x.newSeasonAt = (now instanceof Date ? now : new Date(now)).toISOString();
      if (['понравился', 'не понравился'].includes(x.decision)) x.decision = '';
      result.newSeasonReadyTitles.push(`${x.localizedTitle || x.title} (S${nextTotal})`);
      result.updated += 1;
      result.changed = true;
    } else if (changedMeta) {
      result.updated += 1;
      result.changed = true;
    }
  }

  if (result.changed) {
    db.save(snap, snap.revision);
  }
  return result;
}


module.exports = { fetchStills, fetchSeriesSeasons, checkTrackedSeriesSeasons };
