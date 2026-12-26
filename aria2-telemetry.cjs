'use strict';

const net = require('node:net');
const path = require('node:path');
const { randomBytes, randomUUID } = require('node:crypto');
const { execFile } = require('node:child_process');

const int = (v) => {
  if (typeof v !== 'string' || !/^\d{1,16}$/.test(v) || !Number.isSafeInteger(Number(v))) {
    throw Error('Invalid aria2 counter');
  }
  return Number(v);
};

const loopback = (a) => a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';

function classifySockets(v) {
  if (!v || !Array.isArray(v.tcp) || !Array.isArray(v.udp)) {
    throw Error('Invalid socket telemetry');
  }
  const active = v.tcp.filter((x) => x && x.state === 'Established');
  const listen = v.tcp.filter((x) => x && x.state === 'Listen');
  const nonLoopbackActive = active.filter((x) => !loopback(x.local) || !loopback(x.remote)).length;
  const nonLoopbackListeners = listen.filter((x) => !loopback(x.local)).length;
  const nonLoopbackUdp = v.udp.filter((x) => x && !loopback(x.local)).length;
  const leakDetected = nonLoopbackActive > 0 || nonLoopbackUdp > 0;
  return {
    active: active.length,
    listeners: listen.length,
    udp: v.udp.length,
    nonLoopbackActive,
    nonLoopbackListeners,
    nonLoopbackUdp,
    leakDetected,
  };
}

async function create() {
  const server = net.createServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const { port } = server.address();
  await new Promise((resolve) => server.close(resolve));

  const secret = randomBytes(32).toString('hex');
  const gid = randomBytes(8).toString('hex');

  async function call(method, params = [], auth = true) {
    const id = randomUUID();
    const res = await fetch(`http://127.0.0.1:${port}/jsonrpc`, {
      method: 'POST',
      redirect: 'error',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id,
        method: `aria2.${method}`,
        params: [...(auth ? [`token:${secret}`] : []), ...params],
      }),
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) throw Error('aria2 RPC unavailable');
    const json = await res.json();
    if (json.id !== id || json.error || json.result === undefined) {
      throw Error('aria2 RPC rejected');
    }
    return json.result;
  }

  async function sample() {
    const s = await call('tellStatus', [
      gid,
      [
        'gid',
        'status',
        'totalLength',
        'completedLength',
        'uploadLength',
        'downloadSpeed',
        'uploadSpeed',
        'connections',
      ],
    ]);
    if (s.gid !== gid) throw Error('Wrong aria2 session');
    const v = {
      at: new Date().toISOString(),
      status: s.status,
      total: int(s.totalLength),
      completed: int(s.completedLength),
      uploaded: int(s.uploadLength || '0'),
      downloadSpeed: int(s.downloadSpeed),
      uploadSpeed: int(s.uploadSpeed),
      connections: int(s.connections),
      kind: 'aria2-payload',
      accountingKind: 'aria2-payload',
      wireBytes: null,
      overheadBytes: null,
      vpnTariffCharged: null,
    };
    if (v.completed > v.total) throw Error('Invalid completed length');
    return v;
  }

  return {
    args: () => [
      '--enable-rpc=true',
      '--rpc-listen-all=false',
      '--rpc-allow-origin-all=false',
      `--rpc-listen-port=${port}`,
      `--rpc-secret=${secret}`,
      `--gid=${gid}`,
    ],
    sample,
    version: () => call('getVersion'),
    unauthorized: () => call('getVersion', [], false),
    shutdown: () => call('shutdown'),
  };
}

async function inspectProcess(pid) {
  if (!Number.isSafeInteger(pid) || pid <= 0) throw Error('Invalid process');
  const cmd =
    '$ErrorActionPreference="Stop";[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false);' +
    `$tcp=@(Get-NetTCPConnection|Where-Object OwningProcess -eq ${pid}|ForEach-Object {[pscustomobject]@{local=$_.LocalAddress;remote=$_.RemoteAddress;state=[string]$_.State}});` +
    `$udp=@(Get-NetUDPEndpoint|Where-Object OwningProcess -eq ${pid}|ForEach-Object {[pscustomobject]@{local=$_.LocalAddress}});` +
    '[pscustomobject]@{tcp=$tcp;udp=$udp}|ConvertTo-Json -Compress';

  const ps = path.join(
    process.env.SystemRoot || 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe'
  );

  const v = await new Promise((resolve, reject) => {
    execFile(
      ps,
      ['-NoProfile', '-NonInteractive', '-Command', cmd],
      { timeout: 8000, windowsHide: true, maxBuffer: 65536, encoding: 'utf8' },
      (err, stdout) => {
        if (err) return reject(Error('Windows socket telemetry unavailable'));
        try {
          resolve(JSON.parse(String(stdout || '').replace(/^\uFEFF/, '')));
        } catch {
          reject(Error('Invalid socket telemetry'));
        }
      }
    );
  });

  const classified = classifySockets(v);
  return {
    at: new Date().toISOString(),
    pid,
    ...classified,
    routeVerified: false,
    accountingKind: 'loopback-socket-observation',
    wireBytes: null,
    overheadBytes: null,
    vpnTariffCharged: null,
  };
}

module.exports = { create, inspectProcess, classifySockets };
