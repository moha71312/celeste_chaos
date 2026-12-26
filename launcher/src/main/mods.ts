import { copyFile, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { LauncherError } from './errors';
import type { InstallState, ManagedModState, ModEntry, ModStatus, SyncProgress } from './types';
import { downloadToFile, pathExists, sha256File } from './utils';

const STATE_FILE = '.celeste-chaos-state.json';

export class ModManager {
  constructor(
    private readonly gameDir: string,
    private readonly onProgress: (progress: SyncProgress) => void = () => undefined,
  ) {}

  get modsDir(): string {
    return join(this.gameDir, 'mods');
  }

  get statePath(): string {
    return join(this.gameDir, STATE_FILE);
  }

  async readState(): Promise<InstallState> {
    try {
      const raw = JSON.parse(await readFile(this.statePath, 'utf8')) as Partial<InstallState>;
      if (!Array.isArray(raw.mods)) {
        return { mods: [], updatedAt: '' };
      }
      const mods = raw.mods.filter((mod): mod is ManagedModState => {
        return Boolean(mod && typeof mod.id === 'string' && typeof mod.fileName === 'string' && typeof mod.sha256 === 'string');
      });
      return { mods, updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : '' };
    } catch {
      return { mods: [], updatedAt: '' };
    }
  }

  private async writeState(state: InstallState): Promise<void> {
    await writeFile(this.statePath, JSON.stringify(state, null, 2), 'utf8');
  }

  async getStatus(manifestMods: ModEntry[]): Promise<ModStatus> {
    const state = await this.readState();
    if (state.mods.length === 0) {
      return 'not-installed';
    }
    for (const mod of manifestMods) {
      const installed = state.mods.find((entry) => entry.id === mod.id);
      if (!installed || installed.sha256 !== mod.sha256) {
        return 'update-available';
      }
      if (!await pathExists(join(this.modsDir, mod.fileName))) {
        return 'update-available';
      }
    }
    return 'up-to-date';
  }

  async sync(
    manifestMods: ModEntry[],
    options: { allowOffline?: boolean } = {},
  ): Promise<{ warning?: string }> {
    await mkdir(this.modsDir, { recursive: true });
    await mkdir(join(this.gameDir, 'saves'), { recursive: true });
    await mkdir(join(this.gameDir, 'screenshots'), { recursive: true });
    await mkdir(join(this.gameDir, '.celeste-tmp'), { recursive: true });
    await mkdir(join(this.gameDir, '.celeste-backup'), { recursive: true });
    const state = await this.readState();
    const nextState = [...state.mods];
    let warning: string | undefined;
    for (let index = 0; index < manifestMods.length; index += 1) {
      const mod = manifestMods[index];
      const installed = state.mods.find((entry) => entry.id === mod.id);
      const finalPath = join(this.modsDir, mod.fileName);
      let valid = false;
      if (await pathExists(finalPath)) {
        valid = await sha256File(finalPath) === mod.sha256;
      }
      if (valid) {
        const managed: ManagedModState = {
          id: mod.id,
          fileName: mod.fileName,
          version: mod.version,
          sha256: mod.sha256,
        };
        const stateIndex = nextState.findIndex((entry) => entry.id === mod.id);
        if (stateIndex >= 0) {
          nextState[stateIndex] = managed;
        } else {
          nextState.push(managed);
        }
        this.onProgress({
          status: 'À jour',
          progress: Math.round(((index + 1) / manifestMods.length) * 100),
          detail: mod.name,
        });
        continue;
      }
      this.onProgress({
        status: `Téléchargement de ${mod.name}`,
        progress: Math.round((index / manifestMods.length) * 100),
        detail: mod.version,
      });
      try {
        await this.installMod(mod, state, finalPath, index, manifestMods.length);
        const managed: ManagedModState = {
          id: mod.id,
          fileName: mod.fileName,
          version: mod.version,
          sha256: mod.sha256,
        };
        const stateIndex = nextState.findIndex((entry) => entry.id === mod.id);
        if (stateIndex >= 0) {
          nextState[stateIndex] = managed;
        } else {
          nextState.push(managed);
        }
        await this.writeState({ mods: nextState, updatedAt: new Date().toISOString() });
      } catch (error) {
        const canKeepOldVersion = options.allowOffline
          && error instanceof LauncherError
          && error.code === 'offline'
          && Boolean(installed && await pathExists(join(this.modsDir, installed.fileName)));
        if (canKeepOldVersion) {
          warning = `${mod.name} n’a pas pu être mis à jour. L’ancienne version sera conservée.`;
          continue;
        }
        throw error;
      }
      this.onProgress({
        status: 'Mod installé',
        progress: Math.round(((index + 1) / manifestMods.length) * 100),
        detail: mod.name,
      });
    }
    this.onProgress({ status: 'Terminé', progress: 100, detail: 'Les mods sont à jour.' });
    return { warning };
  }

  private async installMod(
    mod: ModEntry,
    state: InstallState,
    finalPath: string,
    index: number,
    total: number,
  ): Promise<void> {
    const tempDir = join(this.gameDir, '.celeste-tmp');
    const backupDir = join(this.gameDir, '.celeste-backup');
    const tempPath = join(tempDir, `${mod.id}-${Date.now()}.jar`);
    await downloadToFile(mod.url, tempPath, mod.size, (downloaded) => {
      const ratio = downloaded / mod.size;
      this.onProgress({
        status: `Téléchargement de ${mod.name}`,
        progress: Math.min(99, Math.round(((index + ratio) / total) * 100)),
        detail: `${Math.round(ratio * 100)} %`,
      });
    });
    const hash = await sha256File(tempPath);
    if (hash !== mod.sha256) {
      await rm(tempPath, { force: true });
      throw new LauncherError(
        'hash-mismatch',
        `L’empreinte de ${mod.name} ne correspond pas.`,
        'Clique sur Réparer. Si le problème continue, le fichier en ligne est peut-être incorrect.',
        `SHA-256 reçu : ${hash}`,
      );
    }
    const installed = state.mods.find((entry) => entry.id === mod.id);
    const oldPath = installed ? join(this.modsDir, installed.fileName) : undefined;
    const candidates = [...new Set([oldPath, finalPath].filter((filePath): filePath is string => Boolean(filePath)))];
    const existing: string[] = [];
    for (const candidate of candidates) {
      if (await pathExists(candidate)) {
        existing.push(candidate);
      }
    }
    const backups = new Map<string, string>();
    try {
      for (const filePath of existing) {
        const backupPath = join(backupDir, `${mod.id}-${Date.now()}-${backups.size}.jar`);
        await copyFile(filePath, backupPath);
        backups.set(filePath, backupPath);
      }
      if (await pathExists(finalPath)) {
        await rm(finalPath);
      }
      await rename(tempPath, finalPath);
      if (oldPath && oldPath !== finalPath && await pathExists(oldPath)) {
        await rm(oldPath);
      }
    } catch (error) {
      if (!existing.includes(finalPath) && await pathExists(finalPath)) {
        await rm(finalPath, { force: true });
      }
      for (const [originalPath, backupPath] of backups) {
        await copyFile(backupPath, originalPath).catch(() => undefined);
      }
      throw error;
    } finally {
      await rm(tempPath, { force: true });
      for (const backupPath of backups.values()) {
        await rm(backupPath, { force: true });
      }
    }
  }
}
