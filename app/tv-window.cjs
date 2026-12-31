'use strict';
// Каналы, которые правообладатель показывает только у себя: страница живёт отдельным слоем внутри окна STREAM, без доступа к данным,
// и на экран попадает, когда от неё осталось одно видео (tv-solo.js). Остальные каналы играет само окно (tv-screen.js).
const { WebContentsView, session } = require('electron');
const fs = require('node:fs'), path = require('node:path');
const { CHANNELS } = require('./tv.js');
const SOLO = fs.readFileSync(path.join(__dirname, 'tv-solo.js'), 'utf8');
const site = (u) => { try { return new URL(u).hostname.replace(/^www\./, '').split('.').slice(-2).join('.'); } catch { return ''; } };

// Ждём, пока на странице не останется один плеер и картинка не пойдёт. Плеер, который ждёт нажатия, запускаем сами, звук включаем.
const PLAY = '(()=>{const a=[...document.querySelectorAll("video")].filter(v=>v.clientWidth>200);for(const v of a){if(v.paused&&v.readyState>0)v.play().catch(()=>{});if(!v.paused&&v.muted&&!v.__loud){v.__loud=1;v.muted=false;v.volume=1}}return a.some(v=>!v.paused&&v.videoWidth&&v.currentTime>0)})()';
const ask = (f, js) => Promise.race([f.executeJavaScript(js, true), new Promise((r) => setTimeout(r, 1200))]).catch(() => false);
async function drive(wc, alive, limit = 26000) {
  let seen = 0, tapped = false;
  for (const t = Date.now(); Date.now() - t < limit;) {
    await new Promise((r) => setTimeout(r, 300));
    if (!alive()) return null;
    if (!(await ask(wc.mainFrame, SOLO + ';!!document.querySelector("[data-solo]")'))) continue;
    seen ||= Date.now();
    if (!alive()) return null;
    const on = await Promise.all(wc.mainFrame.framesInSubtree.map((f) => ask(f, PLAY)));
    if (on.some(Boolean)) return true;
    // Есть плееры, которые стартуют только от нажатия: нажимаем в середину кадра один раз
    if (!tapped && Date.now() - seen > 2500) { tapped = true; const [w, h] = await ask(wc.mainFrame, '[innerWidth,innerHeight]') || []; if (w) for (const type of ['mouseMove', 'mouseDown', 'mouseUp']) wc.sendInputEvent({ type, x: w >> 1, y: h >> 1, button: 'left', clickCount: 1 }); }
    // Плеер на месте, но картинки нет дольше восьми секунд: показываем как есть, у него может быть своя кнопка
    if (Date.now() - seen > 9000) return true;
  }
  return false;
}

function create({ win, setFull, isFull, fetcher }) {
  let view = null, box = null, home = '', streamHost = '', muted = false;
  const ses = session.fromPartition('persist:tv');
  // Каналы российские и проверяют страну: их страницы открываем с настоящего адреса, а не через VPN. Остальная сеть не меняется
  void ses.setProxy({ mode: 'direct' });
  // Имя программы вытесняло из подписи версию браузера, и сайты отвечали отказом. Подпись честная: настоящие Chromium и Electron
  ses.setUserAgent(`Mozilla/5.0 (${process.platform === 'darwin' ? 'Macintosh; Intel Mac OS X 10_15_7' : 'Windows NT 10.0; Win64; x64'}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Electron/${process.versions.electron} Safari/537.36`);
  ses.setPermissionRequestHandler((_w, p, cb) => cb(p === 'fullscreen'));
  ses.setPermissionCheckHandler((_w, p) => p === 'fullscreen');
  ses.on('will-download', (e) => e.preventDefault());
  // Поток провайдера обычно не разрешает читать себя страницам: разрешаем ровно тот адрес, который сейчас включили.
  win.webContents.session.webRequest.onHeadersReceived((d, cb) => {
    if (!streamHost || !['xhr', 'media', 'other'].includes(d.resourceType) || site(d.url) !== streamHost) return cb({});
    const h = Object.fromEntries(Object.entries(d.responseHeaders || {}).filter(([k]) => !/^access-control-allow-origin$/i.test(k)));
    cb({ responseHeaders: { ...h, 'Access-Control-Allow-Origin': ['*'] } });
  });
  const place = () => { if (!view) return; const [w, h] = win.getContentSize(); view.setBounds(isFull() && view.full ? { x: 0, y: 0, width: w, height: h } : box); };
  function close() {
    if (!view) return;
    const v = view;
    view = null;
    if (v.full) void setFull(false);
    try { win.contentView.removeChildView(v); } catch {}
    v.webContents.close();
  }
  async function open(id, b) {
    const ch = CHANNELS.find((c) => c.id === id && c.web);
    if (!ch) throw Error('Такого канала нет');
    close();
    home = site(ch.web); box = clean(b);
    const v = view = new WebContentsView({ webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, autoplayPolicy: 'no-user-gesture-required' } });
    v.setBackgroundColor('#000000');
    v.setBorderRadius?.(16);
    v.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); // рекламные вкладки не открываем
    v.webContents.on('will-navigate', (e) => { if (site(e.url) !== home) e.preventDefault(); });
    v.webContents.on('enter-html-full-screen', async () => { v.full = true; await setFull(true); place(); });
    v.webContents.on('leave-html-full-screen', async () => { v.full = false; await setFull(false); place(); });
    v.webContents.on('before-input-event', (_e, i) => { if (i.type === 'keyDown' && i.key === 'Escape' && !v.full && !win.isDestroyed()) win.webContents.send('tv:close'); });
    // Обрыв при первом заходе бывает у любого сайта: пробуем ещё дважды, потом говорим честно
    let tries = 0;
    v.webContents.on('did-fail-load', (_e, code, text, _u, main) => {
      if (!main || code === -3 || view !== v || win.isDestroyed()) return;
      console.warn('ТВ', ch.name, code, text);
      if (tries++ < 2) setTimeout(() => { if (view === v) void v.webContents.loadURL(ch.web).catch(() => {}); }, 700 * tries); else win.webContents.send('tv:fail');
    });
    v.webContents.setAudioMuted(muted);
    place(); // размер нужен до загрузки: плеер строит себя под него
    win.contentView.addChildView(v, 0); // под интерфейсом: страница считает себя видимой и запускает плеер, а человек видит логотип
    void v.webContents.loadURL(ch.web).catch(() => {});
    // На экране крутится логотип канала, пока на странице не останется один плеер. Саму страницу не показываем ни на миг.
    const alive = () => view === v && !win.isDestroyed(), ok = await drive(v.webContents, alive);
    if (!alive()) return null; // успели уйти или включить другой
    if (!ok) { close(); throw Error('Канал не отвечает'); }
    win.contentView.addChildView(v);
    place();
    return { name: ch.name };
  }
  const clean = (b) => { const n = (v) => Math.max(0, Math.min(10000, Math.round(Number(v) || 0))); return { x: n(b?.x), y: n(b?.y), width: Math.max(80, n(b?.width)), height: Math.max(80, n(b?.height)) }; };
  win.on('resize', () => { if (view?.full) place(); });
  return {
    open, close,
    mute(on) { muted = !!on; view?.webContents.setAudioMuted(muted); },
    bounds(b) { box = clean(b); if (!view?.full) place(); },
    stream(url) { streamHost = /^https?:\/\//i.test(url || '') ? site(url) : ''; },
    async playlist(url) {
      if (!/^https?:\/\//i.test(url || '')) throw Error('Нужна ссылка, которая начинается с http');
      let r;
      try { r = await fetcher(url, { signal: AbortSignal.timeout(20000) }); } catch { throw Error('Адрес не отвечает'); }
      if (!r.ok) throw Error('Сервер ответил ' + r.status);
      const text = await r.text();
      if (text.length > 8_000_000) throw Error('Список слишком большой');
      return text;
    }
  };
}
module.exports = { create, drive };
