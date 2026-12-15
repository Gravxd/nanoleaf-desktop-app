import type { ColorCalibration, GradientStop, RgbColor } from '../types/lighting';

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function hexToRgb(hex: string): RgbColor {
  const clean = hex.replace('#', '').trim();
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0');
  const num = Number.parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(num)) return { r: 0, g: 0, b: 0 };
  return {
    r: (num >> 16) & 0xff,
    g: (num >> 8) & 0xff,
    b: num & 0xff,
  };
}

export function rgbToHex(r: number, g: number, b: number): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hsvToRgb(h: number, s: number, v: number): RgbColor {
  const hh = ((h % 360) + 360) % 360;
  const ss = clamp(s, 0, 1);
  const vv = clamp(v, 0, 1);
  const c = vv * ss;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = vv - c;
  let r = 0;
  let g = 0;
  let b = 0;

  if (hh < 60) {
    r = c;
    g = x;
  } else if (hh < 120) {
    r = x;
    g = c;
  } else if (hh < 180) {
    g = c;
    b = x;
  } else if (hh < 240) {
    g = x;
    b = c;
  } else if (hh < 300) {
    r = x;
    b = c;
  } else {
    r = c;
    b = x;
  }

  return {
    r: Math.round((r + m) * 255),
    g: Math.round((g + m) * 255),
    b: Math.round((b + m) * 255),
  };
}

/**
 * Tanner Helland approximation for color temperature (1800K - 7000K) to RGB.
 */
export function kelvinToRgb(kelvin: number): RgbColor {
  const temp = clamp(kelvin, 1000, 12000) / 100;
  let r: number;
  let g: number;
  let b: number;

  if (temp <= 66) {
    r = 255;
    g = 99.4708025861 * Math.log(temp) - 161.1195681661;
    b = temp <= 19 ? 0 : 138.5177312231 * Math.log(temp - 10) - 305.0447927307;
  } else {
    r = 329.698727446 * Math.pow(temp - 60, -0.1332047592);
    g = 288.1221695283 * Math.pow(temp - 60, -0.0755148492);
    b = 255;
  }

  return {
    r: Math.round(clamp(r, 0, 255)),
    g: Math.round(clamp(g, 0, 255)),
    b: Math.round(clamp(b, 0, 255)),
  };
}

export function lerpColor(a: RgbColor, b: RgbColor, t: number): RgbColor {
  const k = clamp(t, 0, 1);
  return {
    r: a.r + (b.r - a.r) * k,
    g: a.g + (b.g - a.g) * k,
    b: a.b + (b.b - a.b) * k,
  };
}

export function samplePalette(paletteRgb: RgbColor[], t: number): RgbColor {
  if (paletteRgb.length === 0) return { r: 255, g: 255, b: 255 };
  if (paletteRgb.length === 1) return paletteRgb[0];
  const wrapped = ((t % 1) + 1) % 1;
  const scaled = wrapped * paletteRgb.length;
  const idx = Math.floor(scaled) % paletteRgb.length;
  const next = (idx + 1) % paletteRgb.length;
  return lerpColor(paletteRgb[idx], paletteRgb[next], scaled - Math.floor(scaled));
}

export interface CompiledStop {
  position: number;
  rgb: RgbColor;
}

export function compileGradientStops(stops: GradientStop[]): CompiledStop[] {
  return [...stops]
    .sort((a, b) => a.position - b.position)
    .map((s) => ({ position: s.position, rgb: hexToRgb(s.color) }));
}

export function sampleCompiledGradient(sorted: CompiledStop[], position01: number): RgbColor {
  if (sorted.length === 0) return { r: 255, g: 255, b: 255 };
  const pct = clamp(position01 * 100, 0, 100);

  if (pct <= sorted[0].position) return sorted[0].rgb;
  const last = sorted[sorted.length - 1];
  if (pct >= last.position) return last.rgb;

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (pct >= a.position && pct <= b.position) {
      const span = Math.max(b.position - a.position, 0.0001);
      return lerpColor(a.rgb, b.rgb, (pct - a.position) / span);
    }
  }

  return sorted[0].rgb;
}

export interface OutputLut {
  r: Uint8Array;
  g: Uint8Array;
  b: Uint8Array;
}

/**
 * Precomputes 256-entry RGB lookup tables so per-frame gamma + brightness + white-balance
 * calibration is a pure O(1) table lookup with zero Math.pow() calls per frame.
 */
export function buildOutputLut(brightnessPct: number, cal: ColorCalibration): OutputLut {
  const r = new Uint8Array(256);
  const g = new Uint8Array(256);
  const b = new Uint8Array(256);

  const bScale = clamp(brightnessPct, 0, 100) / 100;
  const gamma = clamp(cal.gamma, 0.8, 3.0);
  const floor = clamp(cal.minOutputFloor, 0, 20);

  const compute = (val: number, gain: number): number => {
    if (val <= 0 || bScale <= 0) return 0;
    const norm = Math.pow((val / 255) * bScale, gamma) * gain;
    const clamped = clamp(norm, 0, 1);
    if (clamped <= 0.001) return 0;
    return Math.round(floor + clamped * (255 - floor));
  };

  for (let i = 1; i < 256; i++) {
    r[i] = compute(i, cal.redGain);
    g[i] = compute(i, cal.greenGain);
    b[i] = compute(i, cal.blueGain);
  }

  return { r, g, b };
}

export function applyOutputLut(rawRgb: Uint8Array, outRgb: Uint8Array, lut: OutputLut): void {
  const { r: rLut, g: gLut, b: bLut } = lut;
  for (let i = 0; i < rawRgb.length; i += 3) {
    const rv = rawRgb[i];
    const gv = rawRgb[i + 1];
    const bv = rawRgb[i + 2];
    if (rv === 0 && gv === 0 && bv === 0) {
      outRgb[i] = 0;
      outRgb[i + 1] = 0;
      outRgb[i + 2] = 0;
    } else {
      outRgb[i] = rLut[rv];
      outRgb[i + 1] = gLut[gv];
      outRgb[i + 2] = bLut[bv];
    }
  }
}
