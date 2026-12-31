// BAH STREAM — раздел «ТВ». Одни и те же каналы на телефоне и на компьютере.
// Свой список — плейлист M3U, который даёт провайдер.
(function (root) {
  'use strict';
  // [ключ, название, эфир, что показывает, логотип, фирменный фон, размер логотипа на карточке]
  // Эфир бывает трёх видов, сайт канала человек не видит никогда:
  //   hls: сервер самого канала, открытый для всех (отвечает Access-Control-Allow-Origin: *), играет наш плеер;
  //   rt:  официальный эфир канала на Rutube, разрешённый для встраивания;
  //   drm: эфир под защитой Widevine; в оболочке программы для компьютера её нет, поэтому там канал не показываем;
  //   web: правообладатель показывает эфир только у себя, поэтому со страницы канала оставляем одно видео (tv-solo.js).
  // Логотипы — знаки самих каналов (tv-logos/), показаны, чтобы канал можно было узнать; права у правообладателей.
  const S = 'https://stream.smotrim.ru/hls2/';
  const CHANNELS = [
    ['1tv', 'Первый', { web: 'https://www.1tv.ru/live', drm: true }, 'Общий', 'svg', '#0b3f8f', 0.62],
    ['r1', 'Россия 1', { hls: S + 'russia_hd/playlist_6.m3u8' }, 'Общий', 'svg', '#10214f', 0.74],
    ['match', 'Матч ТВ', { web: 'https://matchtv.ru/on-air' }, 'Спорт', 'svg', '#fc2f1a', 0.5],
    ['ntv', 'НТВ', { web: 'https://www.ntv.ru/air/ntv' }, 'Общий', 'svg', '#39a82a', 0.46],
    ['5tv', 'Пятый', { web: 'https://www.5-tv.ru/live/' }, 'Кино и сериалы', 'svg', '#ffffff', 0.7],
    ['rk', 'Культура', { hls: S + 'russia_k/playlist_4.m3u8' }, 'Познавательное', 'svg', '#2b1c3f', 0.74],
    ['r24', 'Россия 24', { hls: S + 'russia24_hd/playlist_5.m3u8' }, 'Новости', 'svg', '#0a1836', 0.74],
    ['karusel', 'Карусель', { hls: S + 'karusel/playlist_3.m3u8' }, 'Детям', 'webp', '#ffffff', 0.78],
    ['tnt', 'ТНТ', { rt: '546602986e6a424d74d594876ddb3f04' }, 'Развлечения', 'webp', '#ffffff', 0.68],
    ['ren', 'РЕН ТВ', { web: 'https://ren.tv/live' }, 'Кино и сериалы', 'svg', '#17130d', 0.62],
    ['ctc', 'СТС', { web: 'https://ctc.ru/online/' }, 'Кино и сериалы', 'webp', '#15161c', 0.6],
    ['tv3', 'ТВ-3', { rt: '7bf12d9c050f9a7ef3728db5730432ae' }, 'Кино и сериалы', 'svg', '#150e26', 0.68],
    ['friday', 'Пятница', { rt: '9f87a9a0cecbe773be6fddcbd93585ac' }, 'Развлечения', 'svg', '#ffffff', 0.5],
    ['zvezda', 'Звезда', { rt: '5ab908fccfac5bb43ef2b1e4182256b0' }, 'Кино и сериалы', 'svg', '#ffffff', 0.62],
    ['mir', 'Мир', { hls: 'https://hls-mirtv.cdnvideo.ru/mirtv-parampublish/mirtv_2500/playlist.m3u8' }, 'Общий', 'webp', '#ffffff', 0.72],
    ['dom', 'Домашний', { web: 'https://domashniy.ru/online' }, 'Кино и сериалы', 'svg', '#ffffff', 0.7],
    ['tvc', 'ТВ Центр', { hls: 'https://tvc-hls.cdnvideo.ru/tvc-res/smil:vd9221.smil/playlist.m3u8' }, 'Общий', 'svg', '#ffffff', 0.72],
    ['otr', 'ОТР', { rt: 'faa934385b83f9e8a92f5484defae5fa' }, 'Общий', 'svg', '#ffffff', 0.66],
    ['tnt4', 'ТНТ4', { rt: 'c801a7087e29a097192d74c270fbc6c1' }, 'Развлечения', 'webp', '#ffffff', 0.68],
    ['2x2', '2х2', { rt: '392b4686b770bae2da6bf5ac4574add5' }, 'Развлечения', 'svg', '#000000', 0.6],
    ['subbota', 'Суббота', { rt: '310744c10a5809da38aa445c952976da' }, 'Развлечения', 'webp', '#ffffff', 0.7],
    ['muz', 'Муз-ТВ', { rt: 'df6fe73494a26f74da51573fd97b9baa' }, 'Музыка', 'webp', '#ffffff', 0.68],
    ['spas', 'Спас', { rt: '2bbfa9ebf9d79ade480d7281fcef1008' }, 'Познавательное', 'webp', '#2a1408', 0.66],
    ['iz', 'Известия', { hls: 'https://igi-hls.cdnvideo.ru/igi/igi_tcode/playlist.m3u8' }, 'Новости', 'svg', '#54287f', 0.7],
    ['m24', 'Москва 24', { hls: S + 'givc9/playlist_4.m3u8' }, 'Новости', 'svg', '#c4242f', 0.68]
  ].map(([id, name, air, group, ext, back, size]) => ({ id, name, ...air, group, logo: `tv-logos/${id}.${ext}`, back, size, own: true }));

  // Плейлист провайдера: #EXTINF с названием, группой и логотипом, следом адрес потока.
  function parse(text) {
    const out = [];
    let cur = null;
    for (const raw of String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/)) {
      const s = raw.trim();
      if (/^#EXTINF/i.test(s)) {
        const at = (n) => s.match(new RegExp(n + '="([^"]*)"', 'i'))?.[1]?.trim() || '';
        cur = { name: s.replace(/"[^"]*"/g, '').split(',').slice(1).join(',').trim() || at('tvg-name'), group: at('group-title'), logo: /^https:\/\//.test(at('tvg-logo')) ? at('tvg-logo') : '' };
      } else if (/^#EXTGRP:/i.test(s) && cur) cur.group ||= s.slice(8).trim();
      else if (s && !s.startsWith('#')) {
        if (cur?.name && /^https?:\/\//i.test(s)) out.push({ id: 'my' + out.length, ...cur, name: cur.name.slice(0, 80), group: cur.group || 'Без группы', url: s });
        cur = null;
      }
      if (out.length >= 3000) break;
    }
    return out;
  }
  const hueOf = (t) => { let h = 0; for (const c of t || '') h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
  const api = { CHANNELS, parse, hueOf };
  root.StreamTV = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : window);
