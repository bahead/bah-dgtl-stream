'use strict';

const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const { spawn } = require('node:child_process');
const { randomBytes, randomUUID, createHash } = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const VIDEO_EXT_RE = /\.(mp4|m4v|mkv|avi|webm|mov|ogv)$/i;
const EXPECTED_ARIA2_SHA = 'be2099c214f63a3cb4954b09a0becd6e2e34660b886d4c898d260febfe9d70c2';

const MIME_MAP = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.ogv': 'video/ogg'
};

function mimeForExt(filePath) {
  const ext = path.extname(String(filePath || '')).toLowerCase();
  return MIME_MAP[ext] || 'application/octet-stream';
}

function findAria2Exe() {
  for (const cand of [
    path.join(__dirname, '../engine-aria2/aria2-1.37.0-win-64bit-build1/aria2c.exe'),
    path.join(__dirname, '../../../engine-aria2/aria2-1.37.0-win-64bit-build1/aria2c.exe'),
    'E:/temp/BAH-STREAM-AUTO-REFRESH-20261211/engine-aria2/aria2-1.37.0-win-64bit-build1/aria2c.exe'
  ]) {
    const abs = path.resolve(cand);
    if (fs.existsSync(abs)) {
      const actual = createHash('sha256').update(fs.readFileSync(abs)).digest('hex').toLowerCase();
      if (actual === EXPECTED_ARIA2_SHA) return abs;
    }
  }
  throw Error('Проверенный aria2c.exe не найден');
}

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

function readJsonSafe(file) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

function saveJsonAtomic(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.' + randomUUID() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { flag: 'wx' });
  try {
    fs.renameSync(tmp, file);
  } catch (err) {
    try {
      fs.unlinkSync(tmp);
    } catch {}
    throw err;
  }
}

function extractHash(magnet, hash) {
  if (typeof hash === 'string' && /^[a-f0-9]{40}$/i.test(hash)) return hash.toLowerCase();
  const m = String(magnet || '').match(/xt=urn:btih:([a-f0-9]{40})/i);
  return m ? m[1].toLowerCase() : null;
}

function parseBitfield(hex, totalPieces) {
  const clean = String(hex || '').trim();
  if (!clean || !Number.isFinite(totalPieces) || totalPieces <= 0) return [];
  const bits = new Array(totalPieces).fill(false);
  for (let i = 0; i < totalPieces; i++) {
    const chIdx = Math.floor(i / 4);
    if (chIdx >= clean.length) break;
    const nib = parseInt(clean[chIdx], 16);
    if (!Number.isFinite(nib)) break;
    bits[i] = Boolean((nib >> (3 - (i % 4))) & 1);
  }
  return bits;
}

function hasFrontMoov(filePath) {
  try {
    const fd = fs.openSync(filePath, 'r');
    try {
      const st = fs.fstatSync(fd);
      const len = Math.min(st.size, 2 * 1024 * 1024);
      if (len < 16) return false;
      const buf = Buffer.allocUnsafe(len);
      const readBytes = fs.readSync(fd, buf, 0, len, 0);
      return buf.subarray(0, readBytes).includes('moov');
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

function analyzeFileBuffer({ files, targetFileIdx, pieceLength, bitfieldHex, totalLength }) {
  if (!Array.isArray(files) || !files.length) {
    return {
      fileOffset: 0,
      fileLength: 0,
      contiguousHeadBytes: 0,
      tailReady: false,
      watchReady: false,
      isRangeDownloaded: () => false
    };
  }
  const idx = Math.max(0, Math.min(files.length - 1, targetFileIdx));
  let offset = 0;
  for (let i = 0; i < idx; i++) offset += Number(files[i].length || 0);
  const f = files[idx];
  const fPath = path.resolve(f.path || '');
  const fLen = Number(f.length || 0);
  const fComp = Number(f.completedLength || 0);
  const ready = fLen > 0 && fComp >= fLen && fs.existsSync(fPath);
  const pLen = Number(pieceLength || 0);
  const tot = Number(totalLength || 0);
  const totalPieces = pLen > 0 && tot > 0 ? Math.ceil(tot / pLen) : 0;
  const bits = parseBitfield(bitfieldHex, totalPieces);
  const ext = path.extname(fPath).toLowerCase();
  const needsFullDownload = ext === '.avi';

  const isRangeDownloaded = (start, end) => {
    if (ready) return true;
    if (!bits.length || pLen <= 0 || fLen <= 0) return false;
    const s = Math.max(0, start);
    const e = Math.min(fLen - 1, end);
    if (e < s) return true;
    const firstP = Math.floor((offset + s) / pLen);
    const lastP = Math.floor((offset + e) / pLen);
    for (let p = firstP; p <= lastP; p++) {
      if (!bits[p]) return false;
    }
    return true;
  };

  let contiguousHeadBytes = 0;
  if (ready) {
    contiguousHeadBytes = fLen;
  } else if (bits.length && pLen > 0 && fLen > 0) {
    const startPiece = Math.floor(offset / pLen);
    const endPiece = Math.floor((offset + fLen - 1) / pLen);
    for (let p = startPiece; p <= endPiece; p++) {
      if (!bits[p]) break;
      const pieceEndAbs = (p + 1) * pLen;
      contiguousHeadBytes = Math.min(fLen, pieceEndAbs - offset);
    }
  }

  const tailWindow = Math.min(fLen, 2 * 1024 * 1024);
  const tailReady = ready || (fLen > 0 && isRangeDownloaded(Math.max(0, fLen - tailWindow), fLen - 1));
  const diskReady = fs.existsSync(fPath);

  let watchReady = ready;
  if (!watchReady && !needsFullDownload && diskReady && fLen > 0) {
    const headThreshold = Math.min(fLen, 12 * 1024 * 1024);
    if (contiguousHeadBytes >= headThreshold) {
      if (ext === '.mp4' || ext === '.m4v') {
        watchReady = tailReady || hasFrontMoov(fPath);
      } else {
        watchReady = true;
      }
    }
  }

  return {
    fileOffset: offset,
    fileLength: fLen,
    contiguousHeadBytes,
    tailReady,
    needsFullDownload,
    watchReady,
    ready,
    isRangeDownloaded
  };
}

function createDirectDownloader({
  db,
  media,
  profile,
  budget = null,
  catalogDbPath,
  defaultDir = process.platform === 'win32' && fs.existsSync('E:\\Downloads') ? 'E:\\Downloads\\BAH-STREAM' : path.join(require('node:os').homedir(), 'Downloads', 'BAH-STREAM'),
  aria2ExePath = null,
  isolatedLoopback = false
}) {
  const cfgFile = path.join(profile, 'downloader-config.json');
  const sessionFile = path.join(profile, 'aria2.session');

  let child = null;
  let rpcPort = null;
  let rpcSecret = null;
  let startingPromise = null;
  let shuttingDown = false;

  // Map key (hash or magnet) -> { key, hash, magnet, gid, itemId, dir, fileIndex }
  const registry = new Map();
  // Map token -> { token, key, itemId, fileIndex, title }
  const watchStreams = new Map();
  // Set of `${itemId}|${filePath}` already attached via media.attach
  const attachedKeys = new Set();

  function routePolicyMeta() {
    return {
      routeMode: isolatedLoopback ? 'loopback-test' : 'direct-owner-approved',
      vpnIsolated: false,
      wireBillingVerified: false
    };
  }

  function assertBudgetOk() {
    if (!budget) return;
    const st = budget.status();
    const alloc = Number(st?.config?.allocation || 0);
    const hasProviderReconcile = st?.config?.providerUsed !== null && st?.config?.providerUsed !== undefined;
    if ((hasProviderReconcile && st.remaining <= 0) || (alloc > 0 && st.cycleUsed >= alloc)) {
      throw Error('Исчерпан лимит трафика (Настройки → Система)');
    }
  }

  function getConfig() {
    const saved = readJsonSafe(cfgFile);
    const dir = typeof saved.downloadDir === 'string' && saved.downloadDir.trim() ? saved.downloadDir.trim() : defaultDir;
    return { downloadDir: path.resolve(dir) };
  }

  function setDownloadDir(dir) {
    if (typeof dir !== 'string' || !dir.trim()) throw Error('Некорректный путь папки');
    const resolved = path.resolve(dir.trim());
    fs.mkdirSync(resolved, { recursive: true });
    const old = readJsonSafe(cfgFile);
    saveJsonAtomic(cfgFile, { ...old, downloadDir: resolved, updatedAt: new Date().toISOString() });
    return { downloadDir: resolved };
  }

  function readRawTorrent({ hash, magnet }) {
    const dbPath = catalogDbPath || path.join(profile, 'catalog.sqlite');
    if (!fs.existsSync(dbPath)) return null;
    const ro = new DatabaseSync(dbPath, { readOnly: true });
    try {
      let row = null;
      if (hash) {
        row = ro.prepare('SELECT raw, magnet FROM torrent_sources WHERE hash = ?').get(hash.toLowerCase());
      }
      if (!row && magnet) {
        row = ro.prepare('SELECT raw, magnet FROM torrent_sources WHERE magnet = ?').get(magnet);
      }
      return row?.raw ? Buffer.from(row.raw) : null;
    } catch {
      return null;
    } finally {
      ro.close();
    }
  }

  async function rpc(method, params = []) {
    if (!rpcPort || !rpcSecret) throw Error('Демон aria2 не запущен');
    const body = JSON.stringify({
      jsonrpc: '2.0',
      id: randomUUID(),
      method,
      params: [`token:${rpcSecret}`, ...params]
    });
    const res = await fetch(`http://127.0.0.1:${rpcPort}/jsonrpc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body,
      signal: AbortSignal.timeout(5000)
    });
    const json = await res.json();
    if (json.error) throw Error(json.error.message || 'Ошибка aria2 RPC');
    return json.result;
  }

  async function ensureStarted() {
    if (shuttingDown) throw Error('Приложение закрывается');
    if (child && child.exitCode === null && !child.killed && rpcPort) return;
    if (startingPromise) return startingPromise;

    startingPromise = (async () => {
      const exe = aria2ExePath || findAria2Exe();
      const port = await getFreePort();
      const btPort = isolatedLoopback ? await getFreePort() : null;
      const secret = randomBytes(16).toString('hex');
      const { downloadDir } = getConfig();
      fs.mkdirSync(downloadDir, { recursive: true });
      fs.mkdirSync(path.dirname(sessionFile), { recursive: true });
      if (!fs.existsSync(sessionFile)) fs.writeFileSync(sessionFile, '', 'utf8');

      const openTrackers = [
        'udp://tracker.opentrackr.org:1337/announce',
        'udp://open.stealth.si:80/announce',
        'udp://tracker.torrent.eu.org:451/announce',
        'udp://exodus.desync.com:6969/announce',
        'http://bt4.t-ru.org/ann?magnet',
        'http://retracker.local/announce'
      ].join(',');
      const args = [
        '--no-conf=true',
        '--enable-rpc=true',
        '--rpc-listen-all=false',
        '--rpc-listen-port=' + port,
        '--rpc-secret=' + secret,
        '--enable-dht=' + (isolatedLoopback ? 'false' : 'true'),
        '--enable-peer-exchange=' + (isolatedLoopback ? 'false' : 'true'),
        '--bt-enable-lpd=false',
        '--disable-ipv6=true',
        ...(!isolatedLoopback ? [
          '--dht-entry-point=dht.transmissionbt.com:6881',
          '--dht-entry-point=router.bittorrent.com:6881',
          '--dht-file-path=' + path.join(profile || process.cwd(), 'aria2.dht.dat'),
          '--bt-tracker=' + openTrackers
        ] : []),
        ...(isolatedLoopback ? ['--interface=127.0.0.1', '--listen-port=' + btPort] : []),
        '--bt-prioritize-piece=head=32M,tail=2M',
        '--bt-max-peers=60',
        '--max-connection-per-server=8',
        '--seed-time=0',
        '--seed-ratio=0.0',
        '--file-allocation=trunc',
        '--continue=true',
        '--auto-file-renaming=false',
        '--summary-interval=0',
        '--console-log-level=warn',
        '--save-session=' + sessionFile,
        '--save-session-interval=10',
        '--dir=' + downloadDir
      ];

      const proc = spawn(exe, args, {
        cwd: downloadDir,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe']
      });
      child = proc;
      rpcPort = port;
      rpcSecret = secret;

      proc.once('exit', () => {
        if (child === proc) {
          child = null;
          rpcPort = null;
          rpcSecret = null;
        }
      });

      for (let i = 0; i < 40; i++) {
        if (proc.exitCode !== null) throw Error('aria2c завершился при старте с кодом ' + proc.exitCode);
        try {
          await rpc('aria2.getVersion');
          return;
        } catch {
          await new Promise((r) => setTimeout(r, 100));
        }
      }
      throw Error('Таймаут запуска aria2 RPC');
    })();

    try {
      await startingPromise;
    } finally {
      startingPromise = null;
    }
  }

  function makeKey({ magnet, hash }) {
    const h = extractHash(magnet, hash);
    return h || String(magnet || '').trim();
  }

  function findItemId(magnet, fallbackItemId) {
    if (fallbackItemId) return fallbackItemId;
    const snap = db?.load?.();
    const link = (snap?.queueLinks || []).find((l) => l.magnet === magnet);
    return link?.itemId || null;
  }

  function findMagnetByItemId(itemId) {
    const snap = db?.load?.();
    const link = (snap?.queueLinks || []).find((l) => l.itemId === itemId);
    return link?.magnet || null;
  }

  const TELL_FIELDS = [
    'gid',
    'status',
    'totalLength',
    'completedLength',
    'downloadSpeed',
    'uploadSpeed',
    'connections',
    'infoHash',
    'dir',
    'errorMessage',
    'files',
    'bittorrent',
    'bitfield',
    'pieceLength'
  ];

  async function tellByGid(gid) {
    try {
      return await rpc('aria2.tellStatus', [gid, TELL_FIELDS]);
    } catch {
      return null;
    }
  }

  async function syncEntryGid(entry) {
    if (!entry) return null;
    let st = entry.gid ? await tellByGid(entry.gid) : null;
    if (st) return st;
    if (entry.hash) {
      try {
        const [active, waiting, stopped] = await Promise.all([
          rpc('aria2.tellActive', [TELL_FIELDS]),
          rpc('aria2.tellWaiting', [0, 100, TELL_FIELDS]),
          rpc('aria2.tellStopped', [0, 100, TELL_FIELDS])
        ]);
        const hit = [...active, ...waiting, ...stopped].find(
          (x) => x.infoHash && x.infoHash.toLowerCase() === entry.hash
        );
        if (hit) {
          entry.gid = hit.gid;
          return hit;
        }
      } catch {}
    }
    return null;
  }

  async function start({ magnet, hash, itemId = null, rawTorrentBase64 = null, fileIndex = null } = {}) {
    assertBudgetOk();
    await ensureStarted();

    const effMagnet = magnet || (itemId ? findMagnetByItemId(itemId) : null);
    const h = extractHash(effMagnet, hash);
    const key = makeKey({ magnet: effMagnet, hash: h });
    if (!key) throw Error('Не указана ссылка или хеш раздачи');

    const resolvedItemId = findItemId(effMagnet, itemId);
    const { downloadDir } = getConfig();
    fs.mkdirSync(downloadDir, { recursive: true });

    const selIdx = Number.isSafeInteger(Number(fileIndex)) && Number(fileIndex) >= 1 ? String(Number(fileIndex)) : null;

    const existing = registry.get(key);
    if (existing?.gid) {
      const st = await tellByGid(existing.gid);
      if (st && st.status === 'paused') {
        if (selIdx && selIdx !== existing.fileIndex) {
          await rpc('aria2.changeOption', [existing.gid, { 'select-file': selIdx }]).catch(() => {});
          existing.fileIndex = selIdx;
        }
        await rpc('aria2.unpause', [existing.gid]);
        if (resolvedItemId) existing.itemId = resolvedItemId;
        return status();
      }
      if (st && ['active', 'waiting', 'complete'].includes(st.status)) {
        if (selIdx && selIdx !== existing.fileIndex) {
          await rpc('aria2.changeOption', [existing.gid, { 'select-file': selIdx }]).catch(() => {});
          existing.fileIndex = selIdx;
        }
        if (resolvedItemId) existing.itemId = resolvedItemId;
        return status();
      }
    }

    const torrentOpts = { dir: downloadDir };
    if (selIdx) torrentOpts['select-file'] = selIdx;

    let rawBuf = rawTorrentBase64 ? Buffer.from(rawTorrentBase64, 'base64') : readRawTorrent({ hash: h, magnet: effMagnet });
    let gid;
    if (rawBuf && rawBuf.length > 0) {
      gid = await rpc('aria2.addTorrent', [rawBuf.toString('base64'), [], torrentOpts]);
    } else if (effMagnet && /^magnet:/i.test(effMagnet.trim())) {
      gid = await rpc('aria2.addUri', [[effMagnet.trim()], torrentOpts]);
    } else {
      throw Error('Не найдены метаданные .torrent или magnet-ссылка');
    }

    registry.set(key, {
      key,
      hash: h,
      magnet: effMagnet || (h ? `magnet:?xt=urn:btih:${h}` : key),
      gid,
      itemId: resolvedItemId,
      dir: downloadDir,
      fileIndex: selIdx
    });
    return status();
  }

  async function pause(keyOrHash) {
    const key = String(keyOrHash || '').toLowerCase();
    const entry = registry.get(key) || registry.get(keyOrHash);
    if (!entry?.gid) return status();
    try {
      await rpc('aria2.forcePause', [entry.gid]);
    } catch {}
    return status();
  }

  async function resume(keyOrHash) {
    assertBudgetOk();
    const key = String(keyOrHash || '').toLowerCase();
    const entry = registry.get(key) || registry.get(keyOrHash);
    if (!entry?.gid) return status();
    try {
      await rpc('aria2.unpause', [entry.gid]);
    } catch {}
    return status();
  }

  async function cancel(keyOrHash) {
    const key = String(keyOrHash || '').toLowerCase();
    const entry = registry.get(key) || registry.get(keyOrHash);
    if (entry?.gid) {
      try {
        await rpc('aria2.forceRemove', [entry.gid]);
      } catch {}
      registry.delete(entry.key);
    }
    return status();
  }

  function mapAriaStatus(s) {
    if (s === 'active' || s === 'waiting') return 'downloading';
    if (s === 'paused') return 'paused';
    if (s === 'complete') return 'complete';
    if (s === 'error') return 'error';
    if (s === 'removed') return 'removed';
    return 'idle';
  }

  function maybeAutoAttach(entry, files) {
    if (!media || !entry?.itemId) return;
    for (const f of files) {
      if (!f.isVideo || !f.ready) continue;
      const cacheKey = `${entry.itemId}|${f.path}`;
      if (attachedKeys.has(cacheKey)) continue;
      try {
        const row = media.attach(entry.itemId, f.path);
        attachedKeys.add(cacheKey);
        f.mediaId = row.id;
      } catch {}
    }
  }

  function pickTargetFileIdx(files, fileIndex) {
    if (!Array.isArray(files) || !files.length) return -1;
    const reqIdx = Number(fileIndex);
    if (Number.isSafeInteger(reqIdx) && reqIdx >= 1 && reqIdx <= files.length) {
      return reqIdx - 1;
    }
    const vidIdx = files.findIndex((f) => VIDEO_EXT_RE.test(String(f.path || '')));
    return vidIdx >= 0 ? vidIdx : 0;
  }

  async function prepareWatch({ magnet = null, hash = null, itemId = null, fileIndex = null, title = '', rawTorrentBase64 = null } = {}) {
    await start({ magnet, hash, itemId, fileIndex, rawTorrentBase64 });
    const effMagnet = magnet || (itemId ? findMagnetByItemId(itemId) : null);
    const h = extractHash(effMagnet, hash);
    const key = makeKey({ magnet: effMagnet, hash: h });

    let existingStream = null;
    for (const ws of watchStreams.values()) {
      if (ws.key === key && String(ws.fileIndex || '') === String(fileIndex || '')) {
        existingStream = ws;
        break;
      }
    }
    const token = existingStream ? existingStream.token : randomUUID();
    if (!existingStream) {
      watchStreams.set(token, {
        token,
        key,
        itemId: findItemId(effMagnet, itemId),
        fileIndex: fileIndex || null,
        title: title || ''
      });
    }
    return watchStatus(token);
  }

  async function watchStatus(token) {
    const ws = watchStreams.get(token);
    if (!ws) throw Error('Поток просмотра не найден');
    const entry = registry.get(ws.key);
    if (!entry) throw Error('Задание загрузки остановлено');

    const a = await syncEntryGid(entry);
    if (!a) {
      return {
        token,
        key: ws.key,
        itemId: entry.itemId || ws.itemId,
        fileName: ws.title || '',
        filePath: '',
        ext: '',
        mime: 'video/mp4',
        totalBytes: 0,
        completedBytes: 0,
        contiguousHeadBytes: 0,
        percent: 0,
        downloadSpeed: 0,
        connections: 0,
        state: 'downloading',
        ready: false,
        watchReady: false,
        needsFullDownload: false,
        playableUrl: 'bah-media://stream/' + token,
        mediaId: null,
        error: null,
        ...routePolicyMeta()
      };
    }

    const files = a.files || [];
    const targetIdx = pickTargetFileIdx(files, ws.fileIndex || entry.fileIndex);
    const f = targetIdx >= 0 ? files[targetIdx] : null;
    const fPath = f?.path ? path.resolve(f.path) : '';
    const ext = path.extname(fPath).toLowerCase();
    const bufInfo =
      targetIdx >= 0
        ? analyzeFileBuffer({
            files,
            targetFileIdx: targetIdx,
            pieceLength: a.pieceLength,
            bitfieldHex: a.bitfield,
            totalLength: a.totalLength
          })
        : {
            fileLength: Number(a.totalLength || 0),
            contiguousHeadBytes: 0,
            needsFullDownload: false,
            watchReady: false,
            ready: false
          };

    const completedBytes = Number(f?.completedLength ?? a.completedLength ?? 0);
    const totalBytes = bufInfo.fileLength || Number(a.totalLength || 0);

    if (bufInfo.ready && fPath && entry.itemId && media) {
      maybeAutoAttach(entry, [
        { path: fPath, isVideo: VIDEO_EXT_RE.test(fPath), ready: true }
      ]);
    }

    let mediaId = null;
    if (bufInfo.ready && entry.itemId && media) {
      const base = path.basename(fPath);
      const hit = media.list().find((m) => m.item_id === entry.itemId && m.label === base && m.available);
      if (hit) mediaId = hit.id;
    }

    const state = mapAriaStatus(a.status);
    const percent = totalBytes > 0 ? Math.min(100, Math.round((completedBytes / totalBytes) * 1000) / 10) : 0;

    return {
      token,
      key: ws.key,
      itemId: entry.itemId || ws.itemId,
      fileName: fPath ? path.basename(fPath) : ws.title || '',
      filePath: fPath,
      ext,
      mime: mimeForExt(fPath),
      totalBytes,
      completedBytes,
      contiguousHeadBytes: bufInfo.contiguousHeadBytes,
      percent,
      downloadSpeed: Number(a.downloadSpeed || 0),
      connections: Number(a.connections || 0),
      state,
      ready: Boolean(bufInfo.ready),
      watchReady: Boolean(bufInfo.watchReady),
      needsFullDownload: Boolean(bufInfo.needsFullDownload),
      playableUrl: 'bah-media://stream/' + token,
      mediaId,
      error: a.errorMessage || null,
      ...routePolicyMeta()
    };
  }

  async function watchStop(token, { cancelDownload = false, pauseDownload = false } = {}) {
    const ws = watchStreams.get(token);
    if (!ws) return { stopped: false };
    watchStreams.delete(token);
    if (cancelDownload) {
      await cancel(ws.key);
    } else if (pauseDownload) {
      await pause(ws.key);
    }
    return { stopped: true, key: ws.key };
  }

  async function getStreamDescriptor(token) {
    const ws = watchStreams.get(token);
    if (!ws) return null;
    const entry = registry.get(ws.key);
    if (!entry) return null;

    const readSnap = async () => {
      const a = await syncEntryGid(entry);
      if (!a) return null;
      const files = a.files || [];
      const targetIdx = pickTargetFileIdx(files, ws.fileIndex || entry.fileIndex);
      if (targetIdx < 0) return null;
      const f = files[targetIdx];
      const fPath = path.resolve(f.path || '');
      const bufInfo = analyzeFileBuffer({
        files,
        targetFileIdx: targetIdx,
        pieceLength: a.pieceLength,
        bitfieldHex: a.bitfield,
        totalLength: a.totalLength
      });
      return { fPath, totalBytes: bufInfo.fileLength, mime: mimeForExt(fPath), bufInfo };
    };

    const initial = await readSnap();
    if (!initial || !initial.fPath || !initial.totalBytes) return null;

    return {
      filePath: initial.fPath,
      totalBytes: initial.totalBytes,
      mime: initial.mime,
      async waitForRange(start, end, timeoutMs = 15000) {
        const deadline = Date.now() + timeoutMs;
        while (Date.now() <= deadline && !shuttingDown && watchStreams.has(token)) {
          const snap = await readSnap();
          if (!snap) return false;
          if (snap.bufInfo.isRangeDownloaded(start, end) && fs.existsSync(snap.fPath)) {
            return true;
          }
          await new Promise((r) => setTimeout(r, 250));
        }
        return false;
      }
    };
  }

  async function inspectStreamTracks(token) {
    const st = await watchStatus(token);
    if (!st.filePath || !fs.existsSync(st.filePath)) {
      throw Error('Файл ещё не готов для анализа дорожек');
    }
    return require('./codec-tools.cjs').inspect(st.filePath);
  }

  async function status() {
    const { downloadDir } = getConfig();
    const policy = routePolicyMeta();
    if (!child || child.exitCode !== null || !rpcPort) {
      return {
        running: false,
        downloadDir,
        totalDownloadSpeed: 0,
        totalUploadSpeed: 0,
        activeCount: 0,
        jobs: [],
        ...policy
      };
    }

    let active = [];
    let waiting = [];
    let stopped = [];
    try {
      [active, waiting, stopped] = await Promise.all([
        rpc('aria2.tellActive', [TELL_FIELDS]),
        rpc('aria2.tellWaiting', [0, 100, TELL_FIELDS]),
        rpc('aria2.tellStopped', [0, 100, TELL_FIELDS])
      ]);
    } catch {
      return {
        running: false,
        downloadDir,
        totalDownloadSpeed: 0,
        totalUploadSpeed: 0,
        activeCount: 0,
        jobs: [],
        ...policy
      };
    }

    const allAria = [...active, ...waiting, ...stopped];
    const byGid = new Map(allAria.map((x) => [x.gid, x]));
    const byHash = new Map(allAria.filter((x) => x.infoHash).map((x) => [x.infoHash.toLowerCase(), x]));
    const existingMedia = media ? media.list() : [];

    for (const entry of registry.values()) {
      const a = byGid.get(entry.gid) || (entry.hash && byHash.get(entry.hash));
      if (a && a.gid !== entry.gid) entry.gid = a.gid;
    }

    const jobs = [];
    let totalDownloadSpeed = 0;
    let totalUploadSpeed = 0;
    let activeCount = 0;

    for (const entry of registry.values()) {
      const a = byGid.get(entry.gid) || (entry.hash && byHash.get(entry.hash));
      if (!a) continue;
      entry.itemId = findItemId(entry.magnet, entry.itemId);
      const total = Number(a.totalLength || 0);
      const downloaded = Number(a.completedLength || 0);
      const dlSpeed = Number(a.downloadSpeed || 0);
      const ulSpeed = Number(a.uploadSpeed || 0);
      const state = mapAriaStatus(a.status);
      if (state === 'downloading') activeCount++;
      totalDownloadSpeed += dlSpeed;
      totalUploadSpeed += ulSpeed;

      const rawFiles = a.files || [];
      const files = rawFiles.map((f, idx) => {
        const fPath = path.resolve(f.path || '');
        const len = Number(f.length || 0);
        const comp = Number(f.completedLength || 0);
        const isVideo = VIDEO_EXT_RE.test(fPath);
        const ready = len > 0 && comp >= len && fs.existsSync(fPath);
        const buf = isVideo
          ? analyzeFileBuffer({
              files: rawFiles,
              targetFileIdx: idx,
              pieceLength: a.pieceLength,
              bitfieldHex: a.bitfield,
              totalLength: a.totalLength
            })
          : { watchReady: false, contiguousHeadBytes: 0 };
        let mediaId = null;
        if (ready && entry.itemId) {
          const baseName = path.basename(fPath);
          const hit = existingMedia.find((m) => m.item_id === entry.itemId && m.label === baseName && m.available);
          if (hit) mediaId = hit.id;
        }
        return {
          index: idx + 1,
          path: fPath,
          name: path.basename(fPath),
          length: len,
          completedLength: comp,
          percent: len > 0 ? Math.min(100, Math.round((comp / len) * 1000) / 10) : 0,
          isVideo,
          ready,
          watchReady: buf.watchReady,
          contiguousHeadBytes: buf.contiguousHeadBytes,
          mediaId
        };
      });

      maybeAutoAttach(entry, files);

      jobs.push({
        key: entry.key,
        hash: entry.hash || (a.infoHash ? a.infoHash.toLowerCase() : null),
        magnet: entry.magnet,
        gid: a.gid,
        itemId: entry.itemId,
        title: a.bittorrent?.info?.name || entry.key,
        state,
        total,
        downloaded,
        percent: total > 0 ? Math.min(100, Math.round((downloaded / total) * 1000) / 10) : 0,
        downloadSpeed: dlSpeed,
        uploadSpeed: ulSpeed,
        connections: Number(a.connections || 0),
        dir: a.dir || entry.dir || downloadDir,
        error: a.errorMessage || null,
        files
      });
    }

    return {
      running: true,
      downloadDir,
      totalDownloadSpeed,
      totalUploadSpeed,
      activeCount,
      jobs,
      ...policy
    };
  }

  async function resolveFile(keyOrHash, targetPath = null) {
    const snap = await status();
    const k = String(keyOrHash || '').toLowerCase();
    const job = snap.jobs.find((j) => j.key.toLowerCase() === k || j.hash === k);
    if (!job) throw Error('Задание не найдено в загрузчике');
    if (targetPath) {
      const normTarget = path.resolve(targetPath);
      const hit = job.files.find((f) => path.resolve(f.path) === normTarget);
      if (hit && fs.existsSync(hit.path)) return hit.path;
    }
    const readyVid = job.files.find((f) => f.isVideo && f.ready) || job.files.find((f) => fs.existsSync(f.path));
    if (readyVid) return readyVid.path;
    if (job.dir && fs.existsSync(job.dir)) return job.dir;
    throw Error('Файл ещё не создан на диске');
  }

  async function attachReadyFile({ key, filePath, itemId = null } = {}) {
    const snap = await status();
    const k = String(key || '').toLowerCase();
    const job = snap.jobs.find((j) => j.key.toLowerCase() === k || j.hash === k);
    if (!job) throw Error('Задание не найдено');

    const target = filePath
      ? job.files.find((f) => path.resolve(f.path) === path.resolve(filePath) && f.ready)
      : job.files.find((f) => f.isVideo && f.ready);
    if (!target || !fs.existsSync(target.path)) {
      throw Error('Видеофайл ещё не догружен');
    }

    let finalItemId = itemId || job.itemId || findItemId(job.magnet, null);
    if (!finalItemId && db) {
      const cat = db.load();
      const rawTitle = String(job.title || target.name || 'Новое видео')
        .replace(/\.(mkv|mp4|avi|webm|mov|m4v|ogv)$/i, '')
        .replace(/[._]+/g, ' ')
        .trim();
      const newCard = {
        id: randomUUID(),
        title: rawTitle.slice(0, 120),
        kind: job.files.filter((f) => f.isVideo).length > 1 ? 'Сериал' : 'Фильм',
        imdb: null,
        kp: null
      };
      cat.items.unshift(newCard);
      cat.queueLinks = (cat.queueLinks || []).filter((l) => l.magnet !== job.magnet);
      cat.queueLinks.push({ magnet: job.magnet, itemId: newCard.id, addedAt: new Date().toISOString() });
      db.save(cat, cat.revision);
      finalItemId = newCard.id;
      const reg = registry.get(job.key);
      if (reg) reg.itemId = finalItemId;
    }

    if (!finalItemId) throw Error('Не удалось определить карточку фильма');
    const row = media.attach(finalItemId, target.path);
    return { itemId: finalItemId, mediaId: row.id, file: target.path };
  }

  async function shutdown() {
    shuttingDown = true;
    watchStreams.clear();
    if (!child) return;
    const proc = child;
    try {
      await rpc('aria2.forceShutdown');
    } catch {}
    for (let i = 0; i < 20 && proc.exitCode === null; i++) {
      await new Promise((r) => setTimeout(r, 100));
    }
    if (proc.exitCode === null && !proc.killed) {
      try {
        proc.kill();
      } catch {}
    }
    child = null;
    rpcPort = null;
    rpcSecret = null;
  }

  return {
    getConfig,
    setDownloadDir,
    start,
    pause,
    resume,
    cancel,
    status,
    resolveFile,
    attachReadyFile,
    prepareWatch,
    watchStatus,
    watchStop,
    getStreamDescriptor,
    inspectStreamTracks,
    shutdown
  };
}

module.exports = {
  createDirectDownloader,
  extractHash,
  findAria2Exe,
  parseBitfield,
  analyzeFileBuffer
};
