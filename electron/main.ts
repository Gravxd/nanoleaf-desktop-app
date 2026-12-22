import path from 'node:path';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import {
  app,
  BrowserWindow,
  Menu,
  Tray,
  globalShortcut,
  ipcMain,
  nativeImage,
  powerMonitor,
} from 'electron';
import { NanoleafHidDriver } from './hid/driver';
import { NativeAudioLoopbackManager } from './audio/manager';
import { DisplayPowerWatcher } from './power/displayWatcher';
import { LocalControlServer, type LocalApiCommand } from './ipc/localApi';
import {
  getStreamDeckStatus,
  installStreamDeckPlugin,
  restartStreamDeckApp,
  uninstallStreamDeckPlugin,
} from './ipc/streamDeckManager';
import { loadPersistedData, savePersistedData } from './store';
import { AppUpdater } from './updater';

const WM_QUERYENDSESSION = 0x0011;
const WM_ENDSESSION = 0x0016;

let mainWindow: BrowserWindow | null = null;
let tray: Tray | null = null;
let isQuitting = false;
let isUpdating = false;
let suspendedByDisplay = false;
let trayPresets: Array<{ id: string; name: string }> = [];

interface TrackedLightState {
  power: boolean;
  brightness: number;
  mode: string;
}

let trackedState: TrackedLightState = {
  power: true,
  brightness: 100,
  mode: 'effect',
};
let lastNonAudioMode = 'effect';

interface RuntimeSettings {
  autoOffOnDisplayOff: boolean;
  autoOffOnSleepShutdown: boolean;
  autoRestoreOnWake: boolean;
  launchAtStartup: boolean;
  startMinimized: boolean;
  minimizeToTray: boolean;
  enableGlobalHotkeys: boolean;
}

let runtimeSettings: RuntimeSettings = {
  autoOffOnDisplayOff: true,
  autoOffOnSleepShutdown: true,
  autoRestoreOnWake: true,
  launchAtStartup: false,
  startMinimized: false,
  minimizeToTray: true,
  enableGlobalHotkeys: false,
};

const driver = new NanoleafHidDriver();
const audioManager = new NativeAudioLoopbackManager();
const displayWatcher = new DisplayPowerWatcher();
const updater = new AppUpdater();
const localApi = new LocalControlServer({
  getStatus: () => ({
    power: trackedState.power,
    connected: driver.isConnected(),
    brightness: trackedState.brightness,
    mode: trackedState.mode,
  }),
  onCommand: (cmd: LocalApiCommand) => {
    const ensureAwake = () => {
      if (suspendedByDisplay) {
        suspendedByDisplay = false;
        driver.setSuspended(false);
      }
      if (!driver.isConnected()) {
        driver.connect();
      }
    };

    switch (cmd.type) {
      case 'toggle_power':
      case 'power_on':
      case 'power_off': {
        const nextPower =
          cmd.type === 'toggle_power' ? !trackedState.power : cmd.type === 'power_on';
        trackedState.power = nextPower;
        if (nextPower) {
          ensureAwake();
          sendToRenderer('app:command', { type: 'power-on' });
        } else {
          audioManager.stop();
          driver.blackoutSync();
          sendToRenderer('app:command', { type: 'power-off' });
        }
        break;
      }
      case 'brightness_delta': {
        const nextBrightness = Math.max(0, Math.min(100, trackedState.brightness + cmd.value));
        trackedState.brightness = nextBrightness;
        trackedState.power = nextBrightness > 0;
        if (nextBrightness > 0) {
          ensureAwake();
        } else {
          audioManager.stop();
          driver.blackoutSync();
        }
        sendToRenderer('app:command', { type: 'brightness-delta', value: cmd.value });
        break;
      }
      case 'next_preset': {
        trackedState.power = true;
        ensureAwake();
        sendToRenderer('app:command', { type: 'next-preset' });
        break;
      }
      case 'toggle_audio_sync': {
        if (trackedState.power && trackedState.mode === 'audio') {
          trackedState.mode = lastNonAudioMode || 'effect';
        } else {
          if (trackedState.mode !== 'audio') {
            lastNonAudioMode = trackedState.mode;
          }
          trackedState.mode = 'audio';
          trackedState.power = true;
          ensureAwake();
        }
        sendToRenderer('app:command', { type: 'toggle-audio-sync' });
        break;
      }
    }

    return {
      power: trackedState.power,
      connected: driver.isConnected(),
      brightness: trackedState.brightness,
      mode: trackedState.mode,
    };
  },
});

function loadInitialSettings(): void {
  const persisted = loadPersistedData();
  if (persisted.state && typeof persisted.state === 'object') {
    const st = persisted.state as Partial<TrackedLightState>;
    trackedState = {
      power: typeof st.power === 'boolean' ? st.power : true,
      brightness: typeof st.brightness === 'number' ? st.brightness : 100,
      mode: typeof st.mode === 'string' ? st.mode : 'effect',
    };
  }
  if (persisted.settings && typeof persisted.settings === 'object') {
    const s = persisted.settings as Partial<RuntimeSettings>;
    runtimeSettings = {
      autoOffOnDisplayOff: s.autoOffOnDisplayOff ?? true,
      autoOffOnSleepShutdown: s.autoOffOnSleepShutdown ?? true,
      autoRestoreOnWake: s.autoRestoreOnWake ?? true,
      launchAtStartup: s.launchAtStartup ?? false,
      startMinimized: s.startMinimized ?? false,
      minimizeToTray: s.minimizeToTray ?? true,
      enableGlobalHotkeys: s.enableGlobalHotkeys ?? false,
    };
  }
}

function getAppIcon(): Electron.NativeImage {
  const candidates = [
    path.join(process.resourcesPath || '', 'icon.ico'),
    path.join(__dirname, '..', '..', 'build', 'icon.ico'),
  ];
  for (const p of candidates) {
    if (p && fs.existsSync(p)) {
      const img = nativeImage.createFromPath(p);
      if (!img.isEmpty()) return img;
    }
  }

  // Fallback programmatic icon
  const size = 32;
  const buf = Buffer.alloc(size * size * 4);
  const cx = size / 2;
  const cy = size / 2;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx + 0.5;
      const dy = y - cy + 0.5;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const idx = (y * size + x) * 4;

      if (dist <= 13.5) {
        const angle = Math.atan2(dy, dx);
        const norm = (angle + Math.PI) / (Math.PI * 2);
        const r = Math.round(90 + 135 * (0.5 + 0.5 * Math.sin(norm * Math.PI * 2 + 1.2)));
        const g = Math.round(130 + 115 * (0.5 + 0.5 * Math.sin(norm * Math.PI * 2 + 3.4)));
        const b = Math.round(190 + 65 * (0.5 + 0.5 * Math.sin(norm * Math.PI * 2 + 5.1)));

        const isCenter = dist < 5.5;
        const alpha = dist > 12.2 ? Math.max(0, Math.round((13.5 - dist) * 200)) : 255;

        buf[idx] = isCenter ? 24 : b;
        buf[idx + 1] = isCenter ? 18 : g;
        buf[idx + 2] = isCenter ? 14 : r;
        buf[idx + 3] = alpha;
      }
    }
  }

  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

function sendToRenderer(channel: string, payload?: unknown): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

function registerGlobalHotkeys(): void {
  globalShortcut.unregisterAll();
  if (!runtimeSettings.enableGlobalHotkeys) return;

  try {
    globalShortcut.register('CommandOrControl+Alt+L', () => {
      sendToRenderer('app:command', { type: 'toggle-power' });
    });
    globalShortcut.register('CommandOrControl+Alt+Up', () => {
      sendToRenderer('app:command', { type: 'brightness-delta', value: 10 });
    });
    globalShortcut.register('CommandOrControl+Alt+Down', () => {
      sendToRenderer('app:command', { type: 'brightness-delta', value: -10 });
    });
    globalShortcut.register('CommandOrControl+Alt+Right', () => {
      sendToRenderer('app:command', { type: 'next-preset' });
    });
  } catch {
    // Ignore if another app owns a shortcut
  }
}

function handleSleepOrShutdown(reason: 'suspend' | 'shutdown'): void {
  if (!runtimeSettings.autoOffOnSleepShutdown) return;
  trackedState.power = false;
  audioManager.stop();
  driver.setSuspended(true);
  driver.blackoutSync();
  sendToRenderer('power:event', { type: reason });
}

function handleDisplayOff(): void {
  if (!runtimeSettings.autoOffOnDisplayOff) return;
  suspendedByDisplay = true;
  trackedState.power = false;
  audioManager.stop();
  driver.setSuspended(true);
  driver.blackoutSync();
  sendToRenderer('power:event', { type: 'display-off' });
}

function handleDisplayOn(): void {
  if (!suspendedByDisplay && !runtimeSettings.autoOffOnDisplayOff) return;
  suspendedByDisplay = false;
  driver.setSuspended(false);
  if (!driver.isConnected()) {
    driver.connect();
  }
  if (runtimeSettings.autoRestoreOnWake) {
    sendToRenderer('power:event', { type: 'display-on' });
  }
}

function handleResume(): void {
  suspendedByDisplay = false;
  driver.setSuspended(false);
  setTimeout(() => {
    if (!driver.isConnected()) {
      driver.connect();
    } else {
      const ok = driver.blackoutSync();
      if (!ok) {
        driver.connect();
      }
    }
    if (runtimeSettings.autoRestoreOnWake) {
      sendToRenderer('power:event', { type: 'resume' });
    }
  }, 1400);
}

function rebuildTrayMenu(): void {
  if (!tray) return;
  const info = driver.getInfo();
  const presetSubmenu: Electron.MenuItemConstructorOptions[] =
    trayPresets.length > 0
      ? trayPresets.slice(0, 12).map((p) => ({
          label: p.name,
          click: () => sendToRenderer('app:command', { type: 'apply-preset', value: p.id }),
        }))
      : [{ label: 'No presets saved', enabled: false }];

  const contextMenu = Menu.buildFromTemplate([
    {
      label: info.connected
        ? `Connected: ${info.productName} (${info.ledCount} LEDs)`
        : 'Disconnected — Searching USB...',
      enabled: false,
    },
    { type: 'separator' },
    {
      label: 'Open Nanoleaf Control Panel',
      click: () => showWindow(),
    },
    {
      label: 'Toggle Power',
      click: () => sendToRenderer('app:command', { type: 'toggle-power' }),
    },
    {
      label: 'Quick Presets',
      submenu: presetSubmenu,
    },
    {
      label: 'Blackout Immediately',
      click: () => {
        driver.blackoutSync();
        sendToRenderer('app:command', { type: 'power-off' });
      },
    },
    { type: 'separator' },
    {
      label: 'Quit Nanoleaf Control Panel',
      click: () => {
        isQuitting = true;
        audioManager.stop();
        if (runtimeSettings.autoOffOnSleepShutdown) {
          driver.blackoutSync();
        }
        app.quit();
      },
    },
  ]);

  tray.setContextMenu(contextMenu);
}

function createTray(): void {
  tray = new Tray(getAppIcon());
  tray.setToolTip('Nanoleaf Control Panel');
  rebuildTrayMenu();
  driver.on('device', rebuildTrayMenu);
  tray.on('click', () => showWindow());
  tray.on('double-click', () => showWindow());
}

function showWindow(): void {
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
}

function createWindow(): void {
  const startHidden =
    process.argv.includes('--minimized') || runtimeSettings.startMinimized;

  mainWindow = new BrowserWindow({
    width: 1220,
    height: 800,
    minWidth: 980,
    minHeight: 660,
    show: !startHidden,
    frame: false,
    title: 'Nanoleaf Control Panel',
    backgroundColor: '#090b10',
    icon: getAppIcon(),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
    },
  });

  // Block unexpected navigations and popup windows
  mainWindow.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const allowedDev = process.env.NCP_DEV === '1' && url.startsWith('http://localhost:5173');
    if (!allowedDev && !url.startsWith('file://')) {
      event.preventDefault();
    }
  });

  if (process.platform === 'win32') {
    mainWindow.hookWindowMessage(WM_QUERYENDSESSION, () => {
      handleSleepOrShutdown('shutdown');
    });
    mainWindow.hookWindowMessage(WM_ENDSESSION, () => {
      handleSleepOrShutdown('shutdown');
    });
  }

  mainWindow.on('close', (event) => {
    if (!isQuitting && runtimeSettings.minimizeToTray) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL || (!app.isPackaged ? 'http://localhost:5173' : '');
  if (devUrl && process.env.NCP_DEV === '1') {
    mainWindow.loadURL(devUrl);
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
  }
}

function checkNanoleafDesktopRunning(): Promise<boolean> {
  if (process.platform !== 'win32') return Promise.resolve(false);
  return new Promise((resolve) => {
    execFile(
      'tasklist',
      ['/FI', 'IMAGENAME eq Nanoleaf Desktop.exe', '/NH'],
      (err, stdout) => {
        if (err) {
          resolve(false);
          return;
        }
        resolve(stdout.toLowerCase().includes('nanoleaf desktop.exe'));
      }
    );
  });
}

function killNanoleafDesktop(): Promise<boolean> {
  if (process.platform !== 'win32') return Promise.resolve(false);
  return new Promise((resolve) => {
    execFile('taskkill', ['/F', '/IM', 'Nanoleaf Desktop.exe'], (err) => {
      if (err) {
        resolve(false);
        return;
      }
      setTimeout(() => {
        driver.connect();
        resolve(true);
      }, 450);
    });
  });
}

function registerIpc(): void {
  ipcMain.handle('hid:getDevice', () => driver.getInfo());
  ipcMain.handle('hid:reconnect', () => driver.connect());
  ipcMain.handle('hid:blackout', () => driver.blackoutSync());

  ipcMain.on('hid:frame', (_event, rgbBytes: Uint8Array) => {
    if (
      rgbBytes instanceof Uint8Array &&
      rgbBytes.byteLength > 0 &&
      rgbBytes.byteLength <= 1536
    ) {
      driver.sendRgbFrame(rgbBytes);
    }
  });

  // Per-process native WASAPI audio loopback IPC
  ipcMain.handle('audio:listSessions', () => audioManager.listSessions());
  ipcMain.handle('audio:start', (_event, pid: unknown) => {
    const safePid = typeof pid === 'number' && Number.isInteger(pid) && pid >= 0 ? pid : 0;
    return audioManager.start(safePid);
  });
  ipcMain.handle('audio:stop', () => {
    audioManager.stop();
    return true;
  });

  audioManager.on('bins', (bins: Float32Array) => {
    sendToRenderer('audio:bins', bins);
  });
  audioManager.on('status', (status: { active: boolean; pid: number; error?: string }) => {
    sendToRenderer('audio:status', status);
  });

  ipcMain.handle('store:load', () => loadPersistedData());
  ipcMain.handle('store:save', (_event, patch) => savePersistedData(patch));

  ipcMain.handle('app:applySettings', (_event, settings: Partial<RuntimeSettings>) => {
    runtimeSettings = {
      ...runtimeSettings,
      ...settings,
    };
    if (!runtimeSettings.autoOffOnDisplayOff && suspendedByDisplay) {
      suspendedByDisplay = false;
      driver.setSuspended(false);
    }
    registerGlobalHotkeys();

    if (process.platform === 'win32') {
      const launchArgs = app.isPackaged
        ? runtimeSettings.startMinimized
          ? ['--minimized']
          : []
        : [app.getAppPath(), ...(runtimeSettings.startMinimized ? ['--minimized'] : [])];
      app.setLoginItemSettings({
        openAtLogin: runtimeSettings.launchAtStartup,
        path: process.execPath,
        args: launchArgs,
      });
    }
    return true;
  });

  ipcMain.on('tray:updatePresets', (_event, presets: Array<{ id: string; name: string }>) => {
    if (Array.isArray(presets)) {
      trayPresets = presets;
      rebuildTrayMenu();
    }
  });

  ipcMain.on('app:stateSync', (_event, summary: Partial<TrackedLightState>) => {
    if (!summary || typeof summary !== 'object') return;
    if (typeof summary.power === 'boolean') trackedState.power = summary.power;
    if (typeof summary.brightness === 'number') trackedState.brightness = summary.brightness;
    if (typeof summary.mode === 'string') {
      trackedState.mode = summary.mode;
      if (summary.mode !== 'audio') lastNonAudioMode = summary.mode;
    }
  });

  ipcMain.handle('streamdeck:status', () => getStreamDeckStatus(localApi.isRunning()));
  ipcMain.handle('streamdeck:install', () => installStreamDeckPlugin(localApi.isRunning()));
  ipcMain.handle('streamdeck:uninstall', () => uninstallStreamDeckPlugin(localApi.isRunning()));
  ipcMain.handle('streamdeck:restart', () => restartStreamDeckApp(localApi.isRunning()));

  // Opt-in GitHub Releases updater & changelog links
  ipcMain.handle('updater:getVersion', () => app.getVersion());
  ipcMain.handle('updater:getState', () => updater.getState());
  ipcMain.handle('updater:check', () => updater.checkForUpdates(false));
  ipcMain.handle('updater:download', () => updater.downloadUpdate());
  ipcMain.handle('updater:install', () =>
    updater.installAndRestart(() => {
      isQuitting = true;
      isUpdating = true;
    })
  );
  ipcMain.handle('updater:openRelease', (_event, url?: unknown) =>
    updater.openReleasePage(typeof url === 'string' ? url : undefined)
  );
  updater.on('state', (nextState) => sendToRenderer('updater:state', nextState));

  ipcMain.handle('system:isNanoleafRunning', () => checkNanoleafDesktopRunning());
  ipcMain.handle('system:killNanoleaf', () => killNanoleafDesktop());

  ipcMain.on('win:minimize', () => mainWindow?.minimize());
  ipcMain.on('win:maximize', () => {
    if (!mainWindow) return;
    if (mainWindow.isMaximized()) mainWindow.unmaximize();
    else mainWindow.maximize();
  });
  ipcMain.on('win:close', () => mainWindow?.close());
}

// Explicit Windows AppUserModelId so pinning to the taskbar works properly
app.setAppUserModelId('com.grav.nanoleaf-control-panel');

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on('second-instance', () => showWindow());

  app.whenReady().then(() => {
    loadInitialSettings();
    registerIpc();
    createWindow();
    createTray();
    registerGlobalHotkeys();

    driver.on('device', (info) => sendToRenderer('hid:deviceChanged', info));
    driver.on('button', (ev) => sendToRenderer('hid:button', ev));
    driver.startAutoConnect();

    powerMonitor.on('suspend', () => handleSleepOrShutdown('suspend'));
    powerMonitor.on('resume', () => handleResume());
    powerMonitor.on('shutdown', () => handleSleepOrShutdown('shutdown'));

    displayWatcher.on('off', () => handleDisplayOff());
    displayWatcher.on('on', () => handleDisplayOn());
    displayWatcher.start();

    localApi.start();

    // Quietly check for a newer release after startup (never downloads without user confirmation)
    setTimeout(() => {
      void updater.checkForUpdates(true);
    }, 4500);
  });

  app.on('before-quit', () => {
    isQuitting = true;
    globalShortcut.unregisterAll();
    localApi.stop();
    displayWatcher.stop();
    audioManager.stop();
    if (runtimeSettings.autoOffOnSleepShutdown && !isUpdating) {
      driver.blackoutSync();
    }
    driver.destroy();
  });

  app.on('window-all-closed', () => {
    if (isQuitting) {
      app.quit();
    }
  });
}
