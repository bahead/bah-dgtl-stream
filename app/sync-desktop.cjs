'use strict';
// Общая история на компьютере: переводит карточки каталога в отметки для обмена и обратно. Обмен и шифрование — stream-sync.js.
// Зовёт main.js (sync:local). Чужие отметки ложатся через db.patchItem — тем же путём, что и нажатия Баха в окне.
const fs = require('node:fs'), path = require('node:path'), { randomUUID } = require('node:crypto');
const S = require('./stream-sync.js');
const DECISIONS = ['понравился', 'средний', 'не понравился'];
const LISTS = { actor: 'actors', director: 'directors' };
const norm = (s) => String(s || '').normalize('NFKC').toLowerCase().replace(/ё/g, 'е').trim();
const has = (list, name) => (list || []).some((v) => norm(v) === norm(name));

function toFilm(x, pos) {
  const poster = x.poster?.imageUrl;
  const f = {
    k: x.kind === 'Сериал' ? 's' : 'f', t: x.localizedTitle || x.title, o: x.originalTitle || (x.localizedTitle && x.title !== x.localizedTitle ? x.title : ''), y: Number(x.year) || null,
    im: x.imdbId || null, kp: Number(x.kpId || x.kinopoiskId) || null, tm: Number(x.tmdbId) || null, g: x.genre || '', ri: x.imdb ?? null, rk: x.kp ?? null,
    ps: poster && !/st\.kp\.yandex/.test(poster) ? poster : null,
    fav: x.favorite ? 1 : 0, seen: x.watched ? 1 : 0, rate: x.userRating ? Math.round(x.userRating * 10 / (x.userRatingScale || 10)) : null,
    dec: DECISIONS.includes(x.decision) ? x.decision : '', seas: Array.isArray(x.watchedSeasons) ? [...x.watchedSeasons].sort((a, b) => a - b) : []
  };
  for (const k of ['o', 'y', 'im', 'kp', 'tm', 'g', 'ri', 'rk', 'ps']) if (f[k] === null || f[k] === '') delete f[k];
  if (pos) f.pos = pos;
  return f;
}
const personal = (f) => f.fav || f.seen || f.rate || f.dec || f.seas.length || f.pos;
// Ключ человека одинаков на всех устройствах: «Пётр» и «Петр» — один человек, иначе отметка бегала бы туда-сюда.
const who = (role, n) => role + '|' + String(n).normalize('NFKC').replace(/ё/g, 'е').replace(/Ё/g, 'Е').replace(/\s+/g, ' ').trim();
function peopleOf(p) {
  const out = {};
  for (const [role, list] of Object.entries(LISTS)) for (const n of p?.[list] || []) out[who(role, n)] = has(p.topPeople, n) ? 2 : 1;
  for (const n of p?.topPeople || []) if (!has(p.actors, n) && !has(p.directors, n)) out[who('actor', n)] = 2;
  return out;
}

function create({ db, media, profile, fetcher, base, onChange = () => {}, now = Date.now, log = () => {} }) {
  const file = path.join(profile, 'sync.json');
  let st; try { st = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { st = {}; }
  const save = () => { fs.writeFileSync(file + '.tmp', JSON.stringify(st)); fs.renameSync(file + '.tmp', file); };
  const c = S.client({ base, fetcher });
  let busy = null, error = '', timer = null, seenRev = null;

  function mine() {
    const s = db.load(), pos = new Map();
    for (const m of media?.list?.() || []) if (m.position > 60 && m.duration > 0 && !m.completed) pos.set(m.item_id, [Math.round(m.position), Math.round(m.duration)]);
    const before = S.index(st.doc?.films || []);
    // Карточка без личных отметок никому не интересна — кроме той, у которой отметку только что сняли.
    const films = (s?.items || []).map((x) => [x, toFilm(x, pos.get(x.id))]).filter(([, f]) => personal(f) || before.find(f));
    return { s, rows: films, doc: S.stamp({ films: films.map(([, f]) => f), people: peopleOf(s?.tasteProfile) }, st.doc, now()) };
  }

  function apply(all, me) {
    let changed = 0;
    // Поиск только среди карточек: что изменилось в пакете — кладём в каталог.
    const cards = me.s.items.map((x) => ({ ...toFilm(x), id: x.id })), ix = S.index(cards), was = S.index(st.doc?.films || []), trash = S.index((me.s.trash || []).map((x) => toFilm(x)));
    const fresh = [];
    for (const f of all.films) {
      const card = ix.find(f), v = (k) => f[k]?.[0];
      if (!card) {
        if (!(v('fav') || v('seen') || v('rate')) || trash.find(f)) continue;
        const old = was.find(f); // карточку убрали на компьютере: вернёт её только новое действие на телефоне
        if (old && !S.FIELDS.some((k) => (f[k]?.[1] || 0) > (old[k]?.[1] || 0))) continue;
        fresh.push(f);
        continue;
      }
      const patch = {};
      if (f.seen && !!v('seen') !== !!card.seen) patch.watched = !!v('seen');
      if (f.rate && (v('rate') || null) !== (card.rate || null)) { patch.userRating = v('rate') || null; patch.userRatingScale = 10; }
      if (f.dec && (v('dec') || '') !== card.dec) patch.decision = v('dec') || '';
      if (f.seas && JSON.stringify(v('seas')) !== JSON.stringify(card.seas)) patch.watchedSeasons = v('seas');
      if (!card.tm && f.tm) patch.tmdbId = f.tm;
      if (Object.keys(patch).length) { db.patchItem(card.id, patch); changed++; }
      // Отметка «смотрел» сама убирает из избранного, поэтому избранное ставим последним и сверяем со свежей карточкой.
      const cur = db.item(card.id);
      if (f.fav && !!v('fav') !== !!cur.favorite) { db.patchItem(card.id, { favorite: !!v('fav') }); changed++; }
    }
    const known = peopleOf(me.s.tasteProfile), people = Object.entries(all.people).filter(([k, v]) => (known[k] || 0) !== v[0]);
    if (fresh.length || people.length) {
      const s = db.load();
      for (const f of fresh) s.items.unshift({
        id: randomUUID(), title: f.t, localizedTitle: f.t, originalTitle: f.o || f.t, year: f.y, kind: f.k === 's' ? 'Сериал' : 'Фильм', imdbId: f.im || undefined, kpId: f.kp ? String(f.kp) : undefined, tmdbId: f.tm,
        imdb: f.ri ?? null, kp: f.rk ?? null, genre: f.g || '', favorite: !!f.fav?.[0], watched: !!f.seen?.[0], decision: f.dec?.[0] || '', ...(f.rate?.[0] ? { userRating: f.rate[0], userRatingScale: 10 } : {}), ...(f.seas?.[0]?.length ? { watchedSeasons: f.seas[0] } : {}), source: 'Телефон'
      });
      if (people.length) {
        const p = s.tasteProfile;
        for (const [k, [level]] of people) {
          const [role, name] = [k.slice(0, k.indexOf('|')), k.slice(k.indexOf('|') + 1)], list = LISTS[role];
          if (!list || !name) continue;
          const drop = (l) => (l || []).filter((v) => norm(v) !== norm(name));
          p[list] = level ? [...drop(p[list]), name] : drop(p[list]);
          p.topPeople = level === 2 ? [...drop(p.topPeople), name] : drop(p.topPeople);
        }
      }
      db.save(s, s.revision);
      changed += fresh.length + people.length;
    }
    return changed;
  }

  async function round() {
    if (!st.secret) return null;
    const secret = st.secret, first = !st.doc, me = mine();
    if (first) db.dailyCopy(path.join(profile, 'backups', 'before-sync-' + now())); // перед первым сложением чужих отметок — отдельная копия базы
    const { doc } = await c.round(secret, me.doc);
    if (st.secret !== secret) return null; // пока ждали сервер, связь разорвали
    if (db.revision() !== me.s.revision) { // в окне успели нажать: складываем заново, уже с новым нажатием
      const again = mine();
      const all = S.merge(again.doc, doc);
      return finish(all, again);
    }
    return finish(doc, me);
  }
  function finish(doc, me) {
    const changed = apply(doc, me);
    st.doc = doc; st.at = now(); st.films = doc.films.filter((f) => S.FIELDS.some((k) => { const v = f[k]?.[0]; return Array.isArray(v) ? v.length : v; })).length;
    save();
    seenRev = changed ? null : db.revision();
    if (changed) onChange(changed);
    return { changed };
  }
  const run = () => (busy ??= round().then((r) => { error = ''; return r; }).catch((e) => { error = e.message; log(e); throw e; }).finally(() => { busy = null; }));
  const status = () => ({ linked: !!st.secret, at: st.at || null, films: st.films || 0, busy: !!busy, error });

  return {
    status, run,
    async code() {
      if (!st.secret) { st = { secret: S.newSecret() }; save(); }
      await run(); // сначала история на сервере, потом код: телефон сразу увидит всё
      return c.offer(st.secret);
    },
    async join(code) { const secret = await c.accept(code); st = { secret }; save(); await run(); return status(); },
    leave() { st = {}; error = ''; save(); return status(); },
    async wipe() { if (st.secret) await c.wipe(st.secret); return this.leave(); },
    // Раз в 20 секунд смотрим, меняли ли что-то здесь; раз в 5 минут — не пришло ли с телефона.
    start() {
      let n = 0;
      timer = setInterval(() => { if (!st.secret || busy) return; const rev = db.revision(); if (++n % 15 === 0 || (seenRev !== null && rev !== seenRev)) run().catch(() => {}); seenRev ??= rev; }, 20000);
      timer.unref?.();
      if (st.secret) setTimeout(() => run().catch(() => {}), 8000).unref?.();
    },
    stop() { clearInterval(timer); }
  };
}
module.exports = { create, toFilm, peopleOf };
