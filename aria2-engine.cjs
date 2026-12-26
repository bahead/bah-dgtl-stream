'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');
function loadSibling(name) {
  const local = path.join(__dirname, name);
  return require(fs.existsSync(local) ? local : path.join(__dirname, '..', '..', name));
}

const { verificationPlan } = loadSibling('torrent-meta.cjs');
const { verify } = loadSibling('verified-video.cjs');

const EXE = fs.existsSync(path.join(__dirname, '../engine-aria2/aria2-1.37.0-win-64bit-build1/aria2c.exe'))
  ? path.join(__dirname, '../engine-aria2/aria2-1.37.0-win-64bit-build1/aria2c.exe')
  : path.join(__dirname, '../../../engine-aria2/aria2-1.37.0-win-64bit-build1/aria2c.exe');
const SHA = 'be2099c214f63a3cb4954b09a0becd6e2e34660b886d4c898d260febfe9d70c2';

function engine() {
  if (createHash('sha256').update(fs.readFileSync(EXE)).digest('hex') !== SHA) {
    throw Error('Engine hash mismatch');
  }
  return EXE;
}

// Test envelope is limited to the exact synthetic metadata; no user tracker or public peers.
function loopbackTorrent(raw, tracker) {
  const u = new URL(tracker);
  if (
    u.protocol !== 'http:' ||
    u.hostname !== '127.0.0.1' ||
    !u.port ||
    u.pathname !== '/announce' ||
    u.search ||
    u.hash ||
    u.username ||
    u.password
  ) {
    throw Error('Loopback only');
  }
  const m = verificationPlan(raw);
  if (!m.single || m.total > 64 * 1024 * 1024 || !raw.subarray(0, 7).equals(Buffer.from('d4:info'))) {
    throw Error('Expected bounded single-file fixture');
  }
  const t = Buffer.concat([Buffer.from('d8:announce' + Buffer.byteLength(tracker) + ':' + tracker), raw.subarray(1)]);
  if (verificationPlan(t).hash !== m.hash) throw Error('Info hash changed');
  return t;
}

function start({ torrent, dir, port, seed = false, rate = null, rpc = null, streamPriority = false }) {
  const base = [
    '--no-conf=true',
    '--disable-ipv6=true',
    '--enable-dht=false',
    '--enable-dht6=false',
    '--enable-peer-exchange=false',
    '--bt-enable-lpd=false',
    '--interface=127.0.0.1',
    '--listen-port=' + port,
    '--enable-rpc=false',
    '--bt-tracker-connect-timeout=5',
    '--bt-tracker-timeout=8',
    '--bt-stop-timeout=15',
    '--bt-max-peers=2',
    '--max-tries=1',
    '--file-allocation=none',
    '--auto-file-renaming=false',
    '--allow-overwrite=false',
    '--check-integrity=true',
    '--auto-save-interval=1',
    '--seed-time=' + (seed ? '2' : '0'),
    '--seed-ratio=0.0',
    '--summary-interval=1',
    '--console-log-level=notice',
    '--download-result=hide',
    '--dir=' + dir,
    torrent
  ];
  if (rpc) base.splice(base.indexOf('--enable-rpc=false'), 1, ...rpc.args());
  if (streamPriority && !rate) {
    base.splice(base.length - 1, 0, '--bt-prioritize-piece=head=32M,tail=2M');
  }
  if (rate) {
    base.splice(
      base.length - 1,
      0,
      '--max-download-limit=' + rate,
      streamPriority ? '--bt-prioritize-piece=head=32M,tail=2M' : '--bt-prioritize-piece=head=1M'
    );
  }
  const child = spawn(engine(), base, { cwd: dir, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  for (const s of [child.stdout, child.stderr]) {
    s.on('data', (b) => {
      log = (log + b.toString()).slice(-8000);
    });
  }
  const done = new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code, signal) => resolve({ code, signal, log }));
  });
  return {
    child,
    done,
    stop: () => {
      if (child.exitCode === null && !child.killed) child.kill();
    },
    log: () => log
  };
}

async function downloadAndAttach({ db, media, hash, torrent, dir, port, signal }) {
  const src = db.torrentForVideo(hash);
  const raw = fs.readFileSync(torrent);
  const m = verificationPlan(raw);
  if (m.hash !== hash || !m.single || verificationPlan(src.raw).hash !== hash) throw Error('Source changed');
  const job = start({ torrent, dir, port, streamPriority: true });
  const abort = () => job.stop();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    const exit = await job.done;
    if (exit.code !== 0) throw Error('Engine failed: ' + exit.code + ' ' + exit.log.slice(-1500));
    signal?.throwIfAborted();
    const file = path.join(dir, m.title);
    const result = await verify(src.raw, file, { signal: signal || AbortSignal.timeout(60000) });
    const current = db.torrentForVideo(hash);
    if (current.itemId !== src.itemId || !current.raw.equals(src.raw)) throw Error('Queue changed');
    return { media: media.attachVerified(src.itemId, result), verified: result, exit };
  } finally {
    signal?.removeEventListener('abort', abort);
    job.stop();
  }
}

module.exports = { engine, loopbackTorrent, start, downloadAndAttach };
