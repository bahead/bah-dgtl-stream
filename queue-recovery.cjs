'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

function loadSibling(name) {
  const local = path.join(__dirname, name);
  return require(fs.existsSync(local) ? local : path.join(__dirname, '..', '..', name));
}

const { mediaType } = loadSibling('media-library.cjs');

const MAX_PIECE_LENGTH = 4 * 1024 * 1024;
const EARLY_PIECE_LENGTH = 1024 * 1024;

const digest = (b) => createHash('sha256').update(b).digest('hex');

function describeContainer(plan, opts = {}) {
  if (!plan || typeof plan !== 'object' || typeof plan.title !== 'string') {
    throw Error('Некорректные метаданные раздачи');
  }
  if (!plan.single) {
    throw Error('Многофайловые раздачи не поддерживаются: требуется одно видео');
  }
  const type = mediaType(plan.title);
  if (!type) {
    throw Error('Неподдерживаемый формат файла: поддерживаются только видеоконтейнеры (MP4, M4V, MKV, AVI, WebM, MOV, OGV)');
  }
  if (!Number.isSafeInteger(plan.pieceLength) || plan.pieceLength <= 0 || plan.pieceLength > MAX_PIECE_LENGTH) {
    throw Error('Поддерживается одно видео с частями до 4 МиБ');
  }

  const ext = path.extname(plan.title).toLowerCase();
  const fmp4Confirmed = plan.fmp4 === true || opts?.fmp4 === true || opts?.earlyCandidate === true;

  if (ext === '.mp4' && plan.pieceLength <= EARLY_PIECE_LENGTH && fmp4Confirmed) {
    return {
      type,
      ext,
      playbackMode: 'early-fmp4',
      earlyCandidate: true,
      reason: 'Подтверждённый фрагментированный MP4 (fMP4) с частями <= 1 МиБ',
    };
  }

  return {
    type,
    ext,
    playbackMode: 'after-complete',
    earlyCandidate: false,
    reason: 'Контейнер проверяется полностью перед воспроизведением (ранний старт не обещается)',
  };
}

function format(plan, opts = {}) {
  const c = describeContainer(plan, opts);
  return {
    type: c.type,
    earlyCandidate: c.earlyCandidate,
  };
}

function insideDir(p) {
  const s = fs.lstatSync(p);
  if (
    !s.isDirectory() ||
    s.isSymbolicLink() ||
    path.resolve(fs.realpathSync(p)).toLowerCase() !== path.resolve(p).toLowerCase()
  ) {
    throw Error('Небезопасный каталог загрузки');
  }
  return p;
}

function directory(p) {
  if (!fs.existsSync(p)) fs.mkdirSync(p);
  return insideDir(p);
}

function regular(p) {
  if (!fs.existsSync(p)) return false;
  const s = fs.lstatSync(p);
  if (
    !s.isFile() ||
    s.isSymbolicLink() ||
    path.resolve(fs.realpathSync(p)).toLowerCase() !== path.resolve(p).toLowerCase()
  ) {
    throw Error('Небезопасный файл загрузки');
  }
  return true;
}

function identity(source, plan) {
  return {
    schema: 1,
    hash: plan.hash,
    itemId: source.itemId,
    rawSha256: digest(source.raw),
    name: plan.title,
    total: plan.total,
  };
}

function open(profile, source, plan) {
  format(plan);
  if (!/^[a-f0-9]{40}$/.test(plan.hash)) throw Error('Invalid hash');
  const root = directory(path.join(profile, 'queue-jobs'));
  const dir = directory(path.join(root, plan.hash));
  const seedDir = directory(path.join(dir, 'seed'));
  const downloadDir = directory(path.join(dir, 'download'));
  const file = path.join(downloadDir, plan.title);
  const journal = path.join(dir, 'job.json');
  const id = identity(source, plan);

  regular(file);
  regular(`${file}.aria2`);

  let prior = null;
  if (regular(journal)) {
    if (fs.statSync(journal).size > 16384) throw Error('Invalid journal');
    prior = JSON.parse(fs.readFileSync(journal, 'utf8'));
    for (const [k, v] of Object.entries(id)) {
      if (prior[k] !== v) throw Error('Задание изменилось; восстановление остановлено');
    }
  } else if (fs.readdirSync(downloadDir).length || fs.readdirSync(seedDir).length) {
    throw Error('Нет подтверждённой записи задания');
  }

  const save = (state, verified = 0) => {
    const t = `${journal}.${randomUUID()}.tmp`;
    fs.writeFileSync(
      t,
      JSON.stringify({ ...id, state, verified, updated: new Date().toISOString() }),
      { flag: 'wx' }
    );
    fs.renameSync(t, journal);
  };

  if (!prior) save('paused', 0);
  return { dir, seedDir, downloadDir, file, journal, prior, save };
}

function pending(profile, source, plan) {
  const p = path.join(profile, 'queue-jobs', plan.hash, 'job.json');
  if (!fs.existsSync(p)) return null;
  const j = open(profile, source, plan);
  return j.prior
    ? {
        hash: plan.hash,
        state: 'paused',
        verified: 0,
        total: plan.total,
        canPlay: false,
        recovered: true,
      }
    : null;
}

module.exports = { open, pending, format, regular, describeContainer };
