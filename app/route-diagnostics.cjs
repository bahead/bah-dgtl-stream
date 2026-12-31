'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');

const DEFAULT_PREFIXES = new Set([
  '0.0.0.0/0',
  '0.0.0.0/1',
  '128.0.0.0/1',
  '::/0',
  '::/1',
  '8000::/1',
]);
const DEFAULT_ROUTE_PREFIXES = new Set(['0.0.0.0/0', '::/0']);
const REQUIRED_PROFILES = ['domain', 'private', 'public'];
const TUNNEL_PATTERN = /v2ray|tun|wireguard|tap|vpn/i;

const BLOCKER_MESSAGES = {
  'firewall-disabled': 'Брандмауэр Windows выключен или активны не все профили (Domain/Private/Public)',
  'no-aria2-firewall-rule': 'Нет правила Брандмауэра Windows для точного пути aria2c.exe',
  'non-tunnel-default-route': 'Обнаружен маршрут по умолчанию (0.0.0.0/0 или ::/0) через не-туннельный адаптер',
  'no-active-tunnel': 'Не найден активный VPN/туннельный сетевой адаптер',
  'wire-accounting-unverified': 'Не подключён per-process ETW/WFP учёт фактических wire-байт',
};

const script = String.raw`$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false)
$a=@(Get-NetAdapter | ForEach-Object { [pscustomobject]@{id=[int]$_.ifIndex;name=[string]$_.Name;description=[string]$_.InterfaceDescription;up=($_.Status -eq 'Up');guid=[string]$_.InterfaceGuid;luid=[string]$_.NetLuid} })
$r=@(Get-NetRoute | Where-Object {$_.DestinationPrefix -in @('0.0.0.0/0','0.0.0.0/1','128.0.0.0/1','::/0','::/1','8000::/1')} | ForEach-Object {[pscustomobject]@{id=[int]$_.InterfaceIndex;prefix=[string]$_.DestinationPrefix;metric=[int]$_.RouteMetric}})
$s=@(Get-NetAdapterStatistics | ForEach-Object {[pscustomobject]@{name=[string]$_.Name;rx=[string]$_.ReceivedBytes;tx=[string]$_.SentBytes}})
$fw=@(Get-NetFirewallProfile | Select-Object Name,Enabled | ForEach-Object {[pscustomobject]@{name=[string]$_.Name;enabled=([bool]$_.Enabled)}})
$ar=@(Get-NetFirewallApplicationFilter | Where-Object { $_.Program -like '*aria2c.exe*' } | Select-Object InstanceID,Program | ForEach-Object {[pscustomobject]@{instanceId=[string]$_.InstanceID;program=[string]$_.Program}})
$ig=@(Get-NetFirewallRule -Group 'BAH-STREAM-ARIA2-ISOLATION' -ErrorAction SilentlyContinue | ForEach-Object { $af=$_ | Get-NetFirewallAddressFilter -ErrorAction SilentlyContinue | Select-Object -First 1; [pscustomobject]@{name=[string]$_.DisplayName;direction=[string]$_.Direction;action=[string]$_.Action;enabled=([string]$_.Enabled -eq 'True');remoteAddress=[string]($af.RemoteAddress -join ',')} })
[pscustomobject]@{adapters=$a;routes=$r;stats=$s;firewall=$fw;aria2Rules=$ar;isolationGroup=$ig}|ConvertTo-Json -Depth 5 -Compress`;

const safeCounter = (n) =>
  typeof n === 'string' && /^\d{1,16}$/.test(n) && Number.isSafeInteger(Number(n))
    ? Number(n)
    : null;

const normWinPath = (p) =>
  path.win32.normalize(String(p || '').trim()).replace(/\//g, '\\').toLowerCase();

function defaultAria2Path() {
  for (const rel of [
    '../engine-aria2/aria2-1.37.0-win-64bit-build1/aria2c.exe',
    '../../../engine-aria2/aria2-1.37.0-win-64bit-build1/aria2c.exe',
  ]) {
    const candidate = path.resolve(__dirname, rel);
    if (fs.existsSync(candidate)) return candidate;
  }
  return path.resolve(__dirname, '../engine-aria2/aria2-1.37.0-win-64bit-build1/aria2c.exe');
}

function defaultRead() {
  if (process.platform !== 'win32') {
    return Promise.resolve({ adapters: [], firewallRules: [], proxyEnabled: false, note: 'Проверка маршрута Windows недоступна на ' + process.platform });
  }
  return new Promise((resolve, reject) => {
    const ps = path.join(
      process.env.SystemRoot || 'C:\\Windows',
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe'
    );
    execFile(
      ps,
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { timeout: 20000, maxBuffer: 256 * 1024, windowsHide: true, encoding: 'utf8' },
      (err, stdout) => {
        if (err) return reject(Error('Windows diagnostics unavailable'));
        try {
          resolve(JSON.parse(String(stdout || '').replace(/^\uFEFF/, '')));
        } catch {
          reject(Error('Invalid diagnostic response'));
        }
      }
    );
  });
}

function parseFirewall(rawList) {
  const byProfile = new Map();
  const normalized = [];
  for (const item of rawList) {
    const name = String(item?.name ?? item?.Name ?? '').trim();
    const rawEnabled = item?.enabled ?? item?.Enabled;
    const enabled =
      rawEnabled === true || rawEnabled === 1 || rawEnabled === 'True' || rawEnabled === 'true';
    if (!name) continue;
    byProfile.set(name.toLowerCase(), enabled);
    normalized.push({ name: name.slice(0, 64), enabled });
  }
  const firewallAllEnabled = REQUIRED_PROFILES.every((p) => byProfile.get(p) === true);
  return { firewall: normalized, firewallAllEnabled };
}

function parseAria2Rules(rawRules, expectedAria2Path) {
  const target = normWinPath(expectedAria2Path);
  const rules = [];
  let aria2RuleCount = 0;
  for (const item of rawRules) {
    const instanceId = String(item?.instanceId ?? item?.InstanceID ?? '').slice(0, 200);
    const program = String(item?.program ?? item?.Program ?? '').slice(0, 400);
    const matchesPath = Boolean(program) && normWinPath(program) === target;
    if (matchesPath) aria2RuleCount += 1;
    rules.push({ instanceId, program, matchesPath });
  }
  return { aria2Rules: rules, aria2RuleCount };
}

function parseIsolationGroup(rawGroup) {
  const list = Array.isArray(rawGroup) ? rawGroup : [];
  let isolationGroupRuleCount = 0;
  let hasOutboundBlock = false;
  let hasOutboundAllow = false;
  let hasInboundRpcAllow = false;
  let hasInboundBlockAny = false;
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const enabled = item.enabled === true || item.Enabled === true || item.Enabled === 'True';
    if (!enabled) continue;
    isolationGroupRuleCount += 1;
    const dir = String(item.direction ?? item.Direction ?? '').toLowerCase();
    const act = String(item.action ?? item.Action ?? '').toLowerCase();
    const rem = String(item.remoteAddress ?? item.RemoteAddress ?? '').toLowerCase();
    if (dir === 'outbound' && act === 'block') hasOutboundBlock = true;
    if (dir === 'outbound' && act === 'allow') hasOutboundAllow = true;
    if (dir === 'inbound' && act === 'allow' && rem.includes('127.0.0.1')) hasInboundRpcAllow = true;
    if (dir === 'inbound' && act === 'block' && /\bany\b/.test(rem)) hasInboundBlockAny = true;
  }
  const rpcOverlapDetected = hasInboundRpcAllow && hasInboundBlockAny;
  return { isolationGroupRuleCount, hasOutboundBlock, hasOutboundAllow, hasInboundRpcAllow, hasInboundBlockAny, rpcOverlapDetected };
}

function isTunnelAdapter(adapter) {
  return TUNNEL_PATTERN.test(`${adapter.name} ${adapter.description}`);
}

function buildEgressGate({
  adapters,
  firewallAllEnabled,
  aria2RuleCount,
  isolationGroupRuleCount = 0,
  hasOutboundBlock = false,
  hasOutboundAllow = false,
  rpcOverlapDetected = false,
}) {
  const tunnelAdapters = adapters
    .filter((a) => a.up && isTunnelAdapter(a))
    .map((a) => a.name);

  const nonTunnelDefaultRoutes = adapters.some(
    (a) =>
      a.up &&
      !isTunnelAdapter(a) &&
      a.routes.some((prefix) => DEFAULT_ROUTE_PREFIXES.has(prefix))
  );

  // Per-process ETW/WFP byte accounting is not connected yet; always false (fail-closed).
  const wireAccountingVerified = false;
  const externalAllowed = Boolean(
    firewallAllEnabled &&
      aria2RuleCount > 0 &&
      !rpcOverlapDetected &&
      !nonTunnelDefaultRoutes &&
      tunnelAdapters.length > 0 &&
      wireAccountingVerified
  );

  const blockerCodes = [];
  if (!firewallAllEnabled) blockerCodes.push('firewall-disabled');
  if (aria2RuleCount === 0) blockerCodes.push('no-aria2-firewall-rule');
  if (nonTunnelDefaultRoutes) blockerCodes.push('non-tunnel-default-route');
  if (tunnelAdapters.length === 0) blockerCodes.push('no-active-tunnel');
  if (!wireAccountingVerified) blockerCodes.push('wire-accounting-unverified');

  const blockers = blockerCodes.map((code) => ({
    code,
    message: BLOCKER_MESSAGES[code],
  }));

  return {
    firewallAllEnabled,
    aria2RuleCount,
    isolationGroupRuleCount,
    hasOutboundBlock,
    hasOutboundAllow,
    rpcOverlapDetected,
    tunnelAdapters,
    nonTunnelDefaultRoutes,
    wireAccountingVerified,
    externalAllowed,
    blockers,
  };
}

function create({ read = defaultRead, clock = Date.now, aria2Path = defaultAria2Path() } = {}) {
  let previous = new Map();
  let busy = false;

  async function inspect() {
    if (busy) throw Error('Диагностика уже выполняется');
    busy = true;
    try {
      const data = await read();
      if (
        !data ||
        !Array.isArray(data.adapters) ||
        !Array.isArray(data.routes) ||
        !Array.isArray(data.stats) ||
        !Array.isArray(data.firewall) ||
        !Array.isArray(data.aria2Rules) ||
        data.adapters.length > 128 ||
        data.routes.length > 512 ||
        data.stats.length > 128 ||
        data.firewall.length > 16 ||
        data.aria2Rules.length > 256
      ) {
        throw Error('Invalid diagnostics');
      }

      const now = clock();
      const next = new Map();
      const adapters = data.adapters
        .filter(
          (a) =>
            Number.isSafeInteger(a.id) &&
            typeof a.name === 'string' &&
            typeof a.guid === 'string'
        )
        .map((a) => {
          const stat = data.stats.find((x) => x.name === a.name);
          const rx = safeCounter(stat?.rx);
          const tx = safeCounter(stat?.tx);
          const key = `${a.guid}|${a.id}`;
          const prior = previous.get(key);
          let delta = null;
          if (a.up && rx !== null && tx !== null) {
            if (prior && rx >= prior.rx && tx >= prior.tx && now >= prior.at) {
              delta = {
                rx: rx - prior.rx,
                tx: tx - prior.tx,
                seconds: (now - prior.at) / 1000,
              };
            }
            next.set(key, { rx, tx, at: now });
          }
          return {
            id: a.id,
            name: a.name.slice(0, 100),
            description: String(a.description || '').slice(0, 160),
            up: a.up === true,
            rx,
            tx,
            delta,
            routes: data.routes
              .filter((r) => r.id === a.id && DEFAULT_PREFIXES.has(r.prefix))
              .map((r) => r.prefix),
          };
        });

      previous = next;

      const { firewall, firewallAllEnabled } = parseFirewall(data.firewall);
      const { aria2Rules, aria2RuleCount } = parseAria2Rules(data.aria2Rules, aria2Path);
      const isolation = parseIsolationGroup(data.isolationGroup);
      const egressGate = buildEgressGate({
        adapters,
        firewallAllEnabled,
        aria2RuleCount,
        ...isolation,
      });

      const reason = egressGate.blockers[0]?.code || 'engine-route-unverified';

      return {
        at: new Date(now).toISOString(),
        adapters,
        firewall,
        aria2Rules,
        egressGate,
        routeVerified: false,
        engineConnected: false,
        allowed: false,
        reason,
      };
    } catch (err) {
      previous.clear();
      throw err;
    } finally {
      busy = false;
    }
  }

  return { inspect };
}

module.exports = { create, defaultAria2Path, normWinPath, isTunnelAdapter };
