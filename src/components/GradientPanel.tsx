import React from 'react';
import { Plus, Trash2, Play, Pause, ArrowLeftRight } from 'lucide-react';
import type { GradientConfig, GradientStop } from '../types/lighting';
import { CURATED_PALETTES } from '../engine/defaults';

interface GradientPanelProps {
  config: GradientConfig;
  onChange: (next: GradientConfig) => void;
}

export const GradientPanel: React.FC<GradientPanelProps> = ({ config, onChange }) => {
  const sortedStops = [...config.stops].sort((a, b) => a.position - b.position);
  const cssGradient = sortedStops.map((s) => `${s.color} ${s.position}%`).join(', ');

  const updateStop = (id: string, patch: Partial<GradientStop>) => {
    onChange({
      ...config,
      stops: config.stops.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const addStop = () => {
    if (config.stops.length >= 8) return;
    const id = `stop-${Date.now()}`;
    onChange({
      ...config,
      stops: [...config.stops, { id, position: 50, color: '#38bdf8' }],
    });
  };

  const removeStop = (id: string) => {
    if (config.stops.length <= 2) return;
    onChange({
      ...config,
      stops: config.stops.filter((s) => s.id !== id),
    });
  };

  const applyPalette = (colors: string[]) => {
    const stops: GradientStop[] = colors.map((color, idx) => ({
      id: `p-${idx}-${Date.now()}`,
      position: Math.round((idx / Math.max(1, colors.length - 1)) * 100),
      color,
    }));
    onChange({ ...config, stops });
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-brand text-lg text-white">Multi-Stop Gradient</h2>
        <p className="text-[13px] text-zinc-300">
          Craft custom color blends around your monitor — keep static or flow smoothly
        </p>
      </div>

      <div className="rounded-2xl theme-card p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-bold text-white">Gradient Stops</h3>
          <button
            onClick={addStop}
            disabled={config.stops.length >= 8}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-semibold theme-pill-active disabled:opacity-40 transition"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Stop
          </button>
        </div>

        <div
          className="h-10 rounded-xl border border-white/15 shadow-inner"
          style={{ background: `linear-gradient(90deg, ${cssGradient})` }}
        />

        <div className="space-y-2.5">
          {sortedStops.map((stop, idx) => (
            <div
              key={stop.id}
              className="flex items-center gap-3 rounded-xl bg-black/35 border border-white/10 px-3 py-2"
            >
              <label className="relative w-8 h-8 rounded-lg overflow-hidden border border-white/20 cursor-pointer shrink-0">
                <input
                  type="color"
                  value={stop.color}
                  onChange={(e) => updateStop(stop.id, { color: e.target.value })}
                  className="absolute inset-0 opacity-0 cursor-pointer"
                />
                <div className="w-full h-full" style={{ backgroundColor: stop.color }} />
              </label>

              <span className="text-[13px] font-semibold text-zinc-300 w-16">
                Stop {idx + 1}
              </span>

              <input
                type="range"
                min={0}
                max={100}
                value={stop.position}
                onChange={(e) => updateStop(stop.id, { position: Number(e.target.value) })}
                className="flex-1"
              />

              <span className="text-[13px] font-mono text-white w-11 text-right">
                {stop.position}%
              </span>

              <button
                onClick={() => removeStop(stop.id)}
                disabled={config.stops.length <= 2}
                className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 disabled:opacity-30 transition"
                title="Remove stop"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl theme-card p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-[15px] font-bold text-white">Motion & Offset</h3>
            <button
              onClick={() => onChange({ ...config, animate: !config.animate })}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[13px] font-semibold border transition ${
                config.animate
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/35'
                  : 'bg-white/5 text-zinc-300 border-white/10'
              }`}
            >
              {config.animate ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {config.animate ? 'Animating' : 'Static'}
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between text-[13px] text-zinc-300">
              <span>Rotation Offset</span>
              <span className="font-mono text-white">{config.offset}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              value={config.offset}
              onChange={(e) => onChange({ ...config, offset: Number(e.target.value) })}
              className="w-full"
            />
          </div>

          {config.animate && (
            <div className="space-y-1.5">
              <div className="flex justify-between text-[13px] text-zinc-300">
                <span>Flow Speed</span>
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
          )}

          <div className="flex items-center gap-3 pt-1">
            <button
              onClick={() => onChange({ ...config, mirror: !config.mirror })}
              className={`flex-1 py-2.5 rounded-xl text-[13px] font-semibold border transition ${
                config.mirror ? 'theme-pill-active' : 'bg-white/5 text-zinc-300 border-white/10'
              }`}
            >
              Seamless Mirror: {config.mirror ? 'On' : 'Off'}
            </button>
            <button
              onClick={() => onChange({ ...config, reverse: !config.reverse })}
              className={`flex items-center justify-center gap-1.5 flex-1 py-2.5 rounded-xl text-[13px] font-semibold border transition ${
                config.reverse ? 'theme-pill-active' : 'bg-white/5 text-zinc-300 border-white/10'
              }`}
            >
              <ArrowLeftRight className="w-3.5 h-3.5" />
              {config.reverse ? 'Reverse' : 'Forward'}
            </button>
          </div>
        </div>

        <div className="rounded-2xl theme-card p-5 space-y-3">
          <h3 className="text-[15px] font-bold text-white">Quick Gradient Themes</h3>
          <div className="grid grid-cols-2 gap-2.5">
            {CURATED_PALETTES.map((pal) => (
              <button
                key={pal.name}
                onClick={() => applyPalette(pal.colors)}
                className="group rounded-xl border border-white/10 bg-black/30 p-2.5 text-left hover:border-white/25 transition"
              >
                <div
                  className="h-5 rounded-md mb-1.5"
                  style={{ background: `linear-gradient(90deg, ${pal.colors.join(', ')})` }}
                />
                <div className="text-[13px] font-medium text-zinc-200 group-hover:text-white">
                  {pal.name}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
