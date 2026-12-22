import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

export interface PersistedData {
  state?: Record<string, unknown>;
  settings?: Record<string, unknown>;
  presets?: unknown[];
  lastSeenVersion?: string;
}

function getStorePath(): string {
  return path.join(app.getPath('userData'), 'nanoleaf-control-panel.json');
}

export function loadPersistedData(): PersistedData {
  try {
    const filePath = getStorePath();
    if (!fs.existsSync(filePath)) return {};
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export function savePersistedData(patch: PersistedData): boolean {
  try {
    const existing = loadPersistedData();
    const merged: PersistedData = {
      ...existing,
      ...(patch.state !== undefined ? { state: patch.state } : {}),
      ...(patch.settings !== undefined ? { settings: patch.settings } : {}),
      ...(patch.presets !== undefined ? { presets: patch.presets } : {}),
      ...(typeof patch.lastSeenVersion === 'string'
        ? { lastSeenVersion: patch.lastSeenVersion }
        : {}),
    };
    const filePath = getStorePath();
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmpPath = `${filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(merged, null, 2), 'utf8');
    fs.renameSync(tmpPath, filePath);
    return true;
  } catch {
    return false;
  }
}
