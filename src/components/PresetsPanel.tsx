import React, { useState } from 'react';
import { BookmarkPlus, Play, Trash2 } from 'lucide-react';
import type { Preset } from '../types/lighting';

interface PresetsPanelProps {
  presets: Preset[];
  onApply: (preset: Preset) => void;
  onSaveCurrent: (name: string) => void;
  onDelete: (id: string) => void;
}

function getPresetPreviewGradient(preset: Preset): string {
  if (preset.mode === 'solid' && preset.solid) {
    return preset.solid.mode === 'cct' ? '#ffcb91' : preset.solid.color;
  }
  if (preset.mode === 'gradient' && preset.gradient) {
    const stops = [...preset.gradient.stops]
      .sort((a, b) => a.position - b.position)
      .map((s) => `${s.color} ${s.position}%`)
      .join(', ');
    return `linear-gradient(90deg, ${stops})`;
  }
  if (preset.mode === 'effect' && preset.effect?.palette.length) {
    return `linear-gradient(90deg, ${preset.effect.palette.join(', ')})`;
  }
  if (preset.mode === 'audio' && preset.audio?.palette.length) {
    return `linear-gradient(90deg, ${preset.audio.palette.join(', ')})`;
  }
  return 'linear-gradient(90deg, #38bdf8, #8b5cf6)';
}

export const PresetsPanel: React.FC<PresetsPanelProps> = ({
  presets,
  onApply,
  onSaveCurrent,
  onDelete,
}) => {
  const [name, setName] = useState('');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onSaveCurrent(trimmed);
    setName('');
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="font-brand text-lg text-white">Saved Presets</h2>
        <p className="text-[13px] text-zinc-300">
          One-click lighting scenes — also accessible directly from the Windows System Tray menu
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-2xl theme-card p-4 flex items-center gap-3"
      >
        <input
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Name your current lighting setup to save it..."
          className="flex-1 rounded-xl bg-black/40 border border-white/12 px-3.5 py-2.5 text-[14px] text-white placeholder:text-zinc-400 focus:outline-none focus:border-white/35"
        />
        <button
          type="submit"
          disabled={!name.trim()}
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-[13px] font-bold text-slate-950 disabled:opacity-40 transition"
          style={{ backgroundColor: 'var(--accent)' }}
        >
          <BookmarkPlus className="w-4 h-4" />
          Save Current
        </button>
      </form>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {presets.map((preset) => (
          <div
            key={preset.id}
            className="rounded-2xl theme-card-interactive p-4 flex flex-col justify-between gap-3.5"
          >
            <div>
              <div
                className="h-3 rounded-full mb-3.5"
                style={{ background: getPresetPreviewGradient(preset) }}
              />
              <div className="flex items-center justify-between gap-2">
                <h4 className="text-[15px] font-bold text-white truncate">{preset.name}</h4>
                <span className="px-2.5 py-0.5 rounded-md text-xs font-semibold uppercase tracking-wide bg-white/10 text-zinc-200">
                  {preset.mode}
                </span>
              </div>
              <p className="text-[13px] text-zinc-300 mt-1">Brightness {preset.brightness}%</p>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                onClick={() => onApply(preset)}
                className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-xl text-[13px] font-semibold theme-pill-active transition"
              >
                <Play className="w-3.5 h-3.5" />
                Apply
              </button>
              <button
                onClick={() => onDelete(preset.id)}
                className="p-2 rounded-xl text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 border border-white/10 transition"
                title="Delete preset"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
