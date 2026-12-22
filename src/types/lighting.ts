export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export type UiThemeId = 'obsidian' | 'midnight' | 'carbon' | 'emerald' | 'crimson';

export type LightingMode = 'solid' | 'gradient' | 'effect' | 'audio';

export type EffectId =
  | 'aurora'
  | 'rainbow'
  | 'cyberpunk'
  | 'breathing'
  | 'fire'
  | 'comet'
  | 'plasma'
  | 'twinkle'
  | 'chase'
  | 'ocean'
  | 'lava'
  | 'sunset-drift'
  | 'scanner'
  | 'matrix'
  | 'dual-breathe'
  | 'prism';

export type AudioModeId =
  | 'adaptive-flow'
  | 'spectrum'
  | 'center-out'
  | 'bass-pulse'
  | 'freq-split'
  | 'beat-strobe'
  | 'ambient-glow'
  | 'vu-peak'
  | 'liquid-wave';

export interface AudioSessionItem {
  pid: number;
  processName: string;
  title: string;
  state: 'active' | 'idle' | 'window';
}

export interface GradientStop {
  id: string;
  position: number; // 0..100
  color: string; // hex #rrggbb
}

export interface CircadianConfig {
  dayKelvin: number; // 3500..7000
  nightKelvin: number; // 1800..3600
  syncBrightness: boolean;
  minBrightness: number; // 10..80 (night floor %)
  maxBrightness: number; // 50..100 (day peak %)
}

export interface SolidConfig {
  mode: 'rgb' | 'cct' | 'circadian';
  color: string; // hex #rrggbb
  kelvin: number; // 1800..7000
  circadian: CircadianConfig;
}

export interface GradientConfig {
  stops: GradientStop[];
  offset: number; // 0..100
  animate: boolean;
  speed: number; // 1..100
  mirror: boolean;
  reverse: boolean;
}

export interface EffectConfig {
  effectId: EffectId;
  speed: number; // 1..100
  intensity: number; // 1..100
  scale: number; // 1..100
  reverse: boolean;
  palette: string[]; // hex colors
}

export interface AudioConfig {
  mode: AudioModeId;
  targetPid: number; // 0 = All System Audio, >0 = specific process tree
  targetProcessName: string;
  sensitivity: number; // 0.3..3.0
  smoothing: number; // 0.1..0.95
  bassBoost: number; // 0.5..2.5
  minBrightness: number; // 0..40
  palette: string[]; // hex colors
  dynamicColors: boolean; // auto-adapt colors to the song's spectral vibe & bass
  beatFlash: boolean;
  mirror: boolean;
}

export interface CornerCalibration {
  topLeft: number;
  topRight: number;
  bottomRight: number;
  bottomLeft: number;
  clockwise: boolean;
}

export interface ColorCalibration {
  gamma: number; // 1.0..2.8
  redGain: number; // 0.5..1.2
  greenGain: number; // 0.5..1.2
  blueGain: number; // 0.5..1.2
  minOutputFloor: number; // 0..20
}

export interface AppSettings {
  uiTheme: UiThemeId;
  autoOffOnDisplayOff: boolean;
  autoOffOnSleepShutdown: boolean;
  autoRestoreOnWake: boolean;
  launchAtStartup: boolean;
  startMinimized: boolean;
  minimizeToTray: boolean;
  enableGlobalHotkeys: boolean;
  smoothTransitions: boolean;
  fps: number; // 20..45
  corners: CornerCalibration;
  colorCalibration: ColorCalibration;
}

export interface Preset {
  id: string;
  name: string;
  mode: LightingMode;
  brightness: number;
  solid?: SolidConfig;
  gradient?: GradientConfig;
  effect?: EffectConfig;
  audio?: AudioConfig;
  createdAt: number;
}

export interface LightingState {
  power: boolean;
  brightness: number; // 0..100
  mode: LightingMode;
  solid: SolidConfig;
  gradient: GradientConfig;
  effect: EffectConfig;
  audio: AudioConfig;
}

export interface DeviceInfo {
  connected: boolean;
  model: string;
  productName: string;
  serialNumber: string;
  ledCount: number;
  firmwareVersion: string;
  hardwareVersion: string;
  path?: string;
  error?: string;
}

export interface HardwareButtonEvent {
  button: 'power' | 'scene';
  gesture: 'single' | 'double' | 'long';
}

export interface PowerLifecycleEvent {
  type: 'suspend' | 'resume' | 'shutdown' | 'display-off' | 'display-on';
}

export interface AppCommandEvent {
  type:
    | 'toggle-power'
    | 'power-on'
    | 'power-off'
    | 'brightness-delta'
    | 'next-preset'
    | 'apply-preset'
    | 'toggle-audio-sync';
  value?: string | number;
}

export interface StreamDeckStatus {
  streamDeckDetected: boolean;
  streamDeckRunning: boolean;
  pluginInstalled: boolean;
  installedVersion: string | null;
  bundledVersion: string | null;
  updateAvailable: boolean;
  apiActive: boolean;
  apiPort: number;
}

export interface StreamDeckActionResult {
  ok: boolean;
  error?: string;
  restartedStreamDeck?: boolean;
  status: StreamDeckStatus;
}

export type UpdateState =
  | { state: 'idle'; currentVersion: string }
  | { state: 'checking'; currentVersion: string }
  | { state: 'up_to_date'; currentVersion: string }
  | {
      state: 'available';
      currentVersion: string;
      version: string;
      notes: string;
      releaseUrl: string;
    }
  | {
      state: 'downloading';
      currentVersion: string;
      version: string;
      percent: number;
      transferred: number;
      total: number;
    }
  | { state: 'verifying'; currentVersion: string; version: string }
  | {
      state: 'ready';
      currentVersion: string;
      version: string;
      notes: string;
      releaseUrl: string;
    }
  | { state: 'error'; currentVersion: string; message: string };

export interface AudioFrameData {
  active: boolean;
  bins: Float32Array;
  bass: number;
  mid: number;
  treble: number;
  energy: number;
  isBeat: boolean;
  vibeLabel?: string;
  activeColors?: string[];
  error?: string;
}

export interface NanoleafBridge {
  getDevice: () => Promise<DeviceInfo>;
  reconnectDevice: () => Promise<DeviceInfo>;
  sendFrame: (rgbBytes: Uint8Array) => void;
  blackoutNow: () => Promise<boolean>;

  listAudioSessions: () => Promise<AudioSessionItem[]>;
  startAudioLoopback: (pid: number) => Promise<boolean>;
  stopAudioLoopback: () => Promise<boolean>;
  onAudioBins: (cb: (bins: Float32Array) => void) => () => void;
  onAudioStatus: (
    cb: (status: { active: boolean; pid: number; error?: string }) => void
  ) => () => void;

  loadStore: () => Promise<{
    state?: Partial<LightingState>;
    settings?: Partial<AppSettings>;
    presets?: Preset[];
    lastSeenVersion?: string;
  }>;
  saveStore: (patch: {
    state?: LightingState;
    settings?: AppSettings;
    presets?: Preset[];
    lastSeenVersion?: string;
  }) => Promise<boolean>;
  applySettings: (settings: AppSettings) => Promise<boolean>;
  updateTrayPresets: (presets: Array<{ id: string; name: string }>) => void;
  syncState: (summary: { power: boolean; brightness: number; mode: string }) => void;
  isNanoleafDesktopRunning: () => Promise<boolean>;
  killNanoleafDesktop: () => Promise<boolean>;

  getStreamDeckStatus: () => Promise<StreamDeckStatus>;
  installStreamDeckPlugin: () => Promise<StreamDeckActionResult>;
  uninstallStreamDeckPlugin: () => Promise<StreamDeckActionResult>;
  restartStreamDeck: () => Promise<StreamDeckActionResult>;

  getAppVersion: () => Promise<string>;
  getUpdateState: () => Promise<UpdateState>;
  checkForUpdates: () => Promise<UpdateState>;
  downloadUpdate: () => Promise<UpdateState>;
  installUpdate: () => Promise<{ ok: boolean; error?: string }>;
  openReleasePage: (url?: string) => Promise<boolean>;
  onUpdateState: (cb: (state: UpdateState) => void) => () => void;

  onDeviceChanged: (cb: (info: DeviceInfo) => void) => () => void;
  onButtonPress: (cb: (ev: HardwareButtonEvent) => void) => () => void;
  onPowerEvent: (cb: (ev: PowerLifecycleEvent) => void) => () => void;
  onCommand: (cb: (cmd: AppCommandEvent) => void) => () => void;

  windowMinimize: () => void;
  windowMaximize: () => void;
  windowClose: () => void;
}

declare global {
  interface Window {
    nanoleaf: NanoleafBridge;
  }
}
