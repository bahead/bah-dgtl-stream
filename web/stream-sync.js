// BAH STREAM — общая история между устройствами без регистрации.
// Один и тот же файл работает на компьютере (sync-desktop.cjs) и на телефоне (mobile/). Сервер — sync-server/server.cjs.
// Сервер видит только шифротекст: ключ рождается на устройстве и передаётся коротким кодом, который живёт 10 минут.
(function (root) {
  'use strict';
  const subtle = globalThis.crypto.subtle;
  const enc = new TextEncoder(), dec = new TextDecoder();
  const ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'; // без 0/O, 1/I/L: код читают с экрана и набирают руками
  const FIELDS = ['fav', 'seen', 'rate', 'dec', 'seas', 'pos', 'hide'];
  const META = ['t', 'o', 'y', 'im', 'kp', 'tm', 'g', 'ri', 'rk', 'ps'];

  const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  const b64 = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
  const norm = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}]+/gu, '');

  const newSecret = () => b64(crypto.getRandomValues(new Uint8Array(16)));
  function newCode() {
    let out = '';
    while (out.length < 8) for (const b of crypto.getRandomValues(new Uint8Array(16))) if (b < 248 && out.length < 8) out += ABC[b % 31];
    return out;
  }
  const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^0-9A-Z]/g, '');

  async function bits(base, info, n) {
    return subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: enc.encode('bah-stream-sync-v1'), info: enc.encode(info) }, base, n * 8);
  }
  async function keysOf(secret) {
    const raw = unb64(secret);
    if (raw.length !== 16) throw Error('Ключ связи повреждён');
    const base = await subtle.importKey('raw', raw, 'HKDF', false, ['deriveBits']);
    const [id, auth, key] = await Promise.all([bits(base, 'room', 16), bits(base, 'auth', 32), bits(base, 'data', 32)]);
    return { id: hex(id), auth: hex(auth), key: await subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt', 'decrypt']) };
  }
  // Короткий код растягиваем 300 000 раз: подобрать его по записи на сервере за 10 минут жизни нельзя.
  async function codeKeys(code) {
    const c = cleanCode(code);
    if (c.length !== 8) throw Error('В коде 8 знаков');
    const base = await subtle.importKey('raw', enc.encode(c), 'PBKDF2', false, ['deriveBits']);
    const raw = await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode('bah-stream-pair-v1'), iterations: 300000 }, base, 384);
    return { id: hex(raw.slice(0, 16)), key: await subtle.importKey('raw', raw.slice(16), 'AES-GCM', false, ['encrypt', 'decrypt']) };
  }

  const pipe = async (data, stream) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream)).arrayBuffer());
  async function seal(key, obj) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const body = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, await pipe(enc.encode(JSON.stringify(obj)), new CompressionStream('gzip'))));
    const out = new Uint8Array(12 + body.length);
    out.set(iv); out.set(body, 12);
    return out;
  }
  async function unseal(key, buf) {
    const b = new Uint8Array(buf);
    let plain;
    try { plain = await subtle.decrypt({ name: 'AES-GCM', iv: b.slice(0, 12) }, key, b.slice(12)); } catch { throw Error('Не удалось расшифровать отметки'); }
    return JSON.parse(dec.decode(await pipe(plain, new DecompressionStream('gzip'))));
  }

  // ── Данные ── film: { k:'f'|'s', t, o, y, im, kp, tm, …, fav:[1,когда], seen:[…], rate:[…] }
  const empty = () => ({ v: 1, films: [], people: {} });
  const marks = (f) => {
    const out = [];
    if (f.im) out.push('i' + f.im);
    if (f.kp) out.push('k' + f.kp);
    if (f.tm) out.push('t' + f.k + f.tm);
    return out;
  };
  const names = (f) => (f.y ? [...new Set([norm(f.t), norm(f.o)])].filter(Boolean).map((n) => 'n' + f.k + n + '|' + f.y) : []);
  const clash = (a, b) => ['im', 'kp', 'tm'].some((k) => a[k] && b[k] && String(a[k]) !== String(b[k]));

  // Поиск фильма по любому номеру, а без номера — по названию и году.
  function index(films) {
    const by = new Map();
    const put = (f) => { for (const m of [...marks(f), ...names(f)]) if (!by.has(m)) by.set(m, f); };
    films.forEach(put);
    return {
      put,
      find(f) {
        for (const m of marks(f)) if (by.has(m)) return by.get(m);
        for (const n of names(f)) { const hit = by.get(n); if (hit && !clash(hit, f)) return hit; }
        return null;
      }
    };
  }
  const later = (a, b) => {
    if (!a) return b;
    if (!b) return a;
    if (a[1] !== b[1]) return a[1] > b[1] ? a : b;
    return JSON.stringify(a[0]) >= JSON.stringify(b[0]) ? a : b; // одинаковое время — оба устройства выберут одно и то же
  };
  function merge(a, b) {
    const films = [], ix = index(films);
    for (const src of [...(a?.films || []), ...(b?.films || [])]) {
      const hit = ix.find(src);
      if (!hit) { const f = structuredClone(src); films.push(f); ix.put(f); continue; }
      for (const m of META) if ((hit[m] === undefined || hit[m] === null || hit[m] === '') && src[m]) hit[m] = src[m];
      for (const k of FIELDS) { const v = later(hit[k], src[k]); if (v) hit[k] = v; }
      ix.put(hit);
    }
    const people = {};
    for (const src of [a?.people || {}, b?.people || {}]) for (const [k, v] of Object.entries(src)) people[k] = later(people[k], v);
    return { v: 1, films, people };
  }
  // Чем отличается сегодняшнее состояние от прошлого обмена: изменённому ставим «сейчас», остальному оставляем прежнее время.
  function stamp(now, before, at) {
    const old = index(before?.films || []);
    const films = now.films.map((f) => {
      const was = old.find(f), out = { ...f };
      for (const k of FIELDS) {
        const v = f[k], p = was?.[k];
        if (v === undefined) { if (p) out[k] = p; continue; }
        const blank = v === null || v === 0 || v === '' || (Array.isArray(v) && !v.length);
        if (p) out[k] = JSON.stringify(p[0]) === JSON.stringify(v) ? p : [v, at];
        else if (blank) delete out[k];
        else out[k] = [v, was ? at : before ? at : 1];
      }
      return out;
    });
    const people = {}, prev = before?.people || {};
    for (const k of new Set([...Object.keys(now.people), ...Object.keys(prev)])) {
      const v = Number(now.people[k]) || 0, p = prev[k]; // 1 — отмечен, 2 — любимый
      if (p) people[k] = p[0] === v ? p : [v, at]; else if (v) people[k] = [v, before ? at : 1];
    }
    return { v: 1, films, people };
  }

  // ── Обмен ──
  function client({ base, fetcher = (...a) => fetch(...a) }) {
    const ask = async (path, opt = {}) => {
      let r;
      try { r = await fetcher(base + path, { cache: 'no-store', ...opt, signal: AbortSignal.timeout(20000) }); } catch { throw Object.assign(Error('Нет связи с сервером'), { offline: true }); }
      if (r.status === 429) throw Error('Слишком часто. Подожди минуту');
      return r;
    };
    const head = (k) => ({ Authorization: 'Bearer ' + k.auth });
    return {
      async pull(secret) {
        const k = await keysOf(secret), r = await ask('/room/' + k.id, { headers: head(k) });
        if (r.status === 404) return { rev: 0, doc: null };
        if (!r.ok) throw Error('Сервер ответил ' + r.status);
        return { rev: Number(r.headers.get('x-rev')) || 0, doc: await unseal(k.key, await r.arrayBuffer()) };
      },
      async push(secret, doc, rev) {
        const k = await keysOf(secret);
        const r = await ask('/room/' + k.id, { method: 'PUT', headers: { ...head(k), 'Content-Type': 'application/octet-stream', 'X-Rev': String(rev) }, body: await seal(k.key, doc) });
        if (r.status === 409) return null;
        if (!r.ok) throw Error('Сервер ответил ' + r.status);
        return Number(r.headers.get('x-rev'));
      },
      async wipe(secret) {
        const k = await keysOf(secret), r = await ask('/room/' + k.id, { method: 'DELETE', headers: head(k) });
        if (!r.ok && r.status !== 404) throw Error('Сервер ответил ' + r.status);
      },
      async offer(secret) {
        const code = newCode(), k = await codeKeys(code);
        const r = await ask('/pair/' + k.id, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: await seal(k.key, { secret }) });
        if (!r.ok) throw Error('Сервер ответил ' + r.status);
        return { code: code.slice(0, 4) + ' ' + code.slice(4), until: Date.now() + 10 * 60000 };
      },
      async accept(code) {
        const k = await codeKeys(code), r = await ask('/pair/' + k.id);
        if (r.status === 404) throw Error('Код не подошёл или устарел. Возьми новый');
        if (!r.ok) throw Error('Сервер ответил ' + r.status);
        const { secret } = await unseal(k.key, await r.arrayBuffer());
        await keysOf(secret);
        return secret;
      },
      // Полный круг: забрал чужое, сложил со своим, отдал назад. local(remote) возвращает своё состояние со временем правок.
      async round(secret, mine) {
        for (let i = 0; i < 4; i++) {
          const { rev, doc } = await this.pull(secret);
          const all = merge(mine, doc);
          if (doc && JSON.stringify(sorted(all)) === JSON.stringify(sorted(doc))) return { doc: all, sent: false };
          if (await this.push(secret, all, rev)) return { doc: all, sent: true };
        }
        throw Error('Отметки меняются сразу с нескольких устройств. Попробую ещё раз позже');
      }
    };
  }
  const flat = (o) => Object.keys(o).sort().map((k) => [k, o[k]]);
  const sorted = (d) => [d.films.map((f) => JSON.stringify(flat(f))).sort(), flat(d.people)];

  const api = { FIELDS, newSecret, newCode, cleanCode, empty, merge, stamp, index, client, norm, seal, unseal, keysOf };
  root.StreamSync = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
