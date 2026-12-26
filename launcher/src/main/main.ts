import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { release } from 'node:os';
import { join } from 'node:path';
import { asErrorPayload, LauncherError } from './errors';
import { ensureJava } from './java';
import { loadManifest } from './manifest';
import { ensureFabricProfile, isGameRunning, launcherPaths, openOfficialLauncher } from './minecraft';
import { ModManager } from './mods';
import type { ErrorPayload, InfoPayload, LauncherSettings, Manifest } from './types';

const paths = launcherPaths();
const settingsPath = join(paths.gameDir, 'launcher-settings.json');
const bundledManifestPath = join(__dirname, '..', '..', 'manifest.json');
const defaultSettings: LauncherSettings = {
  manifestUrl: '',
  discordUrl: 'https://discord.com/',
  memoryMb: 6144,
  windowWidth: 1280,
  windowHeight: 800,
};

let mainWindow: BrowserWindow | null = null;
let lastError: ErrorPayload | undefined;

type Result<T> = { ok: true; data: T } | { ok: false; error: ErrorPayload };

async function respond<T>(callback: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, data: await callback() };
  } catch (error) {
    const payload = asErrorPayload(error);
    lastError = payload;
    return { ok: false, error: payload };
  }
}

function validHttpsUrl(value: unknown, fallback: string): string {
  if (typeof value !== 'string') {
    return fallback;
  }
  if (value.length === 0 && fallback === '') {
    return '';
  }
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : fallback;
  } catch {
    return fallback;
  }
}

function parseSettings(value: unknown): LauncherSettings {
  if (!value || typeof value !== 'object') {
    return { ...defaultSettings };
  }
  const input = value as Record<string, unknown>;
  const memoryMb = [4096, 6144, 8192, 12288].includes(input.memoryMb as number)
    ? input.memoryMb as number
    : defaultSettings.memoryMb;
  const windowWidth = typeof input.windowWidth === 'number'
    ? Math.min(1920, Math.max(1000, Math.round(input.windowWidth)))
    : defaultSettings.windowWidth;
  const windowHeight = typeof input.windowHeight === 'number'
    ? Math.min(1080, Math.max(700, Math.round(input.windowHeight)))
    : defaultSettings.windowHeight;
  return {
    manifestUrl: validHttpsUrl(input.manifestUrl, ''),
    discordUrl: validHttpsUrl(input.discordUrl, defaultSettings.discordUrl),
    memoryMb,
    windowWidth,
    windowHeight,
  };
}

async function loadSettings(): Promise<LauncherSettings> {
  try {
    return parseSettings(JSON.parse(await readFile(settingsPath, 'utf8')));
  } catch {
    return { ...defaultSettings };
  }
}

async function saveSettings(settings: LauncherSettings): Promise<void> {
  await mkdir(paths.gameDir, { recursive: true });
  await writeFile(settingsPath, JSON.stringify(parseSettings(settings), null, 2), 'utf8');
}

function createModManager(): ModManager {
  return new ModManager(paths.gameDir, (progress) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('sync:progress', progress);
    }
  });
}

async function getInfo(): Promise<InfoPayload> {
  const settings = await loadSettings();
  const loaded = await loadManifest(settings.manifestUrl, bundledManifestPath);
  const manager = createModManager();
  const [state, status] = await Promise.all([
    manager.readState(),
    manager.getStatus(loaded.manifest.mods),
  ]);
  return {
    settings,
    manifest: loaded.manifest,
    manifestSource: loaded.source,
    manifestWarning: loaded.warning,
    state,
    status,
    gameDir: paths.gameDir,
    officialMinecraftDir: paths.officialMinecraftDir,
    lastError,
  };
}

async function syncMods(allowOffline: boolean): Promise<{ info: InfoPayload; warning?: string }> {
  const settings = await loadSettings();
  const loaded = await loadManifest(settings.manifestUrl, bundledManifestPath);
  const result = await createModManager().sync(loaded.manifest.mods, { allowOffline });
  return { info: await getInfo(), warning: result.warning };
}

async function play(): Promise<InfoPayload & { warning?: string }> {
  if (await isGameRunning()) {
    throw new LauncherError(
      'game-running',
      'Minecraft semble déjà ouvert.',
      'Ferme le jeu puis reviens cliquer sur JOUER.',
    );
  }
  const settings = await loadSettings();
  const loaded = await loadManifest(settings.manifestUrl, bundledManifestPath);
  const manager = createModManager();
  const syncResult = await manager.sync(loaded.manifest.mods, { allowOffline: true });
  const javaPath = await ensureJava(paths.gameDir, (progress) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('sync:progress', progress);
    }
  });
  await ensureFabricProfile(javaPath, paths.gameDir, loaded.manifest, settings);
  await openOfficialLauncher();
  return { ...(await getInfo()), warning: syncResult.warning };
}

async function getErrorReport(): Promise<string> {
  const info = await getInfo().catch(() => undefined);
  const lines = [
    'Céleste et Chaos — rapport d’erreur',
    `Launcher : ${info?.manifest.launcherVersion || 'inconnu'}`,
    `Minecraft : ${info?.manifest.minecraftVersion || 'inconnu'}`,
    `Fabric : ${info?.manifest.fabricLoaderVersion || 'inconnu'}`,
    `Système : ${process.platform} ${release()}`,
    `Dossier du jeu : ${paths.gameDir}`,
    `Source du manifest : ${info?.manifestSource || 'inconnue'}`,
    '',
    'Dernière erreur :',
    lastError ? JSON.stringify(lastError, null, 2) : 'Aucune erreur enregistrée.',
  ];
  return lines.join('\n');
}

function registerIpc(): void {
  ipcMain.handle('app:get-info', () => respond(getInfo));
  ipcMain.handle('app:save-settings', (_event, settings: LauncherSettings) => respond(async () => {
    await saveSettings(settings);
    if (mainWindow) {
      const parsed = parseSettings(settings);
      mainWindow.setSize(parsed.windowWidth, parsed.windowHeight);
    }
    return getInfo();
  }));
  ipcMain.handle('app:play', () => respond(play));
  ipcMain.handle('app:repair', () => respond(async () => (await syncMods(false)).info));
  ipcMain.handle('app:open-screenshots', () => respond(async () => {
    const screenshots = join(paths.gameDir, 'screenshots');
    await mkdir(screenshots, { recursive: true });
    const error = await shell.openPath(screenshots);
    if (error) {
      throw new Error(error);
    }
  }));
  ipcMain.handle('app:open-discord', () => respond(async () => {
    const settings = await loadSettings();
    await shell.openExternal(settings.discordUrl);
  }));
  ipcMain.handle('app:get-error-report', () => respond(getErrorReport));
}

async function createWindow(): Promise<void> {
  const settings = await loadSettings();
  mainWindow = new BrowserWindow({
    width: settings.windowWidth,
    height: settings.windowHeight,
    minWidth: 1000,
    minHeight: 700,
    backgroundColor: '#070b1a',
    autoHideMenuBar: true,
    title: 'Céleste et Chaos',
    webPreferences: {
      preload: join(__dirname, '..', 'preload', 'index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  await mainWindow.loadFile(join(__dirname, '..', 'renderer', 'index.html'));
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });
  app.whenReady().then(async () => {
    registerIpc();
    await createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createWindow();
      }
    });
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
