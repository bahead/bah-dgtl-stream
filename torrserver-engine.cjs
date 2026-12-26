'use strict';

const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const net = require('node:net');
const { Readable } = require('node:stream');
const { spawn, execFile } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

const os = require('node:os');
function resolveBundledFile(name, legacyPath = '') {
  const candidates = [
    process.resourcesPath ? path.join(process.resourcesPath, 'bin', 'torrserver', name) : '',
    path.join(__dirname, 'bin', 'torrserver', name),
    legacyPath
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || candidates[0];
}
function torrServerBinaryName() {
  if (process.platform === 'darwin') return process.arch === 'arm64' ? 'TorrServer-darwin-arm64' : 'TorrServer-darwin-amd64';
  if (process.platform === 'linux') return process.arch === 'arm64' ? 'TorrServer-linux-arm64' : 'TorrServer-linux-amd64';
  return 'TorrServer-windows-amd64.exe';
}
function resolveMediaTool(tool) {
  if (process.platform === 'win32') {
    return path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', tool + '.exe');
  }
  const list = [`/opt/homebrew/bin/${tool}`, `/usr/local/bin/${tool}`, `/usr/bin/${tool}`];
  return list.find((p) => fs.existsSync(p)) || tool;
}
const DEFAULT_TORRSERVER_EXE = resolveBundledFile(
  torrServerBinaryName(),
  process.platform === 'win32' ? 'E:/temp/BAH-STREAM-AUTO-REFRESH-20261211/engine-torrserver/TorrServer-windows-amd64.exe' : ''
);
const DEFAULT_TORRSERVER_MANIFEST = resolveBundledFile(
  'manifest.json',
  process.platform === 'win32' ? 'E:/temp/BAH-STREAM-AUTO-REFRESH-20261211/engine-torrserver/manifest.json' : ''
);
const DEFAULT_FFPROBE = resolveMediaTool('ffprobe');
const DEFAULT_FFMPEG = resolveMediaTool('ffmpeg');

const VIDEO_RE = /\.(mp4|m4v|mkv|webm|mov|avi|ts|m2ts)$/i;
const NATIVE_VIDEO_CODECS = new Set(['h264', 'vp8', 'vp9', 'av1']);
const NATIVE_AUDIO_CODECS = new Set(['aac', 'mp3', 'opus', 'vorbis', 'flac']);

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}

function verifyBinaryIntegrity(exePath, manifestPath = DEFAULT_TORRSERVER_MANIFEST) {
  if (!fs.existsSync(exePath)) {
    throw Error('TorrServer не найден: ' + exePath);
  }
  if (process.platform !== 'win32') {
    try { fs.chmodSync(exePath, 0o755); } catch {}
  }
  if (!fs.existsSync(manifestPath)) return;
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const base = path.basename(exePath);
  const expected = manifest?.sha256ByFile?.[base] || (manifest?.file === base ? manifest?.sha256 : '');
  if (!expected) return;
  const hash = createHash('sha256').update(fs.readFileSync(exePath)).digest('hex').toLowerCase();
  if (hash !== String(expected).toLowerCase()) {
    throw Error('Контрольная сумма TorrServer не совпадает с manifest.json');
  }
}

function assertBudgetOk(budget) {
  if (!budget || typeof budget.status !== 'function') return;
  const st = budget.status();
  if (st?.blocked || st?.hardBlocked || (Number.isFinite(st?.remainingBytes) && st.remainingBytes <= 0)) {
    throw Error('Превышен лимит сетевого трафика. Продолжи после сброса квоты или измени лимит в настройках.');
  }
}

function bencodeSkipOrReadInfoHash(buf) {
  // Fallback: если upload вернул hash, используем его; иначе читаем name/info из ответа TorrServer.
  return typeof buf === 'string' ? buf : '';
}

function parseBtih(magnet) {
  const m = String(magnet || '').match(/xt=urn:btih:([a-fA-F0-9]{40}|[a-zA-Z2-7]{32})/i);
  return m ? m[1].toLowerCase() : '';
}

function pickVideoFile(fileStats, requestedIndex, seasonNumber = null, episodeNumber = null) {
  const files = Array.isArray(fileStats) ? fileStats : [];
  if (!files.length) return null;
  if (Number.isInteger(requestedIndex)) {
    const exact = files.find((f) => Number(f.id) === requestedIndex);
    if (exact) return exact;
  }
  const videos = files
    .filter((f) => VIDEO_RE.test(f.path || '') && !/sample/i.test(f.path || ''))
    .sort((a, b) => (Number(b.length) || 0) - (Number(a.length) || 0));
  if (videos.length && Number.isInteger(episodeNumber) && episodeNumber > 0) {
    const ep = String(episodeNumber).padStart(2, '0');
    const byName = videos.slice().sort((a, b) => String(a.path || '').localeCompare(String(b.path || ''), 'ru', { numeric: true }));
    if (Number.isInteger(seasonNumber) && seasonNumber > 0) {
      const se = String(seasonNumber).padStart(2, '0');
      const reSE = new RegExp(`(?:s0?${seasonNumber}[._\\s-]*e0?${episodeNumber}|s${se}e${ep}|\\b${seasonNumber}x${ep}\\b)`, 'i');
      const hitSE = byName.find((f) => reSE.test(String(f.path || '')));
      if (hitSE) return hitSE;
    }
    const reEp = new RegExp(`(?:\\be0?${episodeNumber}\\b|\\be${ep}\\b|(?:^|[\\s._\\-\\[\\(])0?${episodeNumber}(?:[\\s._\\-\\]\\)]|серия|$))`, 'i');
    const hitEp = byName.find((f) => reEp.test(String(f.path || '').split(/[\\/]/).pop() || ''));
    if (hitEp) return hitEp;
    if (episodeNumber >= 1 && episodeNumber <= byName.length) return byName[episodeNumber - 1];
  }
  if (videos.length) {
    if (Number.isInteger(requestedIndex) && requestedIndex >= 1 && requestedIndex <= files.length) {
      const byOneBased = files[requestedIndex - 1];
      if (byOneBased && VIDEO_RE.test(byOneBased.path || '')) return byOneBased;
    }
    return videos[0];
  }
  return [...files].sort((a, b) => (Number(b.length) || 0) - (Number(a.length) || 0))[0];
}

function labelAudioTrack(t, idx) {
  const langMap = { rus: 'Русский', ru: 'Русский', eng: 'English', en: 'English', ukr: 'Украинский', uk: 'Украинский', jpn: 'Японский', ja: 'Японский' };
  const langKey = String(t.language || '').toLowerCase();
  const lang = langMap[langKey] || (t.language ? t.language.toUpperCase() : '');
  const title = (t.title || '').trim();
  const ch = t.channels ? `${t.channels === 6 ? '5.1' : t.channels === 8 ? '7.1' : t.channels + '.0'}` : '';
  const parts = [lang, title].filter(Boolean);
  if (!parts.length) parts.push(`Дорожка ${idx + 1}`);
  const codec = t.codec ? t.codec.toUpperCase() : '';
  const extra = [codec, ch].filter(Boolean).join(' ');
  return extra ? `${parts.join(' · ')} (${extra})` : parts.join(' · ');
}

function createTorrServerEngine({
  db,
  media,
  profile,
  budget,
  catalogDbPath,
  isolatedLoopback = false,
  torrServerExe = DEFAULT_TORRSERVER_EXE,
  torrServerManifest = DEFAULT_TORRSERVER_MANIFEST,
  ffprobeExe = DEFAULT_FFPROBE,
  ffmpegExe = DEFAULT_FFMPEG
} = {}) {
  const sessions = new Map();
  const probeCache = new Map();
  // Скачанные куски фильма лежат на диске и переживают перезапуск: второй раз не качаем.
  const cacheDir = process.env.BAH_STREAM_CACHE || (fs.existsSync('E:/Cache') ? 'E:/Cache/BAH-STREAM/torrents' : path.join(profile || process.cwd(), 'torrents-cache'));
  const CACHE_LIMIT = 24e9, CACHE_DAYS = 21;
  const metaFile = path.join(profile || process.cwd(), 'torr-meta.json');
  let meta = {};
  try { meta = JSON.parse(fs.readFileSync(metaFile, 'utf8')) || {}; } catch {}
  const metaKey = (hash, s) => [hash, s.requestedFileIndex ?? '', s.seasonNumber ?? '', s.episodeNumber ?? ''].join('|');
  function rememberMeta(s) {
    if (!s.hash || s.fileId === null || !s.probeResult || isolatedLoopback) return;
    meta[metaKey(s.hash, s)] = { fileId: s.fileId, filePath: s.filePath, totalBytes: s.totalBytes, probe: s.probeResult, at: Date.now() };
    const keys = Object.keys(meta).sort((a, b) => meta[b].at - meta[a].at);
    for (const k of keys.slice(200)) delete meta[k];
    try { fs.writeFileSync(metaFile, JSON.stringify(meta)); } catch {}
  }
  // Только свои папки с именем-хешем: старше трёх недель или сверх 24 ГБ
  function trimCache() {
    try {
      const dirs = fs.readdirSync(cacheDir).filter((n) => /^[0-9a-f]{40}$/i.test(n)).map((n) => {
        const d = path.join(cacheDir, n), files = fs.readdirSync(d).map((f) => fs.statSync(path.join(d, f)));
        return { d, size: files.reduce((n2, f) => n2 + f.size, 0), at: Math.max(0, ...files.map((f) => f.mtimeMs)) };
      }).sort((a, b) => b.at - a.at);
      let sum = 0;
      for (const x of dirs) { sum += x.size; if (sum > CACHE_LIMIT || Date.now() - x.at > CACHE_DAYS * 864e5) fs.rmSync(x.d, { recursive: true, force: true }); }
    } catch {}
  }
  let proc = null;
  let port = 0;
  let startPromise = null;
  let verified = false;

  async function apiJson(pathname, body = null, timeoutMs = 6000) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const res = await fetch(`http://127.0.0.1:${port}${pathname}`, {
        method: body ? 'POST' : 'GET',
        headers: body ? { 'Content-Type': 'application/json' } : undefined,
        body: body ? JSON.stringify(body) : undefined,
        signal: controller.signal
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw Error(`TorrServer ${pathname} -> HTTP ${res.status}: ${text.slice(0, 120)}`);
      }
      const text = await res.text();
      if (!text) return null;
      try {
        return JSON.parse(text);
      } catch {
        return text;
      }
    } finally {
      clearTimeout(timer);
    }
  }

  async function ensureStarted() {
    if (proc && !proc.killed && proc.exitCode === null && port > 0) return port;
    if (startPromise) return startPromise;

    startPromise = (async () => {
      if (!verified) {
        verifyBinaryIntegrity(torrServerExe, torrServerManifest);
        verified = true;
      }
      const webPort = await getFreePort();
      const tsDir = path.join(profile || process.cwd(), 'torrserver');
      fs.mkdirSync(tsDir, { recursive: true });
      if (!isolatedLoopback) { fs.mkdirSync(cacheDir, { recursive: true }); trimCache(); }
      fs.writeFileSync(
        path.join(tsDir, 'settings.json'),
        JSON.stringify({
          BitTorr: {
            // 6 ГБ на фильм, вперёд читаем около 300 МБ: запас есть, лишнего не качаем
            CacheSize: isolatedLoopback ? 100663296 : 6442450944,
            ReaderReadAHead: isolatedLoopback ? 95 : 5,
            PreloadCache: isolatedLoopback ? 35 : 1,
            UseDisk: !isolatedLoopback,
            TorrentsSavePath: isolatedLoopback ? '' : path.resolve(cacheDir),
            RemoveCacheOnDrop: false,
            RetrackersMode: isolatedLoopback ? 0 : 1,
            TorrentDisconnectTimeout: 180,
            EnableDLNA: false,
            EnableBonjour: false,
            EnableIPv6: false,
            DisableUTP: Boolean(isolatedLoopback),
            DisableUPNP: true,
            DisableDHT: Boolean(isolatedLoopback),
            DisablePEX: Boolean(isolatedLoopback),
            ConnectionsLimit: 50,
            ResponsiveMode: true,
            StoreSettingsInJson: true
          }
        })
      );

      const args = [
        '--port', String(webPort),
        '--ip', '127.0.0.1',
        '--path', tsDir
      ];
      // Список раздач нужен движку: всё, чего в нём нет, он при запуске стирает с диска
      if (isolatedLoopback) args.push('--rdb');

      const child = spawn(torrServerExe, args, {
        windowsHide: true,
        stdio: ['ignore', 'ignore', 'ignore']
      });
      proc = child;
      port = webPort;

      child.once('exit', () => {
        if (proc === child) {
          proc = null;
          port = 0;
          startPromise = null;
        }
      });

      const deadline = Date.now() + 12000;
      let ready = false;
      while (Date.now() < deadline) {
        if (child.exitCode !== null) {
          throw Error(`TorrServer завершился до запуска (code=${child.exitCode})`);
        }
        try {
          const controller = new AbortController();
          const t = setTimeout(() => controller.abort(), 800);
          const r = await fetch(`http://127.0.0.1:${webPort}/echo`, { signal: controller.signal });
          clearTimeout(t);
          if (r.ok) {
            ready = true;
            break;
          }
        } catch {}
        await new Promise((r) => setTimeout(r, 150));
      }
      if (!ready) {
        throw Error('TorrServer не ответил на 127.0.0.1:' + webPort);
      }

      return webPort;
    })();

    try {
      return await startPromise;
    } catch (err) {
      startPromise = null;
      throw err;
    }
  }

  function lookupItemTorrentSource(itemId) {
    if (!itemId || typeof db?.load !== 'function') return null;
    try {
      const s = db.load();
      const link = (s?.queueLinks || []).find((l) => l?.itemId === itemId && l?.magnet);
      if (!link) return null;
      const hash = parseBtih(link.magnet);
      let raw = null;
      if (hash && typeof db?.torrentForVideo === 'function') {
        try {
          const found = db.torrentForVideo(hash);
          if (found?.raw && Buffer.isBuffer(found.raw)) raw = found.raw;
        } catch {}
      }
      return { magnet_uri: link.magnet, raw };
    } catch {
      return null;
    }
  }

  async function uploadTorrentBytes(buf, fileName, title) {
    const form = new FormData();
    form.append('file', new Blob([buf], { type: 'application/x-bittorrent' }), fileName || 'release.torrent');
    form.append('save', String(!isolatedLoopback));
    if (title) form.append('title', title);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`http://127.0.0.1:${port}/torrent/upload`, {
        method: 'POST',
        body: form,
        signal: controller.signal
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw Error(`upload HTTP ${res.status}: ${text.slice(0, 120)}`);
      }
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  async function uploadTorrentFile(torrentPath, title) {
    return uploadTorrentBytes(fs.readFileSync(torrentPath), path.basename(torrentPath), title);
  }

  async function probeStream(streamUrl) {
    if (!fs.existsSync(ffprobeExe)) return null;
    const { stdout } = await execFileAsync(
      ffprobeExe,
      [
        '-v', 'error',
        '-analyzeduration', '4000000',
        '-probesize', '4000000',
        '-show_entries', 'format=format_name,duration:stream=index,codec_type,codec_name,width,height,channels:stream_tags=language,title:stream_disposition=default',
        '-of', 'json',
        '-i', streamUrl
      ],
      { windowsHide: true, timeout: 10000, maxBuffer: 1024 * 1024 }
    );
    const j = JSON.parse(stdout || '{}');
    const duration = Number(j.format?.duration);
    const streams = Array.isArray(j.streams) ? j.streams : [];
    const video = streams.find((s) => s.codec_type === 'video') || null;
    const audios = streams
      .filter((s) => s.codec_type === 'audio')
      .map((s, idx) => ({
        index: s.index,
        order: idx,
        codec: String(s.codec_name || '').toLowerCase(),
        language: String(s.tags?.language || '').toLowerCase(),
        title: String(s.tags?.title || ''),
        channels: Number.isInteger(s.channels) ? s.channels : null,
        isDefault: s.disposition?.default === 1,
        label: labelAudioTrack({
          language: s.tags?.language,
          title: s.tags?.title,
          codec: s.codec_name,
          channels: s.channels
        }, idx)
      }));
    const subs = streams
      .filter((s) => s.codec_type === 'subtitle')
      .map((s, idx) => ({
        index: s.index,
        order: idx,
        codec: String(s.codec_name || '').toLowerCase(),
        language: String(s.tags?.language || '').toLowerCase(),
        title: String(s.tags?.title || '')
      }));
    const formatName = String(j.format?.format_name || '').toLowerCase();
    const videoCodec = String(video?.codec_name || '').toLowerCase();
    const defaultAudio =
      audios.find((a) => /^(rus|ru)$/.test(a.language) || /рус|rus|дубл|dub|dragon|red head|rhs|mvo|alphaproject/i.test(a.title)) ||
      audios.find((a) => a.isDefault) ||
      audios[0] ||
      null;
    const isMp4Like = formatName.includes('mp4') || formatName.includes('mov') || formatName.includes('webm');
    const nativeVideoOk = !video || NATIVE_VIDEO_CODECS.has(videoCodec);
    const nativeAudioOk = !defaultAudio || NATIVE_AUDIO_CODECS.has(defaultAudio.codec);
    const needsRemux = !isMp4Like || !nativeVideoOk || !nativeAudioOk || (formatName.includes('matroska') && (!nativeAudioOk || audios.length > 1));

    return {
      format: formatName,
      duration: Number.isFinite(duration) && duration > 0 ? duration : null,
      videoCodec,
      videoNeedsTranscode: Boolean(video && !NATIVE_VIDEO_CODECS.has(videoCodec)),
      audios,
      subs,
      defaultAudioIndex: defaultAudio ? defaultAudio.index : null,
      needsRemux
    };
  }

  function buildStreamUrl(hash, fileId, preloadOnly = false) {
    const suffix = preloadOnly ? '&preload' : '&play';
    return `http://127.0.0.1:${port}/stream/video?link=${encodeURIComponent(hash)}&index=${encodeURIComponent(fileId)}${suffix}`;
  }

  function triggerPreload(s) {
    if (!s.hash || !Number.isInteger(s.fileId) || s.preloadStarted) return;
    s.preloadStarted = true;
    const url = buildStreamUrl(s.hash, s.fileId, false);
    const controller = new AbortController();
    s.preloadAbort = controller;
    const timer = setTimeout(() => controller.abort(), 60000);
    fetch(url, {
      headers: { Range: 'bytes=0-524287' },
      signal: controller.signal
    })
      .then((res) => res.arrayBuffer().catch(() => null))
      .then((ab) => {
        if (!s.stopped && ab && ab.byteLength > 0) {
          s.preloadedOkBytes = Math.max(s.preloadedOkBytes || 0, ab.byteLength);
          triggerProbe(s);
        }
      })
      .catch(() => {})
      .finally(() => {
        clearTimeout(timer);
        if (s.preloadAbort === controller) s.preloadAbort = null;
      });
  }

  function triggerProbe(s) {
    if (!s.hash || !Number.isInteger(s.fileId) || s.probing || s.probeResult) return;
    s.probing = true;
    const url = buildStreamUrl(s.hash, s.fileId, false);
    probeStream(url)
      .then((res) => {
        if (s.stopped) return;
        s.probeResult = res;
        if (res) {
          probeCache.set(`${s.hash}:${s.fileId}`, res);
          s.tracks = res;
          s.remuxRequired = Boolean(res.needsRemux);
          s.selectedAudioIndex = res.defaultAudioIndex;
          s.duration = res.duration;
          s.watchReady = true;
          rememberMeta(s);
        }
      })
      .catch(() => {
        // Если ffprobe не успел (например, контейнер ещё не догрузил шапку) — повторим на следующем тике
      })
      .finally(() => {
        s.probing = false;
      });
  }

  function buildStatus(s, info = null, cache = null) {
    const files = Array.isArray(info?.file_stats) ? info.file_stats : [];
    const chosen = s.fileId !== null
      ? files.find((f) => Number(f.id) === s.fileId)
      : pickVideoFile(files, s.requestedFileIndex, s.seasonNumber, s.episodeNumber);

    if (chosen && s.fileId === null) {
      s.fileId = Number(chosen.id);
      s.filePath = chosen.path || s.filePath;
      s.totalBytes = Number(chosen.length) || s.totalBytes;
      const cachedProbe = probeCache.get(`${s.hash}:${s.fileId}`);
      if (cachedProbe) {
        s.probeResult = cachedProbe;
        s.tracks = cachedProbe;
        s.remuxRequired = Boolean(cachedProbe.needsRemux);
        s.selectedAudioIndex = cachedProbe.defaultAudioIndex;
        s.duration = cachedProbe.duration;
        s.watchReady = true;
      }
      triggerPreload(s);
    }

    const totalBytes = Number(chosen?.length || info?.torrent_size || s.totalBytes || 0);
    const preloadedBytes = Math.max(
      Number(s.preloadedOkBytes || 0),
      Number(cache?.Filled || 0),
      Number(info?.loaded_size || 0),
      Number(info?.preloaded_bytes || 0),
      Number(info?.bytes_read_useful_data || 0)
    );
    const preloadTarget = Number(info?.preload_size || (totalBytes > 0 ? Math.min(totalBytes, 4 * 1024 * 1024) : 0));
    const downloadSpeed = Number(info?.download_speed || 0);
    const activePeers = Number(info?.active_peers || 0);
    const totalPeers = Number(info?.total_peers || 0);
    const pendingPeers = Number(info?.pending_peers || 0);
    const connectedSeeders = Number(info?.connected_seeders || 0);
    const statCode = Number(info?.stat ?? -1);
    const statString = String(info?.stat_string || '');

    let percent = 0;
    if (preloadTarget > 0) {
      percent = Math.min(100, (preloadedBytes / preloadTarget) * 100);
    } else if (totalBytes > 0 && preloadedBytes > 0) {
      percent = Math.min(100, (preloadedBytes / Math.min(totalBytes, 8 * 1024 * 1024)) * 100);
    }

    const isAvi = /\.avi$/i.test(s.filePath || '');
    const minPreload = Math.min(totalBytes > 0 ? Math.max(64 * 1024, Math.floor(totalBytes * 0.04)) : 256 * 1024, 1536 * 1024);
    const hasEnoughData = s.fileId !== null && (
      preloadedBytes >= minPreload ||
      (preloadTarget > 0 && preloadedBytes >= preloadTarget) ||
      (statCode === 3 && activePeers > 0 && preloadedBytes >= 64 * 1024)
    );

    if (hasEnoughData && !s.probeResult && !s.probing && !s.stopped) {
      triggerProbe(s);
    }

    const watchReady = Boolean(
      !s.stopped &&
      s.fileId !== null &&
      (hasEnoughData || s.known) &&
      (s.probeResult || !fs.existsSync(ffprobeExe))
    );
    const ready = Boolean(totalBytes > 0 && preloadedBytes >= totalBytes);

    let playableUrl = null;
    if (watchReady) {
      if (s.remuxRequired || isAvi) {
        const aParam = s.selectedAudioIndex !== null && s.selectedAudioIndex !== undefined ? `&audio=${s.selectedAudioIndex}` : '';
        playableUrl = `bah-media://remux/${s.token}?t=0${aParam}`;
      } else {
        playableUrl = `bah-media://torr/${s.token}`;
      }
    }

    return {
      token: s.token,
      itemId: s.itemId || null,
      title: s.title || '',
      engine: 'torrserver',
      hash: s.hash || '',
      fileId: s.fileId,
      filePath: s.filePath || '',
      statCode,
      statString,
      totalBytes,
      completedBytes: preloadedBytes,
      preloadTarget,
      percent: Number(percent.toFixed(1)),
      downloadSpeed,
      connections: activePeers,
      connectedSeeders,
      totalPeers,
      pendingPeers,
      needsFullDownload: false,
      remuxRequired: Boolean(s.remuxRequired || isAvi),
      duration: s.duration || null,
      tracks: s.tracks || null,
      watchReady,
      ready,
      mediaId: null,
      playableUrl,
      routeMode: isolatedLoopback ? 'loopback-test' : 'live',
      error: s.error || null
    };
  }

  async function prepareWatch({ itemId = null, magnet = null, torrentPath = null, fileIndex = null, seasonNumber = null, episodeNumber = null, title = '' } = {}) {
    assertBudgetOk(budget);
    await ensureStarted();

    let srcMagnet = magnet ? String(magnet).trim() : '';
    let srcTorrent = torrentPath ? String(torrentPath).trim() : '';
    let srcRawBuf = null;
    let srcTitle = title || '';

    if (!srcMagnet && !srcTorrent && itemId) {
      const linked = lookupItemTorrentSource(itemId);
      if (linked) {
        if (linked.raw && Buffer.isBuffer(linked.raw)) srcRawBuf = linked.raw;
        if (linked.magnet_uri) srcMagnet = linked.magnet_uri;
      }
    }
    if (!srcMagnet && !srcTorrent && !srcRawBuf) {
      throw Error('Для этого фильма ещё не привязан торрент или магнет-ссылка');
    }

    let info = null;
    let hash = parseBtih(srcMagnet);
    let rawDbTorrent = srcRawBuf;
    if (!srcTorrent && !rawDbTorrent && hash && typeof db?.torrentForVideo === 'function') {
      try {
        const found = db.torrentForVideo(hash);
        if (found?.raw && Buffer.isBuffer(found.raw)) rawDbTorrent = found.raw;
      } catch {}
    }

    if (srcTorrent && fs.existsSync(srcTorrent)) {
      info = await uploadTorrentFile(srcTorrent, srcTitle);
      hash = String(info?.hash || hash || '').toLowerCase();
    } else if (rawDbTorrent) {
      info = await uploadTorrentBytes(rawDbTorrent, `${hash}.torrent`, srcTitle);
      hash = String(info?.hash || hash || '').toLowerCase();
    } else {
      info = await apiJson('/torrents', {
        action: 'add',
        link: srcMagnet,
        title: srcTitle,
        save_to_db: !isolatedLoopback
      });
      hash = String(info?.hash || hash || '').toLowerCase();
    }
    if (!hash) {
      throw Error('TorrServer не смог определить хеш раздачи');
    }

    const token = randomUUID();
    const s = {
      token,
      itemId,
      title: srcTitle,
      hash,
      requestedFileIndex: Number.isInteger(fileIndex) ? fileIndex : null,
      seasonNumber: Number.isInteger(seasonNumber) ? seasonNumber : null,
      episodeNumber: Number.isInteger(episodeNumber) ? episodeNumber : null,
      fileId: null,
      filePath: '',
      totalBytes: 0,
      preloadStarted: false,
      preloadAbort: null,
      preloadedOkBytes: 0,
      probing: false,
      probeResult: null,
      tracks: null,
      remuxRequired: false,
      selectedAudioIndex: null,
      duration: null,
      activeRemuxProc: null,
      error: null,
      stopped: false,
      createdAt: Date.now()
    };
    // Этот фильм уже запускали: номер файла, дорожки и длительность известны, плеер стартует сразу
    const m = meta[metaKey(hash, s)];
    if (m?.probe && Number.isInteger(m.fileId)) {
      Object.assign(s, { known: true, fileId: m.fileId, filePath: m.filePath || '', totalBytes: m.totalBytes || 0, probeResult: m.probe, tracks: m.probe, remuxRequired: Boolean(m.probe.needsRemux), selectedAudioIndex: m.probe.defaultAudioIndex, duration: m.probe.duration, watchReady: true });
      m.at = Date.now();
    }
    sessions.set(token, s);
    if (s.known) return buildStatus(s, info);

    if (!info?.file_stats?.length) {
      info = await apiJson('/torrents', { action: 'get', hash }).catch(() => info);
    }
    return buildStatus(s, info);
  }

  async function watchStatus(token) {
    const s = sessions.get(token);
    if (!s) throw Error('Сессия потокового просмотра не найдена');
    if (s.stopped) return buildStatus(s, null, null);
    let info = null;
    let cache = null;
    try {
      [info, cache] = await Promise.all([
        apiJson('/torrents', { action: 'get', hash: s.hash }, 4000).catch(() => null),
        apiJson('/cache', { action: 'get', hash: s.hash }, 3000).catch(() => null)
      ]);
    } catch (err) {
      s.error = err.message;
    }
    return buildStatus(s, info, cache);
  }

  async function inspectStreamTracks(token) {
    const s = sessions.get(token);
    if (!s) throw Error('Сессия потокового просмотра не найдена');
    if (s.tracks) return s.tracks;
    if (s.hash && Number.isInteger(s.fileId)) {
      const res = await probeStream(buildStreamUrl(s.hash, s.fileId, false));
      s.probeResult = res;
      s.tracks = res;
      return res;
    }
    return null;
  }

  function killSessionRemux(s) {
    if (s?.activeRemuxProc) {
      try { s.activeRemuxProc.kill('SIGKILL'); } catch {}
      s.activeRemuxProc = null;
    }
  }

  function proxyRange(token, request) {
    const s = sessions.get(token);
    if (!s || s.stopped || !s.hash || s.fileId === null) {
      return Promise.resolve(new Response(null, { status: 404 }));
    }
    const targetUrl = buildStreamUrl(s.hash, s.fileId, false);
    const headers = {};
    const range = request.headers.get('range');
    if (range) headers.Range = range;
    const method = request.method || 'GET';

    return new Promise((resolve) => {
      let settled = false;
      const req = http.request(targetUrl, { method, headers, timeout: 60000 }, (upRes) => {
        if (settled) return;
        settled = true;
        const outHeaders = new Headers();
        for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
          const v = upRes.headers[h];
          if (v !== undefined) outHeaders.set(h, Array.isArray(v) ? v[0] : String(v));
        }
        if (!outHeaders.has('accept-ranges')) outHeaders.set('accept-ranges', 'bytes');
        if (!outHeaders.has('content-type')) outHeaders.set('content-type', 'video/mp4');
        const body = method === 'HEAD' ? null : Readable.toWeb(upRes);
        if (method === 'HEAD') upRes.resume();
        resolve(new Response(body, { status: upRes.statusCode || 200, headers: outHeaders }));
      });
      req.setTimeout(60000, () => {
        req.destroy(new Error('Upstream range timeout'));
      });
      req.on('error', () => {
        if (!settled) {
          settled = true;
          resolve(new Response(null, { status: 502 }));
        }
      });
      if (request.signal) {
        if (request.signal.aborted) {
          req.destroy();
          if (!settled) {
            settled = true;
            resolve(new Response(null, { status: 499 }));
          }
          return;
        }
        request.signal.addEventListener('abort', () => req.destroy(), { once: true });
      }
      req.end();
    });
  }

  async function streamRemux(token, request, searchParams) {
    const s = sessions.get(token);
    if (!s || s.stopped || !s.hash || s.fileId === null || !fs.existsSync(ffmpegExe)) {
      return new Response(null, { status: 404 });
    }
    killSessionRemux(s);

    const startSec = Math.max(0, Math.floor(Number(searchParams?.get('t') || 0)));
    const audioParam = searchParams?.get('audio');
    const audioIdx = audioParam !== null && audioParam !== '' && Number.isInteger(Number(audioParam))
      ? Number(audioParam)
      : s.selectedAudioIndex;

    const sourceUrl = buildStreamUrl(s.hash, s.fileId, false);
    const args = ['-hide_banner', '-loglevel', 'error'];
    if (startSec > 0) args.push('-ss', String(startSec));
    args.push(
      '-reconnect', '1',
      '-reconnect_streamed', '1',
      '-reconnect_delay_max', '2',
      '-i', sourceUrl,
      '-map', '0:v:0?'
    );
    if (Number.isInteger(audioIdx) && audioIdx >= 0) {
      args.push('-map', `0:${audioIdx}?`);
    } else {
      args.push('-map', '0:a:0?');
    }
    const videoCodec = s.tracks?.videoNeedsTranscode ? 'libx264' : 'copy';
    args.push('-c:v', videoCodec);
    if (videoCodec === 'libx264') {
      args.push('-preset', 'ultrafast', '-crf', '23', '-pix_fmt', 'yuv420p');
    }
    args.push(
      '-c:a', 'aac',
      '-ac', '2',
      '-b:a', '192k',
      '-f', 'mp4',
      '-movflags', '+empty_moov+frag_keyframe+default_base_moof',
      'pipe:1'
    );

    const ff = spawn(ffmpegExe, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    s.activeRemuxProc = ff;
    ff.once('exit', () => {
      if (s.activeRemuxProc === ff) s.activeRemuxProc = null;
    });

    if (request.signal) {
      request.signal.addEventListener('abort', () => {
        try { ff.kill('SIGKILL'); } catch {}
      }, { once: true });
    }

    const webStream = Readable.toWeb(ff.stdout);
    return new Response(webStream, {
      status: 200,
      headers: {
        'Content-Type': 'video/mp4',
        'Cache-Control': 'no-store'
      }
    });
  }

  async function watchStop(token, { cancelDownload = false } = {}) {
    const s = sessions.get(token);
    if (!s) return { ok: true };
    s.stopped = true;
    try { s.preloadAbort?.abort(); } catch {}
    s.preloadAbort = null;
    killSessionRemux(s);
    sessions.delete(token);

    if (s.hash && cancelDownload) {
      // drop, а не rem: rem стирает скачанное с диска
      await apiJson('/torrents', { action: 'drop', hash: s.hash }, 3000).catch(() => {});
    }
    return { ok: true };
  }

  async function shutdown() {
    for (const token of [...sessions.keys()]) {
      await watchStop(token, { cancelDownload: true }).catch(() => {});
    }
    if (proc && !proc.killed) {
      try { proc.kill(); } catch {}
      proc = null;
    }
    port = 0;
    startPromise = null;
  }

  return {
    ensureStarted,
    prepareWatch,
    watchStatus,
    inspectStreamTracks,
    proxyRange,
    streamRemux,
    watchStop,
    shutdown
  };
}

module.exports = {
  createTorrServerEngine,
  verifyBinaryIntegrity,
  pickVideoFile,
  parseBtih,
  DEFAULT_TORRSERVER_EXE,
  DEFAULT_TORRSERVER_MANIFEST
};
