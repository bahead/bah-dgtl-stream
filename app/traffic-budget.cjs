'use strict';

const { DatabaseSync } = require('node:sqlite');

const GB = 1_000_000_000;
const int = (n) => Number.isSafeInteger(n) && n >= 0;

const defaults = {
  limit: 1000 * GB,
  reserve: 200 * GB,
  providerUsed: null,
  allocation: 50 * GB,
  baselineAt: null,
  cycleAt: null,
};

function validate(c) {
  for (const k of ['limit', 'reserve', 'allocation']) {
    if (!int(c[k])) throw Error(`Invalid ${k}`);
  }
  if (c.providerUsed !== null && !int(c.providerUsed)) {
    throw Error('Invalid provider usage');
  }
  if (c.reserve > c.limit || c.allocation > c.limit) {
    throw Error('Reserve/allocation exceeds limit');
  }
  return c;
}

function open(file) {
  const db = new DatabaseSync(file);
  db.exec(
    "PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS budget(id INTEGER PRIMARY KEY CHECK(id=1), config TEXT NOT NULL, rx INTEGER NOT NULL, tx INTEGER NOT NULL, overhead INTEGER NOT NULL, base INTEGER NOT NULL, cycle_base INTEGER NOT NULL); INSERT OR IGNORE INTO budget VALUES(1,'" +
      JSON.stringify(defaults) +
      "',0,0,0,0,0);"
  );

  const row = () => db.prepare('SELECT * FROM budget WHERE id=1').get();

  function status() {
    const r = row();
    const c = JSON.parse(r.config);
    const total = r.rx + r.tx + r.overhead;
    const delta = total - r.base;
    const cycleUsed = total - r.cycle_base;
    const providerRemaining =
      c.providerUsed === null
        ? 0
        : Math.max(0, c.limit - c.providerUsed - c.reserve - delta);
    const remaining = Math.max(0, Math.min(c.allocation - cycleUsed, providerRemaining));
    const cap = cycleUsed + remaining;
    const percent = cap ? (100 * cycleUsed) / cap : 0;

    return {
      config: c,
      rx: r.rx,
      tx: r.tx,
      overhead: r.overhead,
      delta,
      cycleUsed,
      cap,
      remaining,
      percent,
      warning:
        c.providerUsed === null
          ? 'unknown'
          : remaining === 0
            ? 'blocked'
            : percent >= 95
              ? '95'
              : percent >= 85
                ? '85'
                : percent >= 70
                  ? '70'
                  : 'ok',
      engineConnected: false,
      routeVerified: false,
      wireVerified: false,
      accountingKind: 'unverified-local-estimate',
    };
  }

  function configure(c) {
    const r = row();
    const prior = JSON.parse(r.config);
    const next = validate({
      limit: c.limit,
      reserve: c.reserve,
      allocation: c.allocation,
      providerUsed: c.providerUsed,
      baselineAt: prior.baselineAt,
      cycleAt: prior.cycleAt,
    });
    if (next.providerUsed !== prior.providerUsed) {
      throw Error('Use reconcile to update provider baseline');
    }
    db.prepare('UPDATE budget SET config=? WHERE id=1').run(JSON.stringify(next));
    return status();
  }

  function reconcile(used) {
    if (!int(used)) throw Error('Invalid provider usage');
    const r = row();
    const c = JSON.parse(r.config);
    c.providerUsed = used;
    c.baselineAt = new Date().toISOString();
    db.prepare('UPDATE budget SET config=?,base=? WHERE id=1').run(
      JSON.stringify(c),
      r.rx + r.tx + r.overhead
    );
    return status();
  }

  function newCycle(used) {
    if (!int(used)) throw Error('Invalid provider usage');
    const r = row();
    const c = JSON.parse(r.config);
    c.providerUsed = used;
    c.baselineAt = c.cycleAt = new Date().toISOString();
    const total = r.rx + r.tx + r.overhead;
    db.prepare('UPDATE budget SET config=?,base=?,cycle_base=? WHERE id=1').run(
      JSON.stringify(c),
      total,
      total
    );
    return status();
  }

  function assess(bytes, routeVerified, opts = {}) {
    const s = status();
    const wireVerified = opts?.wireVerified === true;
    if (!int(bytes) || bytes === 0) throw Error('Invalid byte request');
    if (routeVerified !== true) {
      return { allowed: false, reason: 'route-unverified', ...s };
    }
    if (wireVerified !== true) {
      return { allowed: false, reason: 'wire-accounting-unverified', ...s };
    }
    if (s.config.providerUsed === null) {
      return { allowed: false, reason: 'baseline-unknown', ...s };
    }
    if (bytes > s.remaining) {
      return { allowed: false, reason: 'budget', ...s };
    }
    return { allowed: true, reason: 'ok', ...s };
  }

  /* Simulation only: charge before transfer. Real adapters must report actual wire counts and fail closed. */
  function charge(chunk, routeVerified, opts = {}) {
    for (const k of ['rx', 'tx', 'overhead']) {
      if (!int(chunk[k])) throw Error(`Invalid counter ${k}`);
    }
    const n = chunk.rx + chunk.tx + chunk.overhead;
    if (!int(n) || !n) throw Error('Invalid total');

    db.exec('BEGIN IMMEDIATE');
    try {
      const result = assess(n, routeVerified, opts);
      if (!result.allowed) {
        db.exec('COMMIT');
        return result;
      }
      const r = row();
      if (
        ![
          r.rx + chunk.rx,
          r.tx + chunk.tx,
          r.overhead + chunk.overhead,
          r.rx + r.tx + r.overhead + n,
        ].every(int)
      ) {
        throw Error('Counter overflow');
      }
      db.prepare('UPDATE budget SET rx=rx+?,tx=tx+?,overhead=overhead+? WHERE id=1').run(
        chunk.rx,
        chunk.tx,
        chunk.overhead
      );
      db.exec('COMMIT');
      return { allowed: true, reason: 'ok', ...status() };
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  return {
    status,
    configure,
    reconcile,
    newCycle,
    assess,
    charge,
    close() {
      db.close();
    },
  };
}

module.exports = { open, GB };
