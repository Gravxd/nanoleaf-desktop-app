import React, { useEffect } from 'react';
import { ArrowRight, ExternalLink, Sparkles, X } from 'lucide-react';
import { CHANGELOG, compareVersions, type ChangeKind } from '../changelog';

interface ChangelogModalProps {
  open: boolean;
  currentVersion: string;
  previousVersion: string | null;
  onClose: () => void;
  onOpenGitHub: (url?: string) => void;
}

function kindBadge(kind: ChangeKind) {
  switch (kind) {
    case 'added':
      return {
        label: 'Added',
        cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
      };
    case 'improved':
      return {
        label: 'Improved',
        cls: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
      };
    case 'fixed':
      return {
        label: 'Fixed',
        cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
      };
  }
}

export const ChangelogModal: React.FC<ChangelogModalProps> = ({
  open,
  currentVersion,
  previousVersion,
  onClose,
  onOpenGitHub,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const relevantReleases =
    previousVersion && compareVersions(currentVersion, previousVersion) > 0
      ? CHANGELOG.filter(
          (r) =>
            compareVersions(r.version, previousVersion) > 0 &&
            compareVersions(r.version, currentVersion) <= 0
        )
      : CHANGELOG.slice(0, 4);

  const releases = relevantReleases.length > 0 ? relevantReleases : CHANGELOG.slice(0, 2);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[82vh] rounded-2xl border border-white/12 shadow-2xl flex flex-col overflow-hidden"
        style={{ backgroundColor: 'var(--bg-sidebar)' }}
      >
        {/* Header */}
        <div className="px-6 py-5 border-b border-white/10 flex items-start justify-between gap-4 bg-gradient-to-r from-sky-500/10 via-transparent to-transparent">
          <div className="flex items-center gap-3.5">
            <div
              className="w-10 h-10 rounded-xl flex items-center justify-center shadow-md shrink-0"
              style={{
                background:
                  'linear-gradient(135deg, var(--accent) 0%, #818cf8 55%, #34d399 100%)',
              }}
            >
              <Sparkles className="w-5 h-5 text-slate-950" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-brand text-[18px] text-white leading-none">
                  What&apos;s New
                </h2>
                {previousVersion && previousVersion !== currentVersion ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/35 text-[11px] font-semibold text-sky-300 font-mono">
                    v{previousVersion}
                    <ArrowRight className="w-2.5 h-2.5" />
                    v{currentVersion}
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/35 text-[11px] font-semibold text-sky-300 font-mono">
                    v{currentVersion}
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400 mt-1">
                Recent improvements in Nanoleaf Control Panel.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close What's New"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Releases list */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {releases.map((rel) => (
            <div key={rel.version} className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[14px] font-bold text-white">{rel.headline}</div>
                <span className="text-[11px] font-mono font-semibold text-zinc-400 shrink-0">
                  v{rel.version}
                </span>
              </div>
              <ul className="space-y-2">
                {rel.changes.map((item, idx) => {
                  const b = kindBadge(item.kind);
                  return (
                    <li key={idx} className="flex items-start gap-2.5 text-[13px] text-zinc-300">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wide border shrink-0 mt-0.5 ${b.cls}`}
                      >
                        {b.label}
                      </span>
                      <span className="leading-relaxed">{item.text}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-white/10 flex items-center justify-between gap-3 bg-black/20">
          <button
            type="button"
            onClick={() =>
              onOpenGitHub(
                `https://github.com/Gravxd/nanoleaf-desktop-app/releases/tag/v${currentVersion}`
              )
            }
            className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300 hover:text-white transition"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            View Release &amp; Source on GitHub
          </button>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl text-[13px] font-bold bg-sky-500/20 text-sky-200 border border-sky-400/40 hover:bg-sky-500/30 transition"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
