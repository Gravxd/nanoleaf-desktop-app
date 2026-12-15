import type { AudioConfig, AudioFrameData, RgbColor } from '../types/lighting';
import { clamp, hexToRgb, hsvToRgb, samplePalette } from './color';

const NUM_BARS = 32;

/**
 * Processes real-time 32-band FFT data streamed from our native Windows WASAPI
 * per-process loopback helper (supports All System Audio or any specific app/game).
 */
export class AudioReactiveEngine {
  private readonly rawBins = new Float32Array(NUM_BARS);
  private readonly smoothBars = new Float32Array(NUM_BARS);
  private readonly bassRing = new Float32Array(36);
  private bassRingIdx = 0;
  private bassRingCount = 0;
  private lastBeatTime = 0;
  private beatPulse = 0;
  private peakHold = 0;
  private wavePhase = 0;
  private ambientHueShift = 0;
  private active = false;
  private errorMsg: string | undefined;

  private readonly frameData: AudioFrameData = {
    active: false,
    bins: this.smoothBars,
    bass: 0,
    mid: 0,
    treble: 0,
    energy: 0,
    isBeat: false,
  };

  setStatus(active: boolean, error?: string): void {
    this.active = active;
    this.errorMsg = error;
    if (!active) {
      this.rawBins.fill(0);
      this.smoothBars.fill(0);
      this.peakHold = 0;
      this.beatPulse = 0;
    }
  }

  pushRawBins(bins: Float32Array): void {
    const len = Math.min(NUM_BARS, bins.length);
    for (let i = 0; i < len; i++) {
      this.rawBins[i] = bins[i];
    }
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

    const smooth = clamp(cfg.smoothing, 0.1, 0.93);
    const sens = clamp(cfg.sensitivity, 0.3, 3.5);
    const bassBoost = clamp(cfg.bassBoost, 0.5, 2.5);

    for (let b = 0; b < NUM_BARS; b++) {
      let val = this.rawBins[b] * sens;
      if (b < 7) {
        val *= bassBoost;
      } else if (b > 20) {
        val *= 1.15;
      }
      val = clamp(val, 0, 1);

      const prev = this.smoothBars[b];
      this.smoothBars[b] =
        val > prev ? prev + (val - prev) * 0.72 : prev * smooth + val * (1 - smooth);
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

    // Peak hold with smooth gravity decay
    if (energy > this.peakHold) {
      this.peakHold = energy;
    } else {
      this.peakHold = Math.max(0, this.peakHold - 0.018);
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
      bass > 0.2 && bass > avgBass * 1.26 + 0.045 && nowMs - this.lastBeatTime > 165;

    if (isBeat) {
      this.lastBeatTime = nowMs;
      this.beatPulse = 1;
    } else {
      this.beatPulse = Math.max(0, this.beatPulse - 0.1);
    }

    this.ambientHueShift = (this.ambientHueShift + 0.35 + energy * 1.9) % 360;
    this.wavePhase += 0.04 + energy * 0.22 + this.beatPulse * 0.14;

    const paletteRgb: RgbColor[] =
      cfg.palette.length > 0
        ? cfg.palette.map(hexToRgb)
        : [{ r: 0, g: 245, b: 212 }];

    const floor = clamp(cfg.minBrightness / 100, 0, 0.45);
    const flashAdd = cfg.beatFlash ? this.beatPulse * 0.35 : 0;

    for (let i = 0; i < ledCount; i++) {
      let u = ledCount > 1 ? i / (ledCount - 1) : 0;
      if (cfg.mirror) {
        u = Math.abs(u - 0.5) * 2;
      }

      let col: RgbColor = { r: 0, g: 0, b: 0 };

      switch (cfg.mode) {
        case 'spectrum': {
          const barPos = u * (NUM_BARS - 1);
          const b0 = Math.floor(barPos);
          const b1 = Math.min(NUM_BARS - 1, b0 + 1);
          const frac = barPos - b0;
          const level = this.smoothBars[b0] * (1 - frac) + this.smoothBars[b1] * frac;
          const lum = clamp(floor + Math.pow(level, 1.15) * (1 - floor) + flashAdd * 0.5, 0, 1);
          const base = samplePalette(paletteRgb, u + timeSec * 0.03);
          col = { r: base.r * lum, g: base.g * lum, b: base.b * lum };
          break;
        }

        case 'center-out': {
          const distFromCenter = Math.abs((ledCount > 1 ? i / (ledCount - 1) : 0) - 0.5) * 2;
          const reach = clamp(bass * 0.72 + energy * 0.45, 0, 1.05);
          const edge = clamp((reach - distFromCenter) * 7.5 + 0.5, 0, 1);
          const base = samplePalette(paletteRgb, distFromCenter * 0.85 + timeSec * 0.04);
          const lum = clamp(floor + edge * (0.65 + energy * 0.35) + flashAdd * edge, 0, 1);
          col = { r: base.r * lum, g: base.g * lum, b: base.b * lum };
          break;
        }

        case 'bass-pulse': {
          const base = samplePalette(paletteRgb, u * 0.5 + timeSec * 0.05);
          const sparkle =
            treble > 0.22
              ? Math.pow(Math.max(0, Math.sin(i * 1.9 + timeSec * 12)), 6) * treble * 0.85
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
          const lum = clamp(floor + Math.pow(zoneEnergy, 1.1) * (1 - floor) + flashAdd * 0.4, 0, 1);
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
          const hsvCol = hsvToRgb(hue, 0.85, 1);
          const lum = clamp(Math.max(floor, 0.16) + energy * 0.72 + flashAdd * 0.25, 0, 1);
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
          const ripple = Math.sin(u * Math.PI * 5 - this.wavePhase) * 0.5 + 0.5;
          const base = samplePalette(paletteRgb, u * 0.7 + this.wavePhase * 0.08);
          const lum = clamp(floor + (0.25 + ripple * 0.75) * (0.2 + energy * 0.85) + flashAdd * 0.5, 0, 1);
          col = { r: base.r * lum, g: base.g * lum, b: base.b * lum };
          break;
        }
      }

      const idx = i * 3;
      out[idx] = Math.round(clamp(col.r, 0, 255));
      out[idx + 1] = Math.round(clamp(col.g, 0, 255));
      out[idx + 2] = Math.round(clamp(col.b, 0, 255));
    }

    this.frameData.active = true;
    this.frameData.bass = bass;
    this.frameData.mid = mid;
    this.frameData.treble = treble;
    this.frameData.energy = energy;
    this.frameData.isBeat = isBeat;
    this.frameData.error = undefined;
    return this.frameData;
  }
}
