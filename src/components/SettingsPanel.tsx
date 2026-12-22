import React from 'react';
import {
  Cpu,
  Download,
  ExternalLink,
  Keyboard,
  Paintbrush,
  Power,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
} from 'lucide-react';
import type { AppSettings, CornerCalibration, DeviceInfo, UpdateState } from '../types/lighting';
import { UI_THEMES, buildDefaultCorners } from '../engine/defaults';

interface SettingsPanelProps {
  device: DeviceInfo;
  settings: AppSettings;
  appVersion: string;
  updateState: UpdateState;
  onChange: (next: AppSettings) => void;
  onReconnect: () => void;
  onHighlightCorner: (
    corner: keyof Pick<CornerCalibration, 'topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft'> | null
  ) => void;
  onCheckUpdates: () => void;
  onDownloadUpdate: () => void;
  onInstallUpdate: () => void;
  onOpenChangelog: () => void;
  onOpenGitHub: (url?: string) => void;
}

const ToggleRow: React.FC<{
  title: string;
  desc: string;
  checked: boolean;
  onToggle: () => void;
}> = ({ title, desc, checked, onToggle }) => (
  <div className="flex items-center justify-between gap-4 py-3">
    <div>
      <div className="text-[14px] font-semibold text-white">{title}</div>
      <div className="text-[13px] text-zinc-300 mt-0.5">{desc}</div>
    </div>
    <button
      onClick={onToggle}
      className="relative w-12 h-6 rounded-full transition shrink-0"
      style={{ backgroundColor: checked ? 'var(--accent-strong)' : 'rgba(255,255,255,0.16)' }}
    >
      <span
        className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-0'
        }`}
      />
    </button>
  </div>
);

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  device,
  settings,
  appVersion,
  updateState,
  onChange,
  onReconnect,
  onHighlightCorner,
  onCheckUpdates,
  onDownloadUpdate,
  onInstallUpdate,
  onOpenChangelog,
  onOpenGitHub,
}) => {
  const updateCorner = (
    key: keyof Pick<CornerCalibration, 'topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft'>,
    val: number
  ) => {
    const wrapped = ((val % device.ledCount) + device.ledCount) % device.ledCount;
    onChange({
      ...settings,
      corners: {
        ...settings.corners,
        [key]: wrapped,
      },
    });
  };

  return (
    <div className="space-y-5">
      {/* Appearance & UI Style */}
      <div className="rounded-2xl theme-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Paintbrush className="w-4 h-4" style={{ color: 'var(--accent)' }} />
          <h3 className="font-brand text-base text-white">Control Panel Style</h3>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
          {UI_THEMES.map((theme) => {
            const selected = settings.uiTheme === theme.id;
            return (
              <button
                key={theme.id}
                onClick={() => onChange({ ...settings, uiTheme: theme.id })}
                className={`rounded-xl p-3 text-left transition ${
                  selected ? 'theme-card-active' : 'theme-card-interactive'
                }`}
              >
                <div className="flex items-center gap-2 mb-2">
                  <span
                    className="w-5 h-5 rounded-full border border-white/25"
                    style={{ backgroundColor: theme.bg }}
                  />
                  <span
                    className="w-5 h-5 rounded-full -ml-3 border border-white/25"
                    style={{ backgroundColor: theme.accent }}
                  />
                </div>
                <div className="text-[13px] font-bold text-white">{theme.name}</div>
                <div className="text-xs text-zinc-300 mt-0.5 leading-snug">{theme.desc}</div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Power & System Integration */}
      <div className="rounded-2xl theme-card p-5 divide-y divide-white/8">
        <div className="flex items-center gap-2 pb-3">
          <Power className="w-4 h-4 text-emerald-400" />
          <h3 className="font-brand text-base text-white">Power, Sleep & Windows Behavior</h3>
        </div>

        <ToggleRow
          title="Auto-disable lights when Displays turn off"
          desc="Automatically turns off the lightstrip when Windows puts your monitors to sleep, and turns them back on when displays wake."
          checked={settings.autoOffOnDisplayOff}
          onToggle={() =>
            onChange({
              ...settings,
              autoOffOnDisplayOff: !settings.autoOffOnDisplayOff,
            })
          }
        />

        <ToggleRow
          title="Auto-disable lights on PC Sleep & Shutdown"
          desc="Immediately sends a blackout command to the USB lightstrip when Windows sleeps, restarts, or shuts down."
          checked={settings.autoOffOnSleepShutdown}
          onToggle={() =>
            onChange({
              ...settings,
              autoOffOnSleepShutdown: !settings.autoOffOnSleepShutdown,
            })
          }
        />

        <ToggleRow
          title="Auto-restore lighting on Wake"
          desc="Automatically reconnects the strip and restores your active mode when the PC wakes from sleep."
          checked={settings.autoRestoreOnWake}
          onToggle={() =>
            onChange({ ...settings, autoRestoreOnWake: !settings.autoRestoreOnWake })
          }
        />

        <ToggleRow
          title="Smooth Light Crossfades"
          desc="Gently blends between modes, power toggles, and brightness changes instead of hard snapping."
          checked={settings.smoothTransitions}
          onToggle={() =>
            onChange({ ...settings, smoothTransitions: !settings.smoothTransitions })
          }
        />

        <ToggleRow
          title="Minimize to System Tray on Close"
          desc="Closing the window hides Nanoleaf Control Panel to the tray so effects, audio sync, and sleep auto-off keep running."
          checked={settings.minimizeToTray}
          onToggle={() =>
            onChange({ ...settings, minimizeToTray: !settings.minimizeToTray })
          }
        />

        <ToggleRow
          title="Launch at Windows Startup"
          desc="Automatically starts Nanoleaf Control Panel when you sign into Windows."
          checked={settings.launchAtStartup}
          onToggle={() =>
            onChange({ ...settings, launchAtStartup: !settings.launchAtStartup })
          }
        />

        <ToggleRow
          title="Start Minimized to Tray"
          desc="Keep the window hidden in the background when Nanoleaf Control Panel launches."
          checked={settings.startMinimized}
          onToggle={() =>
            onChange({ ...settings, startMinimized: !settings.startMinimized })
          }
        />
      </div>

      {/* Global Keyboard Shortcuts */}
      <div className="rounded-2xl theme-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Keyboard className="w-4 h-4" style={{ color: 'var(--accent)' }} />
          <h3 className="font-brand text-base text-white">Global Keyboard Shortcuts</h3>
        </div>
        <ToggleRow
          title="Enable System-Wide Hotkeys"
          desc="Control your lights from inside any game or app without alt-tabbing."
          checked={settings.enableGlobalHotkeys}
          onToggle={() =>
            onChange({ ...settings, enableGlobalHotkeys: !settings.enableGlobalHotkeys })
          }
        />
        <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5 pt-1">
          {[
            ['Ctrl + Alt + L', 'Toggle Power'],
            ['Ctrl + Alt + ↑', 'Brightness +10%'],
            ['Ctrl + Alt + ↓', 'Brightness -10%'],
            ['Ctrl + Alt + →', 'Next Preset'],
          ].map(([key, action]) => (
            <div
              key={key}
              className="rounded-xl bg-black/35 border border-white/10 px-3 py-2.5"
            >
              <div className="font-mono text-xs font-bold text-white">{key}</div>
              <div className="text-xs text-zinc-300 mt-0.5">{action}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Hardware Info & Color Calibration */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-2xl theme-card p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Cpu className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <h3 className="text-[15px] font-bold text-white">USB Hardware Info</h3>
            </div>
            <button
              onClick={onReconnect}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/6 hover:bg-white/12 border border-white/10 text-zinc-200"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Reconnect
            </button>
          </div>

          <dl className="grid grid-cols-2 gap-y-2 text-[13px]">
            <dt className="text-zinc-400">Status</dt>
            <dd className={device.connected ? 'text-emerald-400 font-semibold' : 'text-amber-400 font-semibold'}>
              {device.connected ? 'Connected (USB HID)' : 'Disconnected'}
            </dd>
            <dt className="text-zinc-400">Product</dt>
            <dd className="text-white">{device.productName || '—'}</dd>
            <dt className="text-zinc-400">Model</dt>
            <dd className="font-mono text-white">{device.model || '—'}</dd>
            <dt className="text-zinc-400">Serial</dt>
            <dd className="font-mono text-white">{device.serialNumber || '—'}</dd>
            <dt className="text-zinc-400">LED Count</dt>
            <dd className="text-white">{device.ledCount} addressable LEDs</dd>
            <dt className="text-zinc-400">Firmware / HW</dt>
            <dd className="font-mono text-white">
              {device.firmwareVersion || '—'} / {device.hardwareVersion || '—'}
            </dd>
          </dl>

          <div className="pt-2 border-t border-white/8 space-y-1.5">
            <div className="flex justify-between text-[13px] text-zinc-300">
              <span>Animation Frame Rate</span>
              <span className="font-mono text-white">{settings.fps} FPS</span>
            </div>
            <input
              type="range"
              min={20}
              max={45}
              value={settings.fps}
              onChange={(e) => onChange({ ...settings, fps: Number(e.target.value) })}
              className="w-full"
            />
          </div>
        </div>

        <div className="rounded-2xl theme-card p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <h3 className="text-[15px] font-bold text-white">Color & Gamma Calibration</h3>
            </div>
            <button
              onClick={() =>
                onChange({
                  ...settings,
                  colorCalibration: {
                    gamma: 1.5,
                    redGain: 1.0,
                    greenGain: 1.0,
                    blueGain: 1.0,
                    minOutputFloor: 12,
                  },
                })
              }
              className="flex items-center gap-1 text-xs font-medium text-zinc-300 hover:text-white"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset
            </button>
          </div>

          <div className="space-y-3">
            {[
              {
                label: 'Gamma Curve',
                val: settings.colorCalibration.gamma,
                min: 1.0,
                max: 2.6,
                step: 0.05,
                fmt: (v: number) => v.toFixed(2),
                set: (v: number) =>
                  onChange({
                    ...settings,
                    colorCalibration: { ...settings.colorCalibration, gamma: v },
                  }),
              },
              {
                label: 'Red Balance',
                val: settings.colorCalibration.redGain,
                min: 0.5,
                max: 1.2,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
                set: (v: number) =>
                  onChange({
                    ...settings,
                    colorCalibration: { ...settings.colorCalibration, redGain: v },
                  }),
              },
              {
                label: 'Green Balance',
                val: settings.colorCalibration.greenGain,
                min: 0.5,
                max: 1.2,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
                set: (v: number) =>
                  onChange({
                    ...settings,
                    colorCalibration: { ...settings.colorCalibration, greenGain: v },
                  }),
              },
              {
                label: 'Blue Balance',
                val: settings.colorCalibration.blueGain,
                min: 0.5,
                max: 1.2,
                step: 0.02,
                fmt: (v: number) => `${Math.round(v * 100)}%`,
                set: (v: number) =>
                  onChange({
                    ...settings,
                    colorCalibration: { ...settings.colorCalibration, blueGain: v },
                  }),
              },
              {
                label: 'Low-Brightness LED Floor',
                val: settings.colorCalibration.minOutputFloor,
                min: 0,
                max: 18,
                step: 1,
                fmt: (v: number) => `${v}`,
                set: (v: number) =>
                  onChange({
                    ...settings,
                    colorCalibration: { ...settings.colorCalibration, minOutputFloor: v },
                  }),
              },
            ].map((s) => (
              <div key={s.label} className="space-y-1">
                <div className="flex justify-between text-[13px] text-zinc-300">
                  <span>{s.label}</span>
                  <span className="font-mono text-white">{s.fmt(s.val)}</span>
                </div>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  step={s.step}
                  value={s.val}
                  onChange={(e) => s.set(Number(e.target.value))}
                  className="w-full"
                />
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Monitor Corner Calibration */}
      <div className="rounded-2xl theme-card p-5 space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div>
            <h3 className="text-[15px] font-bold text-white">Monitor Corner Calibration</h3>
            <p className="text-[13px] text-zinc-300 mt-0.5">
              Hover or adjust a corner to align the LED preview layout with how your strip is mounted.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() =>
                onChange({
                  ...settings,
                  corners: { ...settings.corners, clockwise: !settings.corners.clockwise },
                })
              }
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/6 hover:bg-white/12 border border-white/10 text-zinc-200"
            >
              Direction: {settings.corners.clockwise ? 'Clockwise' : 'Counter-Clockwise'}
            </button>
            <button
              onClick={() =>
                onChange({ ...settings, corners: buildDefaultCorners(device.ledCount) })
              }
              className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/6 hover:bg-white/12 border border-white/10 text-zinc-200"
            >
              Auto-Reset
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {(
            [
              ['topLeft', 'Top Left'],
              ['topRight', 'Top Right'],
              ['bottomRight', 'Bottom Right'],
              ['bottomLeft', 'Bottom Left'],
            ] as const
          ).map(([key, label]) => (
            <div
              key={key}
              onMouseEnter={() => onHighlightCorner(key)}
              onMouseLeave={() => onHighlightCorner(null)}
              className="rounded-xl bg-black/35 border border-white/10 p-3 space-y-2"
            >
              <div className="flex justify-between text-[13px]">
                <span className="text-zinc-200 font-semibold">{label}</span>
                <span className="font-mono text-emerald-400">#{settings.corners[key]}</span>
              </div>
              <input
                type="range"
                min={0}
                max={Math.max(1, device.ledCount - 1)}
                value={settings.corners[key]}
                onChange={(e) => updateCorner(key, Number(e.target.value))}
                className="w-full"
              />
            </div>
          ))}
        </div>
      </div>

      {/* App Updates & Open-Source Changelog */}
      <div className="rounded-2xl theme-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Download className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <h3 className="text-[15px] font-bold text-white">App Updates &amp; Changelog</h3>
              <span className="px-2 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-white/8 border border-white/10 text-zinc-200">
                v{appVersion}
              </span>
            </div>
            <p className="text-[13px] text-zinc-400">
              Updates are never downloaded automatically — you choose when to download, verify
              SHA-256, or inspect the release and source code on GitHub.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {updateState.state === 'available' ? (
            <button
              type="button"
              onClick={onDownloadUpdate}
              className="px-4 py-2 rounded-xl text-[13px] font-bold flex items-center gap-2 border bg-sky-500/20 text-sky-200 border-sky-400/40 hover:bg-sky-500/30 transition"
            >
              <Download className="w-4 h-4" />
              Download v{updateState.version}
            </button>
          ) : updateState.state === 'ready' ? (
            <button
              type="button"
              onClick={onInstallUpdate}
              className="px-4 py-2 rounded-xl text-[13px] font-bold flex items-center gap-2 border bg-emerald-500/20 text-emerald-200 border-emerald-400/40 hover:bg-emerald-500/30 transition"
            >
              <ShieldCheck className="w-4 h-4" />
              Install v{updateState.version} &amp; Restart
            </button>
          ) : (
            <button
              type="button"
              onClick={onCheckUpdates}
              disabled={
                updateState.state === 'checking' ||
                updateState.state === 'downloading' ||
                updateState.state === 'verifying'
              }
              className="px-4 py-2 rounded-xl text-[13px] font-semibold flex items-center gap-2 border bg-white/[0.06] text-white border-white/12 hover:bg-white/[0.11] disabled:opacity-50 transition"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${
                  updateState.state === 'checking' ||
                  updateState.state === 'downloading' ||
                  updateState.state === 'verifying'
                    ? 'animate-spin'
                    : ''
                }`}
              />
              {updateState.state === 'checking'
                ? 'Checking...'
                : updateState.state === 'downloading'
                  ? `Downloading (${updateState.percent}%)...`
                  : updateState.state === 'verifying'
                    ? 'Verifying SHA-256...'
                    : 'Check for Updates'}
            </button>
          )}

          <button
            type="button"
            onClick={onOpenChangelog}
            className="px-3.5 py-2 rounded-xl text-[13px] font-semibold flex items-center gap-2 border bg-white/[0.04] text-zinc-200 border-white/10 hover:bg-white/[0.09] hover:text-white transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            What&apos;s New
          </button>

          <button
            type="button"
            onClick={() =>
              onOpenGitHub(
                updateState.state === 'available' || updateState.state === 'ready'
                  ? updateState.releaseUrl
                  : 'https://github.com/Gravxd/nanoleaf-desktop-app/releases'
              )
            }
            className="px-3.5 py-2 rounded-xl text-[13px] font-semibold flex items-center gap-2 border bg-white/[0.04] text-zinc-200 border-white/10 hover:bg-white/[0.09] hover:text-white transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            View on GitHub
          </button>
        </div>

        {updateState.state === 'up_to_date' && (
          <div className="text-xs text-emerald-300 font-medium">
            You&apos;re on the latest version (v{updateState.currentVersion}).
          </div>
        )}
        {updateState.state === 'available' && (
          <div className="text-xs text-sky-300 font-medium">
            v{updateState.version} is available{updateState.notes ? ` — ${updateState.notes}` : '.'}
          </div>
        )}
        {updateState.state === 'error' && (
          <div className="text-xs text-amber-300 font-medium">
            Update check failed: {updateState.message}
          </div>
        )}
      </div>
    </div>
  );
};
