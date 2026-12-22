import React, { useEffect, useState } from 'react';
import { Clock, Palette, Sun, Sunrise } from 'lucide-react';
import type { SolidConfig } from '../types/lighting';
import { kelvinToRgb, rgbToHex } from '../engine/color';
import { evaluateCircadian } from '../engine/circadian';

interface SolidPanelProps {
  config: SolidConfig;
  onChange: (next: SolidConfig) => void;
}

const QUICK_SWATCHES = [
  '#ff2a55',
  '#ff6b2b',
  '#ffbe0b',
  '#22c55e',
  '#00f5d4',
  '#38bdf8',
  '#5b8cff',
  '#8b5cf6',
  '#ec4899',
  '#ffffff',
];

const KELVIN_PRESETS = [
  { label: 'Candle', k: 2000 },
  { label: 'Warm', k: 2700 },
  { label: 'Soft White', k: 3400 },
  { label: 'Neutral', k: 4500 },
  { label: 'Daylight', k: 5600 },
  { label: 'Cool Sky', k: 6800 },
];

export const SolidPanel: React.FC<SolidPanelProps> = ({ config, onChange }) => {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    if (config.mode !== 'circadian') return;
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(t);
  }, [config.mode]);

  const circadianSnap = evaluateCircadian(config.circadian, now);

  const previewHex =
    config.mode === 'cct'
      ? (() => {
          const c = kelvinToRgb(config.kelvin);
          return rgbToHex(c.r, c.g, c.b);
        })()
      : config.mode === 'circadian'
        ? circadianSnap.hex
        : config.color;

  const updateCircadian = (patch: Partial<SolidConfig['circadian']>) => {
    onChange({
      ...config,
      circadian: {
        ...config.circadian,
        ...patch,
      },
    });
  };

  const markerPct = (circadianSnap.hourFloat / 24) * 100;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="font-brand text-lg text-white">Solid Color &amp; White</h2>
          <p className="text-[13px] text-zinc-300">
            {config.mode === 'circadian'
              ? 'Follows real local time — smoothly shifts warmth and intensity from sunrise to night'
              : 'Static ambient lighting with zero USB background traffic once set'}
          </p>
        </div>

        <div className="inline-flex rounded-xl theme-card p-1 gap-1 flex-wrap">
          <button
            onClick={() => onChange({ ...config, mode: 'rgb' })}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-semibold transition ${
              config.mode === 'rgb' ? 'theme-pill-active' : 'text-zinc-300 hover:text-white'
            }`}
          >
            <Palette className="w-4 h-4" />
            RGB Color
          </button>
          <button
            onClick={() => onChange({ ...config, mode: 'cct' })}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-semibold transition ${
              config.mode === 'cct'
                ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            <Sun className="w-4 h-4" />
            White Temp
          </button>
          <button
            onClick={() => onChange({ ...config, mode: 'circadian' })}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-[13px] font-semibold transition ${
              config.mode === 'circadian'
                ? 'bg-sky-500/20 text-sky-200 border border-sky-400/40'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            <Sunrise className="w-4 h-4" />
            Real-Time Sync
          </button>
        </div>
      </div>

      {config.mode === 'rgb' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="rounded-2xl theme-card p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-[15px] font-bold text-white">Pick a Color</h3>
              <span className="font-mono text-[13px] uppercase text-zinc-300">{config.color}</span>
            </div>

            <div className="flex items-center gap-4">
              <label className="relative w-24 h-24 rounded-2xl overflow-hidden border-2 border-white/20 cursor-pointer shrink-0 shadow-lg">
                <input
                  type="color"
                  value={config.color}
                  onChange={(e) => onChange({ ...config, color: e.target.value })}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
                <div className="w-full h-full" style={{ backgroundColor: config.color }} />
              </label>

              <div className="flex-1 space-y-2">
                <label className="block text-[13px] font-medium text-zinc-300">Hex Code</label>
                <input
                  type="text"
                  value={config.color}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (/^#[0-9a-fA-F]{0,6}$/.test(v)) {
                      onChange({ ...config, color: v });
                    }
                  }}
                  className="w-full rounded-xl bg-black/40 border border-white/12 px-3.5 py-2 font-mono text-sm text-white focus:outline-none focus:border-white/40"
                />
                <p className="text-[13px] text-zinc-400">
                  Click the swatch to open the full color picker or paste any hex code.
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl theme-card p-5 space-y-4">
            <h3 className="text-[15px] font-bold text-white">Quick Swatches</h3>
            <div className="grid grid-cols-5 gap-3">
              {QUICK_SWATCHES.map((hex) => (
                <button
                  key={hex}
                  onClick={() => onChange({ ...config, color: hex })}
                  className={`h-11 rounded-xl border transition transform hover:scale-105 ${
                    config.color.toLowerCase() === hex.toLowerCase()
                      ? 'border-white ring-2 ring-white/50'
                      : 'border-white/15'
                  }`}
                  style={{ backgroundColor: hex }}
                  title={hex}
                />
              ))}
            </div>
          </div>
        </div>
      ) : config.mode === 'cct' ? (
        <div className="rounded-2xl theme-card p-5 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="text-[15px] font-bold text-white">Color Temperature</h3>
              <p className="text-[13px] text-zinc-300 mt-0.5">
                Tune from warm amber bias lighting to crisp daylight white
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div
                className="w-9 h-9 rounded-xl border border-white/20"
                style={{ backgroundColor: previewHex }}
              />
              <span className="font-mono text-lg font-bold text-amber-200">{config.kelvin}K</span>
            </div>
          </div>

          <div className="space-y-2.5">
            <div
              className="h-3.5 rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, #ff7b1c 0%, #ffb56b 35%, #fff2df 65%, #cfe7ff 100%)',
              }}
            />
            <input
              type="range"
              min={1800}
              max={7000}
              step={50}
              value={config.kelvin}
              onChange={(e) => onChange({ ...config, kelvin: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2.5">
            {KELVIN_PRESETS.map((p) => (
              <button
                key={p.k}
                onClick={() => onChange({ ...config, kelvin: p.k })}
                className={`px-3 py-2.5 rounded-xl text-[13px] font-semibold border transition ${
                  Math.abs(config.kelvin - p.k) < 120
                    ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                    : 'bg-white/[0.04] border-white/10 text-zinc-200 hover:bg-white/[0.08]'
                }`}
              >
                <div>{p.label}</div>
                <div className="text-xs text-zinc-400 mt-0.5">{p.k}K</div>
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Live Time-of-Day Curve & Readout */}
          <div className="rounded-2xl theme-card p-5 space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div className="flex items-center gap-3">
                <div
                  className="w-11 h-11 rounded-xl border border-white/20 shadow-lg shrink-0"
                  style={{
                    backgroundColor: circadianSnap.hex,
                    opacity: Math.max(0.35, circadianSnap.intensity),
                  }}
                />
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-[15px] font-bold text-white">
                      {circadianSnap.phaseName}
                    </h3>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-white/8 border border-white/10 text-zinc-200">
                      <Clock className="w-3 h-3 text-sky-300" />
                      {circadianSnap.timeLabel}
                    </span>
                  </div>
                  <p className="text-[13px] text-zinc-400 mt-0.5">
                    Updates automatically in the background as the day progresses
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-4">
                <div className="text-right">
                  <div className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
                    Warmth
                  </div>
                  <div className="font-mono text-base font-bold text-amber-200">
                    {circadianSnap.kelvin}K
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] uppercase tracking-wider text-zinc-400 font-semibold">
                    Intensity
                  </div>
                  <div className="font-mono text-base font-bold text-sky-200">
                    {circadianSnap.intensityPercent}%
                  </div>
                </div>
              </div>
            </div>

            {/* 24-hour gradient bar with live marker */}
            <div className="space-y-1.5 pt-1">
              <div className="relative h-4 rounded-full overflow-visible">
                <div
                  className="w-full h-full rounded-full border border-white/10"
                  style={{
                    background:
                      'linear-gradient(90deg, #5c2808 0%, #6e310a 20%, #f59e0b 32%, #fef3c7 45%, #dbeafe 54%, #fef3c7 66%, #f97316 78%, #7c2d12 90%, #5c2808 100%)',
                  }}
                />
                <div
                  className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-4 h-6 rounded-full bg-white border-2 border-slate-950 shadow-[0_0_10px_rgba(255,255,255,0.85)]"
                  style={{ left: `${markerPct}%` }}
                  title={`Current local time: ${circadianSnap.timeLabel}`}
                />
              </div>
              <div className="flex justify-between text-[11px] font-mono text-zinc-400 px-0.5">
                <span>00:00</span>
                <span>06:00 Dawn</span>
                <span>12:00 Noon</span>
                <span>18:00 Sunset</span>
                <span>24:00</span>
              </div>
            </div>
          </div>

          {/* Circadian Tuning Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-2xl theme-card p-5 space-y-4">
              <h3 className="text-[15px] font-bold text-white">Warmth Range</h3>

              <div className="space-y-1.5">
                <div className="flex justify-between text-[13px] text-zinc-300">
                  <span>Daytime Peak (Noon)</span>
                  <span className="font-mono text-sky-200">{config.circadian.dayKelvin}K</span>
                </div>
                <input
                  type="range"
                  min={3800}
                  max={6800}
                  step={100}
                  value={config.circadian.dayKelvin}
                  onChange={(e) => updateCircadian({ dayKelvin: Number(e.target.value) })}
                  className="w-full"
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-[13px] text-zinc-300">
                  <span>Night Comfort (Late)</span>
                  <span className="font-mono text-amber-200">{config.circadian.nightKelvin}K</span>
                </div>
                <input
                  type="range"
                  min={1800}
                  max={3600}
                  step={100}
                  value={config.circadian.nightKelvin}
                  onChange={(e) => updateCircadian({ nightKelvin: Number(e.target.value) })}
                  className="w-full"
                />
              </div>
            </div>

            <div className="rounded-2xl theme-card p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-[15px] font-bold text-white">Auto Intensity</h3>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    Gently dims at night and brightens during the day
                  </p>
                </div>
                <button
                  onClick={() =>
                    updateCircadian({ syncBrightness: !config.circadian.syncBrightness })
                  }
                  className="relative w-12 h-6 rounded-full transition shrink-0"
                  style={{
                    backgroundColor: config.circadian.syncBrightness
                      ? 'var(--accent-strong)'
                      : 'rgba(255,255,255,0.16)',
                  }}
                >
                  <span
                    className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                      config.circadian.syncBrightness ? 'translate-x-6' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              <div className={config.circadian.syncBrightness ? 'space-y-4' : 'space-y-4 opacity-40 pointer-events-none'}>
                <div className="space-y-1.5">
                  <div className="flex justify-between text-[13px] text-zinc-300">
                    <span>Night Minimum Intensity</span>
                    <span className="font-mono text-white">{config.circadian.minBrightness}%</span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={75}
                    step={1}
                    value={config.circadian.minBrightness}
                    onChange={(e) => {
                      const minB = Number(e.target.value);
                      updateCircadian({
                        minBrightness: minB,
                        maxBrightness: Math.max(minB, config.circadian.maxBrightness),
                      });
                    }}
                    className="w-full"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between text-[13px] text-zinc-300">
                    <span>Daytime Peak Intensity</span>
                    <span className="font-mono text-white">{config.circadian.maxBrightness}%</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={100}
                    step={1}
                    value={config.circadian.maxBrightness}
                    onChange={(e) => {
                      const maxB = Number(e.target.value);
                      updateCircadian({
                        maxBrightness: maxB,
                        minBrightness: Math.min(config.circadian.minBrightness, maxB),
                      });
                    }}
                    className="w-full"
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
