import type { CircadianConfig, RgbColor } from '../types/lighting';
import { clamp, kelvinToRgb, rgbToHex } from './color';

export interface CircadianSnapshot {
  hourFloat: number;
  timeLabel: string;
  phaseName: string;
  kelvin: number;
  intensity: number; // 0..1 relative brightness factor
  intensityPercent: number; // 0..100
  rgb: RgbColor;
  hex: string;
}

interface AnchorPoint {
  hour: number;
  warmth: number; // 0 = nightKelvin, 1 = dayKelvin
  level: number; // 0 = minBrightness, 1 = maxBrightness
}

// Smooth 24-hour circadian curve (wraps cleanly at 0h / 24h)
const ANCHORS: AnchorPoint[] = [
  { hour: 0.0, warmth: 0.0, level: 0.0 },
  { hour: 5.0, warmth: 0.0, level: 0.02 },
  { hour: 7.0, warmth: 0.35, level: 0.45 },
  { hour: 9.5, warmth: 0.78, level: 0.84 },
  { hour: 12.5, warmth: 1.0, level: 1.0 },
  { hour: 15.5, warmth: 0.94, level: 0.95 },
  { hour: 18.0, warmth: 0.56, level: 0.74 },
  { hour: 20.5, warmth: 0.22, level: 0.42 },
  { hour: 22.5, warmth: 0.04, level: 0.12 },
  { hour: 24.0, warmth: 0.0, level: 0.0 },
];

function smoothstep(t: number): number {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function phaseForHour(h: number): string {
  if (h < 5.5) return 'Late Night';
  if (h < 8.5) return 'Sunrise';
  if (h < 11.5) return 'Morning';
  if (h < 15.5) return 'Midday Daylight';
  if (h < 18.5) return 'Golden Hour';
  if (h < 21.5) return 'Evening Wind-Down';
  return 'Night Comfort';
}

export function evaluateCircadian(
  cfg: CircadianConfig,
  now: Date = new Date()
): CircadianSnapshot {
  const hours = now.getHours();
  const minutes = now.getMinutes();
  const hourFloat = hours + minutes / 60;

  let a = ANCHORS[0];
  let b = ANCHORS[ANCHORS.length - 1];
  for (let i = 0; i < ANCHORS.length - 1; i++) {
    if (hourFloat >= ANCHORS[i].hour && hourFloat <= ANCHORS[i + 1].hour) {
      a = ANCHORS[i];
      b = ANCHORS[i + 1];
      break;
    }
  }

  const span = Math.max(0.001, b.hour - a.hour);
  const t = smoothstep((hourFloat - a.hour) / span);
  const warmthFactor = a.warmth + (b.warmth - a.warmth) * t;
  const levelFactor = a.level + (b.level - a.level) * t;

  const nightK = clamp(cfg.nightKelvin, 1800, 4000);
  const dayK = clamp(cfg.dayKelvin, 3500, 7000);
  const kelvin = Math.round((nightK + (dayK - nightK) * warmthFactor) / 10) * 10;

  const minB = clamp(cfg.minBrightness, 10, 90);
  const maxB = clamp(cfg.maxBrightness, minB, 100);
  const intensityPercent = cfg.syncBrightness
    ? Math.round(minB + (maxB - minB) * levelFactor)
    : 100;
  const intensity = clamp(intensityPercent / 100, 0.08, 1);

  const baseRgb = kelvinToRgb(kelvin);
  const rgb: RgbColor = {
    r: Math.round(baseRgb.r * intensity),
    g: Math.round(baseRgb.g * intensity),
    b: Math.round(baseRgb.b * intensity),
  };

  const hh = String(hours).padStart(2, '0');
  const mm = String(minutes).padStart(2, '0');

  return {
    hourFloat,
    timeLabel: `${hh}:${mm}`,
    phaseName: phaseForHour(hourFloat),
    kelvin,
    intensity,
    intensityPercent,
    rgb,
    hex: rgbToHex(baseRgb.r, baseRgb.g, baseRgb.b),
  };
}
