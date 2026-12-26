'use strict';

const { randomUUID } = require('node:crypto');

const hasCyrillic = (s) => /[а-яё]/i.test(String(s || ''));
const norm = (s) =>
  String(s ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const RELEASE_STOP_RE =
  /^(?:s\d{1,2}(?:e\d{1,2})?|season|сезон|we?-?bdl?rip|web-?dl(?:rip)?|webrip|bdrip|hdrip|dvdrip|tvrip|hdtv|brrip|remux|1080p|720p|2160p|4k|uhd|hdr\d*|ts|cam|camrip|hdts|telesync|d|dub|rus|eng|ukr|ua|2xru|amzn|nf|netflix|hmax|atvp|dsnp|viruseproject|new-team|il68k|h\.?264|h\.?265|x\.?264|x\.?265|avc|hevc|aac|ac3|ddp?5?1?)$/i;

const QUALITY_TS_RE = /\b(?:ts|tc|telecine|cam|camrip|hdts|tsrip|telesync)\b/i;

function parseQualityAndAudio(rawName) {
  const spaced = String(rawName || '').replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!spaced) return { videoQuality: '', qualityLabel: '', audioLabel: '', isCamOrTs: false };

  let videoQuality = '';
  let qualityLabel = '';
  const isCamOrTs = QUALITY_TS_RE.test(spaced);
  if (isCamOrTs) {
    videoQuality = /\bcam(?:rip)?\b/i.test(spaced) ? 'CAM' : /\b(?:tc|telecine)\b/i.test(spaced) ? 'TC' : 'TS';
    qualityLabel = videoQuality + ' · Экранка';
  } else if (/\b(?:2160p|4k|uhd)\b/i.test(spaced)) {
    videoQuality = '2160p';
    qualityLabel = '4K UHD';
  } else if (/\b1080p\b/i.test(spaced)) {
    videoQuality = '1080p';
    qualityLabel = '1080p';
  } else if (/\b720p\b/i.test(spaced)) {
    videoQuality = '720p';
    qualityLabel = '720p';
  } else if (/\b(?:we?-?bdl?rip|web-?dl(?:rip)?|webrip|bdrip|remux|bluray)\b/i.test(spaced)) {
    videoQuality = 'WEB-DL';
    qualityLabel = 'WEB-DL';
  }

  const audioParts = [];
  if (/\b2xru(?:s)?\b/i.test(spaced)) audioParts.push('2×RU');
  else if (/\b(?:ru|rus|dub|дубляж|дублированн)\b/i.test(spaced)) audioParts.push('Русский');
  if (/\beng\b/i.test(spaced)) audioParts.push('Eng');
  if (/\b(?:ua|ukr)\b/i.test(spaced)) audioParts.push('UA');

  return {
    videoQuality,
    qualityLabel,
    audioLabel: audioParts.join(' · '),
    isCamOrTs
  };
}

function parseTorrentReleaseName(rawName, fileCount = 1) {
  let base = String(rawName || '').trim();
  if (!base) return { title: '', year: null, kind: 'Фильм' };

  base = base.replace(/\.(mkv|mp4|avi|webm|mov|m4v|ts|iso)$/i, '');

  const hasSeasonMarker =
    /\bS\d{1,2}(?:E\d{1,2})?\b/i.test(base) ||
    /\bSeason\s*\d+\b/i.test(base) ||
    /сезон/i.test(base) ||
    /[-–]\s*\d{1,2}$/.test(base);

  const spaced = base.replace(/[._]+/g, ' ').replace(/\s+/g, ' ').trim();
  const rawTokens = spaced.split(' ').filter(Boolean);

  let year = null;
  let cutIdx = rawTokens.length;

  for (let i = 0; i < rawTokens.length; i++) {
    const tok = rawTokens[i];
    if (i > 0 && /^(?:19[5-9]\d|20[0-3]\d)$/.test(tok)) {
      year = Number(tok);
      cutIdx = i;
      break;
    }
    if (i > 0 && RELEASE_STOP_RE.test(tok)) {
      cutIdx = i;
      break;
    }
  }

  let titleTokens = rawTokens.slice(0, cutIdx);
  let title = titleTokens.join(' ').trim();
  if (hasSeasonMarker) {
    title = title.replace(/\s*[-–]\s*\d{1,2}$/, '').trim();
  }
  if (!title && rawTokens.length) title = rawTokens[0];

  const kind = hasSeasonMarker || Number(fileCount) >= 3 ? 'Сериал' : 'Фильм';
  const qa = parseQualityAndAudio(rawName);
  return { title, year, kind, ...qa };
}

function itemIdentityKey(x) {
  const y = /^\d{4}$/.test(String(x?.year ?? '')) ? String(x.year) : null;
  return y ? [norm(x.title), y, norm(x.kind === 'Сериал' ? 'Сериал' : 'Фильм')].join('|') : null;
}

function findExistingCard(items, parsed) {
  const nTitle = norm(parsed.title);
  if (!nTitle) return null;

  const exactIdentity = parsed.year
    ? [nTitle, String(parsed.year), norm(parsed.kind)].join('|')
    : null;
  if (exactIdentity) {
    const byIdKey = items.find((x) => itemIdentityKey(x) === exactIdentity);
    if (byIdKey) return byIdKey;
  }

  const byTitleAndKind = items.find((x) => {
    if ((x.kind || 'Фильм') !== parsed.kind) return false;
    const names = [x.title, x.localizedTitle, x.originalTitle].map(norm).filter(Boolean);
    if (!names.includes(nTitle)) return false;
    if (parsed.year && x.year) return Math.abs(Number(x.year) - parsed.year) <= 1;
    return true;
  });
  if (byTitleAndKind) return byTitleAndKind;

  return (
    items.find((x) => {
      const names = [x.title, x.localizedTitle, x.originalTitle].map(norm).filter(Boolean);
      if (!names.includes(nTitle)) return false;
      if (parsed.year && x.year) return Math.abs(Number(x.year) - parsed.year) <= 1;
      return true;
    }) || null
  );
}

function syncQueueToCards({ db }) {
  const s = db.load();
  if (!s || !Array.isArray(s.torrentSources) || !s.torrentSources.length) {
    return { changed: false, created: 0, linked: 0, status: 'torrent-sync-empty' };
  }

  const links = Array.isArray(s.queueLinks) ? [...s.queueLinks] : [];
  const existingIds = new Set(s.items.map((x) => x.id));
  const usedIdentity = new Set(s.items.map(itemIdentityKey).filter(Boolean));
  const trashed = new Set((s.trash || []).flatMap((t) => t.magnets)); // удалённый фильм из старой раздачи заново не заводим
  let created = 0;
  let linked = 0;
  let updated = 0;

  for (const ts of s.torrentSources) {
    if (!ts || !ts.magnet) continue;
    const parsed = parseTorrentReleaseName(ts.title, ts.fileCount);
    const curLink = links.find((l) => l.magnet === ts.magnet);
    if (curLink?.itemId && existingIds.has(curLink.itemId)) {
      const existingCard = s.items.find((x) => x.id === curLink.itemId);
      if (existingCard) {
        if (parsed.videoQuality && existingCard.videoQuality !== parsed.videoQuality) {
          existingCard.videoQuality = parsed.videoQuality;
          updated++;
        }
        if (parsed.audioLabel && (!existingCard.audioLabel || (/^(?:UA|Eng)$/i.test(String(existingCard.audioLabel).trim()) && /Русский|2×RU/i.test(parsed.audioLabel)))) {
          existingCard.audioLabel = parsed.audioLabel;
          updated++;
        }
      }
      continue;
    }

    if (!parsed.title || trashed.has(ts.magnet)) continue;

    let card = findExistingCard(s.items, parsed);
    if (!card) {
      const cyr = hasCyrillic(parsed.title);
      card = {
        id: randomUUID(),
        title: parsed.title,
        originalTitle: cyr ? '' : parsed.title,
        localizedTitle: cyr ? parsed.title : '',
        year: parsed.year || null,
        kind: parsed.kind,
        imdb: null,
        kp: null,
        videoQuality: parsed.videoQuality || '',
        audioLabel: parsed.audioLabel || '',
        source: 'Торрент-очередь',
        decision: 'интерес'
      };
      const idKey = itemIdentityKey(card);
      if (idKey && usedIdentity.has(idKey)) {
        card = s.items.find((x) => itemIdentityKey(x) === idKey) || card;
      } else {
        if (idKey) usedIdentity.add(idKey);
        s.items.unshift(card);
        existingIds.add(card.id);
        created++;
      }
    }
    if (parsed.videoQuality && !card.videoQuality) {
      card.videoQuality = parsed.videoQuality;
      updated++;
    }
    if (parsed.audioLabel && !card.audioLabel) {
      card.audioLabel = parsed.audioLabel;
      updated++;
    }

    if (curLink) {
      curLink.itemId = card.id;
      linked++;
    } else {
      links.push({
        magnet: ts.magnet,
        itemId: card.id,
        addedAt: new Date().toISOString()
      });
      linked++;
    }
  }

  if (!created && !linked && !updated) {
    return { changed: false, created: 0, linked: 0, updated: 0, status: 'torrent-sync-cached' };
  }

  s.queueLinks = links;
  db.save(s, s.revision);
  return { changed: true, created, linked, updated, status: 'torrent-sync-updated' };
}

module.exports = {
  parseQualityAndAudio,
  parseTorrentReleaseName,
  syncQueueToCards
};
