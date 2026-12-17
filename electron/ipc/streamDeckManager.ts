import path from 'node:path';
import fs from 'node:fs';
import { execFile, spawn } from 'node:child_process';
import { app } from 'electron';
import { LOCAL_API_PORT } from './localApi';

const PLUGIN_FOLDER_NAME = 'com.grav.nanoleaf.sdPlugin';

export interface StreamDeckStatus {
  streamDeckDetected: boolean;
  streamDeckRunning: boolean;
  pluginInstalled: boolean;
  installedVersion: string | null;
  bundledVersion: string | null;
  updateAvailable: boolean;
  apiActive: boolean;
  apiPort: number;
}

export interface StreamDeckActionResult {
  ok: boolean;
  error?: string;
  restartedStreamDeck?: boolean;
  status: StreamDeckStatus;
}

function getBundledPluginDir(): string {
  if (app.isPackaged) {
    const packaged = path.join(process.resourcesPath, 'streamdeck', PLUGIN_FOLDER_NAME);
    if (fs.existsSync(packaged)) return packaged;
  }
  return path.join(__dirname, '..', '..', 'streamdeck-plugin', PLUGIN_FOLDER_NAME);
}

function getStreamDeckPluginsRoot(): string | null {
  if (process.platform !== 'win32') return null;
  const appData = process.env.APPDATA;
  if (!appData) return null;
  return path.join(appData, 'Elgato', 'StreamDeck', 'Plugins');
}

function getInstalledPluginDir(): string | null {
  const root = getStreamDeckPluginsRoot();
  if (!root) return null;
  return path.join(root, PLUGIN_FOLDER_NAME);
}

function findStreamDeckExe(): string | null {
  if (process.platform !== 'win32') return null;
  const candidates = [
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Elgato', 'StreamDeck', 'StreamDeck.exe'),
    path.join(
      process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
      'Elgato',
      'StreamDeck',
      'StreamDeck.exe'
    ),
  ];
  for (const exe of candidates) {
    if (fs.existsSync(exe)) return exe;
  }
  return null;
}

function readManifestVersion(pluginDir: string | null): string | null {
  if (!pluginDir) return null;
  const manifestPath = path.join(pluginDir, 'manifest.json');
  try {
    if (!fs.existsSync(manifestPath)) return null;
    const raw = fs.readFileSync(manifestPath, 'utf8');
    const parsed = JSON.parse(raw) as { Version?: unknown };
    return typeof parsed.Version === 'string' ? parsed.Version : null;
  } catch {
    return null;
  }
}

function isStreamDeckRunning(): Promise<boolean> {
  if (process.platform !== 'win32') return Promise.resolve(false);
  return new Promise((resolve) => {
    execFile(
      'tasklist',
      ['/FI', 'IMAGENAME eq StreamDeck.exe', '/NH'],
      { windowsHide: true },
      (err, stdout) => {
        if (err) {
          resolve(false);
          return;
        }
        resolve(stdout.toLowerCase().includes('streamdeck.exe'));
      }
    );
  });
}

function stopStreamDeck(): Promise<void> {
  if (process.platform !== 'win32') return Promise.resolve();
  return new Promise((resolve) => {
    execFile('taskkill', ['/F', '/IM', 'StreamDeck.exe'], { windowsHide: true }, () => {
      setTimeout(resolve, 650);
    });
  });
}

function launchStreamDeckBackground(): boolean {
  const exe = findStreamDeckExe();
  if (!exe) return false;
  try {
    const cleanEnv = { ...process.env };
    delete cleanEnv.ELECTRON_RUN_AS_NODE;
    const child = spawn(exe, ['--runinbk'], {
      detached: true,
      stdio: 'ignore',
      windowsHide: false,
      env: cleanEnv,
    });
    child.unref();
    return true;
  } catch {
    return false;
  }
}

export async function getStreamDeckStatus(apiActive: boolean): Promise<StreamDeckStatus> {
  const pluginsRoot = getStreamDeckPluginsRoot();
  const installedDir = getInstalledPluginDir();
  const bundledDir = getBundledPluginDir();

  const exeFound = findStreamDeckExe() !== null;
  const pluginsRootExists = Boolean(pluginsRoot && fs.existsSync(pluginsRoot));
  const streamDeckDetected = exeFound || pluginsRootExists;
  const streamDeckRunning = await isStreamDeckRunning();

  const installedVersion = readManifestVersion(installedDir);
  const bundledVersion = readManifestVersion(bundledDir);
  const pluginInstalled = installedVersion !== null;
  const updateAvailable =
    pluginInstalled && bundledVersion !== null && installedVersion !== bundledVersion;

  return {
    streamDeckDetected,
    streamDeckRunning,
    pluginInstalled,
    installedVersion,
    bundledVersion,
    updateAvailable,
    apiActive,
    apiPort: LOCAL_API_PORT,
  };
}

export async function installStreamDeckPlugin(
  apiActive: boolean
): Promise<StreamDeckActionResult> {
  const bundledDir = getBundledPluginDir();
  const pluginsRoot = getStreamDeckPluginsRoot();
  const installedDir = getInstalledPluginDir();

  if (!fs.existsSync(path.join(bundledDir, 'manifest.json'))) {
    return {
      ok: false,
      error: 'Bundled Stream Deck plugin files were not found.',
      status: await getStreamDeckStatus(apiActive),
    };
  }

  if (!pluginsRoot || !installedDir) {
    return {
      ok: false,
      error: 'Stream Deck plugin installation is only supported on Windows.',
      status: await getStreamDeckStatus(apiActive),
    };
  }

  const wasRunning = await isStreamDeckRunning();

  try {
    if (wasRunning) {
      await stopStreamDeck();
    }

    fs.mkdirSync(pluginsRoot, { recursive: true });
    if (fs.existsSync(installedDir)) {
      fs.rmSync(installedDir, { recursive: true, force: true });
    }
    fs.cpSync(bundledDir, installedDir, { recursive: true });

    let restartedStreamDeck = false;
    if (wasRunning) {
      restartedStreamDeck = launchStreamDeckBackground();
      await new Promise((r) => setTimeout(r, 900));
    }

    return {
      ok: true,
      restartedStreamDeck,
      status: await getStreamDeckStatus(apiActive),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to install Stream Deck plugin.',
      status: await getStreamDeckStatus(apiActive),
    };
  }
}

export async function uninstallStreamDeckPlugin(
  apiActive: boolean
): Promise<StreamDeckActionResult> {
  const installedDir = getInstalledPluginDir();
  if (!installedDir) {
    return {
      ok: false,
      error: 'Stream Deck plugin path could not be resolved.',
      status: await getStreamDeckStatus(apiActive),
    };
  }

  const wasRunning = await isStreamDeckRunning();

  try {
    if (wasRunning) {
      await stopStreamDeck();
    }

    if (fs.existsSync(installedDir)) {
      fs.rmSync(installedDir, { recursive: true, force: true });
    }

    let restartedStreamDeck = false;
    if (wasRunning) {
      restartedStreamDeck = launchStreamDeckBackground();
      await new Promise((r) => setTimeout(r, 900));
    }

    return {
      ok: true,
      restartedStreamDeck,
      status: await getStreamDeckStatus(apiActive),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to uninstall Stream Deck plugin.',
      status: await getStreamDeckStatus(apiActive),
    };
  }
}

export async function restartStreamDeckApp(
  apiActive: boolean
): Promise<StreamDeckActionResult> {
  if (!findStreamDeckExe()) {
    return {
      ok: false,
      error: 'Elgato Stream Deck software was not found in Program Files.',
      status: await getStreamDeckStatus(apiActive),
    };
  }

  try {
    await stopStreamDeck();
    const launched = launchStreamDeckBackground();
    await new Promise((r) => setTimeout(r, 900));
    return {
      ok: launched,
      restartedStreamDeck: launched,
      error: launched ? undefined : 'Could not relaunch Stream Deck.',
      status: await getStreamDeckStatus(apiActive),
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to restart Stream Deck.',
      status: await getStreamDeckStatus(apiActive),
    };
  }
}
