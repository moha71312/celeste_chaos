import { contextBridge, ipcRenderer } from 'electron';
import type { ErrorPayload, InfoPayload, LauncherSettings, SyncProgress } from '../main/types';

export type IpcResult<T> = { ok: true; data: T } | { ok: false; error: ErrorPayload };

function invoke<T>(channel: string, ...args: unknown[]): Promise<IpcResult<T>> {
  return ipcRenderer.invoke(channel, ...args) as Promise<IpcResult<T>>;
}

contextBridge.exposeInMainWorld('launcher', {
  getInfo: () => invoke<InfoPayload>('app:get-info'),
  saveSettings: (settings: LauncherSettings) => invoke<InfoPayload>('app:save-settings', settings),
  play: () => invoke<InfoPayload & { warning?: string }>('app:play'),
  repair: () => invoke<InfoPayload>('app:repair'),
  openScreenshots: () => invoke<void>('app:open-screenshots'),
  openDiscord: () => invoke<void>('app:open-discord'),
  getErrorReport: () => invoke<string>('app:get-error-report'),
  onProgress: (callback: (progress: SyncProgress) => void) => {
    ipcRenderer.on('sync:progress', (_event, progress: SyncProgress) => callback(progress));
  },
});
