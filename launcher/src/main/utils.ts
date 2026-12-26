import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, open, rm, statfs } from 'node:fs/promises';
import { dirname } from 'node:path';
import { spawn } from 'node:child_process';
import { LauncherError } from './errors';

export async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

export async function sha256File(filePath: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk as Buffer);
  }
  return hash.digest('hex');
}

export async function fetchJson(url: string): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { 'User-Agent': 'CelesteEtChaosLauncher/1.0' },
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    throw new LauncherError(
      'offline',
      'Impossible de contacter le serveur.',
      'Vérifie ta connexion Internet puis réessaie.',
      error instanceof Error ? error.message : String(error),
    );
  }
  if (!response.ok) {
    throw new LauncherError(
      'download-failed',
      `Le serveur a répondu avec le code ${response.status}.`,
      'Vérifie l’adresse du manifest ou de la release puis réessaie.',
    );
  }
  try {
    return await response.json();
  } catch (error) {
    throw new LauncherError(
      'invalid-manifest',
      'La réponse du serveur n’est pas un fichier JSON valide.',
      'Vérifie le fichier en ligne puis réessaie.',
      error instanceof Error ? error.message : String(error),
    );
  }
}

function downloadError(error: unknown): LauncherError {
  if (error instanceof LauncherError) {
    return error;
  }
  const code = (error as NodeJS.ErrnoException)?.code;
  if (code === 'ENOSPC' || code === 'EDQUOT') {
    return new LauncherError(
      'disk-full',
      'Le disque est plein.',
      'Libère de la place sur ce disque puis réessaie.',
      error instanceof Error ? error.message : String(error),
    );
  }
  if (error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError' || error instanceof TypeError)) {
    return new LauncherError(
      'offline',
      'La connexion Internet a été interrompue.',
      'Vérifie ta connexion. L’ancienne version du mod sera conservée.',
      error.message,
    );
  }
  return new LauncherError(
    'download-failed',
    'Le téléchargement a échoué.',
    'Vérifie ta connexion et l’espace disque, puis clique sur Réparer.',
    error instanceof Error ? error.message : String(error),
  );
}

export async function downloadToFile(
  url: string,
  destination: string,
  expectedSize: number,
  onProgress?: (downloaded: number) => void,
): Promise<void> {
  const space = await statfs(dirname(destination));
  if (BigInt(expectedSize) > space.bavail * space.bsize) {
    throw new LauncherError(
      'disk-full',
      'Le disque n’a pas assez de place.',
      'Libère de la place puis réessaie.',
    );
  }
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { 'User-Agent': 'CelesteEtChaosLauncher/1.0' },
      signal: AbortSignal.timeout(300000),
    });
  } catch (error) {
    throw downloadError(error);
  }
  if (!response.ok) {
    throw new LauncherError(
      'download-failed',
      `Le téléchargement a répondu avec le code ${response.status}.`,
      'Vérifie le lien du mod puis réessaie.',
    );
  }
  if (!response.body) {
    throw new LauncherError('download-failed', 'Le serveur n’a renvoyé aucun fichier.');
  }
  const handle = await open(destination, 'w');
  let downloaded = 0;
  let failure: unknown;
  try {
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      await handle.write(chunk);
      downloaded += chunk.byteLength;
      onProgress?.(downloaded);
      if (downloaded > expectedSize) {
        throw new LauncherError('size-mismatch', 'Le fichier téléchargé est trop grand.');
      }
    }
  } catch (error) {
    failure = error;
  } finally {
    await handle.close();
  }
  if (failure) {
    await rm(destination, { force: true });
    throw downloadError(failure);
  }
  if (downloaded !== expectedSize) {
    await rm(destination, { force: true });
    throw new LauncherError(
      'size-mismatch',
      'Le fichier téléchargé est incomplet.',
      'Clique sur Réparer pour le télécharger à nouveau.',
      `Taille reçue : ${downloaded}, taille attendue : ${expectedSize}.`,
    );
  }
}

export interface CommandResult {
  stdout: string;
  stderr: string;
}

export function run(command: string, args: string[]): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true });
    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });
    child.on('error', reject);
    child.on('close', (code) => {
      if (code === 0) {
        resolve({ stdout, stderr });
      } else {
        reject(new Error(`${command} s’est terminé avec le code ${code}. ${stderr}`));
      }
    });
  });
}
