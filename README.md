<div align="center">

**English** · [Русский](README.ru.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/hero-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="assets/hero-light.png">
  <img alt="BAH.DGTL STREAM — Personal torrent cinema for Windows, macOS & Android/TV" src="assets/hero-dark.png" width="100%">
</picture>

<br>

# BAH.DGTL STREAM

**Personal torrent cinema for Windows, macOS, Android, Android TV & projectors — smart taste picks, progressive TorrServer playback, 7 handcrafted skins, zero ads, local-first.**

<p>
  <a href="https://github.com/bahead/bah-dgtl-stream/releases/tag/v1.1.3"><img src="https://img.shields.io/github/v/release/bahead/bah-dgtl-stream?style=flat-square&color=f05a28&label=release" alt="Release"></a>
  <a href="https://github.com/bahead/bah-dgtl-stream/releases"><img src="https://img.shields.io/github/downloads/bahead/bah-dgtl-stream/total?style=flat-square&color=222730&label=downloads" alt="Downloads"></a>
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Android%20%26%20TV-1e222a?style=flat-square" alt="Platforms">
  <img src="https://img.shields.io/badge/TorrServer-MatriX.152%20(GPL--3.0)-3a463f?style=flat-square" alt="TorrServer GPL-3.0">
  <img src="https://img.shields.io/badge/data-local--first-2d6a4f?style=flat-square" alt="Local-First">
</p>

[Download v1.1.3](#-download) · [What's New](#-whats-new-in-v113) · [Visual Tour](#-visual-tour) · [How It Works](#-how-it-works) · [Install Guide](#-installation--first-run)

</div>

---

## 📦 Download

Pre-built binaries from [**Release v1.1.3**](https://github.com/bahead/bah-dgtl-stream/releases/tag/v1.1.3) (built automatically via GitHub Actions):

| Platform | Architecture | Download |
| :--- | :--- | :--- |
| **macOS** | Apple Silicon (`M1–M4`) | [**BAH.DGTL-STREAM-v1.1.3-mac-arm64.dmg**](https://github.com/bahead/bah-dgtl-stream/releases/download/v1.1.3/BAH.DGTL-STREAM-v1.1.3-mac-arm64.dmg) |
| **macOS** | Intel (`x86_64`) | [**BAH.DGTL-STREAM-v1.1.3-mac-x64.dmg**](https://github.com/bahead/bah-dgtl-stream/releases/download/v1.1.3/BAH.DGTL-STREAM-v1.1.3-mac-x64.dmg) |
| **Windows** | `x64` Portable | [**BAH.DGTL-STREAM-v1.1.3-win-x64.exe**](https://github.com/bahead/bah-dgtl-stream/releases/download/v1.1.3/BAH.DGTL-STREAM-v1.1.3-win-x64.exe) |
| **Android / Android TV / Projector** | Universal (`arm64-v8a` + `armeabi-v7a`, Android 6.0+) | [**BAH.DGTL-STREAM-v1.1.3-android-tv-mobile.apk**](https://github.com/bahead/bah-dgtl-stream/releases/download/v1.1.3/BAH.DGTL-STREAM-v1.1.3-android-tv-mobile.apk) |

---

## 🆕 What's New in v1.1.3

- **Autonomous Android / Android TV / Projector APK** — 100% standalone (zero PC required), bundles **TorrServer MatriX.152** (`arm64-v8a` + `armeabi-v7a`), native **Media3 ExoPlayer** with automatic Russian audio priority, Picture-in-Picture, D-pad Leanback navigation, and support down to **Android 6.0 (API 23)** for older projectors.
- **Cinema Player overhaul & floating Mini-Player** — edge-to-edge player frame (zero rounded corners), glass HUD with animated controls, in-app draggable Mini-Player (`356×200`, keeps playback alive while browsing), and instant audio track + alternative dub switcher.
- **Strict 0% UKR filter & Russian studio tiers** — automatically filters out Ukrainian-only releases and ranks releases by dub quality (`Red Head Sound / Пифагор / Невафильм / Мосфильм / Лицензия` > `LostFilm / HDRezka / Кубик в кубе` > low-tier voiceovers).
- **Fast ≤ 5 GB default + 4K HDR toggle** — prioritizes fast-starting 1080p releases (`0.85–5.8 GB`) by default with a one-click switch to `4K HDR` in Settings → Sources.
- **Watch bookmarks & card redesign** — remembers exact playback second and dub (`Continue · MM:SS · <studio>`, `Watched here · MM:SS`), redesigned *Voices & Quality* accordion, and per-season voice chips for series.
- **Liquid Light latex neumorphism, Obsidian Cyan & Icon fix** — sculpted Soft UI lighting, crisp Kinopoisk & IMDb badges with hover sheen/spin, bright cyan Obsidian theme, centered 2-row hover actions across all 7 skins, and fixed native taskbar/tray icon.

---

## 🖼 Visual Tour

| Liquid Light | Obsidian Cyan |
| :---: | :---: |
| <img src="assets/screens/light-home.png" alt="Liquid Light Home"> | <img src="assets/screens/obsidian-cyan.png" alt="Obsidian Cyan"> |
| *Sculpted latex Soft UI with clean directional shadows* | *Deep Obsidian theme with crisp cyan accent* |

| Cinema Player | Floating Mini-Player |
| :---: | :---: |
| <img src="assets/screens/player-full.png" alt="Cinema Player"> | <img src="assets/screens/mini-player.png" alt="Mini-Player"> |
| *Edge-to-edge player with glass HUD & audio picker* | *Keep watching in a draggable corner window* |

| Android Mobile (Liquid Light) | Android TV & Projectors (D-pad) |
| :---: | :---: |
| <img src="assets/screens/android-mobile.png" alt="Android Mobile" width="240"> | <img src="assets/screens/android-tv.png" alt="Android TV"> |
| *Touch-first UI with embedded TorrServer & ExoPlayer* | *10-foot TV & projector UI with Leanback D-pad focus* |

---

## ⚙ How It Works

```mermaid
flowchart LR
    A["Personal Taste Engine<br/>(IMDb + KP + Directors + 1–10)"] --> B["Catalog & Metadata<br/>(stateless proxy, no login)"]
    B --> C["Release Resolver<br/>(0% UKR · studio tiers · ≤5 GB / 4K)"]
    C --> D["Embedded TorrServer<br/>(MatriX.152 progressive stream)"]
    D --> E["Built-in Player<br/>(Desktop HUD / Android ExoPlayer)"]
```

---

## 🚀 Installation & First Run

### Windows (`x64` Portable)
1. Download `BAH.DGTL-STREAM-v1.1.3-win-x64.exe`.
2. Double-click to run — **no installer required**.
3. If Windows SmartScreen appears (unsigned open build), click **More info → Run anyway**.

### macOS (`Apple Silicon` & `Intel`)
1. Download the `.dmg` matching your chip (`arm64` for M1–M4, `x64` for Intel).
2. Drag **BAH.DGTL STREAM.app** into **Applications**.
3. First launch (unsigned build): right-click **BAH.DGTL STREAM.app** → **Open** → **Open**, or run once in Terminal:
   ```bash
   xattr -cr "/Applications/BAH.DGTL STREAM.app"
   ```

### Android, Android TV & Projectors (`.apk`)
1. Download `BAH.DGTL-STREAM-v1.1.3-android-tv-mobile.apk`.
2. Allow installing from your browser / file manager ("Install unknown apps") and open the APK.
3. Works **fully autonomously** on phones, Android TV boxes, and older Android projectors (`API 23+`, `arm64-v8a` & `armeabi-v7a`) — no PC needed.

---

## 📄 Open Source & Credits

- **Streaming engine:** [TorrServer MatriX.152](https://github.com/YouROK/TorrServer) (**GPL-3.0**). Binaries are downloaded directly from the official release during builds and are not committed to this repository.
- **Metadata:** public film databases and TMDB / Kinopoisk APIs (not affiliated with or endorsed by TMDB or Kinopoisk).
- **Design & Engineering:** **BAH.DGTL** — Sergei Bah ([t.me/sergeybah](https://t.me/sergeybah)).

<div align="center">
  <sub>Built with craft by <strong>BAH.DGTL</strong> · Looking for a custom desktop/mobile app, dashboard, or workflow automation? <a href="https://t.me/sergeybah">Reach out on Telegram</a>.</sub>
</div>
