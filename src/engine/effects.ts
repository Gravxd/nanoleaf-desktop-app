import type {
  EffectConfig,
  EffectId,
  GradientConfig,
  RgbColor,
  SolidConfig,
} from '../types/lighting';
import {
  clamp,
  compileGradientStops,
  hexToRgb,
  hsvToRgb,
  kelvinToRgb,
  lerpColor,
  sampleCompiledGradient,
  samplePalette,
} from './color';
import { evaluateCircadian } from './circadian';

export interface EffectMeta {
  id: EffectId;
  name: string;
  category: 'Ambient' | 'Vibrant' | 'Kinetic';
  description: string;
  defaultPalette: string[];
}

export const EFFECT_CATALOG: EffectMeta[] = [
  {
    id: 'aurora',
    name: 'Aurora',
    category: 'Ambient',
    description: 'Flowing northern-lights ribbons',
    defaultPalette: ['#00f5a0', '#00d9f5', '#7b2ff7', '#1d4ed8'],
  },
  {
    id: 'rainbow',
    name: 'Rainbow Flow',
    category: 'Vibrant',
    description: 'Silky continuous full-spectrum wave',
    defaultPalette: ['#ff0040', '#ffaa00', '#00ff80', '#00aaff', '#aa00ff'],
  },
  {
    id: 'cyberpunk',
    name: 'Cyberpunk Pulse',
    category: 'Vibrant',
    description: 'High-contrast neon sweeps & glows',
    defaultPalette: ['#ff007f', '#7928ca', '#00f0ff', '#ffbe0b'],
  },
  {
    id: 'breathing',
    name: 'Breathing',
    category: 'Ambient',
    description: 'Calm organic fade cycling colors',
    defaultPalette: ['#3b82f6', '#8b5cf6', '#06b6d4'],
  },
  {
    id: 'fire',
    name: 'Ember Fire',
    category: 'Ambient',
    description: 'Warm flickering flames & coals',
    defaultPalette: ['#ff1e00', '#ff6a00', '#ffc300', '#2b0500'],
  },
  {
    id: 'comet',
    name: 'Meteor Comet',
    category: 'Kinetic',
    description: 'Orbiting light head with luminous tail',
    defaultPalette: ['#00f5d4', '#3a86ff', '#8338ec'],
  },
  {
    id: 'plasma',
    name: 'Plasma',
    category: 'Vibrant',
    description: 'Layered harmonic interference',
    defaultPalette: ['#f72585', '#7209b7', '#3a0ca3', '#4cc9f0'],
  },
  {
    id: 'twinkle',
    name: 'Starfield Twinkle',
    category: 'Ambient',
    description: 'Sparkling stars over deep haze',
    defaultPalette: ['#ffffff', '#38bdf8', '#c084fc', '#0f172a'],
  },
  {
    id: 'chase',
    name: 'Dual Chase',
    category: 'Kinetic',
    description: 'Synchronized racing light segments',
    defaultPalette: ['#00f2fe', '#ff3cac', '#784ba0'],
  },
  {
    id: 'ocean',
    name: 'Deep Ocean',
    category: 'Ambient',
    description: 'Gentle underwater caustic shimmer',
    defaultPalette: ['#03045e', '#0077b6', '#00b4d8', '#90e0ef'],
  },
  {
    id: 'lava',
    name: 'Lava Lamp',
    category: 'Ambient',
    description: 'Slow molten blobs drifting & merging',
    defaultPalette: ['#ff1e56', '#ffac41', '#ff5722', '#26081c'],
  },
  {
    id: 'sunset-drift',
    name: 'Sunset Drift',
    category: 'Ambient',
    description: 'Warm horizon glow with golden waves',
    defaultPalette: ['#ff512f', '#f09819', '#dd2476', '#4a00e0'],
  },
  {
    id: 'scanner',
    name: 'Neon Scanner',
    category: 'Kinetic',
    description: 'Sweeping laser beam bouncing across',
    defaultPalette: ['#ff0055', '#ff6b6b', '#1a0410'],
  },
  {
    id: 'matrix',
    name: 'Matrix Rain',
    category: 'Kinetic',
    description: 'Digital emerald sparks cascading',
    defaultPalette: ['#00ff41', '#008f11', '#003b00', '#020b03'],
  },
  {
    id: 'dual-breathe',
    name: 'Dual-Tone Split',
    category: 'Ambient',
    description: 'Two halves gently breathing in sync',
    defaultPalette: ['#38bdf8', '#f43f5e', '#8b5cf6'],
  },
  {
    id: 'prism',
    name: 'Iridescent Prism',
    category: 'Vibrant',
    description: 'Refracted crystalline pastel shimmer',
    defaultPalette: ['#a855f7', '#38bdf8', '#f472b6', '#34d399'],
  },
];

function hash01(n: number): number {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return x - Math.floor(x);
}

export function renderSolidFrame(
  out: Uint8Array,
  ledCount: number,
  cfg: SolidConfig
): void {
  const col =
    cfg.mode === 'circadian'
      ? evaluateCircadian(cfg.circadian).rgb
      : cfg.mode === 'cct'
        ? kelvinToRgb(cfg.kelvin)
        : hexToRgb(cfg.color);
  for (let i = 0; i < ledCount; i++) {
    const idx = i * 3;
    out[idx] = col.r;
    out[idx + 1] = col.g;
    out[idx + 2] = col.b;
  }
}

export function renderGradientFrame(
  out: Uint8Array,
  ledCount: number,
  cfg: GradientConfig,
  timeSec: number
): void {
  const compiled = compileGradientStops(cfg.stops);
  const speedFactor = (cfg.speed / 100) * 0.45;
  const dir = cfg.reverse ? -1 : 1;
  const animShift = cfg.animate ? timeSec * speedFactor * dir : 0;
  const baseOffset = cfg.offset / 100 + animShift;

  for (let i = 0; i < ledCount; i++) {
    let t = ledCount > 1 ? i / (ledCount - 1) : 0;
    t = (((t + baseOffset) % 1) + 1) % 1;
    if (cfg.mirror) {
      t = t <= 0.5 ? t * 2 : (1 - t) * 2;
    }
    const col = sampleCompiledGradient(compiled, t);
    const idx = i * 3;
    out[idx] = Math.round(col.r);
    out[idx + 1] = Math.round(col.g);
    out[idx + 2] = Math.round(col.b);
  }
}

export function renderEffectFrame(
  out: Uint8Array,
  ledCount: number,
  cfg: EffectConfig,
  timeSec: number
): void {
  const paletteRgb: RgbColor[] =
    cfg.palette.length > 0
      ? cfg.palette.map(hexToRgb)
      : [{ r: 0, g: 245, b: 160 }];

  const speed = 0.15 + (cfg.speed / 100) * 2.4;
  const intensity = clamp(cfg.intensity / 100, 0.05, 1);
  const scale = 0.4 + (cfg.scale / 100) * 2.6;
  const t = timeSec * speed * (cfg.reverse ? -1 : 1);

  for (let i = 0; i < ledCount; i++) {
    const u = ledCount > 1 ? i / (ledCount - 1) : 0;
    let col: RgbColor = { r: 0, g: 0, b: 0 };

    switch (cfg.effectId) {
      case 'rainbow': {
        const hue = ((u * 360 * (0.5 + scale * 0.5) - t * 90) % 360 + 360) % 360;
        col = hsvToRgb(hue, 0.85 + 0.15 * intensity, 1);
        break;
      }

      case 'breathing': {
        const phase = t * 0.9;
        const cycle = (Math.sin(phase) + 1) * 0.5;
        const eased = 0.08 + Math.pow(cycle, 1.8) * 0.92;
        const colorIndex =
          ((phase / (Math.PI * 2)) % paletteRgb.length + paletteRgb.length) %
          paletteRgb.length;
        const base = samplePalette(
          paletteRgb,
          colorIndex / paletteRgb.length + u * 0.15 * (scale - 0.4)
        );
        const lvl = clamp(1 - intensity + intensity * eased, 0.05, 1);
        col = { r: base.r * lvl, g: base.g * lvl, b: base.b * lvl };
        break;
      }

      case 'aurora': {
        const w1 = Math.sin(u * Math.PI * 2 * scale + t * 0.8);
        const w2 = Math.sin(u * Math.PI * 3.5 * scale - t * 0.55 + 1.7);
        const w3 = Math.cos(u * Math.PI * 1.4 * scale + t * 0.35);
        const mix = (w1 * 0.45 + w2 * 0.35 + w3 * 0.2 + 1) * 0.5;
        const base = samplePalette(paletteRgb, mix + t * 0.04);
        const shimmer =
          0.45 + 0.55 * clamp(0.5 + 0.5 * Math.sin(u * 9 - t * 1.4) * intensity, 0, 1);
        col = { r: base.r * shimmer, g: base.g * shimmer, b: base.b * shimmer };
        break;
      }

      case 'fire': {
        const baseHeat = 0.55 + 0.45 * Math.sin(u * Math.PI * 3 * scale + t * 2.1);
        const flicker1 = Math.sin(i * 1.7 + t * 9.5) * 0.5 + 0.5;
        const flicker2 = Math.sin(i * 3.1 - t * 13.0 + hash01(i) * 6.28) * 0.5 + 0.5;
        const heat = clamp(
          (baseHeat * 0.45 + flicker1 * 0.3 + flicker2 * 0.25) * (0.65 + intensity * 0.45),
          0,
          1
        );
        const cDark = paletteRgb[3] ?? { r: 35, g: 5, b: 0 };
        const cRed = paletteRgb[0] ?? { r: 255, g: 30, b: 0 };
        const cOrange = paletteRgb[1] ?? { r: 255, g: 110, b: 0 };
        const cGold = paletteRgb[2] ?? { r: 255, g: 205, b: 20 };

        if (heat < 0.35) {
          col = lerpColor(cDark, cRed, heat / 0.35);
        } else if (heat < 0.72) {
          col = lerpColor(cRed, cOrange, (heat - 0.35) / 0.37);
        } else {
          col = lerpColor(cOrange, cGold, (heat - 0.72) / 0.28);
        }
        break;
      }

      case 'cyberpunk': {
        const pulse = Math.pow(Math.max(0, Math.sin(u * Math.PI * 2 * scale - t * 2.6)), 3);
        const counter = Math.pow(Math.max(0, Math.sin(u * Math.PI * 3 * scale + t * 1.9)), 4);
        const c0 = paletteRgb[0] ?? { r: 255, g: 0, b: 127 };
        const c1 = paletteRgb[1] ?? { r: 121, g: 40, b: 202 };
        const c2 = paletteRgb[2] ?? { r: 0, g: 240, b: 255 };
        const bg = lerpColor(c1, c0, 0.5 + 0.5 * Math.sin(u * 4 + t * 0.4));
        const bgScale = 0.25 + (1 - intensity) * 0.35;
        col = {
          r: clamp(bg.r * bgScale + c0.r * pulse + c2.r * counter, 0, 255),
          g: clamp(bg.g * bgScale + c0.g * pulse + c2.g * counter, 0, 255),
          b: clamp(bg.b * bgScale + c0.b * pulse + c2.b * counter, 0, 255),
        };
        break;
      }

      case 'comet': {
        const count = Math.max(1, Math.round(scale));
        const tailLen = 0.14 + intensity * 0.28;
        let accumR = 0;
        let accumG = 0;
        let accumB = 0;
        for (let c = 0; c < count; c++) {
          const headPos = (((t * 0.35 + c / count) % 1) + 1) % 1;
          let dist = headPos - u;
          if (dist < 0) dist += 1;
          if (dist < tailLen) {
            const glow = Math.pow(1 - dist / tailLen, 2.4);
            const pCol = paletteRgb[c % paletteRgb.length];
            const headWhite = dist < 0.025 ? (1 - dist / 0.025) * 0.65 : 0;
            accumR += pCol.r * glow + 255 * headWhite;
            accumG += pCol.g * glow + 255 * headWhite;
            accumB += pCol.b * glow + 255 * headWhite;
          }
        }
        col = {
          r: clamp(accumR, 0, 255),
          g: clamp(accumG, 0, 255),
          b: clamp(accumB, 0, 255),
        };
        break;
      }

      case 'plasma': {
        const v1 = Math.sin(u * 10 * scale + t * 1.4);
        const v2 = Math.sin((u * 6 * scale - t * 1.1) * 1.5);
        const v3 = Math.sin(Math.sqrt(u * u + 0.15) * 14 * scale + t * 0.9);
        const norm = (v1 + v2 + v3 + 3) / 6;
        const base = samplePalette(paletteRgb, norm + t * 0.06);
        const bright = 0.4 + 0.6 * clamp(norm * intensity + (1 - intensity), 0, 1);
        col = { r: base.r * bright, g: base.g * bright, b: base.b * bright };
        break;
      }

      case 'twinkle': {
        const bg = paletteRgb[paletteRgb.length - 1] ?? { r: 10, g: 18, b: 40 };
        const starSpeed = 1.2 + hash01(i * 1.37) * 2.5;
        const starPhase = hash01(i * 7.13) * Math.PI * 2;
        const spark = Math.pow(Math.max(0, Math.sin(t * starSpeed + starPhase)), 10);
        const starCol = paletteRgb[i % Math.max(1, paletteRgb.length - 1)];
        const sparkleAmt = spark * intensity;
        col = {
          r: clamp(bg.r * 0.35 + starCol.r * sparkleAmt, 0, 255),
          g: clamp(bg.g * 0.35 + starCol.g * sparkleAmt, 0, 255),
          b: clamp(bg.b * 0.35 + starCol.b * sparkleAmt, 0, 255),
        };
        break;
      }

      case 'chase': {
        const segments = Math.max(2, Math.round(scale * 3));
        const pos = (((u * segments - t * 0.9) % 1) + 1) % 1;
        const segIdx = Math.floor(
          (((u * segments - t * 0.9) % segments) + segments) % segments
        );
        const duty = 0.25 + intensity * 0.45;
        const edge = pos < duty ? Math.sin((pos / duty) * Math.PI) : 0;
        const cCol = paletteRgb[segIdx % paletteRgb.length];
        col = {
          r: cCol.r * Math.pow(edge, 0.7),
          g: cCol.g * Math.pow(edge, 0.7),
          b: cCol.b * Math.pow(edge, 0.7),
        };
        break;
      }

      case 'ocean': {
        const caustic1 = Math.sin(u * Math.PI * 4 * scale + t * 0.9) * 0.5 + 0.5;
        const caustic2 = Math.sin(u * Math.PI * 7 * scale - t * 0.65 + 2.1) * 0.5 + 0.5;
        const crest = Math.pow(caustic1 * caustic2, 1.3);
        const base = samplePalette(paletteRgb, 0.15 + crest * 0.75);
        const lum = 0.35 + 0.65 * clamp(crest * intensity + 0.25, 0, 1);
        col = { r: base.r * lum, g: base.g * lum, b: base.b * lum };
        break;
      }

      case 'lava': {
        const b1 = Math.sin(u * Math.PI * 2.2 * scale + t * 0.55);
        const b2 = Math.cos(u * Math.PI * 3.8 * scale - t * 0.42 + 1.3);
        const b3 = Math.sin(u * Math.PI * 1.5 * scale + Math.sin(t * 0.3) * 2.5);
        const blob = clamp((b1 + b2 + b3 + 3) / 6, 0, 1);
        const sharp = Math.pow(blob, 1.1 + intensity * 0.9);
        const bg = paletteRgb[paletteRgb.length - 1] ?? { r: 28, g: 6, b: 20 };
        const hot = samplePalette(paletteRgb.slice(0, Math.max(1, paletteRgb.length - 1)), blob + t * 0.03);
        col = lerpColor(bg, hot, sharp);
        break;
      }

      case 'sunset-drift': {
        const drift = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 * (0.6 + scale * 0.35) + t * 0.45);
        const shimmer = 0.8 + 0.2 * Math.sin(u * 12 - t * 0.9) * intensity;
        const base = samplePalette(paletteRgb, drift * 0.85 + t * 0.025);
        col = { r: base.r * shimmer, g: base.g * shimmer, b: base.b * shimmer };
        break;
      }

      case 'scanner': {
        const scanPos = (Math.sin(t * 1.65) + 1) * 0.5;
        const width = 0.06 + (1.2 - clamp(scale * 0.35, 0.15, 0.9)) * 0.18;
        const dist = Math.abs(u - scanPos);
        const glow = Math.pow(Math.max(0, 1 - dist / width), 2.2);
        const cHead = paletteRgb[0] ?? { r: 255, g: 0, b: 85 };
        const cTrail = paletteRgb[1] ?? { r: 255, g: 107, b: 107 };
        const cBg = paletteRgb[2] ?? { r: 16, g: 4, b: 10 };
        const beam = lerpColor(cTrail, cHead, glow);
        col = {
          r: clamp(cBg.r * 0.4 + beam.r * glow * (0.5 + intensity * 0.6), 0, 255),
          g: clamp(cBg.g * 0.4 + beam.g * glow * (0.5 + intensity * 0.6), 0, 255),
          b: clamp(cBg.b * 0.4 + beam.b * glow * (0.5 + intensity * 0.6), 0, 255),
        };
        break;
      }

      case 'matrix': {
        const drops = Math.max(3, Math.round(scale * 3.5));
        let maxGlow = 0;
        let isHead = 0;
        for (let d = 0; d < drops; d++) {
          const dropSpeed = 0.35 + hash01(d * 5.3) * 0.55;
          const head = (((t * dropSpeed + hash01(d * 11.7)) % 1) + 1) % 1;
          let dist = head - u;
          if (dist < 0) dist += 1;
          const tail = 0.14 + intensity * 0.16;
          if (dist < tail) {
            const g = Math.pow(1 - dist / tail, 2.6);
            if (g > maxGlow) maxGlow = g;
            if (dist < 0.018) isHead = Math.max(isHead, 1 - dist / 0.018);
          }
        }
        const cBright = paletteRgb[0] ?? { r: 0, g: 255, b: 65 };
        const cMid = paletteRgb[1] ?? { r: 0, g: 143, b: 17 };
        const cBg = paletteRgb[3] ?? { r: 2, g: 12, b: 4 };
        const green = lerpColor(cMid, cBright, maxGlow);
        col = {
          r: clamp(cBg.r + green.r * maxGlow + 180 * isHead, 0, 255),
          g: clamp(cBg.g + green.g * maxGlow + 255 * isHead, 0, 255),
          b: clamp(cBg.b + green.b * maxGlow + 180 * isHead, 0, 255),
        };
        break;
      }

      case 'dual-breathe': {
        const cA = paletteRgb[0] ?? { r: 56, g: 189, b: 248 };
        const cB = paletteRgb[1] ?? { r: 244, g: 63, b: 94 };
        const sideMix = clamp((Math.sin(u * Math.PI * 2 + t * 0.25) + 1) * 0.5, 0, 1);
        const breathA = 0.3 + 0.7 * ((Math.sin(t * 1.1) + 1) * 0.5);
        const breathB = 0.3 + 0.7 * ((Math.sin(t * 1.1 + Math.PI) + 1) * 0.5);
        const base = lerpColor(cA, cB, sideMix);
        const env = lerpColor(
          { r: breathA, g: breathA, b: breathA },
          { r: breathB, g: breathB, b: breathB },
          sideMix
        ).r;
        const lvl = clamp(1 - intensity * 0.7 + intensity * 0.7 * env, 0.1, 1);
        col = { r: base.r * lvl, g: base.g * lvl, b: base.b * lvl };
        break;
      }

      case 'prism': {
        const facet = Math.sin(u * Math.PI * 6 * scale + t * 0.75) * 0.5 + 0.5;
        const refract = Math.cos(u * Math.PI * 3.5 * scale - t * 1.15) * 0.5 + 0.5;
        const base = samplePalette(paletteRgb, u * 0.6 + facet * 0.35 + t * 0.08);
        const glint = Math.pow(facet * refract, 3.2) * intensity * 120;
        col = {
          r: clamp(base.r * 0.85 + glint, 0, 255),
          g: clamp(base.g * 0.85 + glint, 0, 255),
          b: clamp(base.b * 0.85 + glint, 0, 255),
        };
        break;
      }
    }

    const idx = i * 3;
    out[idx] = Math.round(clamp(col.r, 0, 255));
    out[idx + 1] = Math.round(clamp(col.g, 0, 255));
    out[idx + 2] = Math.round(clamp(col.b, 0, 255));
  }
}
