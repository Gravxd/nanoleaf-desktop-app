import path from 'node:path';
import fs from 'node:fs';
import { ChildProcess, spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { app } from 'electron';

function getHelperPath(): string {
  if (app.isPackaged) {
    const packaged = path.join(process.resourcesPath, 'bin', 'AudioLoopbackHelper.exe');
    if (fs.existsSync(packaged)) return packaged;
  }
  return path.join(__dirname, '..', '..', 'electron', 'bin', 'AudioLoopbackHelper.exe');
}

/**
 * Watches Windows GUID_CONSOLE_DISPLAY_STATE via the bundled helper's zero-CPU
 * Win32 message loop so the strip can automatically turn off when monitors sleep
 * and restore when displays wake.
 */
export class DisplayPowerWatcher extends EventEmitter {
  private child: ChildProcess | null = null;
  private lineBuf = '';
  private displayIsOff = false;
  private destroyed = false;

  start(): void {
    if (process.platform !== 'win32' || this.child || this.destroyed) return;

    const helper = getHelperPath();
    if (!fs.existsSync(helper)) return;

    const proc = spawn(helper, ['--watch-display'], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'ignore'],
    });
    this.child = proc;
    this.lineBuf = '';

    proc.stdout?.setEncoding('utf8');
    proc.stdout?.on('data', (chunk: string) => {
      if (this.child !== proc) return;
      this.lineBuf += chunk;
      let nlIdx = this.lineBuf.indexOf('\n');
      while (nlIdx !== -1) {
        const line = this.lineBuf.slice(0, nlIdx).trim();
        this.lineBuf = this.lineBuf.slice(nlIdx + 1);

        if (line === 'DISPLAY:OFF') {
          if (!this.displayIsOff) {
            this.displayIsOff = true;
            this.emit('off');
          }
        } else if (line === 'DISPLAY:ON') {
          if (this.displayIsOff) {
            this.displayIsOff = false;
            this.emit('on');
          }
        }

        nlIdx = this.lineBuf.indexOf('\n');
      }
    });

    proc.on('exit', () => {
      if (this.child !== proc) return;
      this.child = null;
      if (!this.destroyed) {
        setTimeout(() => this.start(), 3000);
      }
    });
  }

  stop(): void {
    this.destroyed = true;
    if (this.child) {
      const old = this.child;
      this.child = null;
      try {
        old.stdin?.end();
      } catch {
        // Ignore closed pipe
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
