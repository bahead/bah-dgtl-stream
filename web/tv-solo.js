// Страница канала превращается в один плеер: видео на весь экран, шапка, меню и «Войти» спрятаны. Сам плеер и его работу не трогаем.
// Выполняется на странице канала: на компьютере её зовёт tv-window.cjs, на Android PageActivity.
(() => {
  if (window.__solo) return;
  window.__solo = true;
  const css = document.createElement('style');
  css.textContent = `html,body{background:#000!important;overflow:hidden!important}
body *:not([data-solo]):not([data-solo] *){visibility:hidden!important}
html>*:not(head):not(body),body *:not([data-solo]):not([data-solo] *):not([data-solo-path]){opacity:0!important;pointer-events:none!important}
[data-solo-path]{transform:none!important;filter:none!important;backdrop-filter:none!important;perspective:none!important;contain:none!important;will-change:auto!important;clip-path:none!important;mask:none!important;opacity:1!important;animation:none!important;overflow:visible!important;content-visibility:visible!important}
[data-solo]{visibility:visible!important;position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important;min-width:0!important;max-width:none!important;max-height:none!important;margin:0!important;padding:0!important;border:0!important;border-radius:0!important;transform:none!important;z-index:2147483647!important}`;
  const size = (e) => { const r = e.getBoundingClientRect(); return r.width * r.height; };
  // Плеер важнее любого другого крупного блока: рекомендации и баннеры тоже бывают рамками
  const good = (e) => e.tagName === 'VIDEO' || /player|\/embed|\/live|video|stream/i.test(e.src || '');
  const rank = (e) => size(e) * (good(e) ? 100 : 1);
  let hit = null, sure = false;
  const look = () => {
    if (hit?.isConnected && sure) return;
    const all = [...document.querySelectorAll('iframe, video')].filter((e) => { const r = e.getBoundingClientRect(); return r.width >= 280 && r.height >= 150 && !/captcha|doubleclick|adfox|relap|safeframe|\/ads?\b/i.test(e.src + ' ' + e.className); });
    let el = all.sort((a, b) => rank(b) - rank(a))[0];
    if (!el || el === hit) return;
    sure = good(el);
    // У плеера без рамки кнопки лежат рядом с видео: берём общую обёртку, пока она не больше самого видео
    if (el.tagName === 'VIDEO') while (el.parentElement && el.parentElement !== document.body && size(el.parentElement) <= size(el) * 1.2) el = el.parentElement;
    for (const e of document.querySelectorAll('[data-solo],[data-solo-path]')) { e.removeAttribute('data-solo'); e.removeAttribute('data-solo-path'); }
    hit = el;
    el.setAttribute('data-solo', '');
    for (let p = el.parentElement; p && p !== document.documentElement; p = p.parentElement) p.setAttribute('data-solo-path', '');
    if (!css.isConnected) document.documentElement.append(css);
    dispatchEvent(new Event('resize'));
  };
  look();
  setInterval(look, 400);
})();
