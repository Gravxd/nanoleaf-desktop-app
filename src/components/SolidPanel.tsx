import React from 'react';
import { Sun, Palette } from 'lucide-react';
import type { SolidConfig } from '../types/lighting';
import { kelvinToRgb, rgbToHex } from '../engine/color';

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
  const previewHex =
    config.mode === 'cct'
      ? (() => {
          const c = kelvinToRgb(config.kelvin);
          return rgbToHex(c.r, c.g, c.b);
        })()
      : config.color;

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="font-brand text-lg text-white">Solid Color & White</h2>
          <p className="text-[13px] text-zinc-300">
            Static ambient lighting with zero USB background traffic once set
          </p>
        </div>

        <div className="inline-flex rounded-xl theme-card p-1 gap-1">
          <button
            onClick={() => onChange({ ...config, mode: 'rgb' })}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold transition ${
              config.mode === 'rgb' ? 'theme-pill-active' : 'text-zinc-300 hover:text-white'
            }`}
          >
            <Palette className="w-4 h-4" />
            RGB Color
          </button>
          <button
            onClick={() => onChange({ ...config, mode: 'cct' })}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-[13px] font-semibold transition ${
              config.mode === 'cct'
                ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                : 'text-zinc-300 hover:text-white'
            }`}
          >
            <Sun className="w-4 h-4" />
            White Temperature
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
      ) : (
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
      )}
    </div>
  );
};
