import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { asErrorPayload, LauncherError } from './errors';
import type { ErrorPayload, Manifest, ModEntry, NewsEntry } from './types';
import { fetchJson } from './utils';

function requiredString(value: unknown, label: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new LauncherError('invalid-manifest', `Le champ ${label} est absent ou vide.`);
  }
  return value;
}

function parseMod(value: unknown, index: number): ModEntry {
  if (!value || typeof value !== 'object') {
    throw new LauncherError('invalid-manifest', `Le mod numéro ${index + 1} est invalide.`);
  }
  const entry = value as Record<string, unknown>;
  const fileName = requiredString(entry.fileName, `mods[${index}].fileName`);
  if (basename(fileName) !== fileName || !fileName.endsWith('.jar')) {
    throw new LauncherError('invalid-manifest', `Le nom de fichier du mod ${index + 1} est invalide.`);
  }
  const size = entry.size;
  const sha256 = requiredString(entry.sha256, `mods[${index}].sha256`).toLowerCase();
  if (typeof size !== 'number' || !Number.isSafeInteger(size) || size <= 0) {
    throw new LauncherError('invalid-manifest', `La taille du mod ${index + 1} est invalide.`);
  }
  if (!/^[a-f0-9]{64}$/.test(sha256)) {
    throw new LauncherError('invalid-manifest', `L’empreinte SHA-256 du mod ${index + 1} est invalide.`);
  }
  const url = requiredString(entry.url, `mods[${index}].url`);
  if (!/^https:\/\//i.test(url)) {
    throw new LauncherError('invalid-manifest', `Le lien du mod ${index + 1} doit utiliser HTTPS.`);
  }
  return {
    id: requiredString(entry.id, `mods[${index}].id`),
    name: requiredString(entry.name, `mods[${index}].name`),
    version: requiredString(entry.version, `mods[${index}].version`),
    fileName,
    url,
    size,
    sha256,
  };
}

function parseNews(value: unknown, index: number): NewsEntry {
  if (!value || typeof value !== 'object') {
    throw new LauncherError('invalid-manifest', `La nouvelle numéro ${index + 1} est invalide.`);
  }
  const entry = value as Record<string, unknown>;
  const result: NewsEntry = {
    id: requiredString(entry.id, `news[${index}].id`),
    title: requiredString(entry.title, `news[${index}].title`),
    image: requiredString(entry.image, `news[${index}].image`),
    text: requiredString(entry.text, `news[${index}].text`),
  };
  if (typeof entry.date === 'string') {
    result.date = entry.date;
  }
  return result;
}

export function parseManifest(input: unknown): Manifest {
  if (!input || typeof input !== 'object') {
    throw new LauncherError('invalid-manifest', 'Le manifest doit être un objet JSON.');
  }
  const value = input as Record<string, unknown>;
  if (!Array.isArray(value.mods)) {
    throw new LauncherError('invalid-manifest', 'Le manifest doit contenir une liste mods.');
  }
  const ids = new Set<string>();
  const mods = value.mods.map(parseMod);
  for (const mod of mods) {
    if (ids.has(mod.id)) {
      throw new LauncherError('invalid-manifest', `Le mod ${mod.id} apparaît plusieurs fois.`);
    }
    ids.add(mod.id);
  }
  return {
    manifestVersion: typeof value.manifestVersion === 'number' ? value.manifestVersion : 1,
    launcherVersion: typeof value.launcherVersion === 'string' ? value.launcherVersion : '1.0.0',
    minecraftVersion: requiredString(value.minecraftVersion, 'minecraftVersion'),
    fabricLoaderVersion: requiredString(value.fabricLoaderVersion, 'fabricLoaderVersion'),
    javaVersion: value.javaVersion === 21 ? 21 : (() => {
      throw new LauncherError('invalid-manifest', 'Le manifest doit demander Java 21.');
    })(),
    mods,
    news: Array.isArray(value.news) ? value.news.map(parseNews) : [],
    manifestUrl: typeof value.manifestUrl === 'string' ? value.manifestUrl : undefined,
    discordUrl: typeof value.discordUrl === 'string' ? value.discordUrl : undefined,
  };
}

export interface LoadedManifest {
  manifest: Manifest;
  source: 'online' | 'bundled';
  warning?: ErrorPayload;
}

export async function loadManifest(onlineUrl: string, bundledPath: string): Promise<LoadedManifest> {
  let warning: ErrorPayload | undefined;
  if (onlineUrl.trim().length > 0) {
    try {
      const online = await fetchJson(onlineUrl);
      return { manifest: parseManifest(online), source: 'online' };
    } catch (error) {
      warning = asErrorPayload(error);
    }
  }
  const bundled = JSON.parse(await readFile(bundledPath, 'utf8')) as unknown;
  return { manifest: parseManifest(bundled), source: 'bundled', warning };
}
