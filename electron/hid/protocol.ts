export const NANOLEAF_VID = 0x37fa;
export const NANOLEAF_PIDS = {
  PEGBOARD_DOCK: 0x8201,
  PC_SCREEN_MIRROR_LS: 0x8202,
} as const;

export const SUPPORTED_PIDS: ReadonlySet<number> = new Set([
  NANOLEAF_PIDS.PEGBOARD_DOCK,
  NANOLEAF_PIDS.PC_SCREEN_MIRROR_LS,
]);

export const DEFAULT_LED_COUNT: Record<number, number> = {
  [NANOLEAF_PIDS.PEGBOARD_DOCK]: 64,
  [NANOLEAF_PIDS.PC_SCREEN_MIRROR_LS]: 75,
};

export const CMD = {
  SET_FRAME: 0x02,
  GET_LENGTH: 0x03,
  GET_POWER: 0x06,
  GET_BRIGHTNESS: 0x08,
  GET_FIRMWARE: 0x0a,
  GET_HARDWARE: 0x0b,
  GET_MODEL: 0x0c,
  BUTTON_EVENT: 0x85,
} as const;

export interface ParsedButtonEvent {
  button: 'power' | 'scene';
  gesture: 'single' | 'double' | 'long';
}

const HID_CHUNK_SIZE = 64;

/**
 * Reusable zero-allocation HID frame encoder for a given LED count.
 * Pre-allocates the exact 65-byte report buffers so streaming frames generates zero GC garbage.
 */
export class HidFrameEncoder {
  readonly ledCount: number;
  private readonly payload: Uint8Array;
  private readonly reports: Buffer[];

  constructor(ledCount: number) {
    this.ledCount = ledCount;
    const dataLen = ledCount * 3;
    const totalLen = dataLen + 3;
    this.payload = new Uint8Array(totalLen);
    this.payload[0] = CMD.SET_FRAME;
    this.payload[1] = (dataLen >> 8) & 0xff;
    this.payload[2] = dataLen & 0xff;

    const numChunks = Math.ceil(totalLen / HID_CHUNK_SIZE);
    this.reports = [];
    for (let c = 0; c < numChunks; c++) {
      const start = c * HID_CHUNK_SIZE;
      const chunkLen = Math.min(HID_CHUNK_SIZE, totalLen - start);
      const buf = Buffer.alloc(chunkLen + 1);
      buf[0] = 0x00; // HID Report ID 0x00
      this.reports.push(buf);
    }
  }

  encodeRgb(rgbBytes: Uint8Array): Buffer[] {
    let dst = 3;
    for (let i = 0; i < this.ledCount; i++) {
      const src = i * 3;
      const r = src < rgbBytes.length ? rgbBytes[src] : 0;
      const g = src + 1 < rgbBytes.length ? rgbBytes[src + 1] : 0;
      const b = src + 2 < rgbBytes.length ? rgbBytes[src + 2] : 0;
      // Nanoleaf PC Screen Mirror Lightstrip uses GRB wire order
      this.payload[dst++] = g;
      this.payload[dst++] = r;
      this.payload[dst++] = b;
    }
    return this.packReports();
  }

  encodeBlackout(): Buffer[] {
    this.payload.fill(0, 3);
    return this.packReports();
  }

  private packReports(): Buffer[] {
    for (let c = 0; c < this.reports.length; c++) {
      const start = c * HID_CHUNK_SIZE;
      const report = this.reports[c];
      const chunkLen = report.length - 1;
      for (let i = 0; i < chunkLen; i++) {
        report[i + 1] = this.payload[start + i];
      }
    }
    return this.reports;
  }
}

export function buildQueryReport(cmdId: number): number[] {
  return [0x00, cmdId, 0x00, 0x00];
}

export function parseQueryResponse(
  cmdId: number,
  expectedBytes: number,
  raw: Buffer | Uint8Array | number[]
): Uint8Array | null {
  if (!raw || raw.length < 4 + expectedBytes) return null;
  if (raw[0] !== cmdId + 128) return null;
  const respLen = ((raw[1] ?? 0) << 8) | (raw[2] ?? 0);
  if (respLen !== expectedBytes + 1) return null;
  if (raw[3] !== 0) return null;
  return Uint8Array.from(raw.slice(4, 4 + expectedBytes));
}

export function parseButtonReport(raw: Buffer | Uint8Array): ParsedButtonEvent[] {
  if (!raw || raw.length < 5 || raw[0] !== CMD.BUTTON_EVENT) return [];

  const events: ParsedButtonEvent[] = [];
  const pairs: Array<[number | undefined, number | undefined]> = [
    [raw[3], raw[4]],
    [raw[5], raw[6]],
  ];

  for (const [btnId, gestureId] of pairs) {
    if (btnId === undefined || gestureId === undefined || gestureId === 0) continue;
    const button = btnId === 0 ? 'power' : btnId === 1 ? 'scene' : null;
    const gesture =
      gestureId === 1 ? 'single' : gestureId === 2 ? 'double' : gestureId === 3 ? 'long' : null;
    if (button && gesture) {
      events.push({ button, gesture });
    }
  }

  return events;
}
