export type ChangeKind = 'added' | 'improved' | 'fixed';

export interface ChangeItem {
  kind: ChangeKind;
  text: string;
}

export interface ChangelogRelease {
  version: string;
  headline: string;
  changes: ChangeItem[];
}

export const CHANGELOG: ChangelogRelease[] = [
  {
    version: '1.0.7',
    headline: 'Real-Time Daylight Sync & Smooth Adaptive Audio Sync',
    changes: [
      {
        kind: 'added',
        text: 'Real-Time Sync mode under Solid Color & White — smoothly adjusts warmth (Kelvin) and intensity across 24 hours based on your local time of day.',
      },
      {
        kind: 'added',
        text: 'New flagship Adaptive Flow Audio Sync mode (now the smooth default) — replaces harsh rapid flashing with silky liquid-light swells.',
      },
      {
        kind: 'added',
        text: 'Auto Music Colors — analyzes bass, mids, highs, and track energy in real time to smoothly morph colors to match the mood/genre of your music (Deep Bass, Warm & Chill, Melodic Synth, Airy & Dreamy, High Energy).',
      },
    ],
  },
  {
    version: '1.0.6',
    headline: 'Opt-in App Updater & What’s New Changelog',
    changes: [
      {
        kind: 'added',
        text: 'Opt-in update checks against GitHub Releases — asks before downloading, verifies SHA-256 checksums, and installs silently on restart.',
      },
      {
        kind: 'added',
        text: 'Direct “View on GitHub” links on update prompts, Settings, and this changelog so you can inspect release notes and source code before updating.',
      },
      {
        kind: 'added',
        text: 'In-app “What’s New” changelog modal that shows what changed after each update and can be reopened anytime from Settings.',
      },
    ],
  },
  {
    version: '1.0.5',
    headline: 'Stream Deck 2-State Sync Fix',
    changes: [
      {
        kind: 'fixed',
        text: 'Fixed Elgato Stream Deck 2-state keys (Toggle Lights & Audio Sync) inverting their visual state after key release.',
      },
    ],
  },
  {
    version: '1.0.4',
    headline: 'Luminous Dark-Glass Stream Deck Icons',
    changes: [
      {
        kind: 'improved',
        text: 'Redesigned all Stream Deck keypad and sidebar icons with a cohesive dark-glass style, glowing Nanoleaf On/Off lightbulb, and top status LED bar.',
      },
    ],
  },
  {
    version: '1.0.3',
    headline: 'Stream Deck Tab & 6 Native Actions',
    changes: [
      {
        kind: 'added',
        text: 'Dedicated Stream Deck tab in the sidebar with optional one-click plugin install, update, uninstall, and Stream Deck restart.',
      },
      {
        kind: 'added',
        text: 'Expanded the Stream Deck plugin to 6 actions: Toggle Lights, Brightness +/-, Next Preset, Toggle Audio Sync, and Blackout.',
      },
    ],
  },
  {
    version: '1.0.2',
    headline: 'Elgato Stream Deck Integration',
    changes: [
      {
        kind: 'added',
        text: 'Zero-dependency Elgato Stream Deck plugin with live On/Off sync over a CSRF-protected loopback API (127.0.0.1:47822).',
      },
    ],
  },
  {
    version: '1.0.1',
    headline: 'Auto-Off When Monitors Sleep',
    changes: [
      {
        kind: 'added',
        text: 'Zero-CPU Windows display power watcher (GUID_CONSOLE_DISPLAY_STATE) that blacks out the strip when monitors turn off and restores lighting on wake.',
      },
    ],
  },
  {
    version: '1.0.0',
    headline: 'Initial Release',
    changes: [
      {
        kind: 'added',
        text: 'Direct USB HID control for Nanoleaf NL82K2 / NL82K1 strips with 16 real-time effects, solid/white temperature, gradients, presets, and 5 UI themes.',
      },
      {
        kind: 'added',
        text: 'Per-process Windows WASAPI Audio Sync with 8 reactive modes and a live 32-band FFT spectrum visualizer.',
      },
    ],
  },
];

export function compareVersions(a: string, b: string): number {
  const pa = a
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  const pb = b
    .trim()
    .replace(/^v/i, '')
    .split('.')
    .map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return 0;
}
