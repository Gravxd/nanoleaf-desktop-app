import type { AudioConfig, AudioFrameData, RgbColor } from '../types/lighting';
import { clamp, hexToRgb, hsvToRgb, rgbToHex, samplePalette } from './color';

const NUM_BARS = 32;

interface VibeProfile {
  label: string;
  colors: RgbColor[];
}

const VIBE_PROFILES: Record<string, VibeProfile> = {
  calm: {
    label: 'Ambient Idle',
    colors: ['#14b8a6', '#38bdf8', '#6366f1', '#0ea5e9'].map(hexToRgb),
  },
  deepBass: {
    label: 'Deep Bass',
    colors: ['#e11d48', '#7c3aed', '#4f46e5', '#be185d'].map(hexToRgb),
  },
  warmChill: {
    label: 'Warm & Chill',
    colors: ['#f59e0b', '#fb7185', '#f97316', '#fde047'].map(hexToRgb),
  },
  melodicSynth: {
    label: 'Melodic Synth',
    colors: ['#06b6d4', '#6366f1', '#ec4899', '#38bdf8'].map(hexToRgb),
  },
  airyAmbient: {
    label: 'Airy & Dreamy',
    colors: ['#2dd4bf', '#38bdf8', '#a78bfa', '#818cf8'].map(hexToRgb),
  },
  highEnergy: {
    label: 'High Energy',
    colors: ['#ff4d00', '#f43f5e', '#a855f7', '#00e5ff'].map(hexToRgb),
  },
};

/**
 * Processes real-time 32-band FFT data streamed from our native Windows WASAPI
 * per-process loopback helper, with silky dual-stage envelope smoothing and a
 * slow-moving spectral vibe classifier for dynamic music-matched colors.
 */
export class AudioReactiveEngine {
  private readonly rawBins = new Float32Array(NUM_BARS);
  private readonly smoothBars = new Float32Array(NUM_BARS);
  private readonly bassRing = new Float32Array(40);
  private bassRingIdx = 0;
  private bassRingCount = 0;
  private lastBeatTime = 0;
  private beatPulse = 0;
  private peakHold = 0;
  private wavePhase = 0;
  private ambientHueShift = 0;
  private active = false;
  private errorMsg: string | undefined;

  // Silky long-term musical descriptors (2-4s inertia so colors never flicker)
  private slowBass = 0;
  private slowMid = 0;
  private slowTreble = 0;
  private slowEnergy = 0;
  private slowCentroid = 0.4;
  private beatDensity = 0;
  private currentVibeLabel = 'Ambient Idle';

  // Smoothly crossfaded 4-slot dynamic RGB palette
  private readonly livePalette: RgbColor[] = VIBE_PROFILES.calm.colors.map((c) => ({ ...c }));
  private readonly livePaletteHex: string[] = ['#14b8a6', '#38bdf8', '#6366f1', '#0ea5e9'];

  // Per-LED temporal smoothing buffer for Adaptive Flow (eliminates rapid flicker)
  private prevLedFloat = new Float32Array(0);

  private readonly frameData: AudioFrameData = {
    active: false,
    bins: this.smoothBars,
    bass: 0,
    mid: 0,
    treble: 0,
    energy: 0,
    isBeat: false,
    vibeLabel: 'Ambient Idle',
    activeColors: this.livePaletteHex,
  };

  setStatus(active: boolean, error?: string): void {
    this.active = active;
    this.errorMsg = error;
    if (!active) {
      this.rawBins.fill(0);
      this.smoothBars.fill(0);
      this.peakHold = 0;
      this.beatPulse = 0;
      this.slowBass = 0;
      this.slowMid = 0;
      this.slowTreble = 0;
      this.slowEnergy = 0;
      this.beatDensity = 0;
      this.prevLedFloat.fill(0);
    }
  }

  pushRawBins(bins: Float32Array): void {
    const len = Math.min(NUM_BARS, bins.length);
    for (let i = 0; i < len; i++) {
      this.rawBins[i] = bins[i];
    }
  }

  private pickTargetVibe(): VibeProfile {
    if (this.slowEnergy < 0.055) {
      return VIBE_PROFILES.calm;
    }

    const total = Math.max(0.001, this.slowBass + this.slowMid + this.slowTreble);
    const bassShare = this.slowBass / total;
    const midShare = this.slowMid / total;
    const trebleShare = this.slowTreble / total;

    // High overall energy + active rhythmic pulse -> High Energy / Drop / Rock / EDM
    if (this.slowEnergy > 0.44 && (this.beatDensity > 0.38 || (bassShare > 0.36 && trebleShare > 0.22))) {
      return VIBE_PROFILES.highEnergy;
    }

    // Sub-bass & bass dominant -> Deep Bass / Hip-Hop / Phonk / Trap
    if (bassShare > 0.44 && this.slowCentroid < 0.38) {
      return VIBE_PROFILES.deepBass;
    }

    // Bright, airy, low-bass soundscape -> Airy & Dreamy / Ambient / Classical
    if ((trebleShare > 0.28 || this.slowCentroid > 0.5) && bassShare < 0.34) {
      return VIBE_PROFILES.airyAmbient;
    }

    // Warm vocal/guitar/lo-fi midrange focus -> Warm & Chill
    if (midShare > 0.36 && this.slowEnergy < 0.38) {
      return VIBE_PROFILES.warmChill;
    }

    // Balanced groove with bass + synths + highs -> Melodic Synth / Pop
    return VIBE_PROFILES.melodicSynth;
  }

  render(
    out: Uint8Array,
    ledCount: number,
    cfg: AudioConfig,
    timeSec: number
  ): AudioFrameData {
    if (!this.active) {
      out.fill(0, 0, ledCount * 3);
      this.frameData.active = false;
      this.frameData.bass = 0;
      this.frameData.mid = 0;
      this.frameData.treble = 0;
      this.frameData.energy = 0;
      this.frameData.isBeat = false;
      this.frameData.error = this.errorMsg;
      return this.frameData;
    }

    const smooth = clamp(cfg.smoothing, 0.1, 0.95);
    const sens = clamp(cfg.sensitivity, 0.3, 3.5);
    const bassBoost = clamp(cfg.bassBoost, 0.5, 2.5);

    // Soft attack scales naturally with smoothing (silky blooms at high smoothing, punchy at low)
    const attackAlpha = clamp(1 - smooth * 0.78, 0.16, 0.72);
    const decayKeep = smooth;

    for (let b = 0; b < NUM_BARS; b++) {
      let val = this.rawBins[b] * sens;
      if (b < 7) {
        val *= bassBoost;
      } else if (b > 20) {
        val *= 1.1;
      }
      val = clamp(val, 0, 1);

      const prev = this.smoothBars[b];
      this.smoothBars[b] =
        val > prev ? prev + (val - prev) * attackAlpha : prev * decayKeep + val * (1 - decayKeep);
    }

    let bassSum = 0;
    for (let i = 0; i < 6; i++) bassSum += this.smoothBars[i];
    let midSum = 0;
    for (let i = 6; i < 18; i++) midSum += this.smoothBars[i];
    let trebleSum = 0;
    for (let i = 18; i < NUM_BARS; i++) trebleSum += this.smoothBars[i];

    const bass = clamp(bassSum / 6, 0, 1);
    const mid = clamp(midSum / 12, 0, 1);
    const treble = clamp(trebleSum / (NUM_BARS - 18), 0, 1);
    const energy = clamp(bass * 0.45 + mid * 0.35 + treble * 0.2, 0, 1);

    // Weighted spectral centroid (0 = sub-bass heavy, 1 = bright treble heavy)
    let weightedIdx = 0;
    let totalSpec = 0;
    for (let b = 0; b < NUM_BARS; b++) {
      const v = this.smoothBars[b];
      weightedIdx += v * (b / (NUM_BARS - 1));
      totalSpec += v;
    }
    const instCentroid = totalSpec > 0.02 ? weightedIdx / totalSpec : this.slowCentroid;

    // Peak hold with smooth gravity decay
    if (energy > this.peakHold) {
      this.peakHold = energy;
    } else {
      this.peakHold = Math.max(0, this.peakHold - 0.015);
    }

    // Adaptive rolling beat detector
    this.bassRing[this.bassRingIdx] = bass;
    this.bassRingIdx = (this.bassRingIdx + 1) % this.bassRing.length;
    if (this.bassRingCount < this.bassRing.length) this.bassRingCount++;

    let histSum = 0;
    for (let i = 0; i < this.bassRingCount; i++) histSum += this.bassRing[i];
    const avgBass = histSum / Math.max(1, this.bassRingCount);

    const nowMs = performance.now();
    const isBeat =
      bass > 0.22 && bass > avgBass * 1.24 + 0.045 && nowMs - this.lastBeatTime > 190;

    if (isBeat) {
      this.lastBeatTime = nowMs;
      this.beatPulse = 1;
      this.beatDensity = clamp(this.beatDensity + 0.22, 0, 1);
    } else {
      const beatDecay = cfg.mode === 'adaptive-flow' ? 0.045 : 0.085;
      this.beatPulse = Math.max(0, this.beatPulse - beatDecay);
      this.beatDensity = Math.max(0, this.beatDensity * 0.985);
    }

    // Update slow musical descriptors (~2-3s time constant)
    this.slowBass = this.slowBass * 0.965 + bass * 0.035;
    this.slowMid = this.slowMid * 0.965 + mid * 0.035;
    this.slowTreble = this.slowTreble * 0.965 + treble * 0.035;
    this.slowEnergy = this.slowEnergy * 0.965 + energy * 0.035;
    this.slowCentroid = this.slowCentroid * 0.97 + instCentroid * 0.03;

    // Smoothly morph dynamic vibe palette (~2.5s glide so song transitions feel liquid)
    const targetVibe = this.pickTargetVibe();
    this.currentVibeLabel = targetVibe.label;
    const morphRate = 0.018;
    for (let c = 0; c < 4; c++) {
      const tgt = targetVibe.colors[c % targetVibe.colors.length];
      const cur = this.livePalette[c];
      cur.r += (tgt.r - cur.r) * morphRate;
      cur.g += (tgt.g - cur.g) * morphRate;
      cur.b += (tgt.b - cur.b) * morphRate;
      this.livePaletteHex[c] = rgbToHex(
        Math.round(cur.r),
        Math.round(cur.g),
        Math.round(cur.b)
      );
    }

    this.ambientHueShift = (this.ambientHueShift + 0.22 + energy * 1.2) % 360;
    this.wavePhase += 0.025 + this.slowEnergy * 0.095 + this.beatPulse * 0.045;

    const paletteRgb: RgbColor[] = cfg.dynamicColors
      ? this.livePalette
      : cfg.palette.length > 0
        ? cfg.palette.map(hexToRgb)
        : [{ r: 0, g: 245, b: 212 }];

    const floor = clamp(cfg.minBrightness / 100, 0, 0.45);
    const flashAdd = cfg.beatFlash ? this.beatPulse * 0.28 : 0;

    if (this.prevLedFloat.length !== ledCount * 3) {
      this.prevLedFloat = new Float32Array(ledCount * 3);
    }

    for (let i = 0; i < ledCount; i++) {
      let u = ledCount > 1 ? i / (ledCount - 1) : 0;
      const distCenter = Math.abs(u - 0.5) * 2; // 0 at center, 1 at outer ends
      if (cfg.mirror) {
        u = distCenter;
      }

      let col: RgbColor = { r: 0, g: 0, b: 0 };

      switch (cfg.mode) {
        case 'adaptive-flow': {
          // Layered liquid-light flow:
          // - Bass blooms smoothly from the center outward in the primary vibe hue
          // - Midrange melodies drift as soft silk ribbons in secondary/tertiary hues
          // - Treble adds a subtle iridescent shimmer near the edges (no harsh flashes)
          const slowDrift = timeSec * 0.045 + this.wavePhase * 0.025;
          const waveA = 0.5 + 0.5 * Math.sin(u * Math.PI * 2.1 - this.wavePhase * 0.65);
          const waveB = 0.5 + 0.5 * Math.cos(u * Math.PI * 3.4 + this.wavePhase * 0.45);

          // Smooth bell-shaped bass bloom centered on the strip
          const bassReach = clamp(0.28 + bass * 0.72 + this.beatPulse * 0.14, 0.25, 1.05);
          const bassEnvelope = clamp(1 - Math.pow(distCenter / bassReach, 1.8), 0, 1);

          // Palette lookup drifts slowly with song centroid + wave position
          const palPos = u * 0.55 + waveA * 0.28 + slowDrift;
          const ribbonCol = samplePalette(paletteRgb, palPos);
          const bassCol = paletteRgb[0] ?? ribbonCol;
          const trebleCol = paletteRgb[3] ?? paletteRgb[paletteRgb.length - 1] ?? ribbonCol;

          const bassMix = clamp(bassEnvelope * (0.28 + bass * 0.55), 0, 0.85);
          const trebleSheen = clamp(
            treble * (0.35 + 0.65 * waveB) * (0.35 + 0.65 * distCenter) * 0.55,
            0,
            0.48
          );

          // Blend base ribbon -> bass bloom -> soft treble accent
          const rMix =
            ribbonCol.r * (1 - bassMix) + bassCol.r * bassMix + (trebleCol.r - ribbonCol.r) * trebleSheen * 0.5;
          const gMix =
            ribbonCol.g * (1 - bassMix) + bassCol.g * bassMix + (trebleCol.g - ribbonCol.g) * trebleSheen * 0.5;
          const bMix =
            ribbonCol.b * (1 - bassMix) + bassCol.b * bassMix + (trebleCol.b - ribbonCol.b) * trebleSheen * 0.5;

          // Smooth idle breathing when silent; rich luminous presence when music plays
          const idleBreath = 0.85 + 0.15 * Math.sin(timeSec * 0.9 + u * Math.PI);
          const dynamicLum =
            energy * 0.55 +
            bass * bassEnvelope * 0.36 +
            mid * waveA * 0.24 +
            treble * waveB * 0.16 +
            flashAdd * 0.45;
          const lum = clamp(
            Math.max(floor * idleBreath, floor + dynamicLum * (1 - floor)),
            0,
            1
          );

          col = {
            r: clamp(rMix * lum, 0, 255),
            g: clamp(gMix * lum, 0, 255),
            b: clamp(bMix * lum, 0, 255),
          };
          break;
        }

        case 'spectrum': {
          const barPos = u * (NUM_BARS - 1);
          const b0 = Math.floor(barPos);
          const b1 = Math.min(NUM_BARS - 1, b0 + 1);
          const frac = barPos - b0;
          const level = this.smoothBars[b0] * (1 - frac) + this.smoothBars[b1] * frac;
          const lum = clamp(floor + Math.pow(level, 1.12) * (1 - floor) + flashAdd * 0.45, 0, 1);
          const base = samplePalette(paletteRgb, u + timeSec * 0.03);
          col = { r: base.r * lum, g: base.g * lum, b: base.b * lum };
          break;
        }

        case 'center-out': {
          const reach = clamp(bass * 0.72 + energy * 0.45, 0, 1.05);
          const edge = clamp((reach - distCenter) * 6.5 + 0.5, 0, 1);
          const base = samplePalette(paletteRgb, distCenter * 0.85 + timeSec * 0.04);
          const lum = clamp(floor + edge * (0.65 + energy * 0.35) + flashAdd * edge, 0, 1);
          col = { r: base.r * lum, g: base.g * lum, b: base.b * lum };
          break;
        }

        case 'bass-pulse': {
          const base = samplePalette(paletteRgb, u * 0.5 + timeSec * 0.05);
          const sparkle =
            treble > 0.24
              ? Math.pow(Math.max(0, Math.sin(i * 1.6 + timeSec * 8)), 6) * treble * 0.7
              : 0;
          const lum = clamp(floor + Math.pow(bass, 1.1) * (1 - floor) + flashAdd, 0, 1);
          col = {
            r: clamp(base.r * lum + 255 * sparkle, 0, 255),
            g: clamp(base.g * lum + 255 * sparkle, 0, 255),
            b: clamp(base.b * lum + 255 * sparkle, 0, 255),
          };
          break;
        }

        case 'freq-split': {
          const cBass = paletteRgb[0] ?? { r: 255, g: 0, b: 110 };
          const cMid = paletteRgb[1] ?? { r: 131, g: 56, b: 236 };
          const cTreble = paletteRgb[2] ?? { r: 0, g: 245, b: 212 };

          let zoneCol: RgbColor;
          let zoneEnergy: number;
          if (u < 0.33) {
            zoneCol = cBass;
            zoneEnergy = bass;
          } else if (u < 0.66) {
            zoneCol = cMid;
            zoneEnergy = mid;
          } else {
            zoneCol = cTreble;
            zoneEnergy = treble;
          }
          const lum = clamp(floor + Math.pow(zoneEnergy, 1.1) * (1 - floor) + flashAdd * 0.35, 0, 1);
          col = { r: zoneCol.r * lum, g: zoneCol.g * lum, b: zoneCol.b * lum };
          break;
        }

        case 'beat-strobe': {
          const wave = 0.5 + 0.5 * Math.sin(u * Math.PI * 2 + timeSec * 1.5);
          const base = samplePalette(paletteRgb, wave * 0.6 + this.beatPulse * 0.4);
          const punch = Math.pow(this.beatPulse, 1.4);
          const lum = clamp(floor + energy * 0.4 + punch * 0.85, 0, 1);
          const whiteHit = punch * (cfg.beatFlash ? 95 : 0);
          col = {
            r: clamp(base.r * lum + whiteHit, 0, 255),
            g: clamp(base.g * lum + whiteHit, 0, 255),
            b: clamp(base.b * lum + whiteHit, 0, 255),
          };
          break;
        }

        case 'ambient-glow': {
          const hue = (this.ambientHueShift + u * 85) % 360;
          const hsvCol = hsvToRgb(hue, 0.82, 1);
          const lum = clamp(Math.max(floor, 0.16) + energy * 0.72 + flashAdd * 0.2, 0, 1);
          col = { r: hsvCol.r * lum, g: hsvCol.g * lum, b: hsvCol.b * lum };
          break;
        }

        case 'vu-peak': {
          const fill = clamp((energy * 1.12 - u) * 14 + 0.5, 0, 1);
          const isPeakDot = Math.abs(u - this.peakHold) < 0.025 && this.peakHold > 0.08;
          const base = samplePalette(paletteRgb, u * 0.9);
          if (isPeakDot) {
            col = { r: 255, g: 255, b: 255 };
          } else {
            const lum = clamp(floor + fill * (0.7 + energy * 0.3), 0, 1);
            col = { r: base.r * lum, g: base.g * lum, b: base.b * lum };
          }
          break;
        }

        case 'liquid-wave': {
          const ripple = Math.sin(u * Math.PI * 4 - this.wavePhase) * 0.5 + 0.5;
          const base = samplePalette(paletteRgb, u * 0.7 + this.wavePhase * 0.06);
          const lum = clamp(floor + (0.28 + ripple * 0.72) * (0.22 + energy * 0.82) + flashAdd * 0.4, 0, 1);
          col = { r: base.r * lum, g: base.g * lum, b: base.b * lum };
          break;
        }
      }

      const idx = i * 3;
      if (cfg.mode === 'adaptive-flow') {
        // Temporal liquid glide per LED so rapid transients dissolve into plush swells
        const glide = clamp(1 - smooth * 0.82, 0.12, 0.45);
        this.prevLedFloat[idx] += (col.r - this.prevLedFloat[idx]) * glide;
        this.prevLedFloat[idx + 1] += (col.g - this.prevLedFloat[idx + 1]) * glide;
        this.prevLedFloat[idx + 2] += (col.b - this.prevLedFloat[idx + 2]) * glide;
        out[idx] = Math.round(clamp(this.prevLedFloat[idx], 0, 255));
        out[idx + 1] = Math.round(clamp(this.prevLedFloat[idx + 1], 0, 255));
        out[idx + 2] = Math.round(clamp(this.prevLedFloat[idx + 2], 0, 255));
      } else {
        out[idx] = Math.round(clamp(col.r, 0, 255));
        out[idx + 1] = Math.round(clamp(col.g, 0, 255));
        out[idx + 2] = Math.round(clamp(col.b, 0, 255));
      }
    }

    this.frameData.active = true;
    this.frameData.bass = bass;
    this.frameData.mid = mid;
    this.frameData.treble = treble;
    this.frameData.energy = energy;
    this.frameData.isBeat = isBeat;
    this.frameData.vibeLabel = this.currentVibeLabel;
    this.frameData.activeColors = cfg.dynamicColors ? this.livePaletteHex : cfg.palette;
    this.frameData.error = undefined;
    return this.frameData;
  }
}
