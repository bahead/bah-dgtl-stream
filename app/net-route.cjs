'use strict';
// Выбор пути в сеть: напрямую или через локальный VPN-клиент (v2RayTun, Happ, Clash…), отдельно для каждого сервиса.
// Зовёт main.js при старте, раз в 5 минут и перед трейлером. Если VPN не запущен — всё идёт напрямую.
const fs = require('node:fs');
const net = require('node:net');
const http = require('node:http');
const https = require('node:https');
const os = require('node:os');
const dns = require('node:dns');

const PATHS = [
  ['direct', 'direct://', 'DIRECT'],
  ['http10809', 'http=127.0.0.1:10809;https=127.0.0.1:10809', 'PROXY 127.0.0.1:10809'],
  ['socks10808', 'socks5://127.0.0.1:10808', 'SOCKS5 127.0.0.1:10808'],
  ['http7890', 'http=127.0.0.1:7890;https=127.0.0.1:7890', 'PROXY 127.0.0.1:7890'],
  ['http2080', 'http=127.0.0.1:2080;https=127.0.0.1:2080', 'PROXY 127.0.0.1:2080']
];
const GROUPS = {
  youtube: { probe: 'https://www.youtube.com/generate_204', hosts: ['youtube.com', 'youtube-nocookie.com', 'ytimg.com', 'googlevideo.com', 'ggpht.com', 'youtu.be'] },
  wiki: { probe: 'https://www.wikidata.org/w/api.php?action=query&meta=siteinfo&format=json', hosts: ['wikidata.org', 'wikipedia.org', 'wikimedia.org'] },
  // Российские сервисы: VPN им не нужен, а его обрыв не должен их ронять.
  ru: { probe: 'https://rutube.ru/api/search/video/?format=json&query=a', hosts: ['rutube.ru', 'rtbcdn.ru', 'rutubelist.ru', 'smotrim.ru', 'cdnvideo.ru', 'kinopoisk.ru', 'yandex.net', 'yandex.ru', 'yastatic.net', 'kinopoiskapiunofficial.tech'] },
  imdb: { probe: 'https://v3.sg.media-imdb.com/suggestion/t/tt0816692.json', hosts: ['media-imdb.com', 'imdb.com', 'media-amazon.com', 'imdbws.com'] },
  // Сведения TMDB и его картинки живут на разных адресах: одни открываются в обход VPN, другие только через него.
  tmdb: { probe: 'https://api.themoviedb.org/3/configuration', ok: 401, hosts: ['themoviedb.org'] },
  tmdbimg: { probe: 'https://image.tmdb.org/t/p/w92/gEU2QniE6E77NI6lCU6MxlNBvIx.jpg', hosts: ['tmdb.org'] },
  tvmaze: { probe: 'https://api.tvmaze.com/shows/1', hosts: ['tvmaze.com'] }
};

const groupOf = (h) => Object.keys(GROUPS).find((g) => GROUPS[g].hosts.some((d) => h === d || h.endsWith('.' + d)));
const allowed = (h) => Object.values(GROUPS).some((g) => g.hosts.some((d) => h === d || h.endsWith('.' + d)));

// Адрес настоящей сетевой карты, а не туннеля VPN.
function physical() {
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    if (/tun|tap|vpn|ray|happ|wireguard|clash|vethernet|virtual|loopback|docker/i.test(name)) continue;
    const a = (list || []).find((i) => i.family === 'IPv4' && !i.internal && /^(192\.168|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address));
    if (a) return a.address;
  }
  return null;
}

const overHttps = (host, localAddress) => new Promise((ok, no) => {
  const q = https.get({ host: '8.8.8.8', path: '/resolve?type=A&name=' + encodeURIComponent(host), localAddress, timeout: 3000 }, (r) => {
    let t = '';
    r.on('data', (c) => { t += c; });
    r.on('end', () => { try { ok(JSON.parse(t).Answer.filter((a) => a.type === 1).map((a) => a.data)); } catch (e) { no(e); } });
  });
  q.on('error', no);
  q.on('timeout', () => q.destroy(Error('DNS молчит')));
});

// Обход туннеля: крошечный посредник на 127.0.0.1, выходит с настоящей карты. Пускает только адреса из GROUPS, порт 443, содержимое не видит.
async function startBypass({ pick = physical } = {}) {
  const cache = new Map();
  async function resolve(host) {
    const hit = cache.get(host);
    if (hit && hit.till > Date.now()) return hit.ip;
    const real = (list) => {
      const ok = list.filter((x) => !/^(198\.1[89]|127|0|10)\./.test(x)); // подставные адреса VPN не берём
      if (!ok.length) throw Error('нет адреса');
      return ok[0];
    };
    // Спрашиваем DNS сами: системный поиск при больном VPN висит и занимает потоки, которыми читаются обложки.
    // Обычный вопрос идёт через VPN; молчит — тот же вопрос по https с настоящей карты.
    const ask = async (rs) => real(await rs.resolve4(host));
    let ip;
    try { ip = await Promise.any([...servers.map(ask), new Promise((r) => setTimeout(r, 400)).then(() => overHttps(host, from())).then(real)]); } catch (e) {
      if (hit) return hit.ip; // прежний адрес почти всегда ещё верен
      throw e;
    }
    cache.set(host, { ip, till: Date.now() + 300000 });
    return ip;
  }
  const servers = ['77.88.8.8', '8.8.8.8'].map((s) => { const rs = new dns.promises.Resolver({ timeout: 1500, tries: 2 }); rs.setServers([s]); return rs; });
  let card = { at: 0, ip: null }; // список сетевых карт Windows отдаёт долго, на каждое соединение не спрашиваем
  const from = () => { if (Date.now() - card.at > 5000) card = { at: Date.now(), ip: pick() }; return card.ip; };
  const server = http.createServer((_q, res) => { res.writeHead(405); res.end(); });
  server.on('connect', async (req, sock, head) => {
    sock.on('error', () => {});
    const [host, port] = String(req.url).toLowerCase().split(':');
    if (port !== '443' || !allowed(host) || !from()) { sock.end('HTTP/1.1 403 Forbidden\r\n\r\n'); return; }
    try {
      const out = net.connect({ host: await resolve(host), port: 443, localAddress: from() });
      out.setTimeout(8000, () => out.destroy());
      out.once('connect', () => { out.setTimeout(0); sock.write('HTTP/1.1 200 OK\r\n\r\n'); if (head?.length) out.write(head); out.pipe(sock); sock.pipe(out); });
      out.on('error', () => sock.destroy());
      out.on('close', () => sock.destroy());
      sock.on('close', () => out.destroy());
    } catch { sock.end('HTTP/1.1 502 Bad Gateway\r\n\r\n'); }
  });
  await new Promise((ok, no) => { server.once('error', no); server.listen(0, '127.0.0.1', ok); });
  server.unref();
  return { port: server.address().port, close: () => server.close() };
}

function pac(choice) {
  const rows = Object.entries(GROUPS).filter(([g]) => choice[g] && choice[g] !== 'DIRECT')
    .map(([g, v]) => `if(${v.hosts.map((h) => `h==="${h}"||dnsDomainIs(h,".${h}")`).join('||')})return "${choice[g]}; DIRECT";`);
  return `function FindProxyForURL(u,h){${rows.join('')}return "DIRECT";}`;
}

function create({ session, target, onState, file }) {
  let choice = {}, job = null, applied = null, bypass = null, last = 0;
  const probes = new Map(), good = {}; // какие пути отвечали каждому сервису в последний замер
  const pathsNow = () => (bypass ? [PATHS[0], ['bypass', `http=127.0.0.1:${bypass.port};https=127.0.0.1:${bypass.port}`, `PROXY 127.0.0.1:${bypass.port}`], ...PATHS.slice(1)] : PATHS);
  // Рабочие пути помним между запусками: первые картинки идут сразу верной дорогой, а не ждут замера.
  async function prime() {
    bypass ??= await startBypass().catch(() => null);
    let saved = {};
    try { saved = JSON.parse(fs.readFileSync(file, 'utf8')) || {}; } catch {}
    for (const g of Object.keys(GROUPS)) { const p = pathsNow().find(([id]) => id === saved[g]); if (p && !choice[g]) choice[g] = p[2]; }
    if (bypass && !choice.ru) choice.ru = `PROXY 127.0.0.1:${bypass.port}`; // Кинопоиск и Rutube работают сразу, не дожидаясь замера
    await apply();
  }
  async function via(id, rules) {
    if (!probes.has(id)) { const s = session.fromPartition('net-probe-' + id, { cache: false }); await s.setProxy({ proxyRules: rules }); probes.set(id, s); }
    return probes.get(id);
  }
  async function apply() {
    const script = pac(choice);
    if (script === applied) return;
    applied = script;
    await target.setProxy({ mode: 'pac_script', pacScript: 'data:application/x-ns-proxy-autoconfig;base64,' + Buffer.from(script).toString('base64') });
  }
  const check = () => job ??= (async () => {
    await prime();
    const paths = pathsNow();
    const next = {};
    for (const g of Object.keys(GROUPS)) good[g] = new Set();
    await Promise.all(Object.entries(GROUPS).map(async ([g, v]) => {
      const tries = paths.map(async ([id, rules, rule], i) => {
        const s = await via(id, rules);
        // Российским сервисам первым даём обход VPN, остальным — обычный путь.
        const first = g === 'ru' && bypass ? id === 'bypass' : i === 0;
        if (!first) await new Promise((r) => setTimeout(r, 1200));
        const r = await s.fetch(v.probe, { signal: AbortSignal.timeout(9000) });
        if (!r.ok && r.status !== v.ok) throw Error('HTTP ' + r.status);
        (good[g] ??= new Set()).add(id);
        return rule;
      });
      next[g] = await Promise.any(tries).catch(() => null);
    }));
    for (const g of Object.keys(GROUPS)) if (next[g]) choice[g] = next[g]; // ни один путь не ответил — оставляем прежний
    await apply();
    if (file) try { fs.writeFileSync(file, JSON.stringify(Object.fromEntries(Object.entries(choice).map(([g, rule]) => [g, paths.find((p) => p[2] === rule)?.[0]])))); } catch {}
    const alive = Object.fromEntries(Object.entries(next).map(([g, r]) => [g, !!r]));
    onState?.(alive);
    return { ...choice, alive };
  })().finally(() => { job = null; last = Date.now(); });
  // Запрос сорвался — VPN мог переподключиться. Ищем рабочий путь сразу, а не через пять минут.
  const trouble = (url) => { let h; try { h = new URL(url).hostname; } catch { return; } if (allowed(h) && !job && Date.now() - last > 20000) void check().catch(() => {}); };
  // Запрос со страховкой: 2,5 секунды тишины или обрыв — тот же запрос уходит другим путём, берём первый ответ.
  function fetchVia(base) {
    return (u, o = {}) => {
      const g = groupOf(new URL(u).hostname);
      if (!g || (o.method && o.method !== 'GET')) return base(u, o);
      const paths = pathsNow(), used = paths.find((p) => p[2] === (choice[g] || 'DIRECT'))?.[0];
      const spare = [...new Set([...(good[g] || []), 'bypass', 'http10809'])].filter((id) => id !== used && paths.some((p) => p[0] === id)).slice(0, 2);
      const runs = [() => base(u, o), ...spare.map((id) => async () => (await via(id, paths.find((p) => p[0] === id)[1])).fetch(u, o))];
      return new Promise((ok, no) => {
        let i = 0, live = 0, done = false, timer;
        const next = (why) => {
          clearTimeout(timer);
          if (done) return;
          if (i >= runs.length || o.signal?.aborted) { if (!live) { done = true; no(why || Error('Сеть не отвечает')); } return; }
          const n = i++;
          live++;
          runs[n]().then((r) => { if (done) return; done = true; clearTimeout(timer); if (n) trouble(u); ok(r); }, (e) => { live--; if (!n) trouble(u); next(e); });
          timer = setTimeout(next, 2500);
        };
        next();
      });
    };
  }
  return { check, prime, trouble, fetchVia, get choice() { return { ...choice }; } };
}
module.exports = { create, pac, startBypass, physical, GROUPS };
