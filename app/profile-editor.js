(() => {
  'use strict';
  const P = window.StreamProfile;
  const fields = [
    ['directors', 'Режиссёры'],
    ['actors', 'Актёры'],
    ['conditionalActors', 'Условный интерес (справочно)'],
    ['boostCountries', 'Приоритетные страны'],
    ['exploreCountries', 'Страны для исследования'],
    ['lowPriorityCountries', 'Страны низкого приоритета'],
    ['excludeCountries', 'Исключённые страны'],
    ['preferredThemes', 'Любимые жанры и темы'],
    ['lowPriorityGenres', 'Жанры низкого приоритета']
  ];
  const weights = {
    director: 'Режиссёр',
    actor: 'Актёр (до двух совпадений)',
    countryBoost: 'Приоритетная страна',
    countryExplore: 'Страна для исследования',
    countryPenalty: 'Штраф за страну',
    theme: 'Жанр / тема',
    genrePenalty: 'Штраф за жанр',
    interest: 'Личный интерес',
    mediumPenalty: 'Средний приоритет (штраф)',
    rating: 'Влияние рейтинга сверх порога',
    priority: 'Порог приоритета'
  };

  const el = (t, text, cls) => {
    const n = document.createElement(t);
    if (text !== undefined) n.textContent = text;
    if (cls) n.className = cls;
    return n;
  };

  let lastArgs = null;
  const openFolds = new Set();

  const openLists = new Set(); // какие списки людей развёрнуты
  function render(root, args) {
    const mainEl = document.querySelector('main');
    const prevScroll = mainEl ? mainEl.scrollTop : 0;
    for (const d of root.querySelectorAll('details[data-fold-id]')) {
      if (d.open) openFolds.add(d.dataset.foldId);
      else openFolds.delete(d.dataset.foldId);
    }

    lastArgs = { root, ...args };
    const { profile, base, items, filmMinimum, seriesMinimum, onSave } = args;
    root.replaceChildren();

    // 1. Инфографика личного каталога
    const rows = items.map((x) => window.BAHTaste.evaluate(x, profile, { filmMinimum, seriesMinimum }));
    const counts = { ready: 0, review: 0, watched: 0, reject: 0, wait: 0 };
    for (const r of rows) {
      if (r.lane === 'priority' || r.lane === 'normal') counts.ready++;
      else counts[r.lane] = (counts[r.lane] || 0) + 1;
    }
    const total = Math.max(1, items.length);

    const infoCard = el('section', undefined, 'panel taste-infographic');
    const infoHead = el('div', undefined, 'taste-info-head');
    infoHead.append(
      el('div', undefined, 'taste-info-title'),
      el('span', items.length + ' в базе', 'taste-info-total')
    );
    infoHead.firstChild.append(
      el('h2', 'Твой киновкус в цифрах'),
      el('p', 'Из чего складывается подборка. Просмотренное и скрытое в неё не попадает.')
    );
    infoCard.append(infoHead);

    const bar = el('div', undefined, 'taste-dist-bar');
    for (const [k, label, cls] of [
      ['ready', 'К просмотру', 'seg-ready'],
      ['review', 'На проверке', 'seg-review'],
      ['watched', 'Просмотрено', 'seg-watched'],
      ['reject', 'Скрыто', 'seg-reject']
    ]) {
      const val = counts[k] || 0;
      if (!val) continue;
      const seg = el('div', undefined, 'taste-dist-seg ' + cls);
      seg.style.width = ((val / total) * 100).toFixed(2) + '%';
      seg.title = label + ': ' + val;
      bar.append(seg);
    }
    infoCard.append(bar);

    const metrics = el('div', undefined, 'taste-info-metrics');
    for (const [label, val, cls] of [
      ['К просмотру', counts.ready, 'seg-ready'],
      ['На проверке', counts.review, 'seg-review'],
      ['Просмотрено', counts.watched, 'seg-watched'],
      ['Скрыто', counts.reject + counts.wait, 'seg-reject']
    ]) {
      const m = el('div', undefined, 'taste-metric-card');
      const dot = el('i', undefined, 'taste-metric-dot ' + cls);
      const textWrap = el('div');
      textWrap.append(el('small', label), el('strong', String(val)));
      m.append(dot, textWrap);
      metrics.append(m);
    }
    infoCard.append(metrics);
    root.append(infoCard);

    // 2. Быстрое добавление любимых актёров и режиссёров (чипами в 1 клик)
    const quickCard = el('section', undefined, 'panel actor-quick-panel');
    quickCard.append(
      el('h2', 'Актёры и режиссёры'),
      el('p', 'Отмеченные поднимают фильм в подборке. Любимые, с короной, поднимают сильнее, и их новинки приходят сами.')
    );

    const quickStatus = el('p', '', 'sources-status');
    const persistDraft = (mutator, msg) => {
      const next = P.normalize(JSON.parse(JSON.stringify(profile)), base);
      mutator(next);
      if (onSave(next)) {
        quickStatus.textContent = msg;
      }
    };

    const quickPresets = {
      actors: [
        'Кристиан Бэйл',
        'Райан Гослинг',
        'Том Харди',
        'Киллиан Мёрфи',
        'Марго Робби',
        'Джейк Джилленхол',
        'Мэттью МакКонахи',
        'Джим Керри',
        'Рассел Кроу',
        'Бен Аффлек',
        'Леонардо Ди Каприо'
      ],
      directors: [
        'Дэвид Финчер',
        'Мартин Скорсезе',
        'Ридли Скотт',
        'Квентин Тарантино',
        'Гай Ричи',
        'Дени Вильнёв',
        'Кристофер Нолан',
        'Пол Гринграсс'
      ]
    };

    const addPersonWithDiscovery = (key, val) => {
      if (!val) return;
      const curList = Array.isArray(profile[key]) ? profile[key] : [];
      const matchP = window.BAHTaste?.matchPerson;
      if (curList.some((v) => P.norm(v) === P.norm(val) || (matchP && matchP(v, val)))) {
        quickStatus.textContent = 'Уже в списке: ' + val;
        return;
      }
      persistDraft((next) => {
        next[key] = [...(next[key] || []), val];
      }, 'Добавлено: ' + val + ' · ищу фильмы…');
      if (window.streamLookup?.discoverPerson) {
        const role = key === 'directors' ? 'director' : 'actor';
        window.streamLookup
          .discoverPerson(val, role)
          .then((res) => {
            if (res?.addedCount > 0) {
              window.dispatchEvent(new Event('stream-catalog-refresh'));
              if (quickStatus.isConnected) quickStatus.textContent = `Сохранено: ${val} · добавлено фильмов: ${res.addedCount}`;
            } else if (quickStatus.isConnected) {
              quickStatus.textContent = 'Сохранено в профиль: ' + val;
            }
          })
          .catch(() => {});
      }
    };

    for (const [key, title, placeholder] of [
      ['actors', 'Актёры', 'Найти или добавить актёра'],
      ['directors', 'Режиссёры', 'Найти или добавить режиссёра']
    ]) {
      const block = el('div', undefined, 'chips-block');
      block.append(el('strong', title));
      const chipsWrap = el('div', undefined, 'actor-chips');
      // Лица подгружаем только у тех, кто попал на экран
      const seen = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { seen.unobserve(e.target); face(e.target, e.target.dataset.name); } }, { rootMargin: '120px' });
      const list = Array.isArray(profile[key]) ? profile[key] : [];
      const top = new Set((profile.topPeople || []).map(P.norm)), isTop = (n) => top.has(P.norm(n));
      for (const name of [...list].sort((a, b) => Number(isTop(b)) - Number(isTop(a)))) {
        const chip = el('span', undefined, 'actor-chip' + (isTop(name) ? ' is-top' : ''));
        const cr = el('button', undefined, 'chip-crown');
        cr.type = 'button';
        cr.append(window.StreamKit.crown());
        cr.title = isTop(name) ? 'Убрать из любимых' : 'Сделать любимым';
        cr.setAttribute('aria-label', cr.title + ': ' + name);
        cr.setAttribute('aria-pressed', String(isTop(name)));
        // Сначала награда на лице, потом запись: после записи список перерисуется
        cr.onclick = () => {
          const on = !isTop(name);
          cr.disabled = true;
          cr.setAttribute('aria-pressed', String(on)); chip.classList.toggle('is-top', on);
          window.StreamPeopleLive?.award(pic, on ? 2 : 0);
          setTimeout(() => persistDraft((next) => {
            const rest = (next.topPeople || []).filter((v) => P.norm(v) !== P.norm(name));
            next.topPeople = on ? [...rest, name] : rest;
          }, on ? 'Любимый: ' + name : 'Просто отмечен: ' + name), on ? 1150 : 560);
        };
        const pic = el('span', name.split(/\s+/).map((w) => w[0]).slice(0, 2).join(''), 'chip-face');
        pic.dataset.name = name;
        pic.onclick = () => go.click();
        window.StreamPeopleLive?.bind(pic, chip);
        seen.observe(pic);
        const go = el('span', name, 'chip-name');
        go.tabIndex = 0;
        go.setAttribute('role', 'button');
        go.onkeydown = (e) => { if (e.key === 'Enter') go.click(); };
        go.title = 'Фильмы: ' + name;
        go.onclick = () => window.StreamPerson?.open(name, key === 'directors' ? 'director' : 'actor');
        chip.append(pic, go, cr);
        chip.dataset.name = P.norm(name);
        const rm = el('button', '×', 'chip-remove');
        rm.type = 'button';
        rm.setAttribute('aria-label', 'Удалить: ' + name);
        rm.onclick = () =>
          persistDraft((next) => {
            next[key] = (next[key] || []).filter((v) => P.norm(v) !== P.norm(name));
            next.topPeople = (next.topPeople || []).filter((v) => P.norm(v) !== P.norm(name));
          }, 'Убрано: ' + name);
        chip.append(rm);
        chipsWrap.append(chip);
      }

      const SHOWN = 24, moreBtn = el('button', undefined, 'chips-more');
      moreBtn.type = 'button';
      const fold = (q = '') => {
        const all = openLists.has(key), kids = [...chipsWrap.children];
        kids.forEach((c, i) => { c.hidden = q ? !c.dataset.name.includes(q) : !all && i >= SHOWN; });
        moreBtn.hidden = !!q || kids.length <= SHOWN;
        moreBtn.textContent = all ? 'Свернуть' : 'Показать всех · ' + kids.length;
      };
      moreBtn.onclick = () => { if (openLists.has(key)) openLists.delete(key); else openLists.add(key); fold(); };
      fold();

      const presetsRow = el('div', undefined, 'chip-presets');
      const availPresets = (quickPresets[key] || []).filter((p) => !list.some((v) => P.norm(v) === P.norm(p))).slice(0, 5);
      for (const preset of availPresets) {
        const pb = el('button', '+ ' + preset, 'chip-preset-btn');
        pb.type = 'button';
        pb.onclick = () => addPersonWithDiscovery(key, preset);
        presetsRow.append(pb);
      }

      const addForm = el('form', undefined, 'chip-add-form');
      const inp = el('input');
      inp.placeholder = placeholder;
      inp.maxLength = 100;
      const suggestBox = el('div', undefined, 'person-suggest');
      suggestBox.hidden = true;
      const addBtn = el('button', '＋ Добавить', 'primary');
      addBtn.type = 'submit';
      addForm.append(inp, addBtn);

      let acTimer = null;
      let acSeq = 0;
      inp.oninput = () => {
        clearTimeout(acTimer);
        const q = inp.value.trim();
        fold(P.norm(q));
        if (q.length < 2 || !window.streamLookup?.people) {
          suggestBox.hidden = true;
          suggestBox.replaceChildren();
          return;
        }
        const seq = ++acSeq;
        acTimer = setTimeout(async () => {
          try {
            const matches = await window.streamLookup.people(q);
            if (seq !== acSeq || !inp.isConnected) return;
            suggestBox.replaceChildren();
            if (!Array.isArray(matches) || !matches.length) {
              suggestBox.hidden = true;
              return;
            }
            for (const m of matches) {
              const rowBtn = el('button', undefined, 'person-suggest-item');
              rowBtn.type = 'button';
              rowBtn.append(el('strong', m.name));
              if (m.description) rowBtn.append(el('small', m.description));
              rowBtn.onclick = () => {
                suggestBox.hidden = true;
                inp.value = '';
                addPersonWithDiscovery(key, m.name);
              };
              suggestBox.append(rowBtn);
            }
            suggestBox.hidden = false;
          } catch {
            suggestBox.hidden = true;
          }
        }, 260);
      };

      addForm.onsubmit = (ev) => {
        ev.preventDefault();
        suggestBox.hidden = true;
        const val = inp.value.trim();
        addPersonWithDiscovery(key, val);
      };

      block.append(addForm, suggestBox, chipsWrap, moreBtn, ...(list.length < 6 ? [presetsRow] : []));
      quickCard.append(block);
    }
    quickCard.append(quickStatus);
    root.append(quickCard);

    // 2б. Жанры в один клик (любимые / нелюбимые — без сворачивания)
    const genresCard = el('section', undefined, 'panel genres-quick-panel');
    genresCard.append(
      el('h2', 'Жанры'),
      el('p', 'Клик по жанру переключает: обычный → ★ любимый → ✕ не в приоритете → обычный.')
    );
    const GENRE_PRESETS = [
      'Триллер',
      'Криминал',
      'Фантастика',
      'Драма',
      'Детектив',
      'Исторический',
      'Боевик',
      'Неонуар',
      'Чёрная комедия',
      'Ужасы',
      'Военный',
      'Комедия',
      'Мелодрама',
      'Мюзикл',
      'Аниме'
    ];
    const gRow = el('div', undefined, 'genre-chips-row');
    const favGenres = Array.isArray(profile.rules?.preferredThemes) ? profile.rules.preferredThemes : [];
    const lowGenres = Array.isArray(profile.rules?.lowPriorityGenres) ? profile.rules.lowPriorityGenres : [];
    for (const gName of GENRE_PRESETS) {
      const isFav = favGenres.some((v) => P.norm(v) === P.norm(gName));
      const isLow = lowGenres.some((v) => P.norm(v) === P.norm(gName));
      const gb = el('button', (isFav ? '★ ' : isLow ? '✕ ' : '') + gName, 'genre-chip' + (isFav ? ' is-fav' : isLow ? ' is-low' : ''));
      gb.type = 'button';
      gb.setAttribute('aria-pressed', String(isFav || isLow));
      gb.onclick = () =>
        persistDraft((next) => {
          const favs = (next.rules.preferredThemes || []).filter((v) => P.norm(v) !== P.norm(gName));
          const lows = (next.rules.lowPriorityGenres || []).filter((v) => P.norm(v) !== P.norm(gName));
          if (!isFav && !isLow) {
            favs.push(gName);
          } else if (isFav) {
            lows.push(gName);
          }
          next.rules.preferredThemes = favs;
          next.rules.lowPriorityGenres = lows;
        }, 'Жанры обновлены: ' + gName);
      gRow.append(gb);
    }
    genresCard.append(gRow);
    root.append(genresCard);

    // 2в. Постоянный блок «Наблюдения из твоих фильмов и оценок» (не схлопывается при добавлении!)
    const obsCard = el('section', undefined, 'panel observations-panel');
    obsCard.append(el('h2', 'Стоит отметить'), el('p', 'Чьи фильмы тебе нравятся чаще других. Отметил или отклонил — встаёт следующий.'));
    const skip = new Set((() => { try { return JSON.parse(localStorage.getItem('stream-people-skip')) || []; } catch { return []; } })());
    const freq = { directors: new Map(), actors: new Map() };
    for (const it of items) {
      const bonus = it.decision === 'понравился' ? 3 : it.decision === 'не понравился' ? -2 : 1;
      for (const [k, raw] of [['directors', it.director], ['actors', it.actors]]) {
        for (const nm of String(raw || '')
          .split(/[,;\n]+/)
          .map((s) => s.trim())
          .filter((s) => s.length >= 3 && /[А-Яа-яЁё]/.test(s) && !/[A-Za-z]{2,}/.test(s))) {
          const key = P.norm(nm);
          const cur = freq[k].get(key) || { name: nm, count: 0, liked: 0, score: 0 };
          cur.count++;
          if (it.decision === 'понравился') cur.liked++;
          cur.score += bonus;
          freq[k].set(key, cur);
        }
      }
    }
    const normEq = (s) => P.norm(s).replace(/э/g, 'е').replace(/ё/g, 'е');
    const matchObsP = window.BAHTaste?.matchPerson;
    for (const [k, label] of [['directors', 'Режиссёры'], ['actors', 'Актёры']]) {
      const curArr = profile[k] || [];
      const existing = new Set(curArr.map((v) => normEq(v)));
      // Сверка имён дорогая: сначала отбор и порядок, потом сверяем, пока не наберётся 6: два ровных ряда.
      const rowsTop = [];
      for (const r of [...freq[k].values()].filter((r) => r.count >= 2 || r.liked > 0).sort((a, b) => b.liked - a.liked || b.score - a.score || b.count - a.count)) {
        if (skip.has(P.norm(r.name)) || existing.has(normEq(r.name)) || curArr.some((v) => matchObsP && matchObsP(r.name, v))) continue;
        if (rowsTop.push(r) === 6) break;
      }
      if (!rowsTop.length) continue;
      obsCard.append(el('h3', label));
      const role = k === 'directors' ? 'director' : 'actor', tiles = el('div', undefined, 'advice-row');
      for (const row of rowsTop) {
        const card = el('div', undefined, 'advice-card'), pic = el('span', row.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join(''), 'advice-pic'), text = el('div', undefined, 'advice-text');
        pic.tabIndex = 0;
        pic.setAttribute('role', 'button');
        pic.onkeydown = (e) => { if (e.key === 'Enter') pic.click(); };
        pic.setAttribute('aria-label', 'Фильмы: ' + row.name);
        pic.onclick = () => window.StreamPerson?.open(row.name, role);
        text.append(el('strong', row.name), el('small', row.liked ? `Понравилось ${row.liked} из ${row.count}` : `В базе: ${row.count}`));
        const no = el('button', '×', 'advice-no');
        no.type = 'button'; no.title = 'Не предлагать'; no.setAttribute('aria-label', 'Не предлагать: ' + row.name);
        no.onclick = () => { skip.add(P.norm(row.name)); localStorage.setItem('stream-people-skip', JSON.stringify([...skip])); refresh(); };
        const marks = window.StreamKit.people.buttons(row.name, role);
        // Награда падает на лицо, карточка уезжает, на её место встаёт следующий
        pic.dataset.face = row.name;
        window.StreamPeopleLive?.bind(pic, card);
        marks.addEventListener('click', () => { setTimeout(() => card.classList.add('is-gone'), 1080); setTimeout(refresh, 1400); });
        text.onclick = () => pic.click();
        card.append(pic, text, marks, no);
        tiles.append(card);
        face(pic, row.name);
      }
      obsCard.append(tiles);
    }
    root.append(obsCard);

    // 3. Подробные списки стран, жанров и 11 весов — аккуратно свёрнуты под капот
    const advanced = el('details', undefined, 'settings-fold');
    advanced.dataset.foldId = 'advanced-weights';
    advanced.open = openFolds.has('advanced-weights');
    const advSum = el('summary');
    advSum.append(el('b', 'Тонкая настройка'), el('small', 'Страны, темы и сила каждого сигнала'));
    advanced.append(advSum);

    const form = el('form');
    const group = el('div', undefined, 'profile-grid');
    const inputs = {};
    for (const [k, title] of fields) {
      const card = el('label', undefined, 'profile-field panel');
      card.append(el('strong', title));
      const input = el('textarea');
      input.rows = 3;
      input.maxLength = 18000;
      input.value = (profile[k] ?? profile.rules[k] ?? []).join('\n');
      input.setAttribute('aria-label', title);
      card.append(input, el('small', 'Одно значение на строку'));
      inputs[k] = input;
      group.append(card);
    }
    form.append(group);

    const weighted = el('section', undefined, 'panel');
    weighted.append(
      el('h2', 'Веса рекомендаций'),
      el('p', '0 — сигнал не влияет на балл; 10 — максимальный вес. Штрафы вычитаются.')
    );
    const grid = el('div', undefined, 'weight-grid');
    const wInputs = {};
    for (const [k, label] of Object.entries(weights)) {
      const item = el('label', undefined, 'weight-field');
      const caption = el('span', label);
      const v = el('output', String(profile.weights[k]));
      const input = el('input');
      input.type = 'range';
      input.min = '0';
      input.max = '10';
      input.step = '.5';
      input.value = String(profile.weights[k]);
      input.dataset.weight = k;
      input.setAttribute('aria-label', label);
      input.oninput = () => {
        v.textContent = input.value;
        updatePreview();
      };
      item.append(caption, v, input);
      grid.append(item);
      wInputs[k] = input;
    }
    weighted.append(grid);
    form.append(weighted);

    const draft = () => {
      const raw = { rules: {}, weights: {} };
      for (const [k, input] of Object.entries(inputs)) {
        const value = input.value
          .split(/[\n;]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (P.lists.includes(k)) raw[k] = value;
        else raw.rules[k] = value;
      }
      for (const [k, input] of Object.entries(wInputs)) raw.weights[k] = Number(input.value);
      return P.normalize(raw, base);
    };

    const preview = el('div', undefined, 'panel');
    const result = el('p');
    result.setAttribute('aria-live', 'polite');
    preview.append(el('h2', 'Предварительный расчёт'), result);
    form.append(preview);

    function updatePreview() {
      try {
        const p = draft();
        const evRows = items.map((x) => window.BAHTaste.evaluate(x, p, { filmMinimum, seriesMinimum }));
        const c = {};
        for (const x of evRows) c[x.lane] = (c[x.lane] || 0) + 1;
        result.textContent =
          'Приоритет: ' +
          (c.priority || 0) +
          ' · Средний: ' +
          (c.normal || 0) +
          ' · На проверку: ' +
          (c.review || 0) +
          ' · Ждать: ' +
          (c.wait || 0) +
          ' · Скрыто: ' +
          (c.reject || 0) +
          ' · Просмотрено: ' +
          (c.watched || 0);
      } catch (e) {
        result.textContent = e.message;
      }
    }
    for (const i of Object.values(inputs)) i.oninput = updatePreview;

    const actions = el('div', undefined, 'tools');
    const save = el('button', 'Сохранить правила', 'primary');
    save.type = 'submit';
    const reset = el('button', 'Вернуть исходные настройки');
    reset.type = 'button';
    reset.onclick = async () => {
      if (!(await window.StreamConfirm('Вернуть исходные списки и веса? Изменения сохранятся только после нажатия «Сохранить правила».', { title: 'Сброс правил вкуса', okLabel: 'Сбросить' }))) return;
      const d = P.normalize(null, base);
      for (const [k, i] of Object.entries(inputs)) i.value = (d[k] ?? d.rules[k] ?? []).join('\n');
      for (const [k, i] of Object.entries(wInputs)) {
        i.value = String(d.weights[k]);
        i.dispatchEvent(new Event('input'));
      }
      updatePreview();
    };
    actions.append(save, reset);
    form.append(actions);
    form.onsubmit = (e) => {
      e.preventDefault();
      try {
        onSave(draft());
      } catch (err) {
        alert(err.message);
      }
    };
    advanced.append(form);
    if (advanced.open) updatePreview();
    advanced.addEventListener('toggle', () => { if (advanced.open) updatePreview(); });

    root.append(advanced);
    if (mainEl && prevScroll > 0) {
      requestAnimationFrame(() => {
        mainEl.scrollTop = prevScroll;
      });
    }
  }

  // Портреты советов: по два запроса за раз, найденные помним до закрытия окна
  const faces = new Map(), waiting = [];
  let asking = 0;
  function portrait(name) {
    if (!faces.has(name)) faces.set(name, new Promise((ok) => { waiting.push([name, ok]); ask(); }));
    return faces.get(name);
  }
  const face = (pic, name) => void portrait(name).then((src) => { if (src && pic.isConnected) { const im = new Image(); im.alt = ''; im.onload = () => pic.prepend(im); im.src = src; } });
  function ask() {
    while (asking < 3 && waiting.length) {
      const [name, ok] = waiting.shift();
      asking++;
      Promise.resolve(window.streamLookup?.personCard?.(name)).then((c) => ok(c?.photoUrl || c?.altPhoto || null), () => ok(null)).finally(() => { asking--; ask(); });
    }
  }

  function refresh() {
    if (!lastArgs || !lastArgs.root?.isConnected) return;
    const snap = window.streamCatalog?.load?.();
    if (snap) {
      render(lastArgs.root, {
        ...lastArgs,
        profile: snap.tasteProfile || lastArgs.profile,
        items: snap.items || lastArgs.items,
        filmMinimum: snap.threshold ?? lastArgs.filmMinimum,
        seriesMinimum: snap.seriesMin ?? lastArgs.seriesMinimum
      });
    }
  }

  window.StreamProfileEditor = { render, refresh };
})();
