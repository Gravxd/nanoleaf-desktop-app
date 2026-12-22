import React from 'react';
import { Download, ExternalLink, RefreshCw, ShieldCheck, X } from 'lucide-react';
import type { UpdateState } from '../types/lighting';

interface UpdateBannerProps {
  updateState: UpdateState;
  dismissed: boolean;
  onDismiss: () => void;
  onDownload: () => void;
  onInstall: () => void;
  onOpenGitHub: (url?: string) => void;
}

function formatMb(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 MB';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const UpdateBanner: React.FC<UpdateBannerProps> = ({
  updateState,
  dismissed,
  onDismiss,
  onDownload,
  onInstall,
  onOpenGitHub,
}) => {
  if (dismissed) return null;

  if (updateState.state === 'available') {
    return (
      <div className="rounded-2xl border border-sky-400/35 bg-sky-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-2 text-[13px] font-bold text-white">
            <Download className="w-4 h-4 text-sky-400 shrink-0" />
            <span>
              Update v{updateState.version} is available — would you like to download it?
            </span>
          </div>
          {updateState.notes && (
            <p className="text-xs text-zinc-300 truncate">{updateState.notes}</p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenGitHub(updateState.releaseUrl)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/6 hover:bg-white/12 border border-white/12 text-zinc-200 flex items-center gap-1.5 transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            View on GitHub
          </button>
          <button
            type="button"
            onClick={onDownload}
            className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-sky-400 text-slate-950 hover:bg-sky-300 flex items-center gap-1.5 transition"
          >
            <Download className="w-3.5 h-3.5" />
            Download Update
          </button>
          <button
            type="button"
            onClick={onDismiss}
            title="Dismiss"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  if (updateState.state === 'downloading' || updateState.state === 'verifying') {
    const pct = updateState.state === 'verifying' ? 100 : updateState.percent;
    return (
      <div className="rounded-2xl border border-sky-400/30 bg-sky-500/10 px-4 py-3 space-y-2">
        <div className="flex items-center justify-between text-[13px]">
          <span className="font-semibold text-white flex items-center gap-2">
            <RefreshCw className="w-3.5 h-3.5 text-sky-400 animate-spin" />
            {updateState.state === 'verifying'
              ? `Verifying SHA-256 checksum for v${updateState.version}...`
              : `Downloading v${updateState.version}...`}
          </span>
          <span className="text-xs font-mono text-sky-200">
            {updateState.state === 'downloading' && updateState.total > 0
              ? `${pct}% (${formatMb(updateState.transferred)} / ${formatMb(updateState.total)})`
              : `${pct}%`}
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-white/10 overflow-hidden">
          <div
            className="h-full rounded-full bg-sky-400 transition-all duration-150"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    );
  }

  if (updateState.state === 'ready') {
    return (
      <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/10 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-[13px] text-emerald-100">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>
            <strong className="text-white">v{updateState.version}</strong> downloaded &amp; SHA-256
            verified. Ready to install silently and restart.
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenGitHub(updateState.releaseUrl)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-white/6 hover:bg-white/12 border border-white/12 text-zinc-200 flex items-center gap-1.5 transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            View on GitHub
          </button>
          <button
            type="button"
            onClick={onInstall}
            className="px-3.5 py-1.5 rounded-lg text-xs font-bold bg-emerald-400 text-slate-950 hover:bg-emerald-300 transition"
          >
            Install &amp; Restart
          </button>
        </div>
      </div>
    );
  }

  return null;
};
