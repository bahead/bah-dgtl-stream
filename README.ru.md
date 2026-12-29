<div align="center">

[English](README.md) · **Русский**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/hero-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="assets/hero-light.png">
  <img alt="BAH.DGTL STREAM — Личный торрент-кинотеатр для Windows, macOS и Android/TV" src="assets/hero-dark.png" width="100%">
</picture>

<br>

# BAH.DGTL STREAM

**Личный торрент-кинотеатр для Windows, macOS, Android, Android TV и проекторов — умный подбор по вкусу, мгновенный просмотр через TorrServer, 7 тем оформления, без рекламы и подписок.**

<p>
  <a href="https://github.com/bahead/bah-dgtl-stream/releases/tag/v1.1.3"><img src="https://img.shields.io/github/v/release/bahead/bah-dgtl-stream?style=flat-square&color=f05a28&label=релиз" alt="Релиз"></a>
  <a href="https://github.com/bahead/bah-dgtl-stream/releases"><img src="https://img.shields.io/github/downloads/bahead/bah-dgtl-stream/total?style=flat-square&color=222730&label=скачиваний" alt="Скачивания"></a>
  <img src="https://img.shields.io/badge/платформы-macOS%20%7C%20Windows%20%7C%20Android%20%26%20TV-1e222a?style=flat-square" alt="Платформы">
  <img src="https://img.shields.io/badge/TorrServer-MatriX.152%20(GPL--3.0)-3a463f?style=flat-square" alt="TorrServer GPL-3.0">
  <img src="https://img.shields.io/badge/данные-только%20локально-2d6a4f?style=flat-square" alt="Локальная база">
</p>

[Скачать v1.1.3](#-скачать) · [Что нового](#-что-нового-в-v113) · [Скриншоты](#-скриншоты) · [Как устроено](#-как-устроено) · [Установка](#-установка-и-первый-запуск)

</div>

---

## 📦 Скачать

Готовые сборки из [**Release v1.1.3**](https://github.com/bahead/bah-dgtl-stream/releases/tag/v1.1.3) (собираются автоматически в GitHub Actions):

| Платформа | Архитектура | Файл |
| :--- | :--- | :--- |
| **macOS** | Apple Silicon (`M1–M4`) | [**BAH.DGTL-STREAM-v1.1.3-mac-arm64.dmg**](https://github.com/bahead/bah-dgtl-stream/releases/download/v1.1.3/BAH.DGTL-STREAM-v1.1.3-mac-arm64.dmg) |
| **macOS** | Intel (`x86_64`) | [**BAH.DGTL-STREAM-v1.1.3-mac-x64.dmg**](https://github.com/bahead/bah-dgtl-stream/releases/download/v1.1.3/BAH.DGTL-STREAM-v1.1.3-mac-x64.dmg) |
| **Windows** | `x64` Portable | [**BAH.DGTL-STREAM-v1.1.3-win-x64.exe**](https://github.com/bahead/bah-dgtl-stream/releases/download/v1.1.3/BAH.DGTL-STREAM-v1.1.3-win-x64.exe) |
| **Android / Android TV / Проектор** | Универсальный (`arm64-v8a` + `armeabi-v7a`, Android 6.0+) | [**BAH.DGTL-STREAM-v1.1.3-android-tv-mobile.apk**](https://github.com/bahead/bah-dgtl-stream/releases/download/v1.1.3/BAH.DGTL-STREAM-v1.1.3-android-tv-mobile.apk) |

---

## 🆕 Что нового в v1.1.3

- **Автономный APK для Android, Android TV и проекторов** — работает полностью без ПК! Внутри встроен **TorrServer MatriX.152** (`arm64-v8a` + `armeabi-v7a`), нативный плеер **Media3 ExoPlayer** с автовыбором русской аудиодорожки, мини-окном (PiP), поддержкой пульта D-pad (Leanback) и совместимостью от **Android 6.0 (API 23)**.
- **Новый плеер и плавающее мини-окно** — плеер на весь экран без скруглений, стеклянный HUD, перетаскиваемое мини-окно (`356×200`, не прерывает просмотр при навигации по каталогу) и мгновенное переключение дорожек / других озвучек.
- **Строгий фильтр 0% UKR и тир-лист студий** — украинские и нерусские раздачи полностью отсекаются; наверху всегда лучшие студии (`Red Head Sound / Пифагор / Невафильм / Мосфильм / Лицензия` > `LostFilm / HDRezka / Кубик в кубе` > любительские озвучки).
- **Быстрый старт до 5 ГБ + переключатель 4K HDR** — по умолчанию выбираются компактные 1080p раздачи (`0,85–5,8 ГБ`), в Настройках можно переключить на `Максимум 4K HDR`.
- **Закладки просмотра и обновлённая карточка** — запоминает секунду и конкретную озвучку (`Продолжить · ММ:СС · <студия>`, бейдж `Смотрели здесь`), чистый аккордеон «Озвучки и качество» и быстрый выбор озвучки прямо в сезоне сериала.
- **Liquid Light, Obsidian Cyan и починенная иконка** — объёмный латексный нейроморфизм, обновлённые значки Кинопоиск / IMDb, чистый голубой Obsidian, ровные 2-строчные кнопки на обложках во всех 7 темах и фирменная иконка в трее/панели задач.

---

## 🖼 Скриншоты

| Liquid Light | Obsidian Cyan |
| :---: | :---: |
| <img src="assets/screens/light-home.png" alt="Liquid Light"> | <img src="assets/screens/obsidian-cyan.png" alt="Obsidian Cyan"> |
| *Светлый латексный Soft UI с чистыми направленными тенями* | *Тёмный Obsidian с чистым небесно-голубым акцентом* |

| Встроенный плеер | Мини-окно (PiP) |
| :---: | :---: |
| <img src="assets/screens/player-full.png" alt="Плеер"> | <img src="assets/screens/mini-player.png" alt="Мини-окно"> |
| *Плеер без скруглений со стеклянным HUD и выбором озвучек* | *Сворачивается в угол без паузы при поиске следующего фильма* |

| Android телефон (Liquid Light) | Android TV и проекторы (D-pad) |
| :---: | :---: |
| <img src="assets/screens/android-mobile.png" alt="Android телефон" width="240"> | <img src="assets/screens/android-tv.png" alt="Android TV"> |
| *Удобный тач-интерфейс со встроенным TorrServer и ExoPlayer* | *10-foot UI под пульт с ярким фокусом на карточках* |

---

## ⚙ Как устроено

```mermaid
flowchart LR
    A["Система вкуса<br/>(КП + IMDb + авторы + 1–10)"] --> B["Каталог и метаданные<br/>(без логина и ключей)"]
    B --> C["Подбор релиза<br/>(0% UKR · тир-лист студий · ≤5 ГБ / 4K)"]
    C --> D["Встроенный TorrServer<br/>(MatriX.152 поток)"]
    D --> E["Встроенный плеер<br/>(Desktop HUD / Android ExoPlayer)"]
```

---

## 🚀 Установка и первый запуск

### Windows (`x64` Portable)
1. Скачайте `BAH.DGTL-STREAM-v1.1.3-win-x64.exe`.
2. Запустите двойным кликом — **установка не требуется**.
3. Если появится SmartScreen (открытая сборка без платной подписи), нажмите **Подробнее → Выполнить в любом случае**.

### macOS (`Apple Silicon` и `Intel`)
1. Скачайте `.dmg` под ваш процессор (`arm64` — M1–M4, `x64` — Intel).
2. Перетащите **BAH.DGTL STREAM.app** в папку **Программы**.
3. Первый запуск: правый клик по приложению → **Открыть** → **Открыть**, либо в Терминале:
   ```bash
   xattr -cr "/Applications/BAH.DGTL STREAM.app"
   ```

### Android, Android TV и проекторы (`.apk`)
1. Скачайте `BAH.DGTL-STREAM-v1.1.3-android-tv-mobile.apk`.
2. Разрешите установку из браузера/файлового менеджера и откройте APK.
3. Работает **полностью автономно** на телефонах, ТВ-приставках и старых Android-проекторах (`API 23+`, `arm64-v8a` и `armeabi-v7a`) — компьютер не нужен.

---

## 📄 Лицензии и автор

- **Движок потокового просмотра:** [TorrServer MatriX.152](https://github.com/YouROK/TorrServer) (**GPL-3.0**). Загружается из официального релиза при сборке и не хранится в репозитории.
- **Метаданные:** открытые базы фильмов и API TMDB / Кинопоиск (проект не аффилирован с TMDB и Кинопоиском).
- **Дизайн и разработка:** **BAH.DGTL** — Сергей Бах ([t.me/sergeybah](https://t.me/sergeybah)).

<div align="center">
  <sub>Сделано в <strong>BAH.DGTL</strong> · Нужен такой же уровень для вашего приложения, дашборда или автоматизации? <a href="https://t.me/sergeybah">Пишите в Telegram</a>.</sub>
</div>
