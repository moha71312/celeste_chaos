import { mkdir, readdir, rm } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import { LauncherError } from './errors';
import type { SyncProgress } from './types';
import { downloadToFile, fetchJson, pathExists, run, sha256File } from './utils';

const ADOPTIUM_URL = 'https://api.adoptium.net/v3/assets/latest/21/hotspot?architecture=x64&image_type=jre&os=windows&vendor=eclipse';

async function findJavaInDirectory(directory: string): Promise<string | undefined> {
  if (!await pathExists(directory)) {
    return undefined;
  }
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const entryPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      const found = await findJavaInDirectory(entryPath);
      if (found) {
        return found;
      }
    } else if ((entry.name === 'java.exe' || entry.name === 'java') && basename(dirname(entryPath)) === 'bin') {
      return entryPath;
    }
  }
  return undefined;
}

async function javaMajorVersion(javaPath: string): Promise<number | undefined> {
  try {
    const result = await run(javaPath, ['-version']);
    const match = `${result.stdout}\n${result.stderr}`.match(/version "([^"]+)"/);
    if (!match) {
      return undefined;
    }
    const parts = match[1].split('.');
    const major = parts[0] === '1' ? Number(parts[1]) : Number(parts[0]);
    return Number.isFinite(major) ? major : undefined;
  } catch {
    return undefined;
  }
}

interface AdoptiumPackage {
  link: string;
  checksum: string;
  size: number;
}

async function adoptiumPackage(): Promise<AdoptiumPackage> {
  const assets = await fetchJson(ADOPTIUM_URL);
  if (!Array.isArray(assets) || assets.length === 0) {
    throw new LauncherError('java-missing', 'Java 21 est introuvable sur le serveur Adoptium.');
  }
  const asset = assets[0] as {
    binary?: { package?: { link?: string; checksum?: string; size?: number } };
  };
  const pkg = asset.binary?.package;
  if (!pkg?.link || !pkg.checksum || typeof pkg.size !== 'number') {
    throw new LauncherError('java-missing', 'Les informations de Java 21 sont incomplètes.');
  }
  return { link: pkg.link, checksum: pkg.checksum.toLowerCase(), size: pkg.size };
}

export async function ensureJava(
  gameDir: string,
  onProgress: (progress: SyncProgress) => void = () => undefined,
): Promise<string> {
  const bundledJava = await findJavaInDirectory(join(gameDir, 'java'));
  if (bundledJava && await javaMajorVersion(bundledJava) === 21) {
    return bundledJava;
  }
  if (await javaMajorVersion('java') === 21) {
    return 'java';
  }
  if (process.platform !== 'win32') {
    throw new LauncherError(
      'java-missing',
      'Java 21 est requis.',
      'Installe Java 21 puis réessaie.',
    );
  }
  onProgress({ status: 'Installation de Java 21', progress: 0, detail: 'Téléchargement depuis Adoptium' });
  const pkg = await adoptiumPackage();
  const tempDir = join(gameDir, '.celeste-tmp');
  await mkdir(tempDir, { recursive: true });
  const archive = join(tempDir, 'java21.zip');
  await downloadToFile(pkg.link, archive, pkg.size, (downloaded) => {
    onProgress({
      status: 'Installation de Java 21',
      progress: Math.round((downloaded / pkg.size) * 100),
      detail: 'Téléchargement depuis Adoptium',
    });
  });
  const hash = await sha256File(archive);
  if (hash !== pkg.checksum) {
    await rm(archive, { force: true });
    throw new LauncherError('hash-mismatch', 'L’empreinte de Java 21 ne correspond pas.');
  }
  const javaDir = join(gameDir, 'java');
  await rm(javaDir, { recursive: true, force: true });
  await mkdir(javaDir, { recursive: true });
  try {
    await run('tar', ['-xf', archive, '-C', javaDir]);
  } catch (error) {
    throw new LauncherError(
      'java-missing',
      'Java 21 n’a pas pu être extrait.',
      'Vérifie que ton antivirus ne bloque pas le dossier CelesteEtChaos puis réessaie.',
      error instanceof Error ? error.message : String(error),
    );
  } finally {
    await rm(archive, { force: true });
  }
  const installedJava = await findJavaInDirectory(javaDir);
  if (!installedJava) {
    throw new LauncherError('java-missing', 'Java 21 est installé mais son exécutable est introuvable.');
  }
  onProgress({ status: 'Java 21 prêt', progress: 100, detail: installedJava });
  return installedJava;
}
