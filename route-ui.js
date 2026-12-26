(() => {
  'use strict';
  const api = window.streamRoute;
  if (!api) return;

  const el = (t, v, c) => {
    const n = document.createElement(t);
    if (v !== undefined) n.textContent = v;
    if (c) n.className = c;
    return n;
  };

  const BLOCKER_MAP = {
    'firewall-disabled': 'Брандмауэр Windows выключен или активны не все профили (Domain/Private/Public)',
    'no-aria2-firewall-rule': 'Нет правила Брандмауэра Windows для точного пути aria2c.exe',
    'no-aria2-rule': 'Нет изолирующих правил брандмауэра для процесса aria2',
    'non-tunnel-default-route': 'Обнаружен маршрут по умолчанию (0.0.0.0/0 или ::/0) через не-туннельный адаптер',
    'no-active-tunnel': 'Не найден активный VPN/туннельный сетевой адаптер',
    'tunnel-unverified': 'Не подтверждён активный VPN-туннель по умолчанию',
    'route-leak-risk': 'Обнаружен риск обхода туннеля или незащищённый маршрут по умолчанию',
    'wire-accounting-unverified': 'Не подключён per-process ETW/WFP учёт фактических wire-байт',
    'engine-route-unverified': 'Внешний сетевой маршрут движка aria2 не подтверждён'
  };

  const root = el('section', undefined, 'panel route-panel');
  const head = el('div', undefined, 'route-head');
  const copy = el('div');
  const refresh = el('button', 'Проверить маршрут', 'primary');
  const banner = el('div', 'Загрузчик заблокирован: маршрут движка не подтверждён.', 'route-block');
  const status = el('p', 'Проверка не выполнялась', 'route-status');
  const gateWrap = el('div', undefined, 'route-egress-wrap');
  const layersWrap = el('div', undefined, 'route-layers');
  const engine = el('p', 'aria2: нет активной загрузки · расход VPN неизвестен', 'route-note');
  const list = el('div', undefined, 'route-list');

  refresh.type = 'button';
  engine.setAttribute('role', 'status');
  status.setAttribute('role', 'status');
  copy.append(el('h2', 'Сетевой маршрут и допуск'), el('p', 'Локальная диагностика Windows · без внешних запросов'));
  head.append(copy, refresh);

  root.append(
    head,
    banner,
    status,
    gateWrap,
    layersWrap,
    engine,
    list,
    el(
      'p',
      'Счётчики адаптера включают весь трафик интерфейса Windows, а не только BAH STREAM. Payload aria2 отражает только полезные данные движка. Тарифный расход VPN по этим данным не вычисляется.',
      'route-note'
    )
  );

  document.getElementById('budget-policy')?.before(root);
  if (!root.isConnected) document.getElementById('settings').append(root);

  const fmtBytes = (n) => (n === null || n === undefined ? '—' : (n / 1e9).toLocaleString('ru-RU', { maximumFractionDigits: 3 }) + ' ГБ');

  function makeGateCard(label, value, state) {
    const card = el('div', undefined, 'route-egress-item');
    if (state) card.dataset.state = state;
    card.append(el('small', label), el('strong', value));
    return card;
  }

  function renderEgressGate(s) {
    gateWrap.replaceChildren();
    layersWrap.replaceChildren();

    const g = s.egressGate;
    const grid = el('div', undefined, 'route-egress-grid');

    if (g && typeof g === 'object') {
      const fwOk = g.firewallAllEnabled === true || g.firewallEnabled === true;
      const fwBad = g.firewallAllEnabled === false || g.firewallEnabled === false;
      const fwText =
        typeof g.firewall === 'string'
          ? g.firewall
          : fwOk
            ? 'Включён (все профили)'
            : fwBad
              ? 'Выключен'
              : g.firewallProfiles
                ? String(g.firewallProfiles)
                : 'Не проверен';
      const fwState = fwOk ? 'ok' : fwBad ? 'danger' : 'warn';

      const rulesCount = typeof g.aria2RuleCount === 'number' ? g.aria2RuleCount : null;
      const rulesText =
        typeof g.aria2Rules === 'string'
          ? g.aria2Rules
          : rulesCount !== null
            ? rulesCount > 0
              ? 'Найдено правил: ' + rulesCount
              : '0 правил (не изолирован)'
            : 'Не настроены';
      const rulesState = rulesCount && rulesCount > 0 && g.aria2RulesAllowed !== false ? 'ok' : 'warn';

      const tunnels = Array.isArray(g.tunnelAdapters) ? g.tunnelAdapters : [];
      const leakRisk = g.nonTunnelDefaultRoutes === true || g.leakRisk === true;
      const tunnelName = tunnels.length ? tunnels.join(', ') : g.vpnTunnel ? String(g.vpnTunnel) : '';
      const tunnelText =
        typeof g.tunnel === 'string'
          ? g.tunnel
          : leakRisk
            ? (tunnelName ? tunnelName + ' · риск утечки 0.0.0.0/0' : 'Риск утечки маршрута')
            : tunnelName
              ? tunnelName
              : 'Туннель не активен';
      const tunnelState = !leakRisk && tunnelName ? 'ok' : leakRisk ? 'danger' : 'warn';

      const wireOk = g.wireAccountingVerified === true || g.wireBytesVerified === true;
      const wireText = wireOk
        ? 'Подтверждён'
        : typeof g.wireAccounting === 'string'
          ? g.wireAccounting
          : 'Не подтверждён';
      const wireState = wireOk ? 'ok' : 'warn';

      grid.append(
        makeGateCard('Брандмауэр Windows', fwText, fwState),
        makeGateCard('Правила aria2', rulesText, rulesState),
        makeGateCard('Туннель и риск утечки', tunnelText, tunnelState),
        makeGateCard('Учёт wire-байт', wireText, wireState)
      );
      gateWrap.append(grid);

      const rawBlockers = Array.isArray(g.blockers) ? g.blockers : [];
      if (rawBlockers.length) {
        const box = el('div', undefined, 'route-blockers');
        box.append(el('strong', 'Активные блокеры допуска (' + rawBlockers.length + ')'));
        const ul = el('ul');
        for (const b of rawBlockers) {
          const text =
            typeof b === 'string'
              ? BLOCKER_MAP[b] || b
              : b?.message || BLOCKER_MAP[b?.code] || String(b?.code || 'Ограничение допуска');
          ul.append(el('li', text));
        }
        box.append(ul);
        gateWrap.append(box);
      }
    } else {
      grid.append(
        makeGateCard('Брандмауэр и правила aria2', 'Ожидает модуля проверки допуска', 'warn'),
        makeGateCard('Допуск внешнего маршрута', s.allowed ? 'Подтверждён' : 'Запрещён по умолчанию', s.allowed ? 'ok' : 'danger'),
        makeGateCard('Учёт wire-байт', 'Не подтверждён', 'warn')
      );
      gateWrap.append(grid);
    }

    const p = s.aria2?.payload;
    const sockets = s.aria2?.sockets;
    const activeAdapters = (s.adapters || []).filter((a) => a.up);
    const totalRx = activeAdapters.reduce((sum, a) => sum + (a.rx || 0), 0);
    const totalTx = activeAdapters.reduce((sum, a) => sum + (a.tx || 0), 0);

    const l1 = el('div', undefined, 'route-layer');
    l1.append(
      el('small', '1. Payload aria2 (движок)'),
      el(
        'strong',
        p
          ? 'Принято ' + p.completed.toLocaleString('ru-RU') + ' Б · отдано ' + p.uploaded.toLocaleString('ru-RU') + ' Б' + (sockets ? ' · TCP: ' + sockets.active : '')
          : 'Нет активной загрузки'
      )
    );

    const l2 = el('div', undefined, 'route-layer');
    l2.append(
      el('small', '2. Счётчики адаптера (вся система)'),
      el('strong', activeAdapters.length ? 'Принято ' + fmtBytes(totalRx) + ' · отправлено ' + fmtBytes(totalTx) : 'Нет активных адаптеров')
    );

    const l3 = el('div', undefined, 'route-layer');
    l3.append(el('small', '3. Тарифный учёт VPN'), el('strong', 'Расход VPN неизвестен'));

    layersWrap.append(l1, l2, l3);
  }

  let busy = false;
  async function check() {
    if (busy) return;
    busy = true;
    refresh.disabled = true;
    status.textContent = 'Проверяю…';
    list.replaceChildren();
    try {
      const s = await api.inspect();
      const timeText = new Date(s.at).toLocaleTimeString('ru-RU');
      status.textContent = 'Проверено ' + timeText + (s.allowed ? ' · маршрут подтверждён' : ' · маршрут не подтверждён');
      banner.textContent = s.allowed
        ? 'Допуск внешнего маршрута подтверждён.'
        : 'Загрузчик заблокирован: маршрут движка не подтверждён.';

      const p = s.aria2?.payload;
      const sockets = s.aria2?.sockets;
      engine.textContent = p
        ? 'aria2 · получено ' +
          p.completed.toLocaleString('ru-RU') +
          ' Б · скорость ' +
          p.downloadSpeed.toLocaleString('ru-RU') +
          ' Б/с · отправлено ' +
          p.uploaded.toLocaleString('ru-RU') +
          ' Б' +
          (sockets ? ' · TCP: ' + sockets.active : '') +
          ' · расход VPN неизвестен'
        : 'aria2: нет активной загрузки · расход VPN неизвестен';

      renderEgressGate(s);

      for (const a of s.adapters || []) {
        const card = el('article', undefined, 'route-adapter');
        const name = el('div');
        const data = el('div', undefined, 'route-numbers');
        name.append(el('strong', a.name), el('small', a.description), el('small', a.up ? 'Активен' : 'Неактивен'));
        for (const [label, value] of [
          ['Принято', fmtBytes(a.rx)],
          ['Отправлено', fmtBytes(a.tx)],
          ['С последней проверки', a.delta ? fmtBytes(a.delta.rx + a.delta.tx) + ' / ' + Math.round(a.delta.seconds) + ' с' : '—']
        ]) {
          const n = el('div');
          n.append(el('small', label), el('strong', value));
          data.append(n);
        }
        card.append(
          name,
          data,
          el(
            'small',
            a.routes.length
              ? 'Наблюдаемые маршруты: ' + a.routes.join(', ')
              : 'Маршрут по умолчанию / половинные маршруты не обнаружены',
            'route-prefix'
          )
        );
        list.append(card);
      }

      root.dataset.checked = 'true';
      root.dataset.allowed = String(!!s.allowed);
    } catch (e) {
      status.textContent = 'Диагностика недоступна: ' + e.message;
      root.dataset.checked = 'false';
      root.dataset.allowed = 'false';
    } finally {
      refresh.disabled = false;
      busy = false;
    }
  }

  refresh.onclick = check;
  window.StreamRouteUI = { check, root };
})();
