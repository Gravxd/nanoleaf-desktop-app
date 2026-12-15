import path from 'node:path';
import fs from 'node:fs';
import { ChildProcess, execFile, spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { app } from 'electron';

export interface AudioSessionItem {
  pid: number;
  processName: string;
  title: string;
  state: 'active' | 'idle' | 'window';
}

function getHelperPath(): string {
  // Packaged app places helper in resources/bin; dev uses electron/bin
  if (app.isPackaged) {
    const packaged = path.join(process.resourcesPath, 'bin', 'AudioLoopbackHelper.exe');
    if (fs.existsSync(packaged)) return packaged;
  }
  return path.join(__dirname, '..', '..', 'electron', 'bin', 'AudioLoopbackHelper.exe');
}

export class NativeAudioLoopbackManager extends EventEmitter {
  private child: ChildProcess | null = null;
  private currentPid: number | null = null;
  private lineBuf = '';
  private active = false;

  isActive(): boolean {
    return this.active;
  }

  getTargetPid(): number | null {
    return this.currentPid;
  }

  listSessions(): Promise<AudioSessionItem[]> {
    const helper = getHelperPath();
    if (!fs.existsSync(helper)) {
      return Promise.resolve([]);
    }
    return new Promise((resolve) => {
      execFile(
        helper,
        ['--list-sessions'],
        { windowsHide: true, timeout: 4000 },
        (err, stdout) => {
          if (err || !stdout) {
            resolve([]);
            return;
          }
          try {
            const parsed = JSON.parse(stdout.trim()) as Array<{
              Pid: number;
              ProcessName: string;
              Title: string;
              State: 'active' | 'idle' | 'window';
            }>;
            resolve(
              parsed.map((item) => ({
                pid: item.Pid,
                processName: item.ProcessName,
                title: item.Title,
                state: item.State,
              }))
            );
          } catch {
            resolve([]);
          }
        }
      );
    });
  }

  start(pid: number): boolean {
    this.stop();

    const helper = getHelperPath();
    if (!fs.existsSync(helper)) {
      this.emit('status', {
        active: false,
        pid,
        error: 'Audio capture helper binary not found.',
      });
      return false;
    }

    const safePid = Number.isFinite(pid) && pid > 0 ? Math.trunc(pid) : 0;
    this.currentPid = safePid;
    this.lineBuf = '';

    const proc = spawn(helper, ['--capture', String(safePid)], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    this.child = proc;

    proc.stdout?.setEncoding('utf8');
    proc.stdout?.on('data', (chunk: string) => {
      if (this.child !== proc) return;
      this.lineBuf += chunk;
      let nlIdx = this.lineBuf.indexOf('\n');
      while (nlIdx !== -1) {
        const line = this.lineBuf.slice(0, nlIdx).trim();
        this.lineBuf = this.lineBuf.slice(nlIdx + 1);

        if (line.startsWith('READY:')) {
          this.active = true;
          this.emit('status', { active: true, pid: safePid });
        } else if (line.startsWith('B:')) {
          const parts = line.slice(2).split(',');
          if (parts.length === 32) {
            const bins = new Float32Array(32);
            for (let i = 0; i < 32; i++) {
              bins[i] = Number.parseFloat(parts[i]) || 0;
            }
            this.emit('bins', bins);
          }
        }

        nlIdx = this.lineBuf.indexOf('\n');
      }
    });

    let errText = '';
    proc.stderr?.setEncoding('utf8');
    proc.stderr?.on('data', (d: string) => {
      errText += d;
    });

    proc.on('exit', () => {
      if (this.child !== proc) return;
      this.child = null;
      this.active = false;
      const cleanErr = errText.replace(/^CAPTURE_ERROR:/i, '').trim();
      this.emit('status', {
        active: false,
        pid: safePid,
        error: cleanErr || undefined,
      });
    });

    return true;
  }

  stop(): void {
    this.active = false;
    this.currentPid = null;
    if (this.child) {
      const old = this.child;
      this.child = null;
      try {
        old.stdin?.end();
      } catch {
        // Ignore pipe errors
      }
      setTimeout(() => {
        try {
          if (!old.killed) old.kill();
        } catch {
          // Ignore already exited
        }
      }, 150);
    }
  }
}
