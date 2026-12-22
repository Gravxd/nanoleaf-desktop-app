import type {
  AppSettings,
  CornerCalibration,
  LightingState,
  Preset,
  UiThemeId,
} from '../types/lighting';

export interface UiThemeMeta {
  id: UiThemeId;
  name: string;
  accent: string;
  bg: string;
  desc: string;
}

export const UI_THEMES: UiThemeMeta[] = [
  {
    id: 'obsidian',
    name: 'Obsidian Cyan',
    accent: '#38bdf8',
    bg: '#080a0f',
    desc: 'Crisp deep slate with cool cyan highlights',
  },
  {
    id: 'midnight',
    name: 'Midnight Violet',
    accent: '#a78bfa',
    bg: '#090812',
    desc: 'Rich indigo canvas with electric violet glow',
  },
  {
    id: 'carbon',
    name: 'Carbon Studio',
    accent: '#f4f4f5',
    bg: '#09090b',
    desc: 'Minimalist monochrome matte black',
  },
  {
    id: 'emerald',
    name: 'Emerald Pulse',
    accent: '#34d399',
    bg: '#070d0c',
    desc: 'Dark graphite with fresh mint emerald accents',
  },
  {
    id: 'crimson',
    name: 'Crimson Ember',
    accent: '#fb7185',
    bg: '#0d080a',
    desc: 'Warm dark charcoal with glowing rose-crimson',
  },
];

export function buildDefaultCorners(ledCount: number): CornerCalibration {
  const half = Math.floor(ledCount / 2);
  const longSide = Math.ceil(half / 2);
  const shortSide = half - longSide;
  return {
    topLeft: 0,
    topRight: longSide,
    bottomRight: longSide + shortSide,
    bottomLeft: 2 * longSide + shortSide,
    clockwise: true,
  };
}

export function createDefaultSettings(ledCount = 75): AppSettings {
  return {
    uiTheme: 'obsidian',
    autoOffOnDisplayOff: true,
    autoOffOnSleepShutdown: true,
    autoRestoreOnWake: true,
    launchAtStartup: false,
    startMinimized: false,
    minimizeToTray: true,
    enableGlobalHotkeys: false,
    smoothTransitions: true,
    fps: 35,
    corners: buildDefaultCorners(ledCount),
    colorCalibration: {
      gamma: 1.5,
      redGain: 1.0,
      greenGain: 1.0,
      blueGain: 1.0,
      minOutputFloor: 12,
    },
  };
}

export function createDefaultState(): LightingState {
  return {
    power: true,
    brightness: 80,
    mode: 'effect',
    solid: {
      mode: 'rgb',
      color: '#5b8cff',
      kelvin: 4200,
      circadian: {
        dayKelvin: 5600,
        nightKelvin: 2200,
        syncBrightness: true,
        minBrightness: 32,
        maxBrightness: 100,
      },
    },
    gradient: {
      stops: [
        { id: 's1', position: 0, color: '#00f2fe' },
        { id: 's2', position: 50, color: '#7b2ff7' },
        { id: 's3', position: 100, color: '#ff3cac' },
      ],
      offset: 0,
      animate: true,
      speed: 28,
      mirror: true,
      reverse: false,
    },
    effect: {
      effectId: 'aurora',
      speed: 45,
      intensity: 80,
      scale: 55,
      reverse: false,
      palette: ['#00f5a0', '#00d9f5', '#7b2ff7', '#1d4ed8'],
    },
    audio: {
      mode: 'adaptive-flow',
      targetPid: 0,
      targetProcessName: 'All System Audio',
      sensitivity: 1.15,
      smoothing: 0.86,
      bassBoost: 1.25,
      minBrightness: 18,
      palette: ['#00f5d4', '#38bdf8', '#8b5cf6', '#f472b6'],
      dynamicColors: true,
      beatFlash: false,
      mirror: true,
    },
  };
}

export const BUILTIN_PRESETS: Preset[] = [
  {
    id: 'preset-aurora',
    name: 'Northern Aurora',
    mode: 'effect',
    brightness: 85,
    effect: {
      effectId: 'aurora',
      speed: 40,
      intensity: 85,
      scale: 60,
      reverse: false,
      palette: ['#00f5a0', '#00d9f5', '#6366f1', '#14b8a6'],
    },
    createdAt: 1,
  },
  {
    id: 'preset-cyberpunk',
    name: 'Cyberpunk Neon',
    mode: 'effect',
    brightness: 90,
    effect: {
      effectId: 'cyberpunk',
      speed: 55,
      intensity: 90,
      scale: 55,
      reverse: false,
      palette: ['#ff007f', '#7928ca', '#00f0ff', '#ffbe0b'],
    },
    createdAt: 2,
  },
  {
    id: 'preset-warm-focus',
    name: 'Daylight Circadian',
    mode: 'solid',
    brightness: 85,
    solid: {
      mode: 'circadian',
      color: '#ffba75',
      kelvin: 2900,
      circadian: {
        dayKelvin: 5600,
        nightKelvin: 2200,
        syncBrightness: true,
        minBrightness: 32,
        maxBrightness: 100,
      },
    },
    createdAt: 3,
  },
  {
    id: 'preset-sunset-grad',
    name: 'Miami Sunset',
    mode: 'gradient',
    brightness: 85,
    gradient: {
      stops: [
        { id: 'ms1', position: 0, color: '#ff512f' },
        { id: 'ms2', position: 50, color: '#dd2476' },
        { id: 'ms3', position: 100, color: '#514a9d' },
      ],
      offset: 0,
      animate: true,
      speed: 22,
      mirror: true,
      reverse: false,
    },
    createdAt: 4,
  },
  {
    id: 'preset-bass-reactor',
    name: 'Adaptive Music Flow',
    mode: 'audio',
    brightness: 90,
    audio: {
      mode: 'adaptive-flow',
      targetPid: 0,
      targetProcessName: 'All System Audio',
      sensitivity: 1.15,
      smoothing: 0.86,
      bassBoost: 1.25,
      minBrightness: 18,
      palette: ['#00f5d4', '#38bdf8', '#8b5cf6', '#f472b6'],
      dynamicColors: true,
      beatFlash: false,
      mirror: true,
    },
    createdAt: 5,
  },
  {
    id: 'preset-lava',
    name: 'Molten Lava Lamp',
    mode: 'effect',
    brightness: 80,
    effect: {
      effectId: 'lava',
      speed: 35,
      intensity: 85,
      scale: 50,
      reverse: false,
      palette: ['#ff1e56', '#ffac41', '#ff5722', '#26081c'],
    },
    createdAt: 6,
  },
  {
    id: 'preset-matrix',
    name: 'Matrix Code Rain',
    mode: 'effect',
    brightness: 80,
    effect: {
      effectId: 'matrix',
      speed: 55,
      intensity: 90,
      scale: 60,
      reverse: false,
      palette: ['#00ff41', '#008f11', '#003b00', '#020b03'],
    },
    createdAt: 7,
  },
  {
    id: 'preset-prism',
    name: 'Iridescent Prism',
    mode: 'effect',
    brightness: 85,
    effect: {
      effectId: 'prism',
      speed: 32,
      intensity: 80,
      scale: 65,
      reverse: false,
      palette: ['#a855f7', '#38bdf8', '#f472b6', '#34d399'],
    },
    createdAt: 8,
  },
];

export const CURATED_PALETTES: Array<{ name: string; colors: string[] }> = [
  { name: 'Aurora', colors: ['#00f5a0', '#00d9f5', '#7b2ff7', '#1d4ed8'] },
  { name: 'Synthwave', colors: ['#ff007f', '#7928ca', '#00f0ff', '#ffbe0b'] },
  { name: 'Sunset', colors: ['#ff512f', '#f09819', '#dd2476', '#4a00e0'] },
  { name: 'Ocean', colors: ['#0077b6', '#00b4d8', '#48cae4', '#023e8a'] },
  { name: 'Forest', colors: ['#10b981', '#84cc16', '#059669', '#064e3b'] },
  { name: 'Sakura', colors: ['#ff758f', '#ffb3c1', '#c9184a', '#a855f7'] },
  { name: 'Inferno', colors: ['#ff1e00', '#ff6d00', '#ffbe0b', '#52050a'] },
  { name: 'Ice', colors: ['#e0f2fe', '#38bdf8', '#818cf8', '#0284c7'] },
];
