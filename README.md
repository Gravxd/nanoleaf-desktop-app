<div align="center">

<img src="build/icon.png" alt="Nanoleaf Control Panel Icon" width="84" height="84" />

# Nanoleaf Control Panel

**A fast, free, open-source Windows controller for USB-connected Nanoleaf PC lightstrips.**

<p align="center">
  <a href="https://github.com/Gravxd/nanoleaf-desktop-app/releases/latest/download/Nanoleaf-Control-Panel-Setup.exe">
    <img alt="Download Nanoleaf Control Panel for Windows" src="https://img.shields.io/badge/%E2%AC%87%EF%B8%8F%20Download%20Nanoleaf%20Control%20Panel-Windows%2010%20%2F%2011-0ea5e9?style=for-the-badge" />
  </a>
</p>

[![Latest Release](https://img.shields.io/github/v/release/Gravxd/nanoleaf-desktop-app?style=flat-square&color=38bdf8)](https://github.com/Gravxd/nanoleaf-desktop-app/releases/latest)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%2F%2011%20(x64)-0ea5e9?style=flat-square)](https://github.com/Gravxd/nanoleaf-desktop-app/releases/latest)
[![Built With](https://img.shields.io/badge/built%20with-Electron%20%2B%20React%20%2B%20.NET%209-6366f1?style=flat-square)](https://github.com/Gravxd/nanoleaf-desktop-app)
[![License: MIT](https://img.shields.io/badge/license-MIT-10b981?style=flat-square)](LICENSE)

<br />

*Plug & play for Windows 10/11 (x64) — no extra runtimes required.* · [All Releases](https://github.com/Gravxd/nanoleaf-desktop-app/releases)

<br />

<img src="docs/screenshots/effects.png" alt="Nanoleaf Control Panel — Effects Library" width="900" />

</div>

---

## Why I Built This

I added a Nanoleaf lightstrip to the back of my monitor and quickly got fed up with the official Nanoleaf Desktop app — it feels sluggish, lacks proper customization, doesn't reliably handle PC sleep and shutdown, and locks features behind monthly paywalls.

**Nanoleaf Control Panel** replaces it completely. It talks straight to the lightstrip over USB HID with no account, no cloud connection, no subscriptions, and near-zero background overhead while you're gaming or working.

---

## Features

- **16 Real-Time Lighting Effects** — *Aurora, Rainbow Flow, Cyberpunk Pulse, Breathing, Ember Fire, Meteor Comet, Plasma, Starfield Twinkle, Dual Chase, Deep Ocean, Lava Lamp, Sunset Drift, Neon Scanner, Matrix Rain, Dual-Tone Split,* and *Iridescent Prism*. Every effect supports custom palettes, speed, contrast, scale, and direction.
- **Per-Process Audio Sync (Windows WASAPI)** — React to **All System Audio** or isolate a **single app or game** (Spotify, Chrome, Discord, Valorant, etc.) using native Windows WASAPI process loopback. Includes 8 reactive modes (*Spectrum Bar, Center Burst, Bass Pulse, Freq Zones, Beat Punch, Ambient Chill, VU Peak Hold, Liquid Wave*), adaptive beat detection, and a live 32-band FFT spectrum visualizer.
- **Solid Color, White Temperature & Multi-Stop Gradients** — Full RGB picker, quick swatches, 1800K–7000K warm-to-cool white slider, and custom multi-stop gradients (static or smoothly animated).
- **Auto-Off on Display Sleep, PC Sleep & Shutdown** — Hooks Windows display power (`GUID_CONSOLE_DISPLAY_STATE`), system sleep, and shutdown events (`powerMonitor` + `WM_QUERYENDSESSION` / `WM_ENDSESSION`) so the strip blacks out immediately when your monitors turn off or your PC sleeps/shuts down, and restores your previous lighting on wake.
- **Built for Low Latency & Zero Gaming Overhead**
  - Static modes (Solid, Static Gradient, Power Off) send **one** USB frame on change and sit at **0 USB writes/sec**.
  - Passive Windows Registry lookup opens **only** the Nanoleaf USB interface — it never enumerates or pokes unrelated USB peripherals or headsets.
  - Pre-allocated HID buffers, 256-entry RGB gamma/gain lookup tables, and canvas previews that pause completely when minimized to the tray.
- **5 UI Themes & Quality-of-Life Extras** — Switch between *Obsidian Cyan, Midnight Violet, Carbon Studio, Emerald Pulse,* and *Crimson Ember*, plus smooth light crossfades, saved presets (accessible straight from the system tray), a sleep timer, optional global hotkeys, inline controller button support, and an **optional Elgato Stream Deck plugin** with one-click install/uninstall inside the app (**Toggle Lights, Brightness +/-, Next Preset, Toggle Audio Sync, Blackout**).

---

## Screenshots

### Per-Process Audio Sync (WASAPI Loopback)
Isolate your music player or a specific game without Discord voices or Windows notifications triggering your lights:

<div align="center">
  <img src="docs/screenshots/audio-sync.png" alt="Nanoleaf Control Panel — Per-Process Audio Sync" width="900" />
</div>

### UI Styles, Power Automation & Calibration
Pick your panel theme, configure sleep/shutdown behavior, global hotkeys, color gamma/white balance, and monitor corner layout:

<div align="center">
  <img src="docs/screenshots/settings.png" alt="Nanoleaf Control Panel — Settings and Styles" width="900" />
</div>

---

## Supported Hardware

| Device | Model | USB IDs (Standard Hardware IDs) |
| --- | --- | --- |
| Nanoleaf PC Screen Mirror Lightstrip | `NL82K2` | `VID 0x37FA` / `PID 0x8202` |
| Nanoleaf Pegboard Desk Dock | `NL82K1` | `VID 0x37FA` / `PID 0x8201` |

> **Note:** Close the official Nanoleaf Desktop app before using Nanoleaf Control Panel so both apps don't fight over the USB HID handle (there's also a one-click banner inside the app to close it automatically).

---

## Global Hotkeys (Optional)

Enable system-wide hotkeys in **Settings → Global Keyboard Shortcuts** to control your lights without alt-tabbing:

| Shortcut | Action |
| --- | --- |
| `Ctrl + Alt + L` | Toggle Lights On / Off |
| `Ctrl + Alt + ↑` | Brightness +10% |
| `Ctrl + Alt + ↓` | Brightness −10% |
| `Ctrl + Alt + →` | Cycle Next Preset |

---

## Download & Install (Plug & Play)

1. Download **[Nanoleaf-Control-Panel-Setup.exe](https://github.com/Gravxd/nanoleaf-desktop-app/releases/latest/download/Nanoleaf-Control-Panel-Setup.exe)** (or grab it from [GitHub Releases](https://github.com/Gravxd/nanoleaf-desktop-app/releases/latest)).
2. Run the installer — no `.NET` runtime or extra drivers required (everything is bundled).
3. Close the official Nanoleaf Desktop app (or click the one-click banner inside Nanoleaf Control Panel) so the strip connects cleanly.
4. Pin **Nanoleaf Control Panel** to your taskbar and optionally enable **Launch at Windows Startup** in Settings.

> **Windows SmartScreen note:** Because this is a free, unsigned open-source build, Windows SmartScreen may show a warning on first launch — click **More info → Run anyway** (or build it yourself from source below).

---

## Building From Source

### Requirements
- **Windows 10 (build 20348+)** or **Windows 11** (x64)
- **[Node.js 20+](https://nodejs.org/)**
- **[.NET 9 SDK](https://dotnet.microsoft.com/)** *(for compiling the native WASAPI per-process audio helper)*

### Run Locally

```bash
# 1. Install dependencies
npm install

# 2. Build the native Windows WASAPI audio helper
npm run build:audio

# 3. Typecheck
npm run typecheck

# 4. Build and launch
npm start
```

### Build Windows Installer (`.exe`)

```bash
npm run dist
```

This builds the audio helper, TypeScript backend, Vite frontend, and outputs an NSIS Windows installer in `release/`.

---

## Project Structure

```text
├── audio-helper/       # Native C# (.NET 9) Windows WASAPI per-process loopback & FFT helper
├── build/              # App icons (.ico / .png)
├── electron/
│   ├── audio/          # Audio helper lifecycle & IPC bridge
│   ├── hid/            # Nanoleaf USB HID protocol encoder & passive Windows driver
│   ├── ipc/            # Loopback-only HTTP control server for local integrations (Stream Deck)
│   ├── power/          # Windows display power watcher (GUID_CONSOLE_DISPLAY_STATE)
│   ├── main.ts         # Electron main process, system tray, hotkeys, sleep/shutdown hooks
│   ├── preload.ts      # Sandboxed contextBridge API
│   └── store.ts        # Local JSON settings & preset storage
├── streamdeck-plugin/  # Zero-dependency Elgato Stream Deck plugin (com.grav.nanoleaf.sdPlugin)
└── src/
    ├── components/     # React UI panels & 2x HiDPI canvas previews
    ├── engine/         # 16 lighting effects, 8 audio modes, color/gamma LUT engine
    └── types/          # Shared TypeScript interfaces
```

---

## License & Disclaimer

Released under the [MIT License](LICENSE).

*This is an independent, unofficial open-source project and is not affiliated with, endorsed by, or sponsored by Nanoleaf / NanoGrid Limited. All product names and trademarks belong to their respective owners.*
