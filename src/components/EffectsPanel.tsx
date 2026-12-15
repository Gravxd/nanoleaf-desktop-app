import React, { useState } from 'react';
import { Plus, Trash2, ArrowLeftRight } from 'lucide-react';
import type { EffectConfig } from '../types/lighting';
import { EFFECT_CATALOG, type EffectMeta } from '../engine/effects';
import { CURATED_PALETTES } from '../engine/defaults';

interface EffectsPanelProps {
  config: EffectConfig;
  onChange: (next: EffectConfig) => void;
}

const CATEGORIES: Array<'All' | EffectMeta['category']> = [
  'All',
  'Ambient',
  'Vibrant',
  'Kinetic',
];

export const EffectsPanel: React.FC<EffectsPanelProps> = ({ config, onChange }) => {
  const [category, setCategory] = useState<'All' | EffectMeta['category']>('All');

  const visibleEffects =
    category === 'All'
      ? EFFECT_CATALOG
      : EFFECT_CATALOG.filter((fx) => fx.category === category);

  const updatePaletteColor = (idx: number, hex: string) => {
    const next = [...config.palette];
    next[idx] = hex;
    onChange({ ...config, palette: next });
  };

  const addColor = () => {
    if (config.palette.length >= 6) return;
    onChange({ ...config, palette: [...config.palette, '#38bdf8'] });
  };

  const removeColor = (idx: number) => {
    if (config.palette.length <= 1) return;
    onChange({ ...config, palette: config.palette.filter((_, i) => i !== idx) });
  };

  return (
    <div className="space-y-5">
      {/* Category filter bar */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="font-brand text-lg text-white">Effects Library</h2>
          <p className="text-[13px] text-zinc-300">
            16 real-time lighting animations with full speed, scale, and palette customization
          </p>
        </div>

        <div className="inline-flex rounded-xl theme-card p-1 gap-1">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              onClick={() => setCategory(cat)}
              className={`px-3.5 py-1.5 rounded-lg text-[13px] font-semibold transition ${
                category === cat
                  ? 'theme-pill-active'
                  : 'text-zinc-300 hover:text-white'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Effect Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {visibleEffects.map((fx) => {
          const active = config.effectId === fx.id;
          return (
            <button
              key={fx.id}
              onClick={() =>
                onChange({
                  ...config,
                  effectId: fx.id,
                  palette: fx.defaultPalette,
                })
              }
              className={`rounded-2xl p-3.5 text-left ${
                active ? 'theme-card-active' : 'theme-card-interactive'
              }`}
            >
              <div
                className="h-2.5 w-full rounded-full mb-3"
                style={{
                  background: `linear-gradient(90deg, ${fx.defaultPalette.join(', ')})`,
                }}
              />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[14px] font-bold text-white">{fx.name}</span>
                <span className="text-[11px] font-medium px-2 py-0.5 rounded-md bg-white/8 text-zinc-300">
                  {fx.category}
                </span>
              </div>
              <div className="text-[13px] text-zinc-300 mt-1 leading-snug">
                {fx.description}
              </div>
            </button>
          );
        })}
      </div>

      {/* Parameters + Palette */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl theme-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-bold text-white">Effect Tuning</h3>
            <button
              onClick={() => onChange({ ...config, reverse: !config.reverse })}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-medium border transition ${
                config.reverse
                  ? 'theme-pill-active'
                  : 'bg-white/5 text-zinc-300 border-white/10 hover:bg-white/10'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              {config.reverse ? 'Reversed' : 'Forward'}
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[13px] text-zinc-300">
              <span>Animation Speed</span>
              <span className="font-mono text-white">{config.speed}%</span>
            </div>
            <input
              type="range"
              min={1}
              max={100}
              value={config.speed}
              onChange={(e) => onChange({ ...config, speed: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[13px] text-zinc-300">
              <span>Intensity / Contrast</span>
              <span className="font-mono text-white">{config.intensity}%</span>
            </div>
            <input
              type="range"
              min={5}
              max={100}
              value={config.intensity}
              onChange={(e) => onChange({ ...config, intensity: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[13px] text-zinc-300">
              <span>Pattern Scale / Density</span>
              <span className="font-mono text-white">{config.scale}%</span>
            </div>
            <input
              type="range"
              min={1}
              max={100}
              value={config.scale}
              onChange={(e) => onChange({ ...config, scale: Number(e.target.value) })}
              className="w-full"
            />
          </div>
        </div>

        <div className="rounded-2xl theme-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-bold text-white">Custom Palette</h3>
            <button
              onClick={addColor}
              disabled={config.palette.length >= 6}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-semibold theme-pill-active disabled:opacity-40"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Color
            </button>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {config.palette.map((hex, i) => (
              <div
                key={i}
                className="flex items-center gap-1.5 rounded-xl bg-black/35 border border-white/12 p-1.5"
              >
                <label className="relative w-9 h-9 rounded-lg overflow-hidden cursor-pointer border border-white/20">
                  <input
                    type="color"
                    value={hex}
                    onChange={(e) => updatePaletteColor(i, e.target.value)}
                    className="absolute inset-0 opacity-0 cursor-pointer"
                  />
                  <div className="w-full h-full" style={{ backgroundColor: hex }} />
                </label>
                {config.palette.length > 1 && (
                  <button
                    onClick={() => removeColor(i)}
                    className="p-1 text-zinc-400 hover:text-rose-400"
                    title="Remove color"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Palette Presets
            </span>
            <div className="grid grid-cols-4 gap-2">
              {CURATED_PALETTES.map((pal) => (
                <button
                  key={pal.name}
                  onClick={() => onChange({ ...config, palette: [...pal.colors] })}
                  className="rounded-xl border border-white/10 bg-black/25 p-2 hover:border-white/30 transition text-left"
                >
                  <div
                    className="h-3 rounded"
                    style={{ background: `linear-gradient(90deg, ${pal.colors.join(', ')})` }}
                  />
                  <div className="text-xs font-medium text-zinc-200 mt-1.5 truncate">
                    {pal.name}
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
