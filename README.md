<div align="center">

**English** · [Русский](README.ru.md)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/hero-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="assets/hero-light.png">
  <img alt="BAH.DGTL STREAM — Personal torrent cinema for Windows & macOS" src="assets/hero-dark.png" width="100%">
</picture>

<br>

# BAH.DGTL STREAM

**Personal torrent cinema for Windows & macOS — smart taste picks, progressive TorrServer playback, 7 handcrafted skins, zero ads, local-first.**

<p>
  <a href="https://github.com/bahead/bah-dgtl-stream/releases/tag/v1.1.0"><img src="https://img.shields.io/github/v/release/bahead/bah-dgtl-stream?style=flat-square&color=f05a28&label=release" alt="Release"></a>
  <a href="https://github.com/bahead/bah-dgtl-stream/releases"><img src="https://img.shields.io/github/downloads/bahead/bah-dgtl-stream/total?style=flat-square&color=222730&label=downloads" alt="Downloads"></a>
  <img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows-1e222a?style=flat-square" alt="Platforms">
  <img src="https://img.shields.io/badge/TorrServer-MatriX.152%20(GPL--3.0)-3a463f?style=flat-square" alt="TorrServer GPL-3.0">
  <img src="https://img.shields.io/badge/data-local--first-2d6a4f?style=flat-square" alt="Local-First">
</p>

[Download v1.1.0](#-download) · [What's New](#-whats-new-in-v110) · [Live Preview](#-live-preview) · [Visual Tour](#-visual-tour) · [How It Works](#-how-it-works) · [Install Guide](#-installation--first-run)

</div>

---

## 📦 Download

Pre-built native binaries from [**Release v1.1.0**](https://github.com/bahead/bah-dgtl-stream/releases/tag/v1.1.0) (built automatically via GitHub Actions):

| Platform | Architecture | Download | Size | SHA-256 |
| :--- | :--- | :--- | :---: | :--- |
| **macOS** | Apple Silicon (`M1–M4`) | [**BAH.DGTL-STREAM-v1.1.0-mac-arm64.dmg**](https://github.com/bahead/bah-dgtl-stream/releases/download/v1.1.0/BAH.DGTL-STREAM-v1.1.0-mac-arm64.dmg) | 146.5 MB | `b9b088c3…e166b6d` |
| **macOS** | Intel (`x86_64`) | [**BAH.DGTL-STREAM-v1.1.0-mac-x64.dmg**](https://github.com/bahead/bah-dgtl-stream/releases/download/v1.1.0/BAH.DGTL-STREAM-v1.1.0-mac-x64.dmg) | 151.3 MB | `da573fbc…40982da` |
| **Windows** | `x64` Portable | [**BAH.DGTL-STREAM-v1.1.0-win-x64.exe**](https://github.com/bahead/bah-dgtl-stream/releases/download/v1.1.0/BAH.DGTL-STREAM-v1.1.0-win-x64.exe) | 129.0 MB | `cebb2662…42fbfd4` |

<details>
<summary>Full SHA-256 checksums</summary>

```text
b9b088c367cb4cf92b9abab54ff7af012a4a71f60d4b32d2c4d30c67be166b6d  BAH.DGTL-STREAM-v1.1.0-mac-arm64.dmg
da573fbc505545c15eece54080748503ea0531d43a7470762b9acc7a440982da  BAH.DGTL-STREAM-v1.1.0-mac-x64.dmg
cebb266244a42858aaa4a78d9f984ad3a4954934b110d4fc93109bab042fbfd4  BAH.DGTL-STREAM-v1.1.0-win-x64.exe
```
</details>

---

## 🆕 What's New in v1.1.0

- **Automatic fresh releases discovery** — pulls new trending movies, series, and animated features (2025–2026+) from TMDB and Kinopoisk automatically, enriching posters, release dates, and KP/IMDb ratings right into *To Watch* instead of hiding them.
- **Refined Liquid Light & Liquid Dark skins** — pearl Soft UI (`#e9ebf0`) and deep navy (`#181a24` + `#4a88ff`), clean directional shadows on light posters (zero white halo), raised KP/IMDb pills, recessed genre exclusion states, and crisp dark hover docks (`Watch / ✓ / ✕ / ★`).
- **Cleaner horizontal motion** — directional left/right transitions for Hero and stills lightbox, edge-click navigation on the Hero poster, and instant UI clicks without loader flashes or blurring overlays.
- **Better catalog sorting** — released fresh hits sit above future announcements, cartoons are cleanly routed to *Cartoons*, and *Ruby* skin header overlap is fixed.

---

## 🎬 Live Preview

<p align="center">
  <img src="assets/demo.gif" alt="BAH.DGTL STREAM live interface tour" width="100%">
</p>

---

## ✨ Why BAH.DGTL STREAM

Most media tools either drown you in cluttered tracker pages or require hours of manual setup. **BAH.DGTL STREAM** turns movie nights into one fluid loop:

- **Taste-driven recommendations** — filters by **IMDb and Kinopoisk ratings together** (`≥ 5.5` for movies, adjustable for series), weights your favorite directors, actors, genres, studios, and personal `1–10` ratings.
- **One-click progressive playback** — embedded **TorrServer MatriX.152** engine buffers and starts streaming immediately while downloading in the background. Supports seeking and automatic resume.
- **Rich film & series cards** — posters, synopses, awards, trailers, cast portraits with full filmographies, season-by-season tracking, and Russian dub status badges.
- **Works out of the box** — zero accounts, zero subscriptions, zero API key setup required.
- **Local-first privacy** — your watchlist, ratings, history, and local media links live in SQLite exclusively on your computer.
- **7 handcrafted skins** — led by **Liquid Light** and **Liquid Dark** (tactile soft neumorphism with top-layer custom menus and crisp motion), plus *Obsidian*, *Ultra*, *Ruby*, *Amber*, *Noir*, and *Light*.

---

## 🖼 Visual Tour

<p align="center">
  <img src="assets/themes-strip.png" alt="4 distinct skins showcase" width="100%">
</p>

| Liquid Light | Liquid Dark |
| :---: | :---: |
| <img src="assets/screens/light-home.png" alt="Liquid Light Home"> | <img src="assets/screens/dark-home.png" alt="Liquid Dark Home"> |
| *Pearl Soft UI with crisp directional shadows (zero white halo)* | *Deep navy-blue neumorphism with electric accent glow* |

| Compact List & Custom Menus | Rich Film Card & 1–10 Equalizer |
| :---: | :---: |
| <img src="assets/screens/list-dropdown.png" alt="Compact list with custom dropdown"> | <img src="assets/screens/film-card.png" alt="Film card modal with rating equalizer"> |
| *Clean rows, top-layer Popover dropdowns across all 7 skins* | *Dual ratings, cast chips, trailer, audio check, personal meter* |

---

## ⚙ How It Works

```mermaid
flowchart LR
    A["Personal Taste Engine<br/>(IMDb + KP + Directors + 1–10)"] --> B["Catalog & Metadata<br/>(Russian proxy, no login)"]
    B --> C["Release Resolver<br/>(best Russian dub & quality)"]
    C --> D["Embedded TorrServer<br/>(MatriX.152 progressive stream)"]
    D --> E["Built-in Cinema Player<br/>(seek, resume, tracks, fullscreen)"]
```

1. **Zero-config discovery** — out of the box, the app fetches metadata and open torrent listings via a lightweight stateless proxy; you can also add your own local folders or custom sources in Settings.
2. **Quality & audio awareness** — separates clean `4K / 1080p` releases from low-quality `TS / CAM` copies and flags items waiting for a proper Russian dub.
3. **Resilient local storage** — `catalog.sqlite` and `media.sqlite` live in your OS app data directory with automatic backups before migrations.
4. **Native window polish** — rounded frameless shell, double-click titlebar maximize, custom in-app confirm dialogs, and keyboard-accessible top-layer dropdown menus.
5. **Cross-platform builds** — packaged cleanly for `macOS arm64`, `macOS x64`, and `Windows x64` via GitHub Actions with `Electron 45`.

---

## 🚀 Installation & First Run

### Windows (`x64` Portable)
1. Download `BAH.DGTL-STREAM-v1.1.0-win-x64.exe`.
2. Double-click to run — **no installer required**.
3. If Windows SmartScreen appears (unsigned open build), click **More info → Run anyway**.

### macOS (`Apple Silicon` & `Intel`)
1. Download the `.dmg` matching your chip (`arm64` for M1–M4, `x64` for Intel).
2. Drag **BAH.DGTL STREAM.app** into **Applications**.
3. **First launch** (app is built without a paid Apple Developer certificate):
   - Right-click **BAH.DGTL STREAM.app** → **Open** → **Open**, *or*
   - Run once in Terminal if macOS Gatekeeper says the app is damaged:
     ```bash
     xattr -cr "/Applications/BAH.DGTL STREAM.app"
     ```

### Player Shortcuts

| Key | Action |
| :--- | :--- |
| `Space` | Play / Pause |
| `←` / `→` | Seek `-10s` / `+10s` |
| `↑` / `↓` | Volume up / down |
| `M` | Mute / Unmute |
| `F` | Toggle fullscreen |
| `Esc` | Exit fullscreen / close dialog |

---

## ❓ FAQ

**Is it really free?**  
Yes. BAH.DGTL STREAM is released as a free flagship desktop product by **BAH.DGTL**.

**Do I need to register or paste API keys?**  
No. It works immediately after opening. Optional custom source keys and local media folders can be added under **Settings**.

**Where is my data stored?**  
Strictly on your machine:
- Windows: `%APPDATA%\BAH-STREAM\`
- macOS: `~/Library/Application Support/BAH-STREAM/`

**Does it ship with personal data or tracking?**  
No analytics, no telemetry, no accounts, and zero embedded personal databases.

---

## 📄 Open Source & Credits

- **Streaming engine:** [TorrServer MatriX.152](https://github.com/YouROK/TorrServer) (**GPL-3.0**). Binaries are downloaded directly from the official release during GitHub Actions builds and are not committed to this repository.
- **Metadata:** powered by public film databases and TMDB / Kinopoisk APIs (this project is not affiliated with or endorsed by TMDB or Kinopoisk).
- **Design & Engineering:** **BAH.DGTL** — Sergei Bah ([t.me/sergeybah](https://t.me/sergeybah)).

<div align="center">
  <sub>Built with craft by <strong>BAH.DGTL</strong> · Looking for a custom desktop app, dashboard, or workflow automation? <a href="https://t.me/sergeybah">Reach out on Telegram</a>.</sub>
</div>
