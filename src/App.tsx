import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bookmark,
  Clock,
  Layers,
  LayoutGrid,
  Minus,
  Palette,
  Power,
  Settings,
  Sparkles,
  Square,
  Sun,
  X,
} from 'lucide-react';
import type {
  AppSettings,
  AudioSessionItem,
  CornerCalibration,
  DeviceInfo,
  LightingMode,
  LightingState,
  Preset,
  UpdateState,
} from './types/lighting';
import {
  BUILTIN_PRESETS,
  UI_THEMES,
  buildDefaultCorners,
  createDefaultSettings,
  createDefaultState,
} from './engine/defaults';
import { applyOutputLut, buildOutputLut, clamp } from './engine/color';
import {
  renderEffectFrame,
  renderGradientFrame,
  renderSolidFrame,
} from './engine/effects';
import { AudioReactiveEngine } from './engine/audioSync';
import { StripPreview, type StripPreviewHandle } from './components/StripPreview';
import { SolidPanel } from './components/SolidPanel';
import { GradientPanel } from './components/GradientPanel';
import { EffectsPanel } from './components/EffectsPanel';
import { AudioPanel, type AudioPanelHandle } from './components/AudioPanel';
import { PresetsPanel } from './components/PresetsPanel';
import { StreamDeckPanel } from './components/StreamDeckPanel';
import { SettingsPanel } from './components/SettingsPanel';
import { UpdateBanner } from './components/UpdateBanner';
import { ChangelogModal } from './components/ChangelogModal';
import { compareVersions } from './changelog';

type NavTab = LightingMode | 'presets' | 'streamdeck' | 'settings';

const NAV_ITEMS: Array<{
  id: NavTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'effect', label: 'Effects', icon: Sparkles },
  { id: 'audio', label: 'Audio Sync', icon: Activity },
  { id: 'solid', label: 'Solid & White', icon: Palette },
  { id: 'gradient', label: 'Gradient', icon: Layers },
  { id: 'presets', label: 'Presets', icon: Bookmark },
  { id: 'streamdeck', label: 'Stream Deck', icon: LayoutGrid },
  { id: 'settings', label: 'Settings', icon: Settings },
];

const SLEEP_OPTIONS = [0, 15, 30, 60, 120];

function isAnimatedState(s: LightingState): boolean {
  if (!s.power || s.brightness <= 0) return false;
  if (s.mode === 'effect' || s.mode === 'audio') return true;
  if (s.mode === 'gradient' && s.gradient.animate) return true;
  return false;
}

export const App: React.FC = () => {
  const [device, setDevice] = useState<DeviceInfo>({
    connected: false,
    model: '',
    productName: 'Searching for Nanoleaf USB strip...',
    serialNumber: '',
    ledCount: 75,
    firmwareVersion: '',
    hardwareVersion: '',
  });
  const [nanoleafRunning, setNanoleafRunning] = useState(false);
  const [activeTab, setActiveTab] = useState<NavTab>('effect');
  const [state, setState] = useState<LightingState>(() => createDefaultState());
  const [settings, setSettings] = useState<AppSettings>(() => createDefaultSettings(75));
  const [presets, setPresets] = useState<Preset[]>(BUILTIN_PRESETS);
  const [audioSessions, setAudioSessions] = useState<AudioSessionItem[]>([]);
  const [audioActive, setAudioActive] = useState(false);
  const [audioError, setAudioError] = useState<string | undefined>();
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number>(0);
  const [highlightCorner, setHighlightCorner] = useState<
    keyof Pick<CornerCalibration, 'topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft'> | null
  >(null);
  const [appVersion, setAppVersion] = useState<string>('1.0.7');
  const [updateState, setUpdateState] = useState<UpdateState>({
    state: 'idle',
    currentVersion: '1.0.7',
  });
  const [updateBannerDismissed, setUpdateBannerDismissed] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [previousVersion, setPreviousVersion] = useState<string | null>(null);

  const stateRef = useRef(state);
  const settingsRef = useRef(settings);
  const deviceRef = useRef(device);
  const presetsRef = useRef(presets);
  const activeTabRef = useRef(activeTab);
  const presetCycleRef = useRef(0);
  const lastNonAudioModeRef = useRef<LightingMode>('effect');
  const powerBeforeSleepRef = useRef<boolean | null>(null);
  const audioEngineRef = useRef<AudioReactiveEngine>(new AudioReactiveEngine());
  const stripPreviewRef = useRef<StripPreviewHandle | null>(null);
  const audioPanelRef = useRef<AudioPanelHandle | null>(null);
  const storeLoadedRef = useRef(false);

  // Reusable zero-allocation buffers + smooth transition blend buffer
  const rawBufRef = useRef<Uint8Array>(new Uint8Array(75 * 3));
  const targetOutRef = useRef<Uint8Array>(new Uint8Array(75 * 3));
  const blendedFloatRef = useRef<Float32Array>(new Float32Array(75 * 3));
  const outBufRef = useRef<Uint8Array>(new Uint8Array(75 * 3));
  const dirtyRef = useRef(true);
  const settlingFramesRef = useRef(0);

  const outputLut = useMemo(
    () => buildOutputLut(state.brightness, settings.colorCalibration),
    [state.brightness, settings.colorCalibration]
  );
  const lutRef = useRef(outputLut);
  lutRef.current = outputLut;

  stateRef.current = state;
  settingsRef.current = settings;
  deviceRef.current = device;
  presetsRef.current = presets;
  activeTabRef.current = activeTab;

  // Apply UI theme attribute to document root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.uiTheme || 'obsidian');
  }, [settings.uiTheme]);

  // Trigger smooth crossfade settle & mark static frame dirty on state changes
  useEffect(() => {
    dirtyRef.current = true;
    settlingFramesRef.current = settings.smoothTransitions ? 14 : 0;
  }, [
    state,
    outputLut,
    device.connected,
    device.ledCount,
    highlightCorner,
    settings.corners,
    settings.smoothTransitions,
  ]);

  const refreshAudioSessions = useCallback(async () => {
    const list = await window.nanoleaf.listAudioSessions();
    setAudioSessions(list);
  }, []);

  // Load persisted config & initial device info
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [dev, stored, running, sessions, currentVer, initialUpdate] = await Promise.all([
        window.nanoleaf.getDevice(),
        window.nanoleaf.loadStore(),
        window.nanoleaf.isNanoleafDesktopRunning(),
        window.nanoleaf.listAudioSessions(),
        window.nanoleaf.getAppVersion(),
        window.nanoleaf.getUpdateState(),
      ]);
      if (cancelled) return;

      setDevice(dev);
      setNanoleafRunning(running);
      setAudioSessions(sessions);
      setAppVersion(currentVer);
      setUpdateState(initialUpdate);

      if (stored.lastSeenVersion && compareVersions(currentVer, stored.lastSeenVersion) > 0) {
        setPreviousVersion(stored.lastSeenVersion);
        setChangelogOpen(true);
      } else if (stored.lastSeenVersion !== currentVer) {
        window.nanoleaf.saveStore({ lastSeenVersion: currentVer });
      }

      const ledCount = dev.ledCount || 75;
      const defaultState = createDefaultState();
      const defaultSettings = createDefaultSettings(ledCount);

      if (stored.state) {
        const rawMode = stored.state.mode as string | undefined;
        const validMode: LightingMode =
          rawMode === 'solid' ||
          rawMode === 'gradient' ||
          rawMode === 'effect' ||
          rawMode === 'audio'
            ? rawMode
            : defaultState.mode;
        const storedAudio = stored.state.audio;
        // Smoothly migrate pre-v1.0.7 configs to the new non-flashy Adaptive Flow defaults
        const mergedAudio =
          storedAudio && storedAudio.dynamicColors === undefined
            ? {
                ...defaultState.audio,
                targetPid: storedAudio.targetPid ?? defaultState.audio.targetPid,
                targetProcessName:
                  storedAudio.targetProcessName ?? defaultState.audio.targetProcessName,
              }
            : { ...defaultState.audio, ...(storedAudio ?? {}) };

        const merged: LightingState = {
          ...defaultState,
          ...stored.state,
          mode: validMode,
          solid: {
            ...defaultState.solid,
            ...(stored.state.solid ?? {}),
            circadian: {
              ...defaultState.solid.circadian,
              ...(stored.state.solid?.circadian ?? {}),
            },
          },
          gradient: { ...defaultState.gradient, ...(stored.state.gradient ?? {}) },
          effect: { ...defaultState.effect, ...(stored.state.effect ?? {}) },
          audio: mergedAudio,
        };
        setState(merged);
        setActiveTab(merged.mode);
      }

      if (stored.settings) {
        const mergedSettings: AppSettings = {
          ...defaultSettings,
          ...stored.settings,
          corners: {
            ...(dev.connected ? buildDefaultCorners(ledCount) : defaultSettings.corners),
            ...(stored.settings.corners ?? {}),
          },
          colorCalibration: {
            ...defaultSettings.colorCalibration,
            ...(stored.settings.colorCalibration ?? {}),
          },
        };
        setSettings(mergedSettings);
        window.nanoleaf.applySettings(mergedSettings);
      }

      if (Array.isArray(stored.presets) && stored.presets.length > 0) {
        const filtered = stored.presets.filter(
          (p) =>
            p.mode === 'solid' ||
            p.mode === 'gradient' ||
            p.mode === 'effect' ||
            p.mode === 'audio'
        );
        if (filtered.length > 0) setPresets(filtered);
      }

      storeLoadedRef.current = true;
      dirtyRef.current = true;
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced config persistence + sync tray presets menu
  useEffect(() => {
    if (!storeLoadedRef.current) return;
    window.nanoleaf.updateTrayPresets(presets.map((p) => ({ id: p.id, name: p.name })));
    const timer = setTimeout(() => {
      const persistedState =
        powerBeforeSleepRef.current !== null
          ? { ...state, power: powerBeforeSleepRef.current }
          : state;
      window.nanoleaf.saveStore({ state: persistedState, settings, presets });
    }, 400);
    return () => clearTimeout(timer);
  }, [state, settings, presets]);

  useEffect(() => {
    if (!storeLoadedRef.current) return;
    if (state.mode !== 'audio') {
      lastNonAudioModeRef.current = state.mode;
    }
    window.nanoleaf.syncState({
      power: state.power,
      brightness: state.brightness,
      mode: state.mode,
    });
  }, [state.power, state.brightness, state.mode]);

  useEffect(() => {
    if (!storeLoadedRef.current) return;
    window.nanoleaf.applySettings(settings);
  }, [settings]);

  // Sleep countdown timer
  useEffect(() => {
    if (sleepRemainingSec <= 0) return;
    const t = setInterval(() => {
      setSleepRemainingSec((prev) => {
        if (prev <= 1) {
          setState((s) => ({ ...s, power: false }));
          window.nanoleaf.blackoutNow();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [sleepRemainingSec > 0]);

  const applyPreset = useCallback((preset: Preset) => {
    setState((prev) => ({
      ...prev,
      power: true,
      brightness: preset.brightness,
      mode: preset.mode,
      ...(preset.solid
        ? {
            solid: {
              ...prev.solid,
              ...preset.solid,
              circadian: {
                ...prev.solid.circadian,
                ...(preset.solid.circadian ?? {}),
              },
            },
          }
        : {}),
      ...(preset.gradient ? { gradient: { ...preset.gradient } } : {}),
      ...(preset.effect ? { effect: { ...preset.effect } } : {}),
      ...(preset.audio ? { audio: { ...prev.audio, ...preset.audio } } : {}),
    }));
    setActiveTab(preset.mode);
  }, []);

  // Subscribe to Electron main events (USB status, hardware buttons, sleep/wake, hotkeys, native audio bins)
  useEffect(() => {
    const unsubDev = window.nanoleaf.onDeviceChanged((info) => {
      setDevice(info);
      dirtyRef.current = true;
    });

    const unsubBtn = window.nanoleaf.onButtonPress((ev) => {
      if (ev.button === 'power') {
        setState((prev) => ({ ...prev, power: !prev.power }));
      } else if (ev.button === 'scene') {
        const list = presetsRef.current;
        if (list.length > 0) {
          presetCycleRef.current = (presetCycleRef.current + 1) % list.length;
          applyPreset(list[presetCycleRef.current]);
        }
      }
    });

    const unsubPower = window.nanoleaf.onPowerEvent((ev) => {
      if (ev.type === 'suspend' || ev.type === 'shutdown' || ev.type === 'display-off') {
        if (powerBeforeSleepRef.current === null) {
          powerBeforeSleepRef.current = stateRef.current.power;
        }
        audioEngineRef.current.setStatus(false);
        setAudioActive(false);
        setState((prev) => ({ ...prev, power: false }));
      } else if (ev.type === 'resume' || ev.type === 'display-on') {
        if (powerBeforeSleepRef.current !== null && settingsRef.current.autoRestoreOnWake) {
          const restore = powerBeforeSleepRef.current;
          powerBeforeSleepRef.current = null;
          setState((prev) => ({ ...prev, power: restore }));
        }
        dirtyRef.current = true;
      }
    });

    const unsubCmd = window.nanoleaf.onCommand((cmd) => {
      if (cmd.type === 'toggle-power') {
        powerBeforeSleepRef.current = null;
        setState((prev) => ({ ...prev, power: !prev.power }));
        dirtyRef.current = true;
      } else if (cmd.type === 'power-on') {
        powerBeforeSleepRef.current = null;
        setState((prev) => ({ ...prev, power: true }));
        dirtyRef.current = true;
      } else if (cmd.type === 'power-off') {
        powerBeforeSleepRef.current = null;
        setState((prev) => ({ ...prev, power: false }));
        dirtyRef.current = true;
      } else if (cmd.type === 'brightness-delta' && typeof cmd.value === 'number') {
        const delta = cmd.value;
        powerBeforeSleepRef.current = null;
        setState((prev) => {
          const next = clamp(prev.brightness + delta, 0, 100);
          return { ...prev, brightness: next, power: next > 0 };
        });
        dirtyRef.current = true;
      } else if (cmd.type === 'next-preset') {
        powerBeforeSleepRef.current = null;
        const list = presetsRef.current;
        if (list.length > 0) {
          presetCycleRef.current = (presetCycleRef.current + 1) % list.length;
          applyPreset(list[presetCycleRef.current]);
        }
        dirtyRef.current = true;
      } else if (cmd.type === 'apply-preset' && typeof cmd.value === 'string') {
        const found = presetsRef.current.find((p) => p.id === cmd.value);
        if (found) applyPreset(found);
      } else if (cmd.type === 'toggle-audio-sync') {
        powerBeforeSleepRef.current = null;
        setState((prev) => {
          if (prev.power && prev.mode === 'audio') {
            return { ...prev, mode: lastNonAudioModeRef.current };
          }
          if (prev.mode !== 'audio') {
            lastNonAudioModeRef.current = prev.mode;
          }
          return { ...prev, power: true, mode: 'audio' };
        });
        dirtyRef.current = true;
      }
    });

    const unsubBins = window.nanoleaf.onAudioBins((bins) => {
      audioEngineRef.current.pushRawBins(bins);
    });

    const unsubAudioStatus = window.nanoleaf.onAudioStatus((status) => {
      audioEngineRef.current.setStatus(status.active, status.error);
      setAudioActive(status.active);
      setAudioError(status.error);
    });

    const unsubUpdate = window.nanoleaf.onUpdateState((next) => {
      setUpdateState(next);
      if (next.state === 'available' || next.state === 'ready') {
        setUpdateBannerDismissed(false);
      }
    });

    return () => {
      unsubDev();
      unsubBtn();
      unsubPower();
      unsubCmd();
      unsubBins();
      unsubAudioStatus();
      unsubUpdate();
    };
  }, [applyPreset]);

  // Start / stop native Windows per-process WASAPI loopback strictly when Audio Sync is active
  const startAudioLoopback = useCallback(
    async (pid: number) => {
      setAudioError(undefined);
      await window.nanoleaf.startAudioLoopback(pid);
    },
    []
  );

  useEffect(() => {
    const needAudio = state.power && state.mode === 'audio';
    if (needAudio) {
      refreshAudioSessions();
      startAudioLoopback(state.audio.targetPid);
    } else {
      window.nanoleaf.stopAudioLoopback();
      audioEngineRef.current.setStatus(false);
      setAudioActive(false);
      setAudioError(undefined);
    }
  }, [state.power, state.mode, state.audio.targetPid, startAudioLoopback, refreshAudioSessions]);

  // Redraw preview immediately when window returns from tray
  useEffect(() => {
    const onVis = () => {
      if (!document.hidden) dirtyRef.current = true;
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, []);

  // Gentle 30-second refresh for Real-Time Circadian Sync (near-zero CPU & USB overhead)
  useEffect(() => {
    if (!state.power || state.mode !== 'solid' || state.solid.mode !== 'circadian') return;
    dirtyRef.current = true;
    const t = setInterval(() => {
      dirtyRef.current = true;
    }, 30000);
    return () => clearInterval(t);
  }, [state.power, state.mode, state.solid.mode]);

  // Core lighting loop with smooth crossfading and zero-traffic static idle skipping
  useEffect(() => {
    const startTime = performance.now();
    const animated = isAnimatedState(state);
    const intervalMs = animated
      ? Math.max(20, Math.round(1000 / Math.max(15, settings.fps)))
      : settings.smoothTransitions
        ? 28
        : 120;

    const tick = () => {
      const curState = stateRef.current;
      const curSettings = settingsRef.current;
      const isAnim = isAnimatedState(curState);
      const isSettling = settlingFramesRef.current > 0;

      if (!isAnim && !dirtyRef.current && !isSettling) {
        return;
      }
      dirtyRef.current = false;

      const ledCount = Math.max(1, deviceRef.current.ledCount || 75);
      const byteLen = ledCount * 3;
      if (rawBufRef.current.length !== byteLen) {
        rawBufRef.current = new Uint8Array(byteLen);
        targetOutRef.current = new Uint8Array(byteLen);
        blendedFloatRef.current = new Float32Array(byteLen);
        outBufRef.current = new Uint8Array(byteLen);
      }

      const rawRgb = rawBufRef.current;
      const targetOut = targetOutRef.current;
      const blended = blendedFloatRef.current;
      const outRgb = outBufRef.current;
      const timeSec = (performance.now() - startTime) / 1000;

      if (!curState.power || curState.brightness <= 0) {
        rawRgb.fill(0);
        targetOut.fill(0);
      } else {
        switch (curState.mode) {
          case 'solid':
            renderSolidFrame(rawRgb, ledCount, curState.solid);
            break;
          case 'gradient':
            renderGradientFrame(rawRgb, ledCount, curState.gradient, timeSec);
            break;
          case 'effect':
            renderEffectFrame(rawRgb, ledCount, curState.effect, timeSec);
            break;
          case 'audio': {
            const audioData = audioEngineRef.current.render(
              rawRgb,
              ledCount,
              curState.audio,
              timeSec
            );
            if (!document.hidden && activeTabRef.current === 'audio') {
              audioPanelRef.current?.draw(audioData);
            }
            break;
          }
        }

        applyOutputLut(rawRgb, targetOut, lutRef.current);
      }

      // Smooth frame crossfade when enabled (skipped in audio mode so beats remain snappy)
      if (curSettings.smoothTransitions && curState.mode !== 'audio') {
        const finalSettleStep = isSettling && settlingFramesRef.current === 1;
        if (finalSettleStep) {
          outRgb.set(targetOut);
          for (let i = 0; i < byteLen; i++) blended[i] = targetOut[i];
          settlingFramesRef.current = 0;
        } else {
          const alpha = isSettling ? 0.28 : 0.42;
          let maxDiff = 0;
          for (let i = 0; i < byteLen; i++) {
            const next = blended[i] + (targetOut[i] - blended[i]) * alpha;
            const diff = Math.abs(targetOut[i] - next);
            if (diff > maxDiff) maxDiff = diff;
            blended[i] = diff < 0.8 ? targetOut[i] : next;
            outRgb[i] = Math.round(blended[i]);
          }
          if (isSettling) {
            settlingFramesRef.current = maxDiff < 1.0 ? 0 : settlingFramesRef.current - 1;
          }
        }
      } else {
        outRgb.set(targetOut);
        for (let i = 0; i < byteLen; i++) blended[i] = targetOut[i];
        settlingFramesRef.current = 0;
      }

      if (deviceRef.current.connected) {
        window.nanoleaf.sendFrame(outRgb);
      }

      if (!document.hidden) {
        stripPreviewRef.current?.draw(
          curState.power ? rawRgb : outRgb,
          curState.power,
          curState.brightness
        );
      }
    };

    tick();
    const timer = setInterval(tick, intervalMs);
    return () => clearInterval(timer);
  }, [
    settings.fps,
    settings.smoothTransitions,
    state.power,
    state.mode,
    state.gradient.animate,
    state.brightness,
  ]);

  const handleSelectNav = (tab: NavTab) => {
    setActiveTab(tab);
    if (tab === 'solid' || tab === 'gradient' || tab === 'effect' || tab === 'audio') {
      setState((prev) => ({ ...prev, mode: tab, power: true }));
    }
  };

  const saveCurrentPreset = (name: string) => {
    const newPreset: Preset = {
      id: `user-${Date.now()}`,
      name,
      mode: state.mode,
      brightness: state.brightness,
      createdAt: Date.now(),
      ...(state.mode === 'solid' ? { solid: { ...state.solid } } : {}),
      ...(state.mode === 'gradient' ? { gradient: { ...state.gradient } } : {}),
      ...(state.mode === 'effect' ? { effect: { ...state.effect } } : {}),
      ...(state.mode === 'audio' ? { audio: { ...state.audio } } : {}),
    };
    setPresets((prev) => [newPreset, ...prev]);
  };

  const handleCloseOfficialNanoleaf = async () => {
    await window.nanoleaf.killNanoleafDesktop();
    const stillRunning = await window.nanoleaf.isNanoleafDesktopRunning();
    setNanoleafRunning(stillRunning);
    const dev = await window.nanoleaf.getDevice();
    setDevice(dev);
    dirtyRef.current = true;
  };

  const cycleSleepTimer = () => {
    const currentMin = Math.ceil(sleepRemainingSec / 60);
    const nextOption = SLEEP_OPTIONS.find((m) => m > currentMin) ?? 0;
    setSleepRemainingSec(nextOption * 60);
  };

  const formatTimer = (sec: number): string => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div
      className="h-screen w-screen flex flex-col text-zinc-100 overflow-hidden"
      style={{ backgroundColor: 'var(--bg-app)' }}
    >
      {/* Custom Titlebar */}
      <header
        className="h-12 shrink-0 border-b flex items-center justify-between px-4 app-drag"
        style={{ backgroundColor: 'var(--bg-header)', borderColor: 'var(--border-subtle)' }}
      >
        <div className="flex items-center gap-3">
          <div
            className="w-7 h-7 rounded-lg flex items-center justify-center shadow-md"
            style={{
              background:
                'linear-gradient(135deg, var(--accent) 0%, #818cf8 55%, #34d399 100%)',
            }}
          >
            <Sparkles className="w-4 h-4 text-slate-950" />
          </div>
          <span className="font-brand text-[15px] tracking-tight text-white">
            Nanoleaf Control Panel
          </span>
          <span className="text-xs font-medium px-2.5 py-0.5 rounded-full bg-white/6 border border-white/10 text-zinc-200 flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full ${
                device.connected ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            {device.connected
              ? `${device.productName} • ${device.ledCount} LEDs`
              : 'Searching for USB strip'}
          </span>
        </div>

        <div className="flex items-center gap-1 app-no-drag">
          <button
            onClick={() => window.nanoleaf.windowMinimize()}
            className="w-8 h-7 rounded-lg flex items-center justify-center text-zinc-300 hover:bg-white/10 hover:text-white transition"
            title="Minimize"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => window.nanoleaf.windowMaximize()}
            className="w-8 h-7 rounded-lg flex items-center justify-center text-zinc-300 hover:bg-white/10 hover:text-white transition"
            title="Maximize"
          >
            <Square className="w-3 h-3" />
          </button>
          <button
            onClick={() => window.nanoleaf.windowClose()}
            className="w-8 h-7 rounded-lg flex items-center justify-center text-zinc-300 hover:bg-rose-500/80 hover:text-white transition"
            title={settings.minimizeToTray ? 'Minimize to Tray' : 'Close'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Split Body */}
      <div className="flex-1 flex min-h-0">
        {/* Sidebar */}
        <aside
          className="w-60 shrink-0 border-r flex flex-col justify-between p-3.5"
          style={{ backgroundColor: 'var(--bg-sidebar)', borderColor: 'var(--border-subtle)' }}
        >
          <div className="space-y-4">
            <nav className="space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isSelected = activeTab === item.id;
                const isActiveMode = state.power && state.mode === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleSelectNav(item.id)}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-[14px] font-semibold transition ${
                      isSelected
                        ? 'theme-pill-active'
                        : 'text-zinc-300 hover:bg-white/[0.05] hover:text-white border border-transparent'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="w-4 h-4" />
                      {item.label}
                    </span>
                    {isActiveMode && (
                      <span className="w-2 h-2 rounded-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                    )}
                  </button>
                );
              })}
            </nav>

            {/* Quick UI Style Swatches */}
            <div className="px-2 pt-2 border-t border-white/8 space-y-2">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Style
              </div>
              <div className="flex items-center gap-2">
                {UI_THEMES.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setSettings((prev) => ({ ...prev, uiTheme: t.id }))}
                    className={`w-6 h-6 rounded-full border-2 transition transform hover:scale-110 ${
                      settings.uiTheme === t.id ? 'border-white scale-110' : 'border-white/20'
                    }`}
                    style={{ backgroundColor: t.accent }}
                    title={t.name}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* Master Power, Brightness & Sleep Timer */}
          <div className="rounded-2xl theme-card p-3.5 space-y-3.5">
            <button
              onClick={() => {
                const nextPower = !state.power;
                setState((prev) => ({ ...prev, power: nextPower }));
                if (!nextPower && !settings.smoothTransitions) {
                  window.nanoleaf.blackoutNow();
                }
              }}
              className={`w-full py-2.5 rounded-xl text-[14px] font-bold flex items-center justify-center gap-2 transition border ${
                state.power
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40 hover:bg-emerald-500/30'
                  : 'bg-white/6 text-zinc-300 border-white/12 hover:bg-white/12'
              }`}
            >
              <Power className="w-4 h-4" />
              {state.power ? 'Lights On' : 'Lights Off'}
            </button>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[13px] text-zinc-300">
                <span className="flex items-center gap-1.5 font-medium">
                  <Sun className="w-3.5 h-3.5 text-amber-300" />
                  Brightness
                </span>
                <span className="font-mono font-semibold text-white">{state.brightness}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={state.brightness}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setState((prev) => ({ ...prev, brightness: val, power: val > 0 }));
                }}
                className="w-full"
              />
            </div>

            <button
              onClick={cycleSleepTimer}
              className={`w-full py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-between border transition ${
                sleepRemainingSec > 0
                  ? 'theme-pill-active'
                  : 'bg-white/[0.03] border-white/10 text-zinc-300 hover:bg-white/[0.07]'
              }`}
              title="Click to cycle auto-off sleep timer (Off / 15m / 30m / 1h / 2h)"
            >
              <span className="flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                Sleep Timer
              </span>
              <span className="font-mono">
                {sleepRemainingSec > 0 ? formatTimer(sleepRemainingSec) : 'Off'}
              </span>
            </button>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 overflow-y-auto p-6 space-y-5">
          <UpdateBanner
            updateState={updateState}
            dismissed={updateBannerDismissed}
            onDismiss={() => setUpdateBannerDismissed(true)}
            onDownload={() => void window.nanoleaf.downloadUpdate()}
            onInstall={() => void window.nanoleaf.installUpdate()}
            onOpenGitHub={(url) => void window.nanoleaf.openReleasePage(url)}
          />

          {(nanoleafRunning || (!device.connected && device.error)) && (
            <div className="rounded-2xl border border-amber-400/35 bg-amber-500/12 px-4 py-3 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 text-[13px] text-amber-100">
                <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                <div>
                  {nanoleafRunning
                    ? 'The official Nanoleaf Desktop app is running and may hold exclusive control over your USB strip.'
                    : device.error}
                </div>
              </div>
              {nanoleafRunning ? (
                <button
                  onClick={handleCloseOfficialNanoleaf}
                  className="px-3.5 py-1.5 rounded-lg text-[13px] font-bold bg-amber-400 text-slate-950 hover:bg-amber-300 shrink-0 transition"
                >
                  Close Nanoleaf & Connect
                </button>
              ) : (
                <button
                  onClick={() => window.nanoleaf.reconnectDevice().then(setDevice)}
                  className="px-3.5 py-1.5 rounded-lg text-[13px] font-bold bg-white/12 hover:bg-white/20 text-white shrink-0 transition"
                >
                  Retry USB
                </button>
              )}
            </div>
          )}

          {/* Crisp 2x Retina Strip Preview */}
          <StripPreview
            ref={stripPreviewRef}
            ledCount={device.ledCount || 75}
            power={state.power}
            brightness={state.brightness}
            corners={settings.corners}
            highlightCorner={activeTab === 'settings' ? highlightCorner : null}
          />

          {activeTab === 'solid' && (
            <SolidPanel
              config={state.solid}
              onChange={(solid) =>
                setState((prev) => ({ ...prev, mode: 'solid', power: true, solid }))
              }
            />
          )}

          {activeTab === 'gradient' && (
            <GradientPanel
              config={state.gradient}
              onChange={(gradient) =>
                setState((prev) => ({ ...prev, mode: 'gradient', power: true, gradient }))
              }
            />
          )}

          {activeTab === 'effect' && (
            <EffectsPanel
              config={state.effect}
              onChange={(effect) =>
                setState((prev) => ({ ...prev, mode: 'effect', power: true, effect }))
              }
            />
          )}

          {activeTab === 'audio' && (
            <AudioPanel
              ref={audioPanelRef}
              config={state.audio}
              active={audioActive}
              error={audioError}
              sessions={audioSessions}
              onChange={(audio) =>
                setState((prev) => ({ ...prev, mode: 'audio', power: true, audio }))
              }
              onSelectSource={(targetPid, targetProcessName) =>
                setState((prev) => ({
                  ...prev,
                  mode: 'audio',
                  power: true,
                  audio: { ...prev.audio, targetPid, targetProcessName },
                }))
              }
              onRefreshSessions={refreshAudioSessions}
              onRestartAudio={() => startAudioLoopback(state.audio.targetPid)}
            />
          )}

          {activeTab === 'presets' && (
            <PresetsPanel
              presets={presets}
              onApply={applyPreset}
              onSaveCurrent={saveCurrentPreset}
              onDelete={(id) => setPresets((prev) => prev.filter((p) => p.id !== id))}
            />
          )}

          {activeTab === 'streamdeck' && <StreamDeckPanel />}

          {activeTab === 'settings' && (
            <SettingsPanel
              device={device}
              settings={settings}
              appVersion={appVersion}
              updateState={updateState}
              onChange={setSettings}
              onReconnect={() => window.nanoleaf.reconnectDevice().then(setDevice)}
              onHighlightCorner={setHighlightCorner}
              onCheckUpdates={() => {
                setUpdateBannerDismissed(false);
                void window.nanoleaf.checkForUpdates();
              }}
              onDownloadUpdate={() => void window.nanoleaf.downloadUpdate()}
              onInstallUpdate={() => void window.nanoleaf.installUpdate()}
              onOpenChangelog={() => {
                setPreviousVersion(null);
                setChangelogOpen(true);
              }}
              onOpenGitHub={(url) => void window.nanoleaf.openReleasePage(url)}
            />
          )}
        </main>
      </div>

      <ChangelogModal
        open={changelogOpen}
        currentVersion={appVersion}
        previousVersion={previousVersion}
        onClose={() => {
          setChangelogOpen(false);
          window.nanoleaf.saveStore({ lastSeenVersion: appVersion });
        }}
        onOpenGitHub={(url) => void window.nanoleaf.openReleasePage(url)}
      />
    </div>
  );
};
