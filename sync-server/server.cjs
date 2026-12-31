'use strict';
// BAH STREAM — почтовый ящик для зашифрованных отметок. Ничего не расшифровывает и не знает, чьи они.
// Без зависимостей. Слушает только 127.0.0.1, наружу его выводит Caddy: /sync/* и страница приложения /app/*.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { createHash, timingSafeEqual } = require('node:crypto');

function create({ dir, now = Date.now, maxRooms = 20000, minFree = 15e9 }) {
  const MAX = 2_000_000, PAIR_MAX = 512, PAIR_TTL = 10 * 60_000, IDLE = 400 * 864e5;
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const metaOf = (id) => path.join(dir, id + '.json'), binOf = (id, rev) => path.join(dir, id + '.' + rev + '.bin');
  const read = (id) => { try { return JSON.parse(fs.readFileSync(metaOf(id), 'utf8')); } catch (e) { if (e.code === 'ENOENT') return null; throw e; } };
  let rooms = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).length;
  const pairs = new Map(), hits = new Map();
  const sha = (s) => createHash('sha256').update(s).digest();

  function allow(ip, kind, limit, span) {
    const k = kind + ip, t = now(), h = hits.get(k);
    if (!h || t - h.t > span) { hits.set(k, { t, n: 1, span }); return true; }
    return ++h.n <= limit;
  }
  function drop(id) {
    for (const f of fs.readdirSync(dir)) if (f.startsWith(id + '.')) fs.unlinkSync(path.join(dir, f));
    rooms--;
  }
  function sweep() {
    const t = now();
    for (const [k, h] of hits) if (t - h.t > h.span) hits.delete(k);
    for (const [k, p] of pairs) if (t > p.until) pairs.delete(k);
  }
  function sweepRooms() {
    for (const f of fs.readdirSync(dir)) if (f.endsWith('.json') && now() - fs.statSync(path.join(dir, f)).mtimeMs > IDLE) drop(f.slice(0, -5));
  }
  const send = (res, code, body = '', extra = {}) => { res.writeHead(code, { 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'X-Rev', 'X-Content-Type-Options': 'nosniff', ...extra }); res.end(body); };
  async function bodyOf(req, max) {
    const parts = []; let n = 0;
    for await (const c of req) { n += c.length; if (n > max) return null; parts.push(c); }
    return Buffer.concat(parts);
  }

  async function handle(req, res) {
    if (req.method === 'OPTIONS') return send(res, 204, '', { 'Access-Control-Allow-Methods': 'GET, PUT, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Rev', 'Access-Control-Max-Age': '86400' });
    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',').pop().trim();
    if (req.url === '/sync/health') return send(res, 200, 'ok');
    const m = /^\/sync\/(room|pair)\/([0-9a-f]{32})$/.exec(req.url || '');
    if (!m) return send(res, 404);
    if (!allow(ip, 'a', 120, 60_000)) return send(res, 429);
    const [, kind, id] = m;

    if (kind === 'pair') {
      if (!allow(ip, 'p', 20, 60_000)) return send(res, 429);
      if (req.method === 'PUT') {
        const b = await bodyOf(req, PAIR_MAX);
        if (!b) return send(res, 413, '', { Connection: 'close' });
        if (pairs.size > 5000 || pairs.has(id)) return send(res, 409);
        pairs.set(id, { b, until: now() + PAIR_TTL });
        return send(res, 201);
      }
      if (req.method === 'GET') {
        const p = pairs.get(id);
        pairs.delete(id); // код срабатывает один раз
        return p && now() < p.until ? send(res, 200, p.b, { 'Content-Type': 'application/octet-stream' }) : send(res, 404);
      }
      return send(res, 405);
    }

    const auth = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.authorization || '')?.[1];
    if (!auth) return send(res, 401);
    const meta = read(id);
    if (meta && !timingSafeEqual(Buffer.from(meta.auth, 'hex'), sha(auth))) return send(res, 403);
    if (req.method === 'GET') return meta ? send(res, 200, fs.readFileSync(binOf(id, meta.rev)), { 'Content-Type': 'application/octet-stream', 'X-Rev': String(meta.rev) }) : send(res, 404);
    if (req.method === 'DELETE') { if (meta) drop(id); return send(res, 204); }
    if (req.method !== 'PUT') return send(res, 405);
    // На сервере живут и чужие сайты: место под них не занимаем никогда
    const disk = fs.statfsSync(dir);
    if (disk.bavail * disk.bsize < minFree) return send(res, 507);
    if (!meta && (rooms >= maxRooms || !allow(ip, 'n', 20, 864e5))) return send(res, 429);
    const b = await bodyOf(req, MAX);
    if (!b) return send(res, 413, '', { Connection: 'close' });
    if (b.length < 28) return send(res, 400);
    const cur = read(id), rev = cur?.rev || 0; // тело шло по сети — за это время могло записать другое устройство
    if (Number(req.headers['x-rev']) !== rev) return send(res, 409, '', { 'X-Rev': String(rev) });
    const next = rev + 1;
    fs.writeFileSync(binOf(id, next), b, { mode: 0o600 });
    fs.writeFileSync(metaOf(id) + '.tmp', JSON.stringify({ rev: next, auth: sha(auth).toString('hex') }), { mode: 0o600 });
    fs.renameSync(metaOf(id) + '.tmp', metaOf(id));
    if (!cur) rooms++;
    if (rev > 1) try { fs.unlinkSync(binOf(id, rev - 1)); } catch {} // прошлая версия остаётся на случай беды
    return send(res, 200, '', { 'X-Rev': String(next) });
  }
  const server = http.createServer((req, res) => handle(req, res).catch(() => { if (!res.headersSent) send(res, 500); else res.destroy(); }));
  server.requestTimeout = 30_000;
  const t1 = setInterval(sweep, 60_000), t2 = setInterval(sweepRooms, 864e5);
  t1.unref(); t2.unref();
  server.on('close', () => { clearInterval(t1); clearInterval(t2); });
  return server;
}
module.exports = { create };
if (require.main === module) {
  const port = Number(process.env.PORT || 3821);
  create({ dir: process.env.SYNC_DIR || '/var/lib/bah-stream-sync' }).listen(port, '127.0.0.1', () => console.log('bah-stream-sync :' + port));
}
