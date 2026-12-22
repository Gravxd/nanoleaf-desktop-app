import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { app, shell } from 'electron';

export const REPO_URL = 'https://github.com/Gravxd/nanoleaf-desktop-app';
export const RELEASES_URL = `${REPO_URL}/releases`;
export const MANIFEST_URL = `${REPO_URL}/releases/latest/download/latest.json`;

const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com',
  'github-releases.githubusercontent.com',
]);

export interface ReleaseManifest {
  version: string;
  notes?: string;
  url: string;
  releaseUrl?: string;
  sha256: string;
}

export type UpdateState =
  | { state: 'idle'; currentVersion: string }
  | { state: 'checking'; currentVersion: string }
  | { state: 'up_to_date'; currentVersion: string }
  | {
      state: 'available';
      currentVersion: string;
      version: string;
      notes: string;
      releaseUrl: string;
    }
  | {
      state: 'downloading';
      currentVersion: string;
      version: string;
      percent: number;
      transferred: number;
      total: number;
    }
  | { state: 'verifying'; currentVersion: string; version: string }
  | {
      state: 'ready';
      currentVersion: string;
      version: string;
      notes: string;
      releaseUrl: string;
    }
  | { state: 'error'; currentVersion: string; message: string };

function parseSemver(v: string): [number, number, number] {
  const clean = v.trim().replace(/^v/i, '');
  const parts = clean.split('.').map((p) => {
    const num = Number.parseInt(p.replace(/[^0-9].*$/, ''), 10);
    return Number.isFinite(num) ? num : 0;
  });
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

export function isNewerVersion(remote: string, current: string): boolean {
  const r = parseSemver(remote);
  const c = parseSemver(current);
  for (let i = 0; i < 3; i++) {
    if (r[i] !== c[i]) return r[i] > c[i];
  }
  return false;
}

function isAllowedGithubUrl(rawUrl: string, allowAssetHosts: boolean): boolean {
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== 'https:') return false;
    const host = u.hostname.toLowerCase();
    if (host === 'github.com') {
      return (
        u.pathname === '/Gravxd/nanoleaf-desktop-app' ||
        u.pathname.startsWith('/Gravxd/nanoleaf-desktop-app/')
      );
    }
    return allowAssetHosts && ALLOWED_DOWNLOAD_HOSTS.has(host);
  } catch {
    return false;
  }
}

function getHttps(
  url: string,
  allowAssetHosts: boolean,
  maxRedirects = 5
): Promise<import('node:http').IncomingMessage> {
  return new Promise((resolve, reject) => {
    if (!isAllowedGithubUrl(url, allowAssetHosts)) {
      reject(new Error('Blocked non-GitHub update URL'));
      return;
    }

    const req = https.get(
      url,
      {
        headers: {
          'User-Agent': `NanoleafControlPanel/${app.getVersion()}`,
          'Cache-Control': 'no-cache',
        },
        timeout: 15000,
      },
      (res) => {
        const code = res.statusCode ?? 0;
        if (code >= 300 && code < 400 && res.headers.location) {
          res.resume();
          if (maxRedirects <= 0) {
            reject(new Error('Too many redirects'));
            return;
          }
          const nextUrl = new URL(res.headers.location, url).toString();
          getHttps(nextUrl, true, maxRedirects - 1).then(resolve, reject);
          return;
        }
        if (code < 200 || code >= 300) {
          res.resume();
          reject(new Error(`HTTP ${code}`));
          return;
        }
        resolve(res);
      }
    );

    req.on('timeout', () => req.destroy(new Error('Request timed out')));
    req.on('error', reject);
  });
}

function computeFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex').toLowerCase()));
    stream.on('error', reject);
  });
}

/**
 * Opt-in GitHub Releases updater: checks latest.json quietly, asks the user
 * before downloading, verifies SHA-256 before executing, and supports opening
 * the public GitHub release/changelog page in the browser.
 */
export class AppUpdater extends EventEmitter {
  private currentState: UpdateState;
  private pendingManifest: ReleaseManifest | null = null;
  private downloadedPath: string | null = null;

  constructor() {
    super();
    this.currentState = { state: 'idle', currentVersion: app.getVersion() };
  }

  getState(): UpdateState {
    return this.currentState;
  }

  private setState(next: UpdateState): void {
    this.currentState = next;
    this.emit('state', next);
  }

  async checkForUpdates(silent = false): Promise<UpdateState> {
    const curVer = app.getVersion();
    if (
      this.currentState.state === 'checking' ||
      this.currentState.state === 'downloading' ||
      this.currentState.state === 'verifying'
    ) {
      return this.currentState;
    }

    if (this.currentState.state === 'ready' && this.downloadedPath && fs.existsSync(this.downloadedPath)) {
      return this.currentState;
    }

    if (!silent) {
      this.setState({ state: 'checking', currentVersion: curVer });
    }

    try {
      const cacheBust = Math.floor(Date.now() / 1000);
      const res = await getHttps(`${MANIFEST_URL}?t=${cacheBust}`, false);
      const chunks: Buffer[] = [];
      let totalBytes = 0;

      await new Promise<void>((resolve, reject) => {
        res.on('data', (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (totalBytes > 128 * 1024) {
            res.destroy(new Error('Manifest too large'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => resolve());
        res.on('error', reject);
      });

      const rawJson = Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, '');
      const parsed = JSON.parse(rawJson) as Partial<ReleaseManifest>;
      if (
        typeof parsed.version !== 'string' ||
        typeof parsed.url !== 'string' ||
        typeof parsed.sha256 !== 'string' ||
        !/^[a-f0-9]{64}$/i.test(parsed.sha256.trim())
      ) {
        throw new Error('Invalid release manifest');
      }

      if (!isAllowedGithubUrl(parsed.url, false)) {
        throw new Error('Release asset URL must point to GitHub Releases');
      }

      const cleanVersion = parsed.version.trim().replace(/^v/i, '');
      const defaultReleaseUrl = `${REPO_URL}/releases/tag/v${cleanVersion}`;
      const releaseUrl =
        typeof parsed.releaseUrl === 'string' && isAllowedGithubUrl(parsed.releaseUrl, false)
          ? parsed.releaseUrl
          : defaultReleaseUrl;

      if (!isNewerVersion(cleanVersion, curVer)) {
        this.pendingManifest = null;
        this.setState({ state: 'up_to_date', currentVersion: curVer });
        return this.currentState;
      }

      const notes = typeof parsed.notes === 'string' ? parsed.notes.trim() : '';
      this.pendingManifest = {
        version: cleanVersion,
        notes,
        url: parsed.url,
        releaseUrl,
        sha256: parsed.sha256.trim().toLowerCase(),
      };

      this.setState({
        state: 'available',
        currentVersion: curVer,
        version: cleanVersion,
        notes,
        releaseUrl,
      });
      return this.currentState;
    } catch (err) {
      if (silent) {
        return this.currentState;
      }
      const message = err instanceof Error ? err.message : 'Update check failed';
      this.setState({ state: 'error', currentVersion: curVer, message });
      return this.currentState;
    }
  }

  async downloadUpdate(): Promise<UpdateState> {
    const curVer = app.getVersion();
    const manifest = this.pendingManifest;
    if (!manifest) {
      return this.checkForUpdates(false);
    }

    if (this.currentState.state === 'downloading' || this.currentState.state === 'verifying') {
      return this.currentState;
    }

    const safeTag = manifest.version.replace(/[^0-9.]/g, '');
    const targetPath = path.join(
      app.getPath('temp'),
      `Nanoleaf-Control-Panel-Setup-v${safeTag}.exe`
    );

    this.setState({
      state: 'downloading',
      currentVersion: curVer,
      version: manifest.version,
      percent: 0,
      transferred: 0,
      total: 0,
    });

    try {
      const res = await getHttps(manifest.url, false);
      const total = Number.parseInt(String(res.headers['content-length'] || '0'), 10) || 0;
      let transferred = 0;
      let lastReportedPct = -1;

      await new Promise<void>((resolve, reject) => {
        const out = fs.createWriteStream(targetPath);
        res.on('data', (chunk: Buffer) => {
          transferred += chunk.length;
          if (total > 0) {
            const pct = Math.min(99, Math.round((transferred / total) * 100));
            if (pct !== lastReportedPct) {
              lastReportedPct = pct;
              this.setState({
                state: 'downloading',
                currentVersion: curVer,
                version: manifest.version,
                percent: pct,
                transferred,
                total,
              });
            }
          }
        });
        res.pipe(out);
        out.on('finish', () => {
          out.close(() => resolve());
        });
        res.on('error', (e) => {
          out.destroy();
          reject(e);
        });
        out.on('error', reject);
      });

      this.setState({
        state: 'verifying',
        currentVersion: curVer,
        version: manifest.version,
      });

      const actualHash = await computeFileSha256(targetPath);
      if (actualHash !== manifest.sha256) {
        try {
          fs.unlinkSync(targetPath);
        } catch {
          // Ignore cleanup failure
        }
        throw new Error('SHA-256 verification failed. The downloaded installer was discarded.');
      }

      this.downloadedPath = targetPath;
      this.setState({
        state: 'ready',
        currentVersion: curVer,
        version: manifest.version,
        notes: manifest.notes || '',
        releaseUrl: manifest.releaseUrl || `${REPO_URL}/releases/tag/v${manifest.version}`,
      });
      return this.currentState;
    } catch (err) {
      try {
        if (fs.existsSync(targetPath)) fs.unlinkSync(targetPath);
      } catch {
        // Ignore cleanup failure
      }
      const message = err instanceof Error ? err.message : 'Download failed';
      this.setState({ state: 'error', currentVersion: curVer, message });
      return this.currentState;
    }
  }

  installAndRestart(prepareForQuit: () => void): { ok: boolean; error?: string } {
    if (process.platform !== 'win32') {
      return { ok: false, error: 'In-app installer updates are only supported on Windows.' };
    }
    if (!this.downloadedPath || !fs.existsSync(this.downloadedPath)) {
      return { ok: false, error: 'No verified installer is ready to run.' };
    }

    const installerPath = this.downloadedPath;
    const appExe = process.execPath;

    // Wait briefly for this Electron instance to exit, run silent NSIS update, remove temp file, and relaunch
    const esc = (p: string) => p.replace(/'/g, "''");
    const psScript = [
      'Start-Sleep -Milliseconds 1200;',
      `$p = Start-Process -FilePath '${esc(installerPath)}' -ArgumentList '/S' -Wait -PassThru;`,
      `Remove-Item -LiteralPath '${esc(installerPath)}' -Force -ErrorAction SilentlyContinue;`,
      `if ($p.ExitCode -eq 0 -and (Test-Path -LiteralPath '${esc(appExe)}')) {`,
      `  Start-Process -FilePath '${esc(appExe)}';`,
      '}',
    ].join(' ');

    try {
      const cleanEnv = { ...process.env };
      delete cleanEnv.ELECTRON_RUN_AS_NODE;
      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-WindowStyle', 'Hidden', '-ExecutionPolicy', 'Bypass', '-Command', psScript],
        {
          detached: true,
          stdio: 'ignore',
          windowsHide: true,
          env: cleanEnv,
        }
      );
      child.unref();
      prepareForQuit();
      app.quit();
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Could not launch installer.',
      };
    }
  }

  openReleasePage(url?: string): boolean {
    const target =
      url && isAllowedGithubUrl(url, false)
        ? url
        : this.pendingManifest?.releaseUrl || RELEASES_URL;
    if (!isAllowedGithubUrl(target, false)) return false;
    void shell.openExternal(target);
    return true;
  }
}
