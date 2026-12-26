'use strict';

const fs = require('node:fs');
const path = require('node:path');
const net = require('node:net');
const http = require('node:http');
const { randomUUID, createHash, timingSafeEqual } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

function loadSibling(name) {
  const local = path.join(__dirname, name);
  return require(fs.existsSync(local) ? local : path.join(__dirname, '..', '..', name));
}

const { start, loopbackTorrent } = loadSibling('aria2-engine.cjs');
const { verificationPlan } = loadSibling('torrent-meta.cjs');
const { verify } = loadSibling('verified-video.cjs');
const { create: createProgressive } = loadSibling('progressive-lab.cjs');
const recovery = require('./queue-recovery.cjs');
const routeDiag = require('./route-diagnostics.cjs');
const telemetryMod = require('./aria2-telemetry.cjs');

const fixture = 'E:/Code/bah-stream/qa-progressive.mp4';
const allowed = '067243ac32307b3e9cb388de0af3399cb6a214a5';

const listen = (s) =>
  new Promise((res, rej) => {
    s.once('error', rej);
    s.listen(0, '127.0.0.1', () => res(s.address().port));
  });

const close = async (s) => {
  if (s?.listening) {
    s.closeAllConnections?.();
    await new Promise((r) => s.close(r));
  }
};

const free = async () => {
  const s = net.createServer();
  const p = await listen(s);
  await close(s);
  return p;
};

const DEFAULT_FAIL_CLOSED_GATE = {
  firewallAllEnabled: false,
  aria2RuleCount: 0,
  tunnelAdapters: [],
  nonTunnelDefaultRoutes: true,
  wireAccountingVerified: false,
  externalAllowed: false,
  blockers: [
    {
      code: 'engine-route-unverified',
      message: 'Сетевой допуск не проверен (default deny)',
    },
  ],
};

function formatGateReason(gate) {
  if (!gate || !Array.isArray(gate.blockers) || !gate.blockers.length) {
    return 'Внешний трафик запрещён (default deny)';
  }
  return gate.blockers.map((b) => `${b.code}: ${b.message}`).join('; ');
}

function validateHashInput(hash) {
  if (typeof hash !== 'string') {
    throw Error('Некорректный хеш раздачи (ожидается строка 40 hex-символов)');
  }
  if (/^magnet:/i.test(hash.trim())) {
    throw Error('Magnet-ссылка не может быть запущена без локально проверенных метаданных .torrent');
  }
  if (!/^[a-f0-9]{40}$/.test(hash)) {
    throw Error('Некорректный хеш раздачи (ожидается 40 символов SHA-1 hex в нижнем регистре)');
  }
}

function createQueue({
  db,
  media,
  profile,
  authorize = () => null,
  isGranted = () => false,
  routeDiagnostics = null,
  egressGate = null,
} = {}) {
  let job = null;
  let busy = false;
  let closing = false;
  let lastEgressGate = egressGate || DEFAULT_FAIL_CLOSED_GATE;

  const diagnostics = routeDiagnostics || routeDiag.create();

  const visible = (s) =>
    s
      ? {
          hash: s.hash,
          state: s.state,
          verified: s.verified,
          total: s.plan.total,
          canPlay:
            s.early === true &&
            s.verified >= s.plan.pieceLength &&
            s.state === 'downloading',
          resumedBytes: s.resumedBytes || 0,
          error: s.error || null,
          mediaId: s.mediaId || null,
          playbackMode: s.playbackMode || 'after-complete',
        }
      : null;

  async function scan(s) {
    if (!fs.existsSync(s.file)) return;
    const fd = fs.openSync(s.file, 'r');
    try {
      for (let i = 0; i < 16 && s.verified < s.plan.total; i++) {
        const pos = s.verified;
        const n = Math.min(s.plan.pieceLength, s.plan.total - pos);
        const b = Buffer.alloc(n);
        if (fs.readSync(fd, b, 0, n, pos) !== n) break;
        const index = pos / s.plan.pieceLength;
        if (
          !timingSafeEqual(
            createHash('sha1').update(b).digest(),
            s.plan.pieces.subarray(index * 20, index * 20 + 20)
          )
        ) {
          break;
        }
        s.verified += n;
      }
    } finally {
      fs.closeSync(fd);
    }
  }

  async function cleanup(s) {
    s.seed?.stop();
    s.engine?.stop();
    await Promise.allSettled([s.seed?.done, s.engine?.done]);
    await close(s.tracker);
  }

  async function refreshEgressGate() {
    const diag = await diagnostics.inspect();
    lastEgressGate = diag?.egressGate || DEFAULT_FAIL_CLOSED_GATE;
    return lastEgressGate;
  }

  async function begin(hash) {
    if (closing) throw Error('Приложение закрывается');
    validateHashInput(hash);
    if (
      busy ||
      (job && ['starting', 'downloading', 'verifying', 'cancelling'].includes(job.state))
    ) {
      throw Error('Загрузка уже запущена');
    }
    if (job?.stream) throw Error('Закрой просмотр');

    busy = true;
    let s;
    try {
      if (job?.task) await job.task;

      const source = db?.torrentForVideo?.(hash);
      if (!source || !Buffer.isBuffer(source.raw)) {
        throw Error('Метаданные .torrent не найдены в базе');
      }

      const raw = source.raw;
      const plan = verificationPlan(raw);
      if (plan.hash !== hash) {
        throw Error('Хеш метаданных не совпадает с запрошенным заданием');
      }

      const container = recovery.describeContainer(plan, {
        fmp4: source.fmp4 === true || plan.hash === allowed,
      });

      const grant = await authorize({ hash, source, plan, container });
      if (closing) throw Error('Приложение закрывается');
      if (!grant || typeof grant !== 'object') {
        throw Error('Нет разрешённого источника загрузки');
      }

      if (grant.mode !== 'local-fixture') {
        const gate = await refreshEgressGate();
        if (gate?.externalAllowed !== true) {
          throw Error(`Внешний P2P запрещён (default deny): ${formatGateReason(gate)}`);
        }
        throw Error('Внешний P2P-транспорт не подключён');
      }

      if (
        typeof grant.seedFile !== 'string' ||
        !Buffer.isBuffer(grant.raw) ||
        !raw.equals(grant.raw) ||
        plan.hash !== hash
      ) {
        throw Error('Нет разрешённого источника загрузки');
      }

      if (
        media
          .list()
          .some((r) => r.item_id === source.itemId && r.verified_hash === hash && r.available)
      ) {
        throw Error('Видео уже готово');
      }

      const finalContainer = recovery.describeContainer(plan, {
        fmp4:
          source.fmp4 === true ||
          grant.fmp4 === true ||
          grant.early === true ||
          plan.hash === allowed,
      });

      const saved = recovery.open(profile, source, plan);
      const { dir, seedDir, downloadDir } = saved;
      const seedFile = path.join(seedDir, plan.title);
      if (!recovery.regular(seedFile)) {
        fs.copyFileSync(grant.seedFile, seedFile, fs.constants.COPYFILE_EXCL);
      }
      await verify(raw, seedFile);
      if (closing) throw Error('Приложение закрывается');

      s = job = {
        hash,
        plan,
        source,
        dir,
        file: saved.file,
        state: 'starting',
        verified: 0,
        abort: new AbortController(),
        stream: null,
        saved,
        playbackMode: finalContainer.playbackMode,
        early: finalContainer.earlyCandidate && grant.early === true,
      };

      while (s.verified < plan.total) {
        const prior = s.verified;
        await scan(s);
        if (prior === s.verified) break;
      }
      s.resumedBytes = s.verified;
      saved.save('starting', s.verified);

      const seedPort = await free();
      const downloadPort = await free();
      if (seedPort === downloadPort) throw Error('Порт занят');

      let seeded = false;
      s.tracker = http.createServer((req, res) => {
        if (req.socket.remoteAddress !== '127.0.0.1' || !req.url.startsWith('/announce?')) {
          res.writeHead(403).end();
          return;
        }
        const p = Number(new URL(req.url, 'http://127.0.0.1').searchParams.get('port'));
        if (![seedPort, downloadPort].includes(p)) {
          res.writeHead(403).end();
          return;
        }
        if (p === seedPort) seeded = true;
        const peers =
          p === downloadPort
            ? Buffer.from([127, 0, 0, 1, seedPort >> 8, seedPort & 255])
            : Buffer.alloc(0);
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end(
          Buffer.concat([
            Buffer.from(`d8:intervali2e5:peers${peers.length}:`),
            peers,
            Buffer.from('e'),
          ])
        );
      });

      const port = await listen(s.tracker);
      const torrent = path.join(dir, `fixture-${randomUUID()}.torrent`);
      fs.writeFileSync(
        torrent,
        loopbackTorrent(raw, `http://127.0.0.1:${port}/announce`),
        { flag: 'wx' }
      );

      s.seed = start({ torrent, dir: seedDir, port: seedPort, seed: true });
      for (let i = 0; i < 80 && !seeded; i++) {
        s.abort.signal.throwIfAborted();
        await delay(100);
      }
      if (!seeded) throw Error('Источник не подключился');
      s.abort.signal.throwIfAborted();

      s.rpc = await telemetryMod.create();
      s.abort.signal.throwIfAborted();
      s.engine = start({
        torrent,
        dir: downloadDir,
        port: downloadPort,
        rate: grant.rate || null,
        rpc: s.rpc,
      });
      s.state = 'downloading';
      saved.save('downloading', s.verified);

      s.task = (async () => {
        try {
          let done = null;
          s.engine.done.then(
            (v) => {
              done = v;
            },
            (e) => {
              done = { code: -1, log: e.message };
            }
          );
          const deadline = Date.now() + 180000;
          let lastPoll = 0;
          let shutdownAsked = false;

          while (!done) {
            if (Date.now() - lastPoll >= 750) {
              lastPoll = Date.now();
              try {
                s.lastPayload = await s.rpc.sample();
                if (s.lastPayload.status === 'complete' && !shutdownAsked) {
                  shutdownAsked = true;
                  await s.rpc.shutdown();
                }
              } catch {}
            }
            s.abort.signal.throwIfAborted();
            if (Date.now() > deadline) throw Error('Тайм-аут загрузки');
            const prior = s.verified;
            await scan(s);
            if (s.verified !== prior) saved.save('downloading', s.verified);
            await delay(150, undefined, { signal: s.abort.signal });
          }

          s.abort.signal.throwIfAborted();
          if (done.code !== 0) throw Error(`Движок завершился: ${done.code}`);

          s.state = 'verifying';
          const v = await verify(raw, s.file, { signal: s.abort.signal });
          s.abort.signal.throwIfAborted();

          const current = db.torrentForVideo(hash);
          if (current.itemId !== source.itemId || !current.raw.equals(raw)) {
            throw Error('Задание изменилось');
          }
          const r = media.attachVerified(source.itemId, v);
          s.mediaId = r.id;
          s.verified = plan.total;
          s.state = 'ready';
        } catch (e) {
          s.state = s.abort.signal.aborted ? 'cancelled' : 'error';
          s.error = s.abort.signal.aborted ? null : String(e.message || e);
        } finally {
          await cleanup(s);
          saved.save(s.state, s.verified);
        }
      })();

      return visible(s);
    } catch (e) {
      if (s) {
        s.state = s.abort.signal.aborted ? 'cancelled' : 'error';
        s.error = String(e.message || e);
        await cleanup(s);
        s.saved.save(s.state, s.verified);
      }
      throw e;
    } finally {
      busy = false;
    }
  }

  async function cancel(hash) {
    const s = job;
    if (!s || s.hash !== hash) return null;
    if (['starting', 'downloading', 'verifying'].includes(s.state)) {
      s.state = 'cancelling';
      s.abort.abort();
      s.engine?.stop();
      if (s.task) await s.task;
      else while (busy) await delay(50);
    }
    return visible(s);
  }

  function openStream(hash) {
    const s = job;
    if (
      !s ||
      s.hash !== hash ||
      !s.early ||
      !['downloading', 'ready', 'verifying'].includes(s.state) ||
      s.stream
    ) {
      throw Error('Поток недоступен');
    }
    const token = randomUUID();
    s.stream = { token, plan: createProgressive(s.source.raw), index: 0, busy: false };
    return {
      token,
      total: s.plan.total,
      mime: 'video/mp4; codecs="avc1.42c01e, mp4a.40.2"',
      transport: 'p2p-loopback',
    };
  }

  async function pull(token) {
    const s = job;
    const t = s?.stream;
    if (!t || t.token !== token || t.busy) throw Error('Поток закрыт');
    t.busy = true;
    try {
      while (t.index * s.plan.pieceLength >= s.verified && s.state !== 'ready') {
        if (s.stream !== t || ['error', 'cancelled', 'cancelling'].includes(s.state)) {
          throw Error('Загрузка остановлена');
        }
        await delay(80);
      }
      if (s.stream !== t) throw Error('Поток закрыт');
      const out = [];
      const fd = fs.openSync(s.file, 'r');
      try {
        for (let i = 0; i < 4 && t.index < s.plan.pieceCount; i++) {
          const pos = t.index * s.plan.pieceLength;
          const n = Math.min(s.plan.pieceLength, s.plan.total - pos);
          if (pos + n > s.verified) break;
          const b = Buffer.alloc(n);
          if (fs.readSync(fd, b, 0, n, pos) !== n) throw Error('Неполная часть');
          out.push(...t.plan.push(t.index++, b));
        }
      } finally {
        fs.closeSync(fd);
      }
      return {
        ...t.plan.status(),
        downloaded: s.verified,
        maxRead: s.plan.pieceLength,
        segments: out.map((x) => ({ kind: x.kind, base64: x.bytes.toString('base64') })),
      };
    } finally {
      t.busy = false;
    }
  }

  function describe(hash) {
    const gate = lastEgressGate || DEFAULT_FAIL_CLOSED_GATE;
    const gateText = formatGateReason(gate);
    try {
      validateHashInput(hash);
      const source = db?.torrentForVideo?.(hash);
      if (!source || !Buffer.isBuffer(source.raw)) {
        return {
          supported: false,
          allowed: false,
          type: null,
          playbackMode: null,
          earlyCandidate: false,
          reason: 'Метаданные .torrent не найдены в базе',
          egressReason: gateText,
        };
      }
      const plan = verificationPlan(source.raw);
      if (plan.hash !== hash) {
        return {
          supported: false,
          allowed: false,
          type: null,
          playbackMode: null,
          earlyCandidate: false,
          reason: 'Хеш метаданных не совпадает с запрошенным заданием',
          egressReason: gateText,
        };
      }
      const container = recovery.describeContainer(plan, {
        fmp4: source.fmp4 === true || plan.hash === allowed,
      });

      const grantResult = isGranted(hash, source, plan);
      const granted =
        grantResult === true ||
        (grantResult !== null &&
          typeof grantResult === 'object' &&
          grantResult.allowed === true);
      const grantMode =
        grantResult && typeof grantResult === 'object' ? grantResult.mode || null : null;

      if (!granted) {
        return {
          supported: true,
          allowed: false,
          type: container.type,
          playbackMode: container.playbackMode,
          earlyCandidate: container.earlyCandidate,
          reason: container.reason,
          egressReason: 'Нет явного разрешения (grant) на источник загрузки',
        };
      }

      if (grantMode === 'local-fixture') {
        return {
          supported: true,
          allowed: true,
          type: container.type,
          playbackMode: container.playbackMode,
          earlyCandidate: container.earlyCandidate,
          reason: container.reason,
          egressReason: 'Локальная проверенная фикстура (loopback 127.0.0.1)',
        };
      }

      const externalOk = gate.externalAllowed === true;
      return {
        supported: true,
        allowed: externalOk,
        type: container.type,
        playbackMode: container.playbackMode,
        earlyCandidate: container.earlyCandidate,
        reason: container.reason,
        egressReason: externalOk ? 'Внешний туннельный маршрут подтверждён' : gateText,
      };
    } catch (err) {
      return {
        supported: false,
        allowed: false,
        type: null,
        playbackMode: null,
        earlyCandidate: false,
        reason: String(err?.message || err),
        egressReason: gateText,
      };
    }
  }

  async function telemetry() {
    const s = job;
    const gate = lastEgressGate || DEFAULT_FAIL_CLOSED_GATE;
    if (!s?.rpc || !s.engine || s.engine.child.exitCode !== null) {
      return {
        engineConnected: false,
        routeVerified: false,
        egressGate: gate,
        accountingKind: 'aria2-payload',
        payload: null,
        sockets: null,
        wireBytes: null,
        overheadBytes: null,
        vpnTariffCharged: null,
      };
    }
    let payload = s.lastPayload || null;
    let sockets = null;
    try {
      payload = await s.rpc.sample();
    } catch {}
    try {
      sockets = await telemetryMod.inspectProcess(s.engine.child.pid);
    } catch {}
    return {
      engineConnected: Boolean(payload),
      routeVerified: false,
      egressGate: gate,
      accountingKind: 'aria2-payload',
      payload,
      sockets,
      wireBytes: null,
      overheadBytes: null,
      vpnTariffCharged: null,
    };
  }

  return {
    begin,
    cancel,
    describe,
    telemetry,
    refreshEgressGate,
    status(hash) {
      if (job && (!hash || job.hash === hash)) return visible(job);
      if (!hash) return null;
      try {
        const source = db.torrentForVideo(hash);
        const plan = verificationPlan(source.raw);
        const ready = media
          .list()
          .find((r) => r.item_id === source.itemId && r.verified_hash === hash && r.available);
        if (ready) {
          return {
            hash,
            state: 'ready',
            verified: plan.total,
            total: plan.total,
            canPlay: false,
            mediaId: ready.id,
          };
        }
        return recovery.pending(profile, source, plan);
      } catch {
        return null;
      }
    },
    openStream,
    pull,
    stop(token) {
      if (job?.stream?.token === token) job.stream = null;
      return true;
    },
    async close() {
      closing = true;
      if (job) {
        job.stream = null;
        await cancel(job.hash);
      }
      while (busy) await delay(50);
      await job?.task;
    },
  };
}

module.exports = { createQueue, allowed, fixture };
