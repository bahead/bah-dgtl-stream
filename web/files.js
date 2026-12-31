// Свой видеофайл с телефона: одинаково в обеих сборках.
(() => {
  'use strict';
  const posKey = (file) => 'v|' + file.name + '|' + file.size;

  // Свой файл: играет прямо в приложении, место запоминается. Если открыт из карточки, оно уходит и на другие устройства.
  function pickFile(film) {
    const i = document.createElement('input');
    i.type = 'file'; i.accept = 'video/*,.mkv';
    i.onchange = () => { if (i.files[0]) play(i.files[0], film); };
    i.click();
  }
  function play(file, film) {
    const { UI, App } = window, url = URL.createObjectURL(file), k = posKey(file);
    UI.push('player', (p) => {
      p.innerHTML = `<video controls autoplay playsinline></video><button type="button" class="round f-close" aria-label="Назад">${UI.ic('back')}</button><p class="player-t">${UI.esc(film?.t || file.name)}</p>`;
      const v = p.querySelector('video'), from = App.st.resume[k]?.pos || (film && App.val(film, 'pos')?.[0]) || 0;
      let last = 0;
      const keep = () => {
        if (!v.duration || v.currentTime < 5) return;
        const end = v.currentTime / v.duration > 0.93;
        App.st.resume[k] = { pos: end ? 0 : v.currentTime, dur: v.duration };
        App.save();
        if (film) App.mark(film, end ? { pos: null, seen: 1 } : { pos: [Math.round(v.currentTime), Math.round(v.duration)] });
      };
      v.src = url;
      v.onloadedmetadata = () => { if (from > 30 && from < v.duration - 60) { v.currentTime = from; UI.toast('Продолжаю с ' + UI.clock(from)); } };
      v.ontimeupdate = () => { if (Math.abs(v.currentTime - last) > 20) { last = v.currentTime; keep(); } };
      v.onpause = keep;
      v.onerror = () => UI.toast('Телефон не умеет играть этот файл. Лучше всего подходит MP4');
      p.querySelector('.f-close').onclick = UI.back;
      p.onleave = () => { keep(); v.pause(); v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); };
    });
  }
  window.StreamFiles = { pick: pickFile };
})();
