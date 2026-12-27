<div align="center">

[English](README.md) · **Русский**

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/hero-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="assets/hero-light.png">
  <img alt="BAH.DGTL STREAM — Личный торрент-кинотеатр для Windows и macOS" src="assets/hero-dark.png" width="100%">
</picture>

<br>

# BAH.DGTL STREAM

**Личный торрент-кинотеатр для Windows и macOS — умный подбор по вкусу, мгновенный просмотр через TorrServer, 7 тем оформления, без рекламы и подписок.**

<p>
  <a href="https://github.com/bahead/bah-dgtl-stream/releases/tag/v1.1.0"><img src="https://img.shields.io/github/v/release/bahead/bah-dgtl-stream?style=flat-square&color=f05a28&label=релиз" alt="Релиз"></a>
  <a href="https://github.com/bahead/bah-dgtl-stream/releases"><img src="https://img.shields.io/github/downloads/bahead/bah-dgtl-stream/total?style=flat-square&color=222730&label=скачиваний" alt="Скачивания"></a>
  <img src="https://img.shields.io/badge/платформы-macOS%20%7C%20Windows-1e222a?style=flat-square" alt="Платформы">
  <img src="https://img.shields.io/badge/TorrServer-MatriX.152%20(GPL--3.0)-3a463f?style=flat-square" alt="TorrServer GPL-3.0">
  <img src="https://img.shields.io/badge/данные-только%20локально-2d6a4f?style=flat-square" alt="Локальная база">
</p>

[Скачать v1.1.0](#-скачать) · [Что нового](#-что-нового-в-v110) · [Живое превью](#-живое-превью) · [Скриншоты](#-скриншоты) · [Как устроено](#-как-устроено) · [Установка](#-установка-и-первый-запуск)

</div>

---

## 📦 Скачать

Готовые сборки из [**Release v1.1.0**](https://github.com/bahead/bah-dgtl-stream/releases/tag/v1.1.0) (автоматически собраны в GitHub Actions):

| Платформа | Архитектура | Файл | Размер | SHA-256 |
| :--- | :--- | :--- | :---: | :--- |
| **macOS** | Apple Silicon (`M1–M4`) | [**BAH.DGTL-STREAM-v1.1.0-mac-arm64.dmg**](https://github.com/bahead/bah-dgtl-stream/releases/download/v1.1.0/BAH.DGTL-STREAM-v1.1.0-mac-arm64.dmg) | 146,5 МБ | `b9b088c3…e166b6d` |
| **macOS** | Intel (`x86_64`) | [**BAH.DGTL-STREAM-v1.1.0-mac-x64.dmg**](https://github.com/bahead/bah-dgtl-stream/releases/download/v1.1.0/BAH.DGTL-STREAM-v1.1.0-mac-x64.dmg) | 151,3 МБ | `da573fbc…40982da` |
| **Windows** | `x64` Portable | [**BAH.DGTL-STREAM-v1.1.0-win-x64.exe**](https://github.com/bahead/bah-dgtl-stream/releases/download/v1.1.0/BAH.DGTL-STREAM-v1.1.0-win-x64.exe) | 129,0 МБ | `cebb2662…42fbfd4` |

---

## 🆕 Что нового в v1.1.0

- **Автопополнение новинок** — приложение само подтягивает свежие фильмы, сериалы и мультфильмы 2025–2026 из TMDB и Кинопоиска с постерами, датами премьер и реальными рейтингами КП/IMDb прямо в «К просмотру».
- **Обновлённые Liquid Light и Liquid Dark** — жемчужный Soft UI (`#e9ebf0`) и глубокий тёмно-синий (`#181a24` + `#4a88ff`), чистые направленные тени на светлых постерах без белого ореола, выпуклые кнопки рейтингов, вдавленные исключённые жанры и контрастный тёмный док при наведении (`Смотреть / ✓ / ✕ / ★`).
- **Плавное горизонтальное листание** — Hero и просмотр кадров перелистываются влево/вправо, по краям главного постера можно кликать назад/вперёд, убраны дёргания и вспышки при переходах.
- **Порядок в подборке** — вышедшие новинки всегда выше будущих анонсов, мультфильмы автоматически уходят в «Мультфильмы», исправлен заголовок в скине Ruby.

---

## 🎬 Живое превью

<p align="center">
  <img src="assets/demo.gif" alt="Демонстрация интерфейса BAH.DGTL STREAM" width="100%">
</p>

---

## ✨ Возможности

- **Умный отбор по вкусу** — учитывает рейтинги **Кинопоиска и IMDb одновременно** (от `5,5` для фильмов, регулируется для сериалов), любимых режиссёров, актёров, жанры и ваши оценки `1–10`.
- **«Смотреть» в один клик** — встроенный движок **TorrServer MatriX.152** начинает показ сразу после буферизации первых фрагментов, остальное докачивается в фоне. Есть перемотка и автосохранение места остановки.
- **Полные русские карточки** — постеры, описания, награды, трейлеры, актёры с фото и фильмографиями, сериалы по сезонам и статус русской озвучки.
- **Работает «из коробки»** — без регистрации, подписок и ручного ввода API-ключей.
- **Локальная приватность** — избранное, оценки, история и ссылки на локальные файлы хранятся в SQLite только на вашем компьютере.
- **7 тем оформления** — флагманские **Liquid Light** и **Liquid Dark** (мягкий нейроморфизм с кастомными меню), а также *Обсидиан*, *Ультра*, *Рубин*, *Янтарь*, *Нуар* и *Светлая*.

---

## 🖼 Скриншоты

<p align="center">
  <img src="assets/themes-strip.png" alt="4 разных скина BAH.DGTL STREAM" width="100%">
</p>

| Liquid Light | Liquid Dark |
| :---: | :---: |
| <img src="assets/screens/light-home.png" alt="Liquid Light"> | <img src="assets/screens/dark-home.png" alt="Liquid Dark"> |
| *Светлый жемчужный Soft UI с чистыми тенями без белого ореола* | *Тёмно-синий матовый нейроморфизм для вечернего просмотра* |

| Компактный список и меню | Карточка фильма и шкала 1–10 |
| :---: | :---: |
| <img src="assets/screens/list-dropdown.png" alt="Список и выпадающее меню"> | <img src="assets/screens/film-card.png" alt="Карточка фильма"> |
| *Ровные строки и кастомные выпадающие меню во всех 7 темах* | *КП + IMDb, актёры, трейлер, озвучка и личный эквалайзер* |

---

## ⚙ Как устроено

```mermaid
flowchart LR
    A["Система вкуса<br/>(КП + IMDb + авторы + 1–10)"] --> B["Каталог и метаданные<br/>(без логина и ключей)"]
    B --> C["Подбор релиза<br/>(лучшая русская озвучка)"]
    C --> D["Встроенный TorrServer<br/>(MatriX.152 поток)"]
    D --> E["Встроенный плеер<br/>(перемотка, резюм, дорожки)"]
```

---

## 🚀 Установка и первый запуск

### Windows (`x64` Portable)
1. Скачайте `BAH.DGTL-STREAM-v1.1.0-win-x64.exe`.
2. Запустите двойным кликом — **установка не требуется**.
3. Если появится окно SmartScreen (сборка без платной подписи), нажмите **Подробнее → Выполнить в любом случае**.

### macOS (`Apple Silicon` и `Intel`)
1. Скачайте `.dmg` под ваш процессор (`arm64` — M1–M4, `x64` — Intel).
2. Перетащите **BAH.DGTL STREAM.app** в папку **Программы**.
3. **Первый запуск** (сборка без платного сертификата Apple Developer):
   - Нажмите правой кнопкой мыши по приложению → **Открыть** → **Открыть**, *или*
   - Выполните в Терминале, если macOS пишет, что приложение повреждено:
     ```bash
     xattr -cr "/Applications/BAH.DGTL STREAM.app"
     ```

### Горячие клавиши плеера

| Клавиша | Действие |
| :--- | :--- |
| `Space` | Пауза / воспроизведение |
| `←` / `→` | Перемотка `-10 с` / `+10 с` |
| `↑` / `↓` | Громкость |
| `M` | Выключить / включить звук |
| `F` | Полный экран |
| `Esc` | Выйти из полного экрана / закрыть окно |

---

## ❓ Частые вопросы

**Где хранится моя база?**  
Только на вашем компьютере: `%APPDATA%\BAH-STREAM\` (Windows) или `~/Library/Application Support/BAH-STREAM/` (macOS).

**Есть ли телеметрия или сбор данных?**  
Нет — ни аккаунтов, ни трекеров, ни аналитики.

---

## 📄 Лицензии и автор

- **Движок потокового просмотра:** [TorrServer MatriX.152](https://github.com/YouROK/TorrServer) (**GPL-3.0**). Загружается из официального релиза при сборке и не хранится в репозитории.
- **Метаданные:** открытые базы фильмов и API TMDB / Кинопоиск (проект не аффилирован с TMDB и Кинопоиском).
- **Дизайн и разработка:** **BAH.DGTL** — Сергей Бах ([t.me/sergeybah](https://t.me/sergeybah)).

<div align="center">
  <sub>Сделано в <strong>BAH.DGTL</strong> · Нужен такой же уровень для вашего десктоп-приложения, дашборда или автоматизации? <a href="https://t.me/sergeybah">Пишите в Telegram</a>.</sub>
</div>
