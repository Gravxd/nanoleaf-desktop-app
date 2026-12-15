import { EventEmitter } from 'node:events';
import { execFileSync } from 'node:child_process';
import HID from 'node-hid';
import {
  CMD,
  DEFAULT_LED_COUNT,
  HidFrameEncoder,
  NANOLEAF_PIDS,
  NANOLEAF_VID,
  SUPPORTED_PIDS,
  buildQueryReport,
  parseButtonReport,
  parseQueryResponse,
} from './protocol';

export interface DriverDeviceInfo {
  connected: boolean;
  model: string;
  productName: string;
  serialNumber: string;
  ledCount: number;
  firmwareVersion: string;
  hardwareVersion: string;
  path?: string;
  error?: string;
}

interface DiscoveredCandidate {
  path: string;
  productId: number;
  serialNumber: string;
  productName: string;
}

const DISCONNECTED_INFO: DriverDeviceInfo = {
  connected: false,
  model: '',
  productName: 'No Nanoleaf USB strip detected',
  serialNumber: '',
  ledCount: 75,
  firmwareVersion: '',
  hardwareVersion: '',
};

const HID_CLASS_GUID = '{4d1e55b2-f16f-11cf-88cb-001111000030}';

/**
 * Passively discovers Nanoleaf USB HID device paths via Windows Registry
 * without calling HID.devices() (which opens every HID device on the system
 * and can interfere with other USB peripherals).
 */
function discoverNanoleafWindowsPassive(): DiscoveredCandidate[] {
  const results: DiscoveredCandidate[] = [];
  const regKey = `HKLM\\SYSTEM\\CurrentControlSet\\Control\\DeviceClasses\\${HID_CLASS_GUID}`;

  let stdout = '';
  try {
    stdout = execFileSync('reg', ['query', regKey, '/f', 'VID_37FA', '/k'], {
      encoding: 'utf8',
      windowsHide: true,
      timeout: 3000,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return results;
  }

  const lines = stdout
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.includes('##?#HID#VID_37FA'));

  for (const fullKey of lines) {
    const markerIdx = fullKey.indexOf('##?#');
    if (markerIdx === -1) continue;

    const rawTail = fullKey.slice(markerIdx);
    const pidMatch = /PID_([0-9A-Fa-f]{4})/.exec(rawTail);
    const productId = pidMatch ? Number.parseInt(pidMatch[1], 16) : 0;
    if (!SUPPORTED_PIDS.has(productId)) continue;

    const hidPath = '\\\\?\\' + rawTail.slice(4);
    if (!/^\\\\\?\\HID#VID_37FA&PID_820[12]#/i.test(hidPath)) continue;

    let serialNumber = '';
    try {
      const pidHex = productId.toString(16).toUpperCase().padStart(4, '0');
      const enumOut = execFileSync(
        'reg',
        ['query', `HKLM\\SYSTEM\\CurrentControlSet\\Enum\\USB\\VID_37FA&PID_${pidHex}`],
        {
          encoding: 'utf8',
          windowsHide: true,
          timeout: 1500,
          stdio: ['ignore', 'pipe', 'ignore'],
        }
      );
      const subLine = enumOut
        .split(/\r?\n/)
        .map((l) => l.trim())
        .find((l) => l.includes(`VID_37FA&PID_${pidHex}\\`));
      if (subLine) {
        serialNumber = subLine.split('\\').pop() ?? '';
      }
    } catch {
      // Optional metadata only
    }

    results.push({
      path: hidPath,
      productId,
      serialNumber,
      productName:
        productId === NANOLEAF_PIDS.PEGBOARD_DOCK
          ? 'Pegboard Desk Dock'
          : 'PC Screen Mirror LS',
    });
  }

  return results;
}

function discoverNanoleafCandidates(): DiscoveredCandidate[] {
  if (process.platform === 'win32') {
    return discoverNanoleafWindowsPassive();
  }

  return HID.devices(NANOLEAF_VID, 0)
    .filter(
      (d) =>
        d.vendorId === NANOLEAF_VID &&
        SUPPORTED_PIDS.has(d.productId) &&
        d.product !== 'NLUSB-BL' &&
        typeof d.path === 'string' &&
        d.path.length > 0
    )
    .map((d) => ({
      path: d.path!,
      productId: d.productId,
      serialNumber: d.serialNumber ?? '',
      productName: d.product ?? 'PC Screen Mirror LS',
    }));
}

export class NanoleafHidDriver extends EventEmitter {
  private device: HID.HID | null = null;
  private encoder: HidFrameEncoder = new HidFrameEncoder(75);
  private info: DriverDeviceInfo = { ...DISCONNECTED_INFO };
  private reconnectTimer: NodeJS.Timeout | null = null;
  private consecutiveErrors = 0;
  private suspended = false;
  private destroyed = false;

  getInfo(): DriverDeviceInfo {
    return { ...this.info };
  }

  isConnected(): boolean {
    return this.device !== null && this.info.connected;
  }

  startAutoConnect(): void {
    this.connect();
    if (!this.reconnectTimer) {
      this.reconnectTimer = setInterval(() => {
        if (!this.destroyed && !this.suspended && !this.isConnected()) {
          this.connect();
        }
      }, 4000);
    }
  }

  connect(): DriverDeviceInfo {
    this.closeHandleOnly();

    let candidates: DiscoveredCandidate[] = [];
    try {
      candidates = discoverNanoleafCandidates();
    } catch (err) {
      this.info = {
        ...DISCONNECTED_INFO,
        error: `USB lookup failed: ${(err as Error).message}`,
      };
      this.emit('device', this.getInfo());
      return this.getInfo();
    }

    if (candidates.length === 0) {
      this.info = { ...DISCONNECTED_INFO };
      this.emit('device', this.getInfo());
      return this.getInfo();
    }

    let handle: HID.HID | null = null;
    let target: DiscoveredCandidate | null = null;
    let lastOpenError = '';

    for (const candidate of candidates) {
      try {
        handle = new HID.HID(candidate.path);
        target = candidate;
        break;
      } catch (err) {
        lastOpenError = (err as Error).message;
      }
    }

    if (!handle || !target) {
      this.info = {
        ...DISCONNECTED_INFO,
        serialNumber: candidates[0].serialNumber,
        productName: candidates[0].productName,
        error: `Unable to open USB HID device (close official Nanoleaf Desktop if it is running): ${lastOpenError}`,
      };
      this.emit('device', this.getInfo());
      return this.getInfo();
    }

    const activeHandle = handle;
    const query = (cmdId: number, expectedLen: number): Uint8Array | null => {
      try {
        activeHandle.write(buildQueryReport(cmdId));
        for (let attempt = 0; attempt < 4; attempt++) {
          const raw = activeHandle.readTimeout(1000);
          if (!raw || raw.length === 0) break;
          const parsed = parseQueryResponse(cmdId, expectedLen, raw);
          if (parsed) return parsed;
        }
      } catch {
        return null;
      }
      return null;
    };

    const lenResp = query(CMD.GET_LENGTH, 1);
    const fwResp = query(CMD.GET_FIRMWARE, 1);
    const hwResp = query(CMD.GET_HARDWARE, 2);
    const modelResp = query(CMD.GET_MODEL, 6);

    const fallbackLen = DEFAULT_LED_COUNT[target.productId] ?? 75;
    const ledCount = lenResp && lenResp[0] > 0 ? lenResp[0] : fallbackLen;
    const firmwareVersion = fwResp ? `${(fwResp[0] >> 4) & 0x0f}.${fwResp[0] & 0x0f}.0` : 'Unknown';
    const hardwareVersion = hwResp
      ? `${String.fromCharCode(hwResp[0])}.${String.fromCharCode(hwResp[1])}.0`
      : 'Unknown';
    const model = modelResp
      ? Buffer.from(modelResp).toString('ascii').replace(/\0/g, '').trim()
      : target.productId === NANOLEAF_PIDS.PEGBOARD_DOCK
        ? 'NL82K1'
        : 'NL82K2';

    this.device = activeHandle;
    this.encoder = new HidFrameEncoder(ledCount);
    this.consecutiveErrors = 0;
    this.info = {
      connected: true,
      model,
      productName: target.productName,
      serialNumber: target.serialNumber,
      ledCount,
      firmwareVersion,
      hardwareVersion,
      path: target.path,
    };

    activeHandle.on('data', (data: Buffer) => {
      if (data.length > 0 && data[0] === CMD.BUTTON_EVENT) {
        const events = parseButtonReport(data);
        for (const ev of events) {
          this.emit('button', ev);
        }
      }
    });

    activeHandle.on('error', (err: Error) => {
      if (this.device !== activeHandle) return;
      this.closeHandleOnly();
      this.info = {
        ...DISCONNECTED_INFO,
        ledCount: this.info.ledCount,
        error: `USB disconnected: ${err.message}`,
      };
      this.emit('device', this.getInfo());
    });

    this.emit('device', this.getInfo());
    return this.getInfo();
  }

  sendRgbFrame(rgbBytes: Uint8Array): boolean {
    if (!this.device || !this.info.connected || this.suspended) {
      return false;
    }

    const reports = this.encoder.encodeRgb(rgbBytes);
    try {
      for (let i = 0; i < reports.length; i++) {
        this.device.write(reports[i]);
      }
      this.consecutiveErrors = 0;
      return true;
    } catch (err) {
      this.consecutiveErrors++;
      if (this.consecutiveErrors >= 5) {
        this.closeHandleOnly();
        this.info = {
          ...DISCONNECTED_INFO,
          ledCount: this.info.ledCount,
          error: `Write failed: ${(err as Error).message}`,
        };
        this.emit('device', this.getInfo());
      }
      return false;
    }
  }

  blackoutSync(): boolean {
    if (!this.device || !this.info.connected) return false;
    const reports = this.encoder.encodeBlackout();
    try {
      for (let pass = 0; pass < 2; pass++) {
        for (let i = 0; i < reports.length; i++) {
          this.device.write(reports[i]);
        }
      }
      return true;
    } catch {
      return false;
    }
  }

  setSuspended(flag: boolean): void {
    this.suspended = flag;
  }

  private closeHandleOnly(): void {
    if (this.device) {
      const old = this.device;
      this.device = null;
      try {
        old.removeAllListeners();
        old.close();
      } catch {
        // Ignore close errors if device was already unplugged
      }
    }
  }

  destroy(): void {
    this.destroyed = true;
    if (this.reconnectTimer) {
      clearInterval(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.closeHandleOnly();
  }
}
