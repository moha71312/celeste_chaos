import { spawn } from 'node:child_process';
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { LauncherError } from './errors';
import type { LauncherSettings, Manifest } from './types';
import { downloadToFile, pathExists, run, sha256File } from './utils';

const PROFILE_NAME = 'Céleste et Chaos';
const FABRIC_INSTALLER_URL = 'https://maven.fabricmc.net/net/fabricmc/fabric-installer/1.1.2/fabric-installer-1.1.2.jar';
const FABRIC_INSTALLER_SIZE = 212123;
const FABRIC_INSTALLER_SHA256 = '61e035bf7bf70153e127440ce34de47c9036f0a2d0c65d1529454bd35ceefe4f';

interface LauncherProfile {
  name?: string;
  type?: string;
  lastVersionId?: string;
  minRamAlloc?: number;
  maxRamAlloc?: number;
  minecraftArguments?: string;
  [key: string]: unknown;
}

interface LauncherProfiles {
  profiles: Record<string, LauncherProfile>;
  selectedProfile?: string;
  [key: string]: unknown;
}

export function launcherPaths() {
  const appData = process.env.APPDATA || join(homedir(), 'AppData', 'Roaming');
  const localAppData = process.env.LOCALAPPDATA || join(homedir(), 'AppData', 'Local');
  const programFilesX86 = process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)';
  const programFiles = process.env.ProgramFiles || 'C:\\Program Files';
  return {
    gameDir: join(appData, 'CelesteEtChaos'),
    officialMinecraftDir: join(appData, '.minecraft'),
    officialLauncherCandidates: [
      join(localAppData, 'Programs', 'MinecraftLauncher', 'MinecraftLauncher.exe'),
      join(localAppData, 'MinecraftLauncher', 'MinecraftLauncher.exe'),
      join(programFilesX86, 'Minecraft Launcher', 'MinecraftLauncher.exe'),
      join(programFiles, 'Minecraft Launcher', 'MinecraftLauncher.exe'),
    ],
  };
}

export async function isGameRunning(): Promise<boolean> {
  if (process.platform !== 'win32') {
    return false;
  }
  try {
    const result = await run('tasklist', ['/FI', 'IMAGENAME eq javaw.exe', '/FO', 'CSV']);
    return result.stdout.toLowerCase().includes('javaw.exe');
  } catch {
    return false;
  }
}

async function readProfiles(profilesPath: string): Promise<LauncherProfiles> {
  try {
    const value = JSON.parse(await readFile(profilesPath, 'utf8')) as LauncherProfiles;
    if (!value.profiles || typeof value.profiles !== 'object') {
      throw new Error('Section profiles absente');
    }
    return value;
  } catch (error) {
    throw new LauncherError(
      'launcher-missing',
      'Le launcher officiel Minecraft est absent ou illisible.',
      'Installe le launcher officiel depuis mojang.com puis réessaie.',
      error instanceof Error ? error.message : String(error),
    );
  }
}

async function ensureFabricInstaller(gameDir: string): Promise<string> {
  const toolsDir = join(gameDir, '.tools');
  await mkdir(toolsDir, { recursive: true });
  const installer = join(toolsDir, 'fabric-installer.jar');
  if (await pathExists(installer) && await sha256File(installer) === FABRIC_INSTALLER_SHA256) {
    return installer;
  }
  await downloadToFile(FABRIC_INSTALLER_URL, installer, FABRIC_INSTALLER_SIZE);
  if (await sha256File(installer) !== FABRIC_INSTALLER_SHA256) {
    throw new LauncherError('hash-mismatch', 'L’installateur Fabric est incomplet ou modifié.');
  }
  return installer;
}

export async function ensureFabricProfile(
  javaPath: string,
  gameDir: string,
  manifest: Manifest,
  settings: LauncherSettings,
): Promise<void> {
  const { officialMinecraftDir } = launcherPaths();
  const profilesPath = join(officialMinecraftDir, 'launcher_profiles.json');
  if (!await pathExists(profilesPath)) {
    throw new LauncherError(
      'launcher-missing',
      'Le launcher officiel Minecraft est absent.',
      'Installe le launcher officiel depuis mojang.com puis réessaie.',
    );
  }
  let profiles = await readProfiles(profilesPath);
  let profileEntry = Object.entries(profiles.profiles).find(([, profile]) => profile.name === PROFILE_NAME);
  const loaderDir = join(
    officialMinecraftDir,
    'libraries',
    'net',
    'fabricmc',
    'fabric-loader',
    manifest.fabricLoaderVersion,
  );
  if (!profileEntry || !await pathExists(loaderDir)) {
    const installer = await ensureFabricInstaller(gameDir);
    try {
      await run(javaPath, [
        '-jar',
        installer,
        'client',
        '-mcversion',
        manifest.minecraftVersion,
        '-loaderversion',
        manifest.fabricLoaderVersion,
        '-profile',
        PROFILE_NAME,
        '-dir',
        officialMinecraftDir,
      ]);
    } catch (error) {
      throw new LauncherError(
        'fabric-install-failed',
        'Fabric n’a pas pu être installé.',
        'Vérifie Internet, Java 21 et ton antivirus, puis réessaie.',
        error instanceof Error ? error.message : String(error),
      );
    }
    profiles = await readProfiles(profilesPath);
    profileEntry = Object.entries(profiles.profiles).find(([, profile]) => profile.name === PROFILE_NAME);
  }
  if (!profileEntry) {
    const id = 'celeste-et-chaos';
    profiles.profiles[id] = {
      name: PROFILE_NAME,
      type: 'custom',
      lastVersionId: `fabric-loader-${manifest.fabricLoaderVersion}-${manifest.minecraftVersion}`,
    };
    profileEntry = [id, profiles.profiles[id]];
  }
  const [profileId, profile] = profileEntry;
  profile.name = PROFILE_NAME;
  profile.type = 'custom';
  profile.lastVersionId = profile.lastVersionId || `fabric-loader-${manifest.fabricLoaderVersion}-${manifest.minecraftVersion}`;
  profile.minRamAlloc = 2048;
  profile.maxRamAlloc = settings.memoryMb;
  const previousArguments = typeof profile.minecraftArguments === 'string' ? profile.minecraftArguments : '';
  const withoutGameDir = previousArguments.replace(/--gameDir\s+(?:"[^"]*"|\S+)/g, '').trim();
  profile.minecraftArguments = `${withoutGameDir} --gameDir "${gameDir}"`.trim();
  if (!profiles.selectedProfile) {
    profiles.selectedProfile = profileId;
  }
  await copyFile(profilesPath, `${profilesPath}.celeste-backup`);
  await writeFile(profilesPath, JSON.stringify(profiles, null, 2), 'utf8');
}

export async function openOfficialLauncher(): Promise<void> {
  const { officialLauncherCandidates } = launcherPaths();
  for (const candidate of officialLauncherCandidates) {
    if (await pathExists(candidate)) {
      const child = spawn(candidate, [], { detached: true, stdio: 'ignore', windowsHide: false });
      child.unref();
      return;
    }
  }
  throw new LauncherError(
    'launcher-missing',
    'Le launcher officiel Minecraft est introuvable.',
    'Réinstalle le launcher officiel depuis mojang.com puis réessaie.',
  );
}
