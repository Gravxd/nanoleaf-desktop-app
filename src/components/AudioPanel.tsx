import React, { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { Activity, AppWindow, RefreshCw, Search, Sparkles, Volume2 } from 'lucide-react';
import type {
  AudioConfig,
  AudioFrameData,
  AudioModeId,
  AudioSessionItem,
} from '../types/lighting';
import { CURATED_PALETTES } from '../engine/defaults';

export interface AudioPanelHandle {
  draw: (data: AudioFrameData) => void;
}

interface AudioPanelProps {
  config: AudioConfig;
  active: boolean;
  error?: string;
  sessions: AudioSessionItem[];
  onChange: (next: AudioConfig) => void;
  onSelectSource: (pid: number, processName: string) => void;
  onRefreshSessions: () => void;
  onRestartAudio: () => void;
}

const AUDIO_MODES: Array<{
  id: AudioModeId;
  name: string;
  desc: string;
  badge?: string;
}> = [
  {
    id: 'adaptive-flow',
    name: 'Adaptive Flow',
    desc: 'Silky liquid-light swells synced to bass, vocals & song mood — zero harsh flashing',
    badge: 'Default',
  },
  { id: 'spectrum', name: 'Spectrum Bar', desc: 'Full 32-band FFT mapped across the strip' },
  { id: 'center-out', name: 'Center Burst', desc: 'Symmetrical VU expansion from the center' },
  { id: 'bass-pulse', name: 'Bass Pulse', desc: 'Deep bass thump with crisp treble sparkles' },
  { id: 'freq-split', name: 'Freq Zones', desc: 'Dedicated Bass, Mid, and Treble sections' },
  { id: 'beat-strobe', name: 'Beat Punch', desc: 'Glows and flashes sharply on every beat' },
  { id: 'ambient-glow', name: 'Ambient Chill', desc: 'Smooth hue drift reacting to loudness' },
  { id: 'vu-peak', name: 'VU Peak Hold', desc: 'Studio level meter with white peak marker' },
  { id: 'liquid-wave', name: 'Liquid Wave', desc: 'Flowing ripples accelerated by every beat' },
];

const CANVAS_W = 720;
const CANVAS_H = 128;
const SCALE = 2;

export const AudioPanel = forwardRef<AudioPanelHandle, AudioPanelProps>(
  (
    {
      config,
      active,
      error,
      sessions,
      onChange,
      onSelectSource,
      onRefreshSessions,
      onRestartAudio,
    },
    ref
  ) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const paletteRef = useRef(config.palette);
    paletteRef.current = config.palette;
    const [search, setSearch] = useState('');

    useImperativeHandle(
      ref,
      () => ({
        draw(data: AudioFrameData) {
          const canvas = canvasRef.current;
          if (!canvas) return;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;

          ctx.save();
          ctx.scale(SCALE, SCALE);
          ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);

          const bars = data.bins;
          const pal =
            data.activeColors && data.activeColors.length > 0
              ? data.activeColors
              : paletteRef.current;
          const barCount = bars.length;
          const gap = 4;
          const barW = (CANVAS_W - gap * (barCount - 1)) / barCount;
          const spectrumH = CANVAS_H - 26;

          for (let i = 0; i < barCount; i++) {
            const val = bars[i];
            const barH = Math.max(3, val * (spectrumH - 6));
            const x = i * (barW + gap);
            const y = spectrumH - barH;
            const colorIdx = Math.floor((i / barCount) * pal.length);
            ctx.fillStyle = pal[colorIdx % pal.length] ?? '#38bdf8';
            ctx.globalAlpha = 0.35 + val * 0.65;
            ctx.beginPath();
            ctx.roundRect(x, y, barW, barH, [3, 3, 0, 0]);
            ctx.fill();
          }

          ctx.globalAlpha = 1;

          const meters = [
            { label: 'BASS', val: data.bass, col: '#f43f5e' },
            { label: 'MIDS', val: data.mid, col: '#a855f7' },
            { label: 'HIGH', val: data.treble, col: '#38bdf8' },
          ];
          const segW = (CANVAS_W - 28) / 3;
          ctx.font = '700 11px "Satoshi", system-ui, sans-serif';
          ctx.textAlign = 'left';

          for (let m = 0; m < 3; m++) {
            const mx = m * (segW + 14);
            const my = spectrumH + 17;
            ctx.fillStyle = 'rgba(255,255,255,0.72)';
            ctx.fillText(meters[m].label, mx, my);

            const trackX = mx + 42;
            const trackW = segW - 44;
            ctx.fillStyle = 'rgba(255,255,255,0.12)';
            ctx.beginPath();
            ctx.roundRect(trackX, my - 8, trackW, 6, 3);
            ctx.fill();
            ctx.fillStyle = meters[m].col;
            ctx.beginPath();
            ctx.roundRect(trackX, my - 8, Math.max(2, trackW * meters[m].val), 6, 3);
            ctx.fill();
          }

          if (data.vibeLabel && data.active) {
            ctx.font = '600 11px "Satoshi", system-ui, sans-serif';
            const label = `Vibe: ${data.vibeLabel}`;
            const w = ctx.measureText(label).width + 18;
            const bx = CANVAS_W - w - 4;
            const by = 4;
            ctx.fillStyle = 'rgba(15, 23, 42, 0.78)';
            ctx.beginPath();
            ctx.roundRect(bx, by, w, 20, 10);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
            ctx.fillText(label, bx + 9, by + 14);
          }

          if (data.isBeat) {
            ctx.fillStyle = 'rgba(244, 63, 94, 0.45)';
            ctx.fillRect(0, 0, CANVAS_W, 3);
          }

          ctx.restore();
        },
      }),
      []
    );

    const filteredSessions = sessions.filter((s) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        s.processName.toLowerCase().includes(q) || s.title.toLowerCase().includes(q)
      );
    });

    return (
      <div className="space-y-5">
        {/* Per-Process Audio Source Picker */}
        <div className="rounded-2xl theme-card p-5 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div className="flex items-center gap-2.5">
              <div
                className={`w-2.5 h-2.5 rounded-full ${
                  active
                    ? 'bg-emerald-400 shadow-[0_0_10px_#34d399]'
                    : 'bg-amber-400 animate-pulse'
                }`}
              />
              <div>
                <h2 className="font-brand text-base text-white">
                  Audio Source — {config.targetPid === 0 ? 'All System Audio' : config.targetProcessName}
                </h2>
                <p className="text-[13px] text-zinc-300">
                  Isolate a single app (Spotify, Chrome, a game) or react to everything playing on Windows
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={onRefreshSessions}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[13px] font-medium bg-white/6 hover:bg-white/12 border border-white/10 text-zinc-200 transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Scan Apps
              </button>
              <button
                onClick={onRestartAudio}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-[13px] font-medium bg-white/6 hover:bg-white/12 border border-white/10 text-zinc-200 transition"
              >
                Reconnect
              </button>
            </div>
          </div>

          {error && (
            <div className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-3.5 py-2.5 text-[13px] text-rose-200">
              Audio loopback notice: {error}
            </div>
          )}

          {/* Process filter & selectable pills */}
          <div className="space-y-2.5">
            <div className="relative">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter running apps & games (e.g. Spotify, Chrome, Discord)..."
                className="w-full rounded-xl bg-black/40 border border-white/10 pl-9 pr-3.5 py-2 text-[13px] text-white placeholder:text-zinc-400 focus:outline-none focus:border-white/30"
              />
            </div>

            <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto pr-1">
              <button
                onClick={() => onSelectSource(0, 'All System Audio')}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-[13px] font-semibold transition ${
                  config.targetPid === 0
                    ? 'theme-pill-active'
                    : 'bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200'
                }`}
              >
                <Volume2 className="w-4 h-4" />
                All System Audio
              </button>

              {filteredSessions.map((sess) => {
                const selected = config.targetPid === sess.pid;
                return (
                  <button
                    key={sess.pid}
                    onClick={() => onSelectSource(sess.pid, sess.processName)}
                    className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-[13px] font-medium transition max-w-[260px] ${
                      selected
                        ? 'theme-pill-active'
                        : 'bg-white/5 hover:bg-white/10 border border-white/10 text-zinc-200'
                    }`}
                    title={`${sess.processName} (PID ${sess.pid}) — ${sess.title}`}
                  >
                    <AppWindow className="w-3.5 h-3.5 shrink-0 opacity-80" />
                    <span className="truncate font-semibold">{sess.processName}</span>
                    {sess.state === 'active' && (
                      <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" title="Currently playing audio" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Live 2x Retina Spectrum Visualizer */}
          <div className="rounded-xl bg-black/45 border border-white/10 p-3">
            <canvas
              ref={canvasRef}
              width={CANVAS_W * SCALE}
              height={CANVAS_H * SCALE}
              className="w-full h-[126px] block"
            />
          </div>
        </div>

        {/* Audio Mode Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
          {AUDIO_MODES.map((m) => {
            const isSelected = config.mode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => onChange({ ...config, mode: m.id })}
                className={`rounded-2xl p-3.5 text-left ${
                  isSelected ? 'theme-card-active' : 'theme-card-interactive'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[14px] font-bold text-white">
                    <Activity className="w-4 h-4 shrink-0" style={{ color: 'var(--accent)' }} />
                    {m.name}
                  </div>
                  {m.badge && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-sky-500/20 text-sky-200 border border-sky-400/35">
                      {m.badge}
                    </span>
                  )}
                </div>
                <div className="text-[13px] text-zinc-300 mt-1.5 leading-snug">{m.desc}</div>
              </button>
            );
          })}
        </div>

        {/* Tuning + Palette */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl theme-card p-5 space-y-4">
            <div className="flex items-center gap-2 text-[15px] font-bold text-white">
              <Volume2 className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              Audio Response
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-[13px] text-zinc-300">
                <span>Sensitivity</span>
                <span className="font-mono text-white">{config.sensitivity.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.3}
                max={3.0}
                step={0.05}
                value={config.sensitivity}
                onChange={(e) => onChange({ ...config, sensitivity: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-[13px] text-zinc-300">
                <span>Bass Boost</span>
                <span className="font-mono text-white">{config.bassBoost.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.5}
                step={0.05}
                value={config.bassBoost}
                onChange={(e) => onChange({ ...config, bassBoost: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-[13px] text-zinc-300">
                <span>Decay Smoothing</span>
                <span className="font-mono text-white">{Math.round(config.smoothing * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.1}
                max={0.95}
                step={0.01}
                value={config.smoothing}
                onChange={(e) => onChange({ ...config, smoothing: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex justify-between text-[13px] text-zinc-300">
                <span>Silent / Idle Glow Floor</span>
                <span className="font-mono text-white">{config.minBrightness}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={40}
                value={config.minBrightness}
                onChange={(e) => onChange({ ...config, minBrightness: Number(e.target.value) })}
                className="w-full"
              />
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                onClick={() => onChange({ ...config, beatFlash: !config.beatFlash })}
                className={`flex-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-[13px] font-semibold border transition ${
                  config.beatFlash
                    ? 'theme-pill-active'
                    : 'bg-white/5 text-zinc-300 border-white/10'
                }`}
              >
                <Sparkles className="w-4 h-4" />
                Beat Flash: {config.beatFlash ? 'On' : 'Off'}
              </button>
              <button
                onClick={() => onChange({ ...config, mirror: !config.mirror })}
                className={`flex-1 py-2.5 rounded-xl text-[13px] font-semibold border transition ${
                  config.mirror
                    ? 'theme-pill-active'
                    : 'bg-white/5 text-zinc-300 border-white/10'
                }`}
              >
                Symmetrical: {config.mirror ? 'On' : 'Off'}
              </button>
            </div>
          </div>

          <div className="rounded-2xl theme-card p-5 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="text-[15px] font-bold text-white">Audio Color Palette</h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {config.dynamicColors
                    ? 'Automatically morphs colors to match the bass, warmth & energy of your music'
                    : 'Using your custom fixed palette below'}
                </p>
              </div>
              <button
                onClick={() => onChange({ ...config, dynamicColors: !config.dynamicColors })}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition shrink-0 ${
                  config.dynamicColors
                    ? 'theme-pill-active'
                    : 'bg-white/5 text-zinc-300 border-white/10 hover:bg-white/10'
                }`}
              >
                Auto Colors: {config.dynamicColors ? 'On' : 'Off'}
              </button>
            </div>

            {config.dynamicColors ? (
              <div className="space-y-2.5">
                {[
                  {
                    name: 'Deep Bass / Hip-Hop / Phonk',
                    colors: ['#e11d48', '#7c3aed', '#4f46e5', '#be185d'],
                  },
                  {
                    name: 'Warm & Chill / Lo-Fi / Acoustic',
                    colors: ['#f59e0b', '#fb7185', '#f97316', '#fde047'],
                  },
                  {
                    name: 'Melodic Synth / Pop / Electronic',
                    colors: ['#06b6d4', '#6366f1', '#ec4899', '#38bdf8'],
                  },
                  {
                    name: 'Airy & Dreamy / Ambient',
                    colors: ['#2dd4bf', '#38bdf8', '#a78bfa', '#818cf8'],
                  },
                  {
                    name: 'High Energy / Rock / Drop',
                    colors: ['#ff4d00', '#f43f5e', '#a855f7', '#00e5ff'],
                  },
                ].map((vibe) => (
                  <div
                    key={vibe.name}
                    className="rounded-xl border border-white/8 bg-black/25 px-3 py-2 flex items-center justify-between gap-3"
                  >
                    <span className="text-xs font-medium text-zinc-200">{vibe.name}</span>
                    <div
                      className="w-24 h-3 rounded-full shrink-0"
                      style={{
                        background: `linear-gradient(90deg, ${vibe.colors.join(', ')})`,
                      }}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <>
                <div className="flex flex-wrap gap-2.5">
                  {config.palette.map((hex, i) => (
                    <label
                      key={i}
                      className="relative w-10 h-10 rounded-xl overflow-hidden cursor-pointer border-2 border-white/20"
                    >
                      <input
                        type="color"
                        value={hex}
                        onChange={(e) => {
                          const next = [...config.palette];
                          next[i] = e.target.value;
                          onChange({ ...config, palette: next });
                        }}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                      />
                      <div className="w-full h-full" style={{ backgroundColor: hex }} />
                    </label>
                  ))}
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {CURATED_PALETTES.map((pal) => (
                    <button
                      key={pal.name}
                      onClick={() => onChange({ ...config, palette: [...pal.colors] })}
                      className="rounded-xl border border-white/10 bg-black/30 p-2.5 hover:border-white/25 transition text-left"
                    >
                      <div
                        className="h-3.5 rounded"
                        style={{ background: `linear-gradient(90deg, ${pal.colors.join(', ')})` }}
                      />
                      <div className="text-[13px] font-medium text-zinc-200 mt-1.5">
                        {pal.name}
                      </div>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }
);
