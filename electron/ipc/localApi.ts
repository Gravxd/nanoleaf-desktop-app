import http from 'node:http';

export interface LocalApiStatus {
  power: boolean;
  connected: boolean;
  brightness: number;
  mode: string;
}

export type LocalApiCommand =
  | { type: 'toggle_power' }
  | { type: 'power_on' }
  | { type: 'power_off' }
  | { type: 'brightness_delta'; value: number }
  | { type: 'next_preset' }
  | { type: 'toggle_audio_sync' };

interface LocalApiHandlers {
  getStatus: () => LocalApiStatus;
  onCommand: (cmd: LocalApiCommand) => LocalApiStatus;
}

export const LOCAL_API_HOST = '127.0.0.1';
export const LOCAL_API_PORT = 47822;
const MAX_BODY_BYTES = 4096;

function sendJson(res: http.ServerResponse, statusCode: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  });
  res.end(payload);
}

function parseCommand(parsed: { type?: unknown; value?: unknown }): LocalApiCommand | null {
  switch (parsed.type) {
    case 'toggle_power':
    case 'power_on':
    case 'power_off':
    case 'next_preset':
    case 'toggle_audio_sync':
      return { type: parsed.type };
    case 'brightness_delta': {
      const val = Number(parsed.value);
      if (!Number.isFinite(val) || val === 0 || Math.abs(val) > 100) return null;
      return { type: 'brightness_delta', value: Math.round(val) };
    }
    default:
      return null;
  }
}

/**
 * Loopback-only HTTP IPC server (127.0.0.1:47822) for local integrations such
 * as the Elgato Stream Deck plugin. Rejects browser-originated requests.
 */
export class LocalControlServer {
  private server: http.Server | null = null;
  private listening = false;
  private readonly handlers: LocalApiHandlers;

  constructor(handlers: LocalApiHandlers) {
    this.handlers = handlers;
  }

  isRunning(): boolean {
    return this.listening && this.server !== null;
  }

  start(): void {
    if (this.server) return;

    const srv = http.createServer((req, res) => {
      // Block cross-origin browser requests (CSRF protection without requiring tokens)
      if (req.headers.origin) {
        sendJson(res, 403, { ok: false, error: 'Forbidden' });
        return;
      }

      const urlPath = (req.url || '/').split('?')[0];

      if (req.method === 'GET' && urlPath === '/status') {
        sendJson(res, 200, { ok: true, ...this.handlers.getStatus() });
        return;
      }

      if (req.method === 'POST' && urlPath === '/command') {
        let size = 0;
        const chunks: Buffer[] = [];

        req.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BODY_BYTES) {
            sendJson(res, 413, { ok: false, error: 'Payload too large' });
            req.destroy();
            return;
          }
          chunks.push(chunk);
        });

        req.on('end', () => {
          if (res.writableEnded) return;
          try {
            const raw = Buffer.concat(chunks).toString('utf8');
            const parsed = JSON.parse(raw || '{}') as { type?: unknown; value?: unknown };
            const cmd = parseCommand(parsed);
            if (!cmd) {
              sendJson(res, 400, { ok: false, error: 'Unknown command' });
              return;
            }
            const next = this.handlers.onCommand(cmd);
            sendJson(res, 200, { ok: true, ...next });
          } catch {
            sendJson(res, 400, { ok: false, error: 'Invalid JSON' });
          }
        });
        return;
      }

      sendJson(res, 404, { ok: false, error: 'Not found' });
    });

    srv.on('listening', () => {
      this.listening = true;
    });

    srv.on('close', () => {
      this.listening = false;
    });

    srv.on('error', () => {
      this.listening = false;
    });

    srv.listen(LOCAL_API_PORT, LOCAL_API_HOST);
    this.server = srv;
  }

  stop(): void {
    if (!this.server) return;
    try {
      this.server.close();
    } catch {
      // Ignore already closed
    }
    this.listening = false;
    this.server = null;
  }
}
