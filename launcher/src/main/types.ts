export interface ModEntry {
  id: string;
  name: string;
  version: string;
  fileName: string;
  url: string;
  size: number;
  sha256: string;
}

export interface NewsEntry {
  id: string;
  title: string;
  image: string;
  text: string;
  date?: string;
}

export interface Manifest {
  manifestVersion: number;
  launcherVersion: string;
  minecraftVersion: string;
  fabricLoaderVersion: string;
  javaVersion: number;
  manifestUrl?: string;
  discordUrl?: string;
  mods: ModEntry[];
  news: NewsEntry[];
}

export interface LauncherSettings {
  manifestUrl: string;
  discordUrl: string;
  memoryMb: number;
  windowWidth: number;
  windowHeight: number;
}

export interface ManagedModState {
  id: string;
  fileName: string;
  version: string;
  sha256: string;
}

export interface InstallState {
  mods: ManagedModState[];
  updatedAt: string;
}

export interface SyncProgress {
  status: string;
  progress: number;
  detail: string;
}

export interface ErrorPayload {
  code: string;
  message: string;
  solution: string;
  details?: string;
}

export type ModStatus = 'not-installed' | 'up-to-date' | 'update-available';

export interface InfoPayload {
  settings: LauncherSettings;
  manifest: Manifest;
  manifestSource: 'online' | 'bundled';
  manifestWarning?: ErrorPayload;
  state: InstallState;
  status: ModStatus;
  gameDir: string;
  officialMinecraftDir: string;
  lastError?: ErrorPayload;
}
