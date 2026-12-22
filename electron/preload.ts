import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('nanoleaf', {
  getDevice: () => ipcRenderer.invoke('hid:getDevice'),
  reconnectDevice: () => ipcRenderer.invoke('hid:reconnect'),
  sendFrame: (rgbBytes: Uint8Array) => {
    ipcRenderer.send('hid:frame', rgbBytes);
  },
  blackoutNow: () => ipcRenderer.invoke('hid:blackout'),

  // Native Windows WASAPI per-process audio loopback
  listAudioSessions: () => ipcRenderer.invoke('audio:listSessions'),
  startAudioLoopback: (pid: number) => ipcRenderer.invoke('audio:start', pid),
  stopAudioLoopback: () => ipcRenderer.invoke('audio:stop'),
  onAudioBins: (cb: (bins: Float32Array) => void) => {
    const listener = (_: unknown, bins: Float32Array) => cb(bins);
    ipcRenderer.on('audio:bins', listener);
    return () => ipcRenderer.removeListener('audio:bins', listener);
  },
  onAudioStatus: (cb: (status: { active: boolean; pid: number; error?: string }) => void) => {
    const listener = (_: unknown, status: { active: boolean; pid: number; error?: string }) =>
      cb(status);
    ipcRenderer.on('audio:status', listener);
    return () => ipcRenderer.removeListener('audio:status', listener);
  },

  // Persistence & OS integration
  loadStore: () => ipcRenderer.invoke('store:load'),
  saveStore: (patch: unknown) => ipcRenderer.invoke('store:save', patch),
  applySettings: (settings: unknown) => ipcRenderer.invoke('app:applySettings', settings),
  updateTrayPresets: (presets: Array<{ id: string; name: string }>) =>
    ipcRenderer.send('tray:updatePresets', presets),
  syncState: (summary: { power: boolean; brightness: number; mode: string }) =>
    ipcRenderer.send('app:stateSync', summary),
  isNanoleafDesktopRunning: () => ipcRenderer.invoke('system:isNanoleafRunning'),
  killNanoleafDesktop: () => ipcRenderer.invoke('system:killNanoleaf'),

  // Stream Deck plugin management
  getStreamDeckStatus: () => ipcRenderer.invoke('streamdeck:status'),
  installStreamDeckPlugin: () => ipcRenderer.invoke('streamdeck:install'),
  uninstallStreamDeckPlugin: () => ipcRenderer.invoke('streamdeck:uninstall'),
  restartStreamDeck: () => ipcRenderer.invoke('streamdeck:restart'),

  // Opt-in app updates & GitHub release links
  getAppVersion: () => ipcRenderer.invoke('updater:getVersion'),
  getUpdateState: () => ipcRenderer.invoke('updater:getState'),
  checkForUpdates: () => ipcRenderer.invoke('updater:check'),
  downloadUpdate: () => ipcRenderer.invoke('updater:download'),
  installUpdate: () => ipcRenderer.invoke('updater:install'),
  openReleasePage: (url?: string) => ipcRenderer.invoke('updater:openRelease', url),
  onUpdateState: (cb: (state: unknown) => void) => {
    const listener = (_: unknown, state: unknown) => cb(state);
    ipcRenderer.on('updater:state', listener);
    return () => ipcRenderer.removeListener('updater:state', listener);
  },

  // Main -> Renderer events
  onDeviceChanged: (cb: (info: unknown) => void) => {
    const listener = (_: unknown, info: unknown) => cb(info);
    ipcRenderer.on('hid:deviceChanged', listener);
    return () => ipcRenderer.removeListener('hid:deviceChanged', listener);
  },
  onButtonPress: (cb: (ev: unknown) => void) => {
    const listener = (_: unknown, ev: unknown) => cb(ev);
    ipcRenderer.on('hid:button', listener);
    return () => ipcRenderer.removeListener('hid:button', listener);
  },
  onPowerEvent: (cb: (ev: unknown) => void) => {
    const listener = (_: unknown, ev: unknown) => cb(ev);
    ipcRenderer.on('power:event', listener);
    return () => ipcRenderer.removeListener('power:event', listener);
  },
  onCommand: (cb: (cmd: { type: string; value?: string | number }) => void) => {
    const listener = (_: unknown, cmd: { type: string; value?: string | number }) => cb(cmd);
    ipcRenderer.on('app:command', listener);
    return () => ipcRenderer.removeListener('app:command', listener);
  },

  windowMinimize: () => ipcRenderer.send('win:minimize'),
  windowMaximize: () => ipcRenderer.send('win:maximize'),
  windowClose: () => ipcRenderer.send('win:close'),
});
