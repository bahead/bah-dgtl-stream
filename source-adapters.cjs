'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const magnet = require('./magnet.js');

const MAX_XML = 2 * 1024 * 1024;
const DEFAULT_SOURCES = [
  {
    id: 'nnmclub-search',
    name: 'NNM-Club · Русский поиск',
    type: 'nnm-search',
    url: 'https://nnmclub.to/forum/tracker.php?nm={query}',
    enabled: true
  },
  {
    id: 'rutor-search-ru',
    name: 'RuTor · Русский поиск',
    type: 'html-search',
    url: 'https://rutor.is/search/0/0/100/0/{query}',
    enabled: true
  },
  {
    id: 'rutor-rss-films',
    name: 'RuTor · Новинки кино RSS',
    type: 'rss',
    url: 'https://rutor.is/rss.php?category=1',
    enabled: true
  },
  {
    id: 'rutor-rss-series',
    name: 'RuTor · Свежие сериалы RSS',
    type: 'rss',
    url: 'https://rutor.is/rss.php?category=4',
    enabled: true
  },
  {
    id: 'lostfilm-rss',
    name: 'LostFilm · Свежие серии RSS',
    type: 'rss',
    url: 'https://www.lostfilm.tv/rss.xml',
    enabled: true
  },
  {
    id: 'nnmclub-c3',
    name: 'NNM-Club · Новинки кино (раздел 3)',
    type: 'web',
    url: 'https://nnmclub.to/forum/portal.php?c=3',
    enabled: true
  },
  {
    id: 'nnmclub-c10',
    name: 'NNM-Club · Сериалы (раздел 10)',
    type: 'web',
    url: 'https://nnmclub.to/forum/portal.php?c=10',
    enabled: true
  },
  {
    id: 'rutracker-search',
    name: 'RuTracker + трекеры RU (без входа)',
    type: 'bah-proxy-torrents',
    url: 'https://stream.195-10-205-24.sslip.io/torrents?q={query}',
    enabled: true
  },
  {
    id: 'rutracker-web',
    name: 'RuTracker · Форум',
    type: 'web',
    url: 'https://rutracker.org/forum/index.php',
    enabled: true
  }
];

const text = (s, n = 400) => (typeof s === 'string' ? s.trim().slice(0, n) : '');

function readJsonSafe(file) {
  try {
    const st = fs.statSync(file);
    if (st.size > 1024 * 1024) return null;
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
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

function cfgPath(profile) {
  return path.join(profile, 'sources-config.json');
}

const VALID_SOURCE_TYPES = ['bah-proxy-torrents', 'nnm-search', 'rutracker-search', 'torznab', 'rss', 'html-search', 'json-api', 'solid-api', 'yts-api', 'web'];

function loadConfig(profile) {
  const saved = profile ? readJsonSafe(cfgPath(profile)) : null;
  if (!saved || !Array.isArray(saved.sources)) {
    return {
      hideBadQuality: true,
      russianOnly: true,
      preferSizeMode: 'compact',
      sources: DEFAULT_SOURCES.map((s) => ({ ...s }))
    };
  }
  const seenIds = new Set();
  const sources = [];
  for (const s of saved.sources) {
    if (!s || typeof s !== 'object' || !s.id || seenIds.has(s.id)) continue;
    seenIds.add(s.id);
    // Автомиграция старого rutracker-search без куки -> общий прокси без входа
    if (s.id === 'rutracker-search' && s.type === 'rutracker-search' && !String(s.apiKey || '').trim()) {
      sources.push({
        id: 'rutracker-search',
        name: 'RuTracker + трекеры RU (без входа)',
        type: 'bah-proxy-torrents',
        url: 'https://stream.195-10-205-24.sslip.io/torrents?q={query}',
        apiKey: '',
        enabled: s.enabled !== false
      });
      continue;
    }
    sources.push({
      id: text(s.id, 64),
      name: text(s.name, 120),
      type: VALID_SOURCE_TYPES.includes(s.type) ? s.type : 'web',
      url: text(s.url, 500),
      apiKey: text(s.apiKey, 512),
      enabled: s.enabled !== false
    });
  }
  // Мягко добавляем RuTracker, RuTor Сериалы и LostFilm в существующие конфиги
  for (const def of DEFAULT_SOURCES) {
    if (['rutracker-search', 'rutracker-web', 'rutor-rss-series', 'lostfilm-rss'].includes(def.id) && !seenIds.has(def.id)) {
      sources.push({ ...def, apiKey: '' });
      seenIds.add(def.id);
    }
  }
  return {
    hideBadQuality: saved.hideBadQuality !== false,
    russianOnly: saved.russianOnly !== false,
    preferSizeMode: saved.preferSizeMode === '4k' ? '4k' : 'compact',
    sources
  };
}

function maskSource(s) {
  const hasKey = Boolean(s.apiKey);
  return {
    id: s.id,
    name: s.name,
    type: s.type,
    url: s.url,
    enabled: s.enabled,
    hasApiKey: hasKey,
    keyPreview: hasKey ? (s.apiKey.length <= 6 ? '***' : s.apiKey.slice(0, 3) + '…' + s.apiKey.slice(-3)) : ''
  };
}

function list(profile) {
  const cfg = loadConfig(profile);
  return {
    hideBadQuality: cfg.hideBadQuality,
    russianOnly: cfg.russianOnly,
    preferSizeMode: cfg.preferSizeMode || 'compact',
    sources: cfg.sources.map(maskSource)
  };
}

function addSource(profile, payload = {}) {
  const cfg = loadConfig(profile);
  const name = text(payload.name, 120);
  const rawUrl = text(payload.url, 500);
  const type = VALID_SOURCE_TYPES.includes(payload.type) ? payload.type : 'torznab';
  if (!name) throw Error('Укажи название источника');
  let parsedUrl;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    throw Error('Некорректный URL источника');
  }
  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw Error('Разрешены только http/https адреса источников');
  }
  if (parsedUrl.protocol === 'http:' && !['127.0.0.1', 'localhost'].includes(parsedUrl.hostname)) {
    throw Error('HTTP-источник разрешён только локально (127.0.0.1 / localhost); для внешних используй HTTPS');
  }
  const apiKey = text(payload.apiKey, 256);
  cfg.sources.push({
    id: randomUUID().slice(0, 12),
    name,
    type,
    url: parsedUrl.href.replace(/\/+$/, ''),
    apiKey,
    enabled: true
  });
  saveJsonAtomic(cfgPath(profile), cfg);
  return list(profile);
}

function removeSource(profile, id) {
  const cfg = loadConfig(profile);
  cfg.sources = cfg.sources.filter((s) => s.id !== id);
  saveJsonAtomic(cfgPath(profile), cfg);
  return list(profile);
}

function toggleSource(profile, payload = {}) {
  const cfg = loadConfig(profile);
  if (typeof payload.hideBadQuality === 'boolean') {
    cfg.hideBadQuality = payload.hideBadQuality;
  }
  if (typeof payload.russianOnly === 'boolean') {
    cfg.russianOnly = payload.russianOnly;
  }
  if (payload.preferSizeMode === 'compact' || payload.preferSizeMode === '4k') {
    cfg.preferSizeMode = payload.preferSizeMode;
  }
  if (payload.id) {
    const row = cfg.sources.find((s) => s.id === payload.id);
    if (row) {
      if (typeof payload.enabled === 'boolean') row.enabled = payload.enabled;
      else if (typeof payload.apiKey !== 'string') row.enabled = !row.enabled;
      if (typeof payload.apiKey === 'string') row.apiKey = text(payload.apiKey, 512);
    }
  }
  saveJsonAtomic(cfgPath(profile), cfg);
  return list(profile);
}

function decodeXml(s) {
  return String(s || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function readTag(block, tag) {
  const m = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
  return m ? decodeXml(m[1]) : '';
}

function parseXmlItems(xml, source) {
  const out = [];
  const itemRe = /<item\b[\s\S]*?<\/item>/gi;
  let m;
  while ((m = itemRe.exec(xml)) !== null && out.length < 50) {
    const block = m[0];
    const title = readTag(block, 'title');
    if (!title) continue;

    const attrs = {};
    const attrRe = /<(?:torznab|newznab):attr\b[^>]*name=["']([^"']+)["'][^>]*value=["']([^"']*)["'][^>]*\/?>/gi;
    let am;
    while ((am = attrRe.exec(block)) !== null) {
      attrs[am[1].toLowerCase()] = decodeXml(am[2]);
    }

    const encMatch = block.match(/<enclosure\b([^>]*)\/?>/i);
    let encUrl = '';
    let encType = '';
    let encLength = 0;
    if (encMatch) {
      const eBody = encMatch[1];
      encUrl = decodeXml((eBody.match(/url=["']([^"']+)["']/i) || [])[1] || '');
      encType = decodeXml((eBody.match(/type=["']([^"']+)["']/i) || [])[1] || '');
      encLength = Number((eBody.match(/length=["'](\d+)["']/i) || [])[1] || 0);
    }

    const link = readTag(block, 'link');
    const magnetRaw =
      (attrs.magneturl && /^magnet:\?/i.test(attrs.magneturl) ? attrs.magneturl : '') ||
      (/^magnet:\?/i.test(encUrl) ? encUrl : '') ||
      (/^magnet:\?/i.test(link) ? link : '');
    const torrentUrl =
      !magnetRaw && (/x-bittorrent/i.test(encType) || /\.torrent(\?|$)/i.test(encUrl))
        ? encUrl
        : !magnetRaw && /\.torrent(\?|$)/i.test(link)
          ? link
          : '';

    const rawSize = Number(attrs.size || readTag(block, 'size') || encLength || 0);
    const seeders = attrs.seeders !== undefined ? Number(attrs.seeders) : null;
    const peers = attrs.peers !== undefined ? Number(attrs.peers) : null;

    out.push({
      title: text(title, 300),
      magnet: magnetRaw || null,
      torrentUrl: torrentUrl || null,
      url: /^https?:\/\//i.test(link) ? link : null,
      sizeBytes: Number.isFinite(rawSize) && rawSize > 0 ? rawSize : null,
      seeders: Number.isFinite(seeders) ? seeders : null,
      peers: Number.isFinite(peers) ? peers : null,
      sourceId: source.id,
      sourceName: source.name
    });
  }
  return out;
}

function decodeXmlBytes(buf, contentType = '') {
  const headLatin = buf.subarray(0, 240).toString('latin1');
  const m = headLatin.match(/encoding=["']([^"']+)["']/i) || String(contentType).match(/charset=([^\s;]+)/i);
  const enc = (m?.[1] || 'utf-8').trim().toLowerCase();
  if (/^(windows-1251|win-1251|cp1251)$/.test(enc)) {
    try {
      return new TextDecoder('windows-1251').decode(buf);
    } catch {}
  }
  return buf.toString('utf8');
}

const STUDIO_RE = /(Red\s*Head\s*Sound|\bRHS\b|Пифагор|Мосфильм|Невафильм|Flarrow\s*Films|MovieDalen|LostFilm|HDRezka|Jaskier|AlexFilm|NewStudio|TVShows|Кубик\s*в\s*кубе|Amediateka|BaibaKo|Кравец|Dragon\s*Money(?:\s*Studio)?|Dragon\s*Mania(?:\s*Studio)?|AlphaProject|ViruseProject|ColdFilm|Scarabey|HATE\s*Studio)/i;
const TRUSTED_RU_STUDIO_RE = /(Red\s*Head\s*Sound|\bRHS\b|Пифагор|Мосфильм|Невафильм|Flarrow\s*Films|MovieDalen|LostFilm|HDRezka|Jaskier|AlexFilm|NewStudio|TVShows|Кубик\s*в\s*кубе|Amediateka|BaibaKo|Кравец|Кинопоиск|iTunes|Лицензия)/i;
const TIER_S_RE = /(Red\s*Head\s*Sound|\bRHS\b|Пифагор|Мосфильм|Невафильм|Flarrow\s*Films|Лицензия|iTunes|Кинопоиск|MovieDalen|СНГ)/i;
const TIER_A_RE = /(LostFilm|HDRezka|Кубик\s*в\s*кубе|Jaskier|NewStudio|AlexFilm|TVShows|Amediateka|BaibaKo|Кравец)/i;
const LOW_STUDIO_RE = /(Dragon\s*Money|Dragon\s*Mania|DragonMan|AlphaProject|ViruseProject|\bVisual\b|ColdFilm|Open\s*Index|1xBet|Pin-?Up|Любительск|Одноголос|\bDVO\b|звук\s+с\s+TS)/i;

function extractStudioLabel(rawText) {
  const src = String(rawText || '');
  const parenM = src.match(/(?:дублированн\w*|дубляж|многоголос\w*|проф\.?|любительск\w*|озвучк\w*)[^(\n]{0,25}\(([^)]{2,60})\)/i);
  if (parenM) {
    const inner = parenM[1]
      .replace(/,?\s*звук\s+с(?:\s+\w+)?/gi, '')
      .replace(/,?\s*чистый\s+звук/gi, '')
      .replace(/,?\s*\bline\b/gi, '')
      .replace(/[,;:\s]+$/g, '')
      .replace(/^[,;:\s]+/g, '')
      .trim();
    if (inner.length >= 2) return text(inner, 60);
  }
  const m = src.match(STUDIO_RE);
  if (m) return m[1].trim();
  return '';
}

function parseQualityAndAudioFromTitle(title, translationInfo = '') {
  const t = String(title || '');
  const trans = String(translationInfo || '');
  const combined = `${t} ${trans}`.trim();
  let qualityTag = '';
  if (/\b(cam|hdcam|camrip|ts|tsrip|telesync|tc|telecine|screener|dvdscr|hdts|экранка)\b/i.test(combined)) {
    if (/\b(cam|hdcam|camrip)\b/i.test(combined)) qualityTag = 'CAM';
    else if (/\btsrip\b/i.test(combined)) qualityTag = 'TSRip';
    else if (/\b(tc|telecine)\b/i.test(combined)) qualityTag = 'TC';
    else qualityTag = 'TS';
  } else if (/\b(2160p|4k|uhd)\b/i.test(combined)) {
    qualityTag = '4K';
  } else if (/\b1080p\b/i.test(combined)) {
    qualityTag = /\b(remux|blu-?ray|bdrip)\b/i.test(combined) ? 'BDRip' : /\bweb-?dl\b/i.test(combined) ? 'WEB-DL' : '1080p';
  } else if (/\b(web-?dl|webdl|webrip)\b/i.test(combined)) {
    qualityTag = 'WEB-DL';
  } else if (/\b(blu-?ray|bdrip|remux)\b/i.test(combined)) {
    qualityTag = 'BDRip';
  } else if (/\b720p\b/i.test(combined)) {
    qualityTag = '720p';
  }

  let audioTag = '';
  const hasUkr = /(\bukr\b|\bua\b|украин|укр\.?\s*дубл|укр\.?\s*озвуч|\(укр\)|\|\s*ukr\b|цікава\s+ідея|бабай|le-?doyen|postmodern|open\s*index)/i.test(combined);
  const hasConfirmedRuTag = /(\bru\b|\brus\b|\b2xru\b|русск|рус\.?\s*дубл)/i.test(combined) || TRUSTED_RU_STUDIO_RE.test(combined);
  const hasRus = hasConfirmedRuTag || (!hasUkr && /(дублированн|дубляж|многоголос|проф\.?\s*многоголос|проф\.?\s*полн|лицензия|itunes)/i.test(combined));
  const hasDub = (!hasUkr || hasConfirmedRuTag) && /(дублированн|дубляж|\bdub\b|\|\s*d(?:\s|,|\||$)|red head sound|\brhs\b|пифагор|мосфильм|невафильм|flarrow|moviedalen|лицензия|itunes)/i.test(combined);
  const hasMvo = /(\bmvo\b|многоголос|jaskier|lostfilm|hdrezka|newstudio|kubik|кубик|tvshows|alexfilm|amediateka|baibako|кравец|\|\s*p(?:\s|,|\||$))/i.test(combined);

  if (hasUkr && !hasConfirmedRuTag) {
    audioTag = 'Укр. озвучка';
  } else if (hasUkr && hasConfirmedRuTag) {
    audioTag = hasDub ? 'РУ Дубляж' : 'РУ + Укр';
  } else if (hasDub) {
    audioTag = 'РУ Дубляж';
  } else if (hasMvo) {
    audioTag = 'РУ MVO';
  } else if (/(субтитр|\bsub\b|\bsrt\b|\|\s*sub\b)/i.test(combined) && !hasRus) {
    audioTag = 'Субтитры';
  } else if (/(авторск|\|\s*a(?:\s|,|\||$))/i.test(combined)) {
    audioTag = 'Авторский';
  } else if (/(любительск|one-?voice|одноголос|гнц|\bdvo\b|\|\s*l(?:\s|,|\||$))/i.test(combined)) {
    audioTag = 'Любительская';
  } else if (/\b(eng|original|оригинал)\b/i.test(combined) && !hasRus) {
    audioTag = 'Оригинал';
  }

  const studioLabel = audioTag === 'Укр. озвучка' || audioTag === 'Оригинал' || audioTag === 'Субтитры' ? '' : extractStudioLabel(trans || t);
  const hasExplicitNonRu = ['Укр. озвучка', 'Оригинал', 'Субтитры'].includes(audioTag);
  const hasRussianAudio = !hasExplicitNonRu && !(hasUkr && !hasConfirmedRuTag) && (
    ['РУ Дубляж', 'РУ MVO', 'РУ + Укр', 'Авторский', 'Любительская'].includes(audioTag) ||
    hasRus ||
    (/[а-яё]/i.test(trans) && !/оригинал|без перевода|субтитр|украин|цікава|бабай|le-?doyen/i.test(trans))
  );

  const resMatch = combined.match(/\b(2160p|1080p|720p|4K)\b/i);
  const codecMatch = combined.match(/\b(H\.?264|x\.?264|AVC|HEVC|H\.?265|x\.?265|AV1)\b/i);
  let codecTag = '';
  if (codecMatch) {
    const rawC = codecMatch[1].toUpperCase().replace('.', '');
    codecTag = /265|HEVC/.test(rawC) ? 'HEVC' : /AV1/.test(rawC) ? 'AV1' : 'H.264';
  }
  const qParts = [];
  if (qualityTag) qParts.push(qualityTag);
  if (resMatch && (!qualityTag || !qualityTag.toLowerCase().includes(resMatch[1].toLowerCase()))) {
    qParts.push(resMatch[1]);
  }
  const qText = [qParts.join(' ') || 'Видео', codecTag].filter(Boolean).join(' · ');
  const aText = audioTag
    ? studioLabel
      ? `${audioTag} (${studioLabel})`
      : audioTag
    : hasRussianAudio
      ? studioLabel
        ? `Русская озвучка (${studioLabel})`
        : 'Русская озвучка'
      : 'Оригинал';
  const displayTitle = `${qText} · ${aText}`;

  return { qualityTag, codecTag, audioTag, studioLabel, hasRussianAudio, displayTitle };
}

const DEFAULT_TRACKERS = [
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.demonii.com:1337/announce',
  'udp://tracker.openbittorrent.com:6969/announce',
  'udp://opentor.net:6969',
  'udp://open.stealth.si:80/announce'
];

function extractInfoHash(mag) {
  const m = String(mag || '').match(/urn:btih:([a-f0-9]{40}|[a-z2-7]{32})/i);
  return m ? m[1].toLowerCase() : '';
}

function parseHumanSize(str) {
  const m = String(str || '').replace(/&nbsp;/gi, ' ').replace(',', '.').match(/([\d.]+)\s*(ГБ|GB|МБ|MB|КБ|KB|TB|ТБ)/i);
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isFinite(num)) return null;
  const unit = m[2].toUpperCase();
  if (unit === 'ТБ' || unit === 'TB') return Math.round(num * 1024 ** 4);
  if (unit === 'ГБ' || unit === 'GB') return Math.round(num * 1024 ** 3);
  if (unit === 'МБ' || unit === 'MB') return Math.round(num * 1024 ** 2);
  return Math.round(num * 1024);
}

function parseRuTrackerRows(html, source) {
  const out = [];
  const rowRe = /<tr\b[^>]*class=["'][^"']*\bhl-tr\b[^"']*["'][^>]*>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = rowRe.exec(html)) !== null && out.length < 25) {
    const s = m[1];
    const topM = s.match(/href=["'](viewtopic\.php\?t=\d+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (!topM) continue;
    const topic = topM[1];
    const title = decodeXml(topM[2].replace(/<[^>]+>/g, ''));
    if (!title) continue;
    const sizeM = s.match(/data-ts_text=["'](\d+)["'][^>]*>\s*<a[^>]*>([\s\S]*?)<\/a>/i) || s.match(/class=["'][^"']*tor-size[^"']*["'][^>]*data-ts_text=["'](\d+)["']/i);
    const sizeBytes = sizeM && Number(sizeM[1]) > 0 ? Number(sizeM[1]) : parseHumanSize(s);
    const seedM = s.match(/class=["'][^"']*seedmed[^"']*["'][^>]*>\s*(?:<b>)?(\d+)/i);
    const leechM = s.match(/class=["'][^"']*leechmed[^"']*["'][^>]*>\s*(?:<b>)?(\d+)/i);
    const seeders = seedM ? Number(seedM[1]) : null;
    const leechers = leechM ? Number(leechM[1]) : 0;
    const baseUrl = source?.url || 'https://rutracker.org/forum/tracker.php';
    let pageUrl = null;
    try { pageUrl = new URL(topic, baseUrl).href; } catch {}
    out.push({
      topic,
      title: text(title, 300),
      magnet: null,
      torrentUrl: null,
      url: pageUrl,
      sizeBytes,
      seeders,
      peers: seeders !== null ? seeders + leechers : null,
      sourceId: source.id,
      sourceName: source.name
    });
  }
  return out;
}

function parseNnmTrackerRows(html, source) {
  const out = [];
  const rowRe = /<tr\s+class=["']prow\d["'][^>]*>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = rowRe.exec(html)) !== null && out.length < 25) {
    const s = m[1];
    const topM = s.match(/href=["'](viewtopic\.php\?t=\d+)["'][^>]*><b>([\s\S]*?)<\/b>/i);
    if (!topM) continue;
    const topic = topM[1];
    const title = decodeXml(topM[2].replace(/<[^>]+>/g, ''));
    if (!title) continue;
    const sizeM = s.match(/<u>(\d+)<\/u>/i);
    const sizeBytes = sizeM ? Number(sizeM[1]) : null;
    const seedM = s.match(/class=["']seedmed["'][^>]*><b>(\d+)<\/b>/i);
    const leechM = s.match(/class=["']leechmed["'][^>]*><b>(\d+)<\/b>/i);
    const seeders = seedM ? Number(seedM[1]) : null;
    const leechers = leechM ? Number(leechM[1]) : 0;
    const baseUrl = source?.url || 'https://nnmclub.to/forum/tracker.php';
    let pageUrl = null;
    try {
      pageUrl = new URL(topic, baseUrl).href;
    } catch {}
    out.push({
      topic,
      title: text(title, 300),
      magnet: null,
      torrentUrl: null,
      url: pageUrl,
      sizeBytes: Number.isFinite(sizeBytes) && sizeBytes > 0 ? sizeBytes : null,
      seeders: Number.isFinite(seeders) ? seeders : null,
      peers: Number.isFinite(seeders) ? seeders + leechers : null,
      sourceId: source.id,
      sourceName: source.name
    });
  }
  return out;
}

function unwrapNnmProxy(u) {
  const s = String(u || '').trim();
  const m = s.match(/^https?:\/\/nnmstatic\.win\/forum\/image\.php\?link=(https?:\/\/.+)$/i);
  return m ? decodeXml(m[1]) : s;
}

function isAllowedStillHost(u) {
  const s = String(u || '').trim();
  if (!/^https?:\/\//i.test(s)) return false;
  if (/kinopoisk\.ru\/rating|sample_light|\.gif(\?|$)|\/smile|\/avatar|nnmstatic\.win\/forum\/images/i.test(s)) return false;
  return /(fastpic|imageban|ibb\.co|radikal|postimg|imgbox|funkyimg)/i.test(s);
}

function parseNnmTopicDetails(topicHtml) {
  const html = String(topicHtml || '');
  const magM = html.match(/href=["'](magnet:\?xt=urn:btih:[^"']+)["']/i) || html.match(/(magnet:\?xt=urn:btih:[^"'\s<]+)/i);
  const transM = html.match(/Перевод:\s*(?:<\/span>)?\s*([^<\n]{2,140})/i);
  const stills = [];
  const seenFull = new Set();
  const pushStill = (thumbUrl, fullUrl) => {
    const f = String(fullUrl || '').trim();
    const t = String(thumbUrl || f).trim();
    if (!f || !/^https?:\/\//i.test(f) || seenFull.has(f) || stills.length >= 6) return;
    seenFull.add(f);
    stills.push({ thumb: t || f, full: f });
  };

  // First pass: linked screenshot pairs <a href="FULL"><var class="postImg" title="THUMB">
  const linkedRe = /<a[^>]+href=["'](https?:\/\/[^"']+)["'][^>]*>\s*<var[^>]+class=["']postImg[^"']*["'][^>]*\btitle=["'](https?:\/\/[^"']+)["']/gi;
  let lm;
  while ((lm = linkedRe.exec(html)) !== null && stills.length < 6) {
    const href = decodeXml(lm[1]);
    const thumbRaw = decodeXml(lm[2]);
    const thumbUnwrapped = unwrapNnmProxy(thumbRaw);
    if (/\.(?:png|jpe?g|webp)(?:\?|$)/i.test(href) && isAllowedStillHost(href)) {
      pushStill(thumbUnwrapped && isAllowedStillHost(thumbUnwrapped) ? thumbUnwrapped : href, href);
    } else if (isAllowedStillHost(thumbUnwrapped) && /\/thumb\//i.test(thumbUnwrapped)) {
      pushStill(thumbUnwrapped, thumbUnwrapped.replace(/\/thumb\//i, '/big/'));
    }
  }

  // Fallback pass: plain postImg tags only when >= 3 images exist (skip standalone poster/book covers)
  if (stills.length < 2) {
    const imgMatches = [...html.matchAll(/class=["']postImg[^"']*["'][^>]*\btitle=["'](https?:\/\/[^"']+)["']/gi)]
      .map((m) => unwrapNnmProxy(decodeXml(m[1])))
      .filter((u) => isAllowedStillHost(u));
    const uniquePlain = [...new Set(imgMatches)];
    if (uniquePlain.length >= 3) {
      for (const rawUrl of uniquePlain.slice(1, 7)) {
        const upgraded = /\/thumb\//i.test(rawUrl) ? rawUrl.replace(/\/thumb\//i, '/big/') : rawUrl;
        pushStill(rawUrl, upgraded);
      }
    }
  }

  const addedM = html.replace(/<[^>]+>/g, ' ').match(/Зарегистрирован:\s*(?:&nbsp;|\s)*(\d{1,2}\s+[А-Яа-я]{3}(?:\s+\d{4})?)/i);
  return {
    magnet: magM ? decodeXml(magM[1]) : null,
    translationInfo: transM ? decodeXml(transM[1]) : '',
    stills,
    releaseAddedDate: addedM ? addedM[1].trim() : ''
  };
}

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

  // Кадры со страниц раздач убраны: там чужие фотохостинги и их заглушки вместо картинок.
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

function parseHtmlSearchItems(html, source) {
  const out = [];
  const rowRe = /<tr\s+class=["'](?:gai|tum)["'][^>]*>([\s\S]*?)<\/tr>/gi;
  let m;
  while ((m = rowRe.exec(html)) !== null && out.length < 30) {
    const row = m[1];
    const magM = row.match(/href=["'](magnet:\?xt=urn:btih:[^"']+)["']/i);
    if (!magM) continue;
    const magnetUrl = decodeXml(magM[1]);
    const titleM = row.match(/<a\s+href=["'](\/torrent\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    const title = titleM ? decodeXml(titleM[2].replace(/<[^>]+>/g, '')) : '';
    if (!title) continue;
    const pageUrl = titleM ? new URL(titleM[1], source.url).href : null;
    const sizeM = row.match(/align=["']right["'][^>]*>([^<]+(?:GB|ГБ|MB|МБ|KB|КБ|TB|ТБ)[^<]*)<\/td>/i);
    const sizeBytes = sizeM ? parseHumanSize(sizeM[1]) : null;
    const seedM = row.match(/class=["']green["'][^>]*>[\s\S]*?(\d+)/i);
    const leechM = row.match(/class=["']red["'][^>]*>[\s\S]*?(\d+)/i);
    const seeders = seedM ? Number(seedM[1]) : null;
    const peers = leechM ? Number(leechM[1]) + (seeders || 0) : seeders;
    out.push({
      title: text(title, 300),
      magnet: magnetUrl,
      torrentUrl: null,
      url: pageUrl,
      sizeBytes,
      seeders: Number.isFinite(seeders) ? seeders : null,
      peers: Number.isFinite(peers) ? peers : null,
      sourceId: source.id,
      sourceName: source.name
    });
  }
  return out;
}

function parseJsonApiItems(jsonText, source) {
  let arr;
  try {
    arr = JSON.parse(jsonText);
  } catch {
    return [];
  }
  if (!Array.isArray(arr)) return [];
  const out = [];
  for (const row of arr.slice(0, 25)) {
    const hash = String(row?.info_hash || '').trim();
    const name = text(String(row?.name || ''), 300);
    if (!/^[a-f0-9]{40}$/i.test(hash) || /^0+$/.test(hash) || !name || /no results returned/i.test(name)) continue;
    const trackers = DEFAULT_TRACKERS.map((tr) => '&tr=' + encodeURIComponent(tr)).join('');
    const magnetUrl = `magnet:?xt=urn:btih:${hash}&dn=${encodeURIComponent(name)}${trackers}`;
    const sizeBytes = Number(row.size);
    const seeders = Number(row.seeders);
    const leechers = Number(row.leechers);
    out.push({
      title: name,
      magnet: magnetUrl,
      torrentUrl: null,
      url: null,
      sizeBytes: Number.isFinite(sizeBytes) && sizeBytes > 0 ? sizeBytes : null,
      seeders: Number.isFinite(seeders) ? seeders : null,
      peers: Number.isFinite(leechers) ? leechers + (Number.isFinite(seeders) ? seeders : 0) : null,
      sourceId: source.id,
      sourceName: source.name
    });
  }
  return out;
}

function parseSolidApiItems(jsonText, source) {
  let obj;
  try {
    obj = JSON.parse(jsonText);
  } catch {
    return [];
  }
  const rows = Array.isArray(obj?.results) ? obj.results : [];
  const out = [];
  for (const row of rows.slice(0, 20)) {
    const hash = String(row?.infohash || '').trim();
    const name = text(String(row?.title || ''), 300);
    if (!/^[a-f0-9]{40}$/i.test(hash) || !name) continue;
    const trackers = DEFAULT_TRACKERS.map((tr) => '&tr=' + encodeURIComponent(tr)).join('');
    const magnetUrl = `magnet:?xt=urn:btih:${hash}&dn=${encodeURIComponent(name)}${trackers}`;
    const sizeBytes = Number(row.size);
    const seeders = Number(row.seeders ?? row.swarm?.seeders);
    const leechers = Number(row.leechers ?? row.swarm?.leechers);
    out.push({
      title: name,
      magnet: magnetUrl,
      torrentUrl: null,
      url: null,
      sizeBytes: Number.isFinite(sizeBytes) && sizeBytes > 0 ? sizeBytes : null,
      seeders: Number.isFinite(seeders) ? seeders : null,
      peers: Number.isFinite(leechers) ? leechers + (Number.isFinite(seeders) ? seeders : 0) : null,
      sourceId: source.id,
      sourceName: source.name
    });
  }
  return out;
}

function parseYtsApiItems(jsonText, source) {
  let obj;
  try {
    obj = JSON.parse(jsonText);
  } catch {
    return [];
  }
  const movies = Array.isArray(obj?.data?.movies) ? obj.data.movies : [];
  const out = [];
  for (const mv of movies.slice(0, 6)) {
    for (const tor of mv?.torrents || []) {
      const hash = String(tor?.hash || '').trim();
      if (!/^[a-f0-9]{40}$/i.test(hash)) continue;
      const name = text(`${mv.title} (${mv.year}) ${tor.quality || ''} ${String(tor.type || '').toUpperCase()} ${tor.video_codec || ''} ENG`, 300);
      const trackers = DEFAULT_TRACKERS.map((tr) => '&tr=' + encodeURIComponent(tr)).join('');
      const magnetUrl = `magnet:?xt=urn:btih:${hash}&dn=${encodeURIComponent(name)}${trackers}`;
      const sizeBytes = Number(tor.size_bytes);
      const seeders = Number(tor.seeds);
      const peers = Number(tor.peers);
      out.push({
        title: name,
        magnet: magnetUrl,
        torrentUrl: null,
        url: mv.url || null,
        sizeBytes: Number.isFinite(sizeBytes) && sizeBytes > 0 ? sizeBytes : null,
        seeders: Number.isFinite(seeders) ? seeders : null,
        peers: Number.isFinite(peers) ? peers : null,
        sourceId: source.id,
        sourceName: source.name
      });
    }
  }
  return out;
}

function scoreRelease(rel, tasteProfile, cfg = {}) {
  const t = String(rel.title || '');
  const trans = String(rel.translationInfo || '');
  const combined = `${t} ${trans}`;
  const preferSizeMode = cfg?.preferSizeMode === '4k' ? '4k' : 'compact';
  const badges = [];
  let score = 0;
  let badQuality = false;
  let lowStudio = false;
  let studioTier = 'B';

  if (/\.(exe|msi|scr|bat|cmd|ps1|vbs|apk|dmg|zip|rar|7z|iso)(\s|$)/i.test(t) || /\b(pc|repack|portable|keygen|crack|patch)\b/i.test(t)) {
    return { ...rel, qualityTag: 'BLOCKED', audioTag: '', studioLabel: '', hasRussianAudio: false, lowStudio: true, studioTier: 'low', displayTitle: t, badQuality: true, blockedExecutable: true, badges: ['Фейк / EXE'], score: -9999, tier: 'blocked' };
  }
  const { qualityTag, audioTag, studioLabel, hasRussianAudio, displayTitle } = parseQualityAndAudioFromTitle(t, trans);

  if (['TS', 'TSRip', 'TC', 'CAM'].includes(qualityTag)) {
    badQuality = true;
    badges.push(qualityTag + ' · экранка');
    score -= 100;
  }
  if (/(1xbet|pin-up|казино|ставки\s+на\s+спорт)/i.test(t)) {
    badQuality = true;
    lowStudio = true;
    badges.push('Реклама');
    score -= 90;
  }
  if (/\b(2160p|4k|uhd)\b/i.test(t)) {
    badges.push('4K');
    score += preferSizeMode === '4k' ? 45 : 14;
  } else if (/\b1080p\b/i.test(t)) {
    badges.push('1080p');
    score += preferSizeMode === 'compact' ? 30 : 18;
  } else if (/\b720p\b/i.test(t)) {
    badges.push('720p');
    score += 12;
  }
  if (/\b(web-dl|webdl|webrip|blu-?ray|bdrip|remux)\b/i.test(t)) {
    const tag = t.match(/\b(WEB-DL|WEBRip|BDRip|Blu-?Ray|Remux)\b/i)?.[1] || 'HD';
    if (!badges.includes(tag)) badges.push(tag);
    score += 15;
  }
  // Приоритет компактного размера до 5.8 ГБ (в режиме compact по умолчанию)
  if (preferSizeMode === 'compact' && Number.isFinite(rel.sizeBytes) && rel.sizeBytes > 0) {
    const gb = rel.sizeBytes / (1024 ** 3);
    if (gb >= 0.85 && gb <= 5.8) score += 38;
    else if (gb > 10) score -= 35;
  }
  // Тир-лист студий озвучки (без мусора и букмекерских релизов в топе)
  if (LOW_STUDIO_RE.test(combined) && !TIER_S_RE.test(combined) && !TIER_A_RE.test(combined)) {
    lowStudio = true;
    studioTier = 'low';
    score -= 95;
  }
  if (audioTag === 'Укр. озвучка') {
    badges.push('Укр. озвучка');
    score -= 120;
    lowStudio = true;
    studioTier = 'low';
  } else if (TIER_S_RE.test(combined) && hasRussianAudio) {
    studioTier = 'S';
    score += 125;
    badges.push(studioLabel ? `РУ Дубляж · ${studioLabel}` : 'РУ Дубляж');
  } else if (TIER_A_RE.test(combined) && hasRussianAudio) {
    studioTier = 'A';
    score += 90;
    badges.push(studioLabel ? `Озвучка · ${studioLabel}` : 'РУ MVO');
  } else if (audioTag === 'РУ + Укр') {
    badges.push('РУ + Укр');
    score += 25;
  } else if (audioTag === 'РУ Дубляж') {
    badges.push(studioLabel ? `РУ Дубляж · ${studioLabel}` : 'РУ Дубляж');
    score += lowStudio ? 0 : 48;
  } else if (audioTag === 'РУ MVO') {
    badges.push(studioLabel ? `РУ MVO · ${studioLabel}` : 'РУ MVO');
    score += lowStudio ? 0 : 42;
  } else if (audioTag === 'Авторский') {
    badges.push('Авторский');
    score += 18;
  } else if (audioTag === 'Субтитры') {
    badges.push('Субтитры');
    score -= 15;
  } else if (audioTag === 'Любительская') {
    badges.push('Любительская');
    lowStudio = true;
    studioTier = 'low';
    score -= 40;
  } else if (audioTag === 'Оригинал') {
    badges.push('Оригинал');
    score -= 20;
  } else if (hasRussianAudio) {
    badges.push(studioLabel ? `Русская озвучка · ${studioLabel}` : 'Русская озвучка');
    score += 28;
  }

  if (Number.isFinite(rel.seeders)) {
    score += Math.min(25, Math.floor(Math.log2(rel.seeders + 1) * 4));
    if (rel.seeders === 0) score -= 15;
  }
  if (tasteProfile?.weights && score > 0 && Number.isFinite(tasteProfile.weights.country)) {
    score += 0;
  }

  const tier = badQuality ? 'wait-quality' : (!lowStudio && score >= 45) ? 'recommended' : 'normal';
  return {
    ...rel,
    qualityTag,
    audioTag,
    studioLabel,
    hasRussianAudio,
    lowStudio,
    studioTier,
    displayTitle,
    badQuality,
    badges,
    score,
    tier
  };
}

async function search({
  profile,
  title = '',
  originalTitle = '',
  imdbId = '',
  year = null,
  seasonNumber = null,
  kind = 'Фильм',
  hideBadQuality = null,
  russianOnly = null,
  includeNonRussian = false,
  tasteProfile = null,
  fetcher = fetch
}) {
  const cfg = loadConfig(profile);
  const filterBad = typeof hideBadQuality === 'boolean' ? hideBadQuality : cfg.hideBadQuality;
  const filterNonRu = includeNonRussian ? false : (typeof russianOnly === 'boolean' ? russianOnly : cfg.russianOnly);
  const webSources = cfg.sources.filter((s) => s.type === 'web' && s.enabled).map(maskSource);
  const searchSources = cfg.sources.filter((s) => s.enabled && ['bah-proxy-torrents', 'nnm-search', 'rutracker-search', 'torznab', 'rss', 'html-search', 'json-api', 'solid-api', 'yts-api'].includes(s.type));

  if (!searchSources.length) {
    return {
      releases: [],
      badQualityReleases: [],
      hiddenBadCount: 0,
      hiddenNonRuCount: 0,
      activeSearchSources: 0,
      webSources,
      errors: []
    };
  }

  const ruQuery = text(String(title || '').replace(/[:—–]/g, ' ').replace(/\s+/g, ' '), 120);
  const enQuery = text(String(originalTitle || title || '').replace(/[:—–]/g, ' ').replace(/\s+/g, ' '), 120);
  const query = text(title || originalTitle, 180);
  const signal = AbortSignal.timeout(8000);
  const errors = [];

  const stopWords = new Set(['part', 'three', 'two', 'four', 'five', 'one', 'further', 'adventures', 'mis', 'the', 'and', 'часть', 'третья', 'вторая', 'фильм', 'новые', 'похождения']);
  const matchTitleYear = (hay, yrFilter) => {
    if (/\b(pc|repack|portable|mp3|flac|audiobook|аудиокнига|учебник|игра|ost|soundtrack|trailer|teaser|sample)\b/i.test(hay)) return false;
    const yrM = hay.match(/\b(19\d{2}|20\d{2})\b/);
    if (yrFilter && yrM && Math.abs(Number(yrM[1]) - Number(yrFilter)) > 1) return false;
    const ruToks = ruQuery.toLowerCase().split(/\s+/).filter((w) => w.length >= 3 && !stopWords.has(w));
    const enToks = enQuery.toLowerCase().split(/\s+/).filter((w) => w.length >= 3 && !stopWords.has(w));
    const matchRu = ruToks.length > 0 && ruToks.filter((tk) => hay.includes(tk)).length >= Math.min(2, ruToks.length);
    const matchEn = enToks.length > 0 && enToks.filter((tk) => hay.includes(tk)).length >= Math.min(2, enToks.length);
    return matchRu || matchEn;
  };

  const resultsPerSource = await Promise.all(
    searchSources.map(async (src) => {
      try {
        let reqUrl = src.url;
        if (src.type === 'bah-proxy-torrents') {
          const queries = [...new Set([ruQuery, enQuery].filter((x) => x && x.length >= 2))];
          const collected = [];
          const seenMag = new Set();
          for (const qTry of queries.slice(0, 2)) {
            const urlP = (src.url.includes('{query}')
              ? src.url.replace('{query}', encodeURIComponent(qTry))
              : `${src.url}${src.url.includes('?') ? '&' : '?'}q=${encodeURIComponent(qTry)}`) + (year ? `&year=${encodeURIComponent(String(year))}` : '');
            const rp = await fetcher(urlP, {
              headers: { Accept: 'application/json', 'User-Agent': 'BAH-STREAM/22' },
              signal: AbortSignal.timeout(9500)
            });
            if (!rp.ok) {
              errors.push(`${src.name}: HTTP ${rp.status}`);
              continue;
            }
            const jp = await rp.json();
            const arr = Array.isArray(jp?.results) ? jp.results : [];
            for (const it of arr) {
              if (!it?.magnet || !matchTitleYear(String(it.title || '').toLowerCase(), year)) continue;
              const hm = String(it.magnet).match(/urn:btih:([a-f0-9]{40}|[a-z2-7]{32})/i);
              const mk = hm ? hm[1].toLowerCase() : String(it.title || '').toLowerCase();
              if (seenMag.has(mk)) continue;
              seenMag.add(mk);
              const voices = Array.isArray(it.voices) ? it.voices.filter(Boolean).join(', ') : '';
              collected.push({
                title: text(it.title, 300),
                magnet: it.magnet,
                torrentUrl: null,
                url: /^https?:\/\//i.test(String(it.url || '')) ? it.url : null,
                sizeBytes: Number.isFinite(Number(it.sizeBytes)) && Number(it.sizeBytes) > 0 ? Number(it.sizeBytes) : null,
                seeders: Number.isFinite(Number(it.seeders)) ? Number(it.seeders) : 0,
                peers: Number.isFinite(Number(it.peers)) ? Number(it.peers) : 0,
                sourceId: src.id,
                sourceName: text(it.sourceName || 'RuTracker', 40),
                translationInfo: voices
              });
            }
            if (collected.length >= 16) break;
          }
          return collected;
        }
        if (src.type === 'nnm-search') {
          const runNnm = async (qVal) => {
            const urlN = src.url.includes('{query}')
              ? src.url.replace('{query}', encodeURIComponent(qVal))
              : `${src.url}${src.url.includes('?') ? '&' : '?'}nm=${encodeURIComponent(qVal)}`;
            const rn = await fetcher(urlN, {
              headers: { Accept: 'text/html,*/*', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
              redirect: 'follow',
              signal: AbortSignal.timeout(6500)
            });
            if (!rn.ok) return [];
            const html = typeof rn.arrayBuffer === 'function'
              ? decodeXmlBytes(Buffer.from(await rn.arrayBuffer()), rn.headers?.get?.('content-type') || 'charset=windows-1251')
              : await rn.text();
            return parseNnmTrackerRows(html, src).filter((it) => matchTitleYear(it.title.toLowerCase(), year));
          };

          const queries = [];
          const hasSeason = Number.isInteger(seasonNumber) && seasonNumber > 0;
          const sPad = hasSeason ? String(seasonNumber).padStart(2, '0') : '';
          if (/[а-яё]/i.test(ruQuery)) {
            const ruWords = ruQuery.split(/\s+/).filter((w) => w.length >= 3 && !stopWords.has(w.toLowerCase()));
            const shortRu = ruWords.slice(0, 2).join(' ');
            const tailRu = ruWords.length >= 3 ? ruWords.slice(-2).join(' ') : '';
            if (hasSeason && shortRu) queries.push(`${shortRu} ${seasonNumber} сезон`);
            if (year && shortRu) queries.push(`${shortRu} ${year}`);
            if (ruQuery) queries.push(ruQuery);
            if (tailRu && tailRu.toLowerCase() !== shortRu.toLowerCase()) queries.push(tailRu);
          }
          if (enQuery && enQuery.toLowerCase() !== ruQuery.toLowerCase()) {
            const enWords = enQuery.split(/\s+/).filter((w) => w.length >= 3 && !stopWords.has(w.toLowerCase()));
            const shortEn = enWords.slice(0, 2).join(' ');
            const tailEn = enWords.length >= 3 ? enWords.slice(-2).join(' ') : '';
            if (hasSeason && shortEn) queries.push(`${shortEn} S${sPad}`);
            if (year && shortEn) queries.push(`${shortEn} ${year}`);
            else queries.push(enQuery);
            if (tailEn && tailEn.toLowerCase() !== shortEn.toLowerCase()) queries.push(tailEn);
          }
          let candidates = [];
          const seenTopics = new Set();
          for (const qTry of [...new Set(queries)].slice(0, 4)) {
            const batch = await runNnm(qTry);
            for (const row of batch) {
              if (!seenTopics.has(row.topic)) {
                seenTopics.add(row.topic);
                candidates.push(row);
              }
            }
            if (candidates.length >= 4) break;
          }
          candidates.sort((a, b) => (b.seeders || 0) - (a.seeders || 0));
          const topRows = candidates.slice(0, 4);
          const enriched = await Promise.all(
            topRows.map(async (row) => {
              if (!row.url) return row;
              try {
                const tr = await fetcher(row.url, {
                  headers: { Accept: 'text/html,*/*', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
                  redirect: 'follow',
                  signal: AbortSignal.timeout(6000)
                });
                if (!tr.ok) return row;
                const thtml = typeof tr.arrayBuffer === 'function'
                  ? decodeXmlBytes(Buffer.from(await tr.arrayBuffer()), tr.headers?.get?.('content-type') || 'charset=windows-1251')
                  : await tr.text();
                const info = parseNnmTopicDetails(thtml);
                return { ...row, magnet: info.magnet || row.magnet, translationInfo: info.translationInfo || '' };
              } catch {
                return row;
              }
            })
          );
          return enriched.filter((r) => Boolean(r.magnet));
        }
        if (src.type === 'rutracker-search') {
          const rawCookie = String(src.apiKey || '').trim();
          const cookieHeader = rawCookie
            ? (rawCookie.includes('bb_session=') ? rawCookie : `bb_session=${rawCookie}`)
            : '';
          const qTry = ruQuery || enQuery;
          const urlR = src.url.includes('{query}')
            ? src.url.replace('{query}', encodeURIComponent(qTry))
            : `${src.url}${src.url.includes('?') ? '&' : '?'}nm=${encodeURIComponent(qTry)}`;
          const headers = { Accept: 'text/html,*/*', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' };
          if (cookieHeader) headers.Cookie = cookieHeader;
          const rr = await fetcher(urlR, { headers, redirect: 'follow', signal: AbortSignal.timeout(6500) });
          if (rr.status === 403 || rr.status === 401 || /login\.php/i.test(String(rr.url || ''))) {
            errors.push(`${src.name}: требуется вход — укажи куку bb_session в Источниках`);
            return [];
          }
          if (!rr.ok) {
            errors.push(`${src.name}: HTTP ${rr.status}`);
            return [];
          }
          const html = typeof rr.arrayBuffer === 'function'
            ? decodeXmlBytes(Buffer.from(await rr.arrayBuffer()), rr.headers?.get?.('content-type') || 'charset=windows-1251')
            : await rr.text();
          if (/id=["']login-form-full["']|name=["']login_password["']/i.test(html) && !/hl-tr/i.test(html)) {
            errors.push(`${src.name}: требуется вход — укажи куку bb_session в Источниках`);
            return [];
          }
          const rows = parseRuTrackerRows(html, src).filter((it) => matchTitleYear(it.title.toLowerCase(), year));
          rows.sort((a, b) => (b.seeders || 0) - (a.seeders || 0));
          const topRt = rows.slice(0, 4);
          const enrichedRt = await Promise.all(
            topRt.map(async (row) => {
              if (!row.url) return row;
              try {
                const tr = await fetcher(row.url, { headers, redirect: 'follow', signal: AbortSignal.timeout(6000) });
                if (!tr.ok) return row;
                const thtml = typeof tr.arrayBuffer === 'function'
                  ? decodeXmlBytes(Buffer.from(await tr.arrayBuffer()), tr.headers?.get?.('content-type') || 'charset=windows-1251')
                  : await tr.text();
                const magM = thtml.match(/href=["'](magnet:\?xt=urn:btih:[^"']+)["']/i);
                return magM ? { ...row, magnet: decodeXml(magM[1]) } : row;
              } catch {
                return row;
              }
            })
          );
          return enrichedRt.filter((r) => Boolean(r.magnet));
        }
        if (src.type === 'html-search') {
          const runHtml = async (qVal) => {
            const urlH = src.url.includes('{query}') ? src.url.replace('{query}', encodeURIComponent(qVal)) : src.url.replace(/\/+$/, '') + '/' + encodeURIComponent(qVal);
            const rh = await fetcher(urlH, {
              headers: { Accept: 'text/html,*/*', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
              redirect: 'follow',
              signal: AbortSignal.timeout(5500)
            });
            if (!rh.ok) return [];
            const bh = typeof rh.arrayBuffer === 'function' ? decodeXmlBytes(Buffer.from(await rh.arrayBuffer()), rh.headers?.get?.('content-type') || '') : await rh.text();
            return parseHtmlSearchItems(bh, src).filter((it) => matchTitleYear(it.title.toLowerCase(), year));
          };
          const hasSeasonH = Number.isInteger(seasonNumber) && seasonNumber > 0;
          const sPadH = hasSeasonH ? String(seasonNumber).padStart(2, '0') : '';
          const primaryQ = /[а-яё]/i.test(ruQuery)
            ? (hasSeasonH ? `${ruQuery} ${seasonNumber} сезон` : ruQuery)
            : (hasSeasonH ? `${enQuery} S${sPadH}` : enQuery);
          let items = await runHtml(primaryQ);
          if (!items.length && hasSeasonH && /[а-яё]/i.test(ruQuery)) {
            items = await runHtml(ruQuery);
          }
          if (!items.length && /[а-яё]/i.test(ruQuery)) {
            const ruWordsH = ruQuery.split(/\s+/).filter((w) => w.length >= 3 && !stopWords.has(w.toLowerCase()));
            if (ruWordsH.length >= 3) {
              items = await runHtml(ruWordsH.slice(-2).join(' '));
            }
          }
          if (!items.length && enQuery && enQuery.toLowerCase() !== primaryQ.toLowerCase()) {
            items = await runHtml(hasSeasonH ? `${enQuery} S${sPadH}` : enQuery);
            if (!items.length) {
              const enWordsH = enQuery.split(/\s+/).filter((w) => w.length >= 3 && !stopWords.has(w.toLowerCase()));
              const shortEn = enWordsH.slice(0, 2).join(' ') + (year ? ' ' + year : '');
              items = await runHtml(shortEn);
              if (!items.length && enWordsH.length >= 3) {
                items = await runHtml(enWordsH.slice(-2).join(' '));
              }
            }
          }
          return items;
        }
        if (src.type === 'solid-api' || src.type === 'yts-api') {
          const qVal = (originalTitle && !/[а-яё]/i.test(originalTitle) ? enQuery : enQuery || ruQuery);
          const qPlus = encodeURIComponent(qVal).replace(/%20/g, '+');
          reqUrl = src.url.includes('{query}') ? src.url.replace('{query}', qPlus) : `${src.url}${src.url.includes('?') ? '&' : '?'}q=${qPlus}`;
        } else if (src.type === 'json-api') {
          const qVal = (originalTitle && !/[а-яё]/i.test(originalTitle) ? enQuery : enQuery || ruQuery);
          const qPlus = encodeURIComponent(qVal).replace(/%20/g, '+');
          reqUrl = src.url.includes('{query}') ? src.url.replace('{query}', qPlus) : `${src.url}${src.url.includes('?') ? '&' : '?'}q=${qPlus}`;
        } else {
          const u = new URL(src.url);
          if (src.type === 'torznab') {
            if (!u.searchParams.has('t')) u.searchParams.set('t', kind === 'Сериал' ? 'tvsearch' : 'movie');
            if (imdbId && /^tt\d{6,10}$/.test(imdbId)) u.searchParams.set('imdbid', imdbId.replace(/^tt/, ''));
            if (query) u.searchParams.set('q', year ? `${query} ${year}` : query);
            if (src.apiKey) u.searchParams.set('apikey', src.apiKey);
          }
          reqUrl = u.href;
        }

        const res = await fetcher(reqUrl, {
          headers: {
            Accept: src.type === 'json-api' ? 'application/json' : src.type === 'html-search' ? 'text/html,*/*' : 'application/rss+xml, application/xml, text/xml',
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
          },
          redirect: 'follow',
          signal
        });
        if (!res.ok) {
          errors.push(`${src.name}: HTTP ${res.status}`);
          return [];
        }
        const len = Number(res.headers?.get?.('content-length') || 0);
        if (len > MAX_XML) {
          errors.push(`${src.name}: превышен лимит ответа`);
          return [];
        }
        let bodyText;
        if (typeof res.arrayBuffer === 'function') {
          const rawBuf = Buffer.from(await res.arrayBuffer());
          if (rawBuf.length > MAX_XML) {
            errors.push(`${src.name}: превышен лимит ответа`);
            return [];
          }
          bodyText = decodeXmlBytes(rawBuf, res.headers?.get?.('content-type') || '');
        } else {
          bodyText = await res.text();
          if (bodyText.length > MAX_XML) {
            errors.push(`${src.name}: превышен лимит ответа`);
            return [];
          }
        }

        if (src.type === 'html-search') {
          const items = parseHtmlSearchItems(bodyText, src);
          const qToks = [ruQuery, enQuery].join(' ').toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
          return items.filter((it) => {
            const hay = it.title.toLowerCase();
            if (/\b(pc|repack|portable|mp3|flac|audiobook|аудиокнига|учебник|игра)\b/i.test(hay)) return false;
            return !qToks.length || qToks.some((tok) => hay.includes(tok));
          });
        }
        if (src.type === 'solid-api') {
          const items = parseSolidApiItems(bodyText, src);
          const reqTokens = enQuery.toLowerCase().split(/\s+/).filter((w) => w.length >= 3 && w !== 'the' && w !== 'and');
          return items.filter((it) => {
            const hay = it.title.toLowerCase();
            if (/\b(trailer|teaser|sample|soundtrack|ost)\b/i.test(hay)) return false;
            const yrM = hay.match(/\b(19\d{2}|20\d{2})\b/);
            if (year && yrM && Math.abs(Number(yrM[1]) - Number(year)) > 1) return false;
            return !reqTokens.length || reqTokens.filter((t) => hay.includes(t)).length >= Math.min(2, reqTokens.length);
          });
        }
        if (src.type === 'yts-api') {
          const items = parseYtsApiItems(bodyText, src);
          return items.filter((it) => {
            const hay = it.title.toLowerCase();
            const yrM = hay.match(/\b(19\d{2}|20\d{2})\b/);
            if (year && yrM && Math.abs(Number(yrM[1]) - Number(year)) > 1) return false;
            return true;
          });
        }
        if (src.type === 'json-api') {
          const items = parseJsonApiItems(bodyText, src);
          const reqTokens = enQuery.toLowerCase().split(/\s+/).filter((w) => w.length >= 3 && w !== 'the' && w !== 'and');
          return items.filter((it) => {
            const hay = it.title.toLowerCase();
            if (/\btelevision\b|\bthree-part\b|\bs0?\d+e0?\d+\b/i.test(hay) && kind === 'Фильм') return false;
            const yrM = hay.match(/\b(19\d{2}|20\d{2})\b/);
            if (year && yrM && Math.abs(Number(yrM[1]) - Number(year)) > 1) return false;
            if (year && Number(year) >= 2025 && !yrM) return false;
            return !reqTokens.length || reqTokens.filter((t) => hay.includes(t)).length >= Math.min(2, reqTokens.length);
          });
        }
        let items = parseXmlItems(bodyText, src);
        if (src.type === 'rss' && query) {
          const qTokens = query.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
          const origTokens = originalTitle.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
          items = items.filter((it) => {
            const hay = it.title.toLowerCase();
            return (
              (qTokens.length && qTokens.every((tok) => hay.includes(tok))) ||
              (origTokens.length && origTokens.every((tok) => hay.includes(tok)))
            );
          });
        }
        return items;
      } catch (err) {
        errors.push(`${src.name}: ${err.message || err}`);
        return [];
      }
    })
  );

  // Deduplicate by info_hash
  const seenHashes = new Set();
  const rawReleases = [];
  for (const batch of resultsPerSource) {
    for (const r of batch) {
      const h = extractInfoHash(r.magnet);
      if (h && seenHashes.has(h)) continue;
      if (h) seenHashes.add(h);
      rawReleases.push(r);
    }
  }

  const scored = rawReleases.map((r) => scoreRelease(r, tasteProfile, cfg));
  let hiddenBadCount = 0;
  let hiddenNonRuCount = 0;
  const visible = [];
  const visibleLow = [];
  const badQualityReleases = [];
  for (const r of scored) {
    if (r.blockedExecutable) {
      hiddenBadCount++;
      continue;
    }
    if (filterNonRu && !r.hasRussianAudio) {
      hiddenNonRuCount++;
      continue;
    }
    if (r.badQuality) {
      badQualityReleases.push(r);
      if (filterBad) {
        hiddenBadCount++;
        continue;
      }
    }
    if (r.lowStudio) visibleLow.push(r);
    else visible.push(r);
  }
  visible.sort((a, b) => b.score - a.score || (b.seeders || 0) - (a.seeders || 0));
  visibleLow.sort((a, b) => b.score - a.score || (b.seeders || 0) - (a.seeders || 0));
  badQualityReleases.sort((a, b) => b.score - a.score || (b.seeders || 0) - (a.seeders || 0));
  // Если есть хоть один релиз Тира S/A/B — любительские/слабые студии (lowStudio) не подсовываем в топ
  const finalVisible = visible.length ? visible : visibleLow;

  return {
    releases: finalVisible.slice(0, 40),
    badQualityReleases: badQualityReleases.slice(0, 8),
    hiddenBadCount,
    hiddenNonRuCount,
    russianOnly: filterNonRu,
    preferSizeMode: cfg.preferSizeMode || 'compact',
    activeSearchSources: searchSources.length,
    webSources,
    errors
  };
}

const normTitle = (s) =>
  String(s || '')
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

const QUALITY_RANK = { '': 0, CAM: 1, TC: 2, TS: 2, TSRip: 2, '720p': 3, '1080p': 4, 'WEB-DL': 5, BDRip: 6, '4K': 7 };

async function scanNewReleases({ profile, db, fetcher = fetch, alive = () => true, force = false, now = new Date() }) {
  if (!profile || !db) return { changed: false, updated: 0, scanned: 0, changedTitles: [], ruDubReadyTitles: [], status: 'skipped' };
  const cfg = loadConfig(profile);
  const rssSources = cfg.sources.filter((s) => s.enabled && (s.type === 'torznab' || s.type === 'rss'));
  const hasAnySearch = cfg.sources.some((s) => s.enabled && ['bah-proxy-torrents', 'nnm-search', 'rutracker-search', 'html-search', 'torznab', 'rss'].includes(s.type));
  if (!hasAnySearch) return { changed: false, updated: 0, scanned: 0, changedTitles: [], ruDubReadyTitles: [], status: 'no-active-sources' };

  const snap = db.load();
  if (!snap?.items?.length) return { changed: false, updated: 0, scanned: 0, changedTitles: [], ruDubReadyTitles: [], status: 'empty-catalog' };

  const cacheFile = path.join(profile, 'auto-refresh.json');
  const cacheObj = readJsonSafe(cacheFile) || {};
  const nowMs = (now instanceof Date ? now : new Date(now)).getTime();
  const hasWaitingRu = snap.items.some((x) => x.waitRuAudio === true && !x.watched);
  const isFeedFresh = !force && !hasWaitingRu && cacheObj.lastKeylessSuccess && (nowMs - Date.parse(cacheObj.lastKeylessSuccess)) >= 0 && (nowMs - Date.parse(cacheObj.lastKeylessSuccess)) < 6 * 3600 * 1000;
  if (isFeedFresh) {
    return { changed: false, updated: 0, scanned: 0, changedTitles: [], ruDubReadyTitles: [], status: 'cached' };
  }

  const itemsFound = [];
  for (const src of rssSources) {
    if (!alive()) break;
    try {
      const res = await fetcher(src.url, {
        headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
        redirect: 'follow',
        signal: AbortSignal.timeout(8000)
      });
      if (!res.ok) continue;
      let xml;
      if (typeof res.arrayBuffer === 'function') {
        const buf = Buffer.from(await res.arrayBuffer());
        if (buf.length > MAX_XML) continue;
        xml = decodeXmlBytes(buf, res.headers?.get?.('content-type') || '');
      } else {
        xml = await res.text();
        if (xml.length > MAX_XML) continue;
      }
      itemsFound.push(...parseXmlItems(xml, src));
    } catch {}
  }

  let updated = 0;
  const changedTitles = [];
  const ruDubReadyTitles = [];
  const noteChanged = (x) => {
    const t = x.localizedTitle || x.title;
    if (t && !changedTitles.includes(t) && changedTitles.length < 10) changedTitles.push(t);
  };
  const nowIso = (now instanceof Date ? now : new Date(now)).toISOString();
  // Новинка — фильм этого или прошлого года либо то, что ждут в избранном. «Книга джунглей» 2016 года новинкой не бывает.
  const isNews = (x) => Number(x.year) >= Number(nowIso.slice(0, 4)) - 1 || (x.favorite && !x.watched);
  for (const rel of itemsFound) {
    const { qualityTag, audioTag, studioLabel, hasRussianAudio } = parseQualityAndAudioFromTitle(rel.title);
    if (!qualityTag && !audioTag) continue;
    const hay = normTitle(rel.title);
    const yrMatch = String(rel.title).match(/\b(19\d{2}|20\d{2})\b/);
    const relYear = yrMatch ? Number(yrMatch[1]) : null;
    for (const x of snap.items) {
      if (x.year && relYear && Math.abs(Number(x.year) - relYear) > 1) continue;
      const titles = [x.localizedTitle, x.title, x.originalTitle]
        .map(normTitle)
        .filter((t) => t.length >= 4);
      if (!titles.some((t) => hay.includes(t))) continue;
      const curRank = QUALITY_RANK[x.videoQuality] || 0;
      const newRank = QUALITY_RANK[qualityTag] || 0;
      let changedItem = false;
      if (qualityTag && (newRank > curRank || !x.videoQuality)) {
        x.videoQuality = qualityTag;
        if (isNews(x) && ['WEB-DL', '1080p', 'BDRip', '4K'].includes(qualityTag)) x.newReleaseAt = nowIso;
        changedItem = true;
      }
      const nextAudio = studioLabel && audioTag ? `${audioTag} · ${studioLabel}` : audioTag;
      if (hasRussianAudio && nextAudio && (!x.audioLabel || (audioTag === 'РУ Дубляж' && !String(x.audioLabel).includes('Дубляж')))) {
        x.audioLabel = nextAudio;
        changedItem = true;
      }
      if (x.waitRuAudio && hasRussianAudio) {
        x.waitRuAudio = false;
        x.ruDubReadyAt = nowIso;
        x.newReleaseAt = nowIso;
        const nm = x.localizedTitle || x.title;
        if (nm && !ruDubReadyTitles.includes(nm)) ruDubReadyTitles.push(nm);
        changedItem = true;
      }
      if (changedItem) {
        updated++;
        if (isNews(x) && !x.watched) noteChanged(x);
      }
    }
  }

  // Проверяем карточки в ожидании русской озвучки (до 5 за цикл)
  const waitingRu = snap.items.filter((x) => x.waitRuAudio === true && !x.watched).slice(0, 5);
  for (const x of waitingRu) {
    if (!alive()) break;
    try {
      const sr = await search({
        profile,
        title: x.localizedTitle || x.title,
        originalTitle: x.originalTitle || '',
        year: x.year || null,
        kind: x.kind || 'Фильм',
        hideBadQuality: false,
        russianOnly: true,
        tasteProfile: snap.tasteProfile || null,
        fetcher
      });
      const best = sr.releases?.[0] || sr.badQualityReleases?.[0];
      if (best && best.hasRussianAudio) {
        x.waitRuAudio = false;
        x.ruDubReadyAt = nowIso;
        x.newReleaseAt = nowIso;
        if (best.qualityTag && !x.videoQuality) x.videoQuality = best.qualityTag;
        x.audioLabel = best.studioLabel && best.audioTag ? `${best.audioTag} · ${best.studioLabel}` : (best.audioTag || 'Русская озвучка');
        const nm = x.localizedTitle || x.title;
        if (nm && !ruDubReadyTitles.includes(nm)) ruDubReadyTitles.push(nm);
        updated++;
        noteChanged(x);
      }
    } catch {}
  }

  if (updated > 0 && alive()) {
    db.save(snap, snap.revision);
  }
  return { changed: updated > 0, updated, scanned: itemsFound.length, changedTitles, ruDubReadyTitles, status: 'ok' };
}

function enqueueRelease({ db, release, itemId = null }) {
  if (!db) throw Error('Catalog DB unavailable');
  if (!release || typeof release.magnet !== 'string' || !release.magnet.trim()) {
    throw Error('У выбранной раздачи нет magnet-ссылки (используй «Импорт .torrent»)');
  }
  const parsed = magnet.parse(release.magnet.trim());
  const snap = db.load();
  if (!snap) throw Error('Catalog unavailable');

  const already = snap.queue.find((q) => {
    try {
      const p = magnet.parse(q);
      return magnet.same(p, parsed);
    } catch {
      return false;
    }
  });
  if (already) {
    return { existing: true, added: false, magnet: already };
  }

  const raw = release.magnet.trim();
  snap.queue.push(raw);
  snap.queueLinks = [
    ...(snap.queueLinks || []),
    {
      magnet: raw,
      itemId: itemId && snap.items.some((x) => x.id === itemId) ? itemId : null,
      addedAt: new Date().toISOString()
    }
  ];
  db.save(snap, snap.revision);
  return { added: true, existing: false, magnet: raw };
}

module.exports = {
  DEFAULT_SOURCES,
  list,
  addSource,
  removeSource,
  toggleSource,
  decodeXmlBytes,
  parseQualityAndAudioFromTitle,
  parseNnmTrackerRows,
  parseRuTrackerRows,
  parseNnmTopicDetails,
  parseHtmlSearchItems,
  parseJsonApiItems,
  parseSolidApiItems,
  parseYtsApiItems,
  parseXmlItems,
  scoreRelease,
  search,
  fetchStills,
  fetchSeriesSeasons,
  checkTrackedSeriesSeasons,
  scanNewReleases,
  enqueueRelease
};
