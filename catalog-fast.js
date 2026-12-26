'use strict';
// Каталог приходит строкой: копирование объекта через мост Electron вчетверо дольше разбора JSON.
// Строку каталога просим заново, только если ревизия сменилась.
let kept = { rev: null, text: '' }, seen = { text: null, value: null };
function fresh() {
  const rev = window.streamCatalogBridge.revision();
  if (!rev || kept.rev !== rev) kept = { rev, text: window.streamCatalogBridge.load() };
  return kept.text;
}
window.streamCatalog = Object.freeze({
  ...window.streamCatalogBridge,
  load: () => JSON.parse(fresh() || 'null'),
  // Только посмотреть: общий снимок без копирования. Менять его нельзя — для правок есть load и change.
  peek() { const t = fresh(); if (seen.text !== t) seen = { text: t, value: JSON.parse(t || 'null') }; return seen.value; },
  // Каталог уходит строкой, обратно приходит только свежий снимок: копия объекта через мост стоила почти секунду на нажатие.
  save(s, revision) { window.streamCatalogBridge.saveText(JSON.stringify(s), revision); return this.load(); },
  // Правка поверх свежего каталога. Фон успел дописать карточку — повторяем на новой версии, нажатие не теряется.
  change(fn) {
    for (let left = 4; ; left--) {
      const s = this.load();
      if (!s || fn(s) === false) return null;
      try { return this.save(s, s.revision); } catch (e) { if (!left || !/изменился/.test(e.message)) throw e; }
    }
  }
});
