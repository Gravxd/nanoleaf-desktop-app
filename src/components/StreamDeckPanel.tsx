import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Download,
  LayoutGrid,
  Moon,
  Power,
  RefreshCw,
  Sparkles,
  Sun,
  SunDim,
  Trash2,
} from 'lucide-react';
import type { StreamDeckStatus } from '../types/lighting';

interface ActionCard {
  name: string;
  description: string;
  badge: string;
  gradient: string;
  icon: React.ComponentType<{ className?: string }>;
}

const STREAM_DECK_ACTIONS: ActionCard[] = [
  {
    name: 'Toggle Lights',
    description: 'Turn your strip on or off with live On / Off icon state sync.',
    badge: 'Live Sync',
    gradient: 'from-sky-500/30 to-cyan-950/60 border-sky-400/30 text-sky-300',
    icon: Power,
  },
  {
    name: 'Brightness +',
    description: 'Increase strip brightness by 15% and briefly show the live level.',
    badge: '+15%',
    gradient: 'from-amber-500/25 to-amber-950/50 border-amber-400/30 text-amber-300',
    icon: Sun,
  },
  {
    name: 'Brightness -',
    description: 'Dim strip brightness by 15% down to blackout with live % readout.',
    badge: '-15%',
    gradient: 'from-slate-500/25 to-slate-900/60 border-slate-400/25 text-slate-200',
    icon: SunDim,
  },
  {
    name: 'Next Preset',
    description: 'Cycle through your saved presets without opening the app.',
    badge: 'Presets',
    gradient: 'from-violet-500/30 to-purple-950/60 border-violet-400/30 text-violet-300',
    icon: Sparkles,
  },
  {
    name: 'Toggle Audio Sync',
    description: 'Jump straight into WASAPI Audio Sync or return to your previous mode.',
    badge: 'Live Sync',
    gradient: 'from-pink-500/30 to-fuchsia-950/60 border-pink-400/30 text-pink-300',
    icon: Activity,
  },
  {
    name: 'Blackout',
    description: 'Always forces lights off immediately — ideal for Stream Deck Multi-Actions.',
    badge: 'Hard Off',
    gradient: 'from-rose-500/30 to-rose-950/60 border-rose-400/30 text-rose-300',
    icon: Moon,
  },
];

export const StreamDeckPanel: React.FC = () => {
  const [status, setStatus] = useState<StreamDeckStatus | null>(null);
  const [busy, setBusy] = useState<'install' | 'uninstall' | 'restart' | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const refreshStatus = useCallback(async () => {
    const next = await window.nanoleaf.getStreamDeckStatus();
    setStatus(next);
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const handleInstall = async () => {
    setBusy('install');
    setNotice(null);
    const res = await window.nanoleaf.installStreamDeckPlugin();
    setStatus(res.status);
    setBusy(null);
    if (res.ok) {
      setNotice({
        kind: 'ok',
        text: res.restartedStreamDeck
          ? 'Plugin installed and Elgato Stream Deck restarted. Look for the Nanoleaf category in Stream Deck.'
          : 'Plugin installed to your Stream Deck Plugins folder. Open Elgato Stream Deck to use it.',
      });
    } else {
      setNotice({ kind: 'err', text: res.error || 'Could not install plugin.' });
    }
  };

  const handleUninstall = async () => {
    setBusy('uninstall');
    setNotice(null);
    const res = await window.nanoleaf.uninstallStreamDeckPlugin();
    setStatus(res.status);
    setBusy(null);
    if (res.ok) {
      setNotice({ kind: 'ok', text: 'Stream Deck plugin removed.' });
    } else {
      setNotice({ kind: 'err', text: res.error || 'Could not remove plugin.' });
    }
  };

  const handleRestart = async () => {
    setBusy('restart');
    setNotice(null);
    const res = await window.nanoleaf.restartStreamDeck();
    setStatus(res.status);
    setBusy(null);
    if (res.ok) {
      setNotice({ kind: 'ok', text: 'Elgato Stream Deck restarted in the background.' });
    } else {
      setNotice({ kind: 'err', text: res.error || 'Could not restart Stream Deck.' });
    }
  };

  const pluginInstalled = Boolean(status?.pluginInstalled);
  const updateAvailable = Boolean(status?.updateAvailable);

  return (
    <div className="space-y-5">
      {/* Main Status & Optional One-Click Installer */}
      <div className="rounded-2xl theme-card p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <LayoutGrid className="w-4 h-4" style={{ color: 'var(--accent)' }} />
              <h2 className="text-[16px] font-bold text-white">Elgato Stream Deck Integration</h2>
            </div>
            <p className="text-[13px] text-zinc-400 max-w-2xl">
              Optional native plugin for Elgato Stream Deck (Windows, Stream Deck 6.6+). Installs
              locally into your Stream Deck plugins folder with zero external dependencies and talks
              over loopback (<span className="font-mono text-zinc-300">127.0.0.1:{status?.apiPort ?? 47822}</span>).
            </p>
          </div>

          <button
            onClick={refreshStatus}
            disabled={busy !== null}
            className="flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-white/6 hover:bg-white/12 text-zinc-200 border border-white/10 transition disabled:opacity-50"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>

        {/* Status pills */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="rounded-xl bg-white/[0.03] border border-white/8 px-3.5 py-2.5 flex items-center justify-between">
            <span className="text-xs text-zinc-400">Stream Deck App</span>
            <span
              className={`text-xs font-semibold ${
                status?.streamDeckDetected ? 'text-emerald-300' : 'text-zinc-400'
              }`}
            >
              {!status
                ? 'Checking...'
                : status.streamDeckRunning
                  ? 'Running'
                  : status.streamDeckDetected
                    ? 'Installed'
                    : 'Not Detected'}
            </span>
          </div>

          <div className="rounded-xl bg-white/[0.03] border border-white/8 px-3.5 py-2.5 flex items-center justify-between">
            <span className="text-xs text-zinc-400">Plugin Status</span>
            <span
              className={`text-xs font-semibold ${
                updateAvailable
                  ? 'text-amber-300'
                  : pluginInstalled
                    ? 'text-emerald-300'
                    : 'text-zinc-400'
              }`}
            >
              {!status
                ? 'Checking...'
                : updateAvailable
                  ? `Update Ready (v${status.bundledVersion})`
                  : pluginInstalled
                    ? `Installed (v${status.installedVersion})`
                    : 'Not Installed'}
            </span>
          </div>

          <div className="rounded-xl bg-white/[0.03] border border-white/8 px-3.5 py-2.5 flex items-center justify-between">
            <span className="text-xs text-zinc-400">Local Bridge</span>
            <span
              className={`text-xs font-semibold ${
                status?.apiActive ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {!status ? 'Checking...' : status.apiActive ? 'Active (Loopback)' : 'Inactive'}
            </span>
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <button
            onClick={handleInstall}
            disabled={busy !== null}
            className="px-4 py-2 rounded-xl text-[13px] font-bold flex items-center gap-2 transition border bg-sky-500/20 text-sky-200 border-sky-400/40 hover:bg-sky-500/30 disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            {busy === 'install'
              ? 'Installing...'
              : updateAvailable
                ? 'Update Stream Deck Plugin'
                : pluginInstalled
                  ? 'Reinstall Plugin'
                  : 'Install Stream Deck Plugin'}
          </button>

          {pluginInstalled && (
            <button
              onClick={handleUninstall}
              disabled={busy !== null}
              className="px-3.5 py-2 rounded-xl text-[13px] font-semibold flex items-center gap-2 transition border bg-white/[0.04] text-zinc-300 border-white/10 hover:bg-rose-500/15 hover:text-rose-200 hover:border-rose-400/35 disabled:opacity-50"
            >
              <Trash2 className="w-3.5 h-3.5" />
              {busy === 'uninstall' ? 'Removing...' : 'Uninstall'}
            </button>
          )}

          {status?.streamDeckDetected && (
            <button
              onClick={handleRestart}
              disabled={busy !== null}
              className="px-3.5 py-2 rounded-xl text-[13px] font-semibold flex items-center gap-2 transition border bg-white/[0.04] text-zinc-300 border-white/10 hover:bg-white/[0.09] hover:text-white disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busy === 'restart' ? 'animate-spin' : ''}`} />
              {busy === 'restart' ? 'Restarting...' : 'Restart Stream Deck'}
            </button>
          )}
        </div>

        {notice && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-[13px] flex items-center gap-2 border ${
              notice.kind === 'ok'
                ? 'bg-emerald-500/12 border-emerald-400/30 text-emerald-200'
                : 'bg-rose-500/12 border-rose-400/30 text-rose-200'
            }`}
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice.text}</span>
          </div>
        )}
      </div>

      {/* Included Actions Grid */}
      <div className="rounded-2xl theme-card p-5 space-y-3.5">
        <div className="flex items-center justify-between">
          <h3 className="text-[15px] font-bold text-white">Included Stream Deck Actions</h3>
          <span className="text-xs font-medium text-zinc-400">
            Find under the <span className="text-zinc-200 font-semibold">Nanoleaf</span> category
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {STREAM_DECK_ACTIONS.map((act) => {
            const Icon = act.icon;
            return (
              <div
                key={act.name}
                className="rounded-xl bg-white/[0.03] border border-white/8 p-3.5 space-y-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div
                      className={`w-8 h-8 rounded-lg bg-gradient-to-br border flex items-center justify-center shrink-0 ${act.gradient}`}
                    >
                      <Icon className="w-4 h-4" />
                    </div>
                    <span className="text-[14px] font-semibold text-white">{act.name}</span>
                  </div>
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-white/6 text-zinc-300 border border-white/10">
                    {act.badge}
                  </span>
                </div>
                <p className="text-xs text-zinc-400 leading-relaxed">{act.description}</p>
              </div>
            );
          })}
        </div>
      </div>

      {/* Quick Setup Guide */}
      <div className="rounded-2xl theme-card p-4 text-[13px] text-zinc-400 flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-zinc-200 font-semibold">Quick setup:</span> Click{' '}
          <span className="text-zinc-200">Install Stream Deck Plugin</span> above, open Elgato
          Stream Deck, then drag any action from the{' '}
          <span className="text-zinc-200 font-semibold">Nanoleaf</span> category onto a key.
        </div>
      </div>
    </div>
  );
};
