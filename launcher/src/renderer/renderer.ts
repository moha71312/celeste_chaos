interface ModEntry {
  id: string;
  name: string;
  version: string;
  fileName: string;
  url: string;
  size: number;
  sha256: string;
}

interface NewsEntry {
  id: string;
  title: string;
  image: string;
  text: string;
  date?: string;
}

interface Manifest {
  manifestVersion: number;
  launcherVersion: string;
  minecraftVersion: string;
  fabricLoaderVersion: string;
  javaVersion: number;
  mods: ModEntry[];
  news: NewsEntry[];
}

interface LauncherSettings {
  manifestUrl: string;
  discordUrl: string;
  memoryMb: number;
  windowWidth: number;
  windowHeight: number;
}

interface ErrorPayload {
  code: string;
  message: string;
  solution: string;
  details?: string;
}

interface InstallState {
  mods: Array<{ id: string; fileName: string; version: string; sha256: string }>;
  updatedAt: string;
}

interface InfoPayload {
  settings: LauncherSettings;
  manifest: Manifest;
  manifestSource: 'online' | 'bundled';
  manifestWarning?: ErrorPayload;
  state: InstallState;
  status: 'not-installed' | 'up-to-date' | 'update-available';
  gameDir: string;
  officialMinecraftDir: string;
  lastError?: ErrorPayload;
}

interface SyncProgress {
  status: string;
  progress: number;
  detail: string;
}

type IpcResult<T> = { ok: true; data: T } | { ok: false; error: ErrorPayload };

interface LauncherApi {
  getInfo: () => Promise<IpcResult<InfoPayload>>;
  saveSettings: (settings: LauncherSettings) => Promise<IpcResult<InfoPayload>>;
  play: () => Promise<IpcResult<InfoPayload & { warning?: string }>>;
  repair: () => Promise<IpcResult<InfoPayload>>;
  openScreenshots: () => Promise<IpcResult<void>>;
  openDiscord: () => Promise<IpcResult<void>>;
  getErrorReport: () => Promise<IpcResult<string>>;
  onProgress: (callback: (progress: SyncProgress) => void) => void;
}

const api = (window as unknown as { launcher: LauncherApi }).launcher;
let currentInfo: InfoPayload | null = null;
let busy = false;
let toastTimer: number | undefined;

function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Élément introuvable : ${id}`);
  }
  return element as T;
}

function unwrap<T>(result: IpcResult<T>): T {
  if (!result.ok) {
    throw result.error;
  }
  return result.data;
}

function asError(error: unknown): ErrorPayload {
  if (error && typeof error === 'object' && 'code' in error) {
    const value = error as Partial<ErrorPayload>;
    return {
      code: value.code || 'unexpected',
      message: value.message || 'Une erreur est survenue.',
      solution: value.solution || 'Réessaie ou demande de l’aide sur Discord.',
      details: value.details,
    };
  }
  return {
    code: 'unexpected',
    message: error instanceof Error ? error.message : 'Une erreur est survenue.',
    solution: 'Réessaie ou demande de l’aide sur Discord.',
  };
}

const errorMessages: Record<string, { message: string; solution: string }> = {
  offline: {
    message: 'Pas d’Internet.',
    solution: 'Vérifie ta connexion. Tu peux jouer avec les mods déjà installés.',
  },
  'disk-full': {
    message: 'Le disque est plein.',
    solution: 'Libère de la place puis réessaie.',
  },
  'hash-mismatch': {
    message: 'Un fichier est incomplet ou modifié.',
    solution: 'Clique sur Réparer dans les réglages.',
  },
  'java-missing': {
    message: 'Java 21 est manquant.',
    solution: 'Le launcher va essayer de l’installer. Vérifie aussi ton antivirus.',
  },
  'launcher-missing': {
    message: 'Le launcher officiel Minecraft est absent.',
    solution: 'Installe-le depuis mojang.com puis réessaie.',
  },
  'game-running': {
    message: 'Le jeu est déjà ouvert.',
    solution: 'Ferme Minecraft puis clique à nouveau sur JOUER.',
  },
  'fabric-install-failed': {
    message: 'Fabric n’a pas pu être installé.',
    solution: 'Vérifie Internet, Java 21 et ton antivirus.',
  },
};

function showToast(message: string, isError = false): void {
  const toast = byId<HTMLDivElement>('toast');
  toast.textContent = message;
  toast.classList.toggle('error', isError);
  toast.hidden = false;
  if (toastTimer !== undefined) {
    window.clearTimeout(toastTimer);
  }
  toastTimer = window.setTimeout(() => {
    toast.hidden = true;
  }, 6000);
}

function setProgress(status: string, progress: number, detail = ''): void {
  byId<HTMLParagraphElement>('home-status').textContent = status;
  byId<HTMLProgressElement>('progress').value = Math.max(0, Math.min(100, progress));
  byId<HTMLParagraphElement>('progress-detail').textContent = detail;
}

function showError(error: unknown): void {
  const payload = asError(error);
  const mapped = errorMessages[payload.code] || {
    message: payload.message,
    solution: payload.solution,
  };
  byId<HTMLParagraphElement>('help-message').textContent = `${mapped.message} ${mapped.solution}`;
  setProgress(mapped.message, 0, mapped.solution);
  showToast(`${mapped.message} ${mapped.solution}`, true);
}

function statusText(status: InfoPayload['status']): string {
  if (status === 'up-to-date') {
    return '✓ À jour';
  }
  if (status === 'update-available') {
    return 'Mise à jour disponible';
  }
  return 'Installation nécessaire';
}

function safeImage(image: string): string {
  if (/^https:\/\//i.test(image) || image.startsWith('assets/')) {
    return image;
  }
  if (/^[a-zA-Z0-9_-]+\.svg$/.test(image)) {
    return `assets/${image}`;
  }
  return 'assets/accueil.svg';
}

function renderNews(news: NewsEntry[]): void {
  const list = byId<HTMLDivElement>('news-list');
  list.replaceChildren();
  for (const entry of news) {
    const article = document.createElement('article');
    article.className = 'news-card';
    const image = document.createElement('img');
    image.src = safeImage(entry.image);
    image.alt = '';
    const content = document.createElement('div');
    const title = document.createElement('h2');
    title.textContent = entry.title;
    const text = document.createElement('p');
    text.textContent = entry.text;
    content.append(title, text);
    if (entry.date) {
      const date = document.createElement('p');
      date.textContent = entry.date;
      content.append(date);
    }
    article.append(image, content);
    list.append(article);
  }
}

function renderInfo(data: InfoPayload): void {
  currentInfo = data;
  byId<HTMLParagraphElement>('home-version').textContent = `Version installée : ${data.manifest.launcherVersion} · Minecraft ${data.manifest.minecraftVersion} · Fabric ${data.manifest.fabricLoaderVersion}`;
  if (!busy) {
    const offlineWarning = data.manifestSource === 'bundled' && data.manifestWarning?.code === 'offline';
    setProgress(offlineWarning ? 'Mode hors ligne' : statusText(data.status), data.status === 'up-to-date' ? 100 : 0);
  }
  renderNews(data.manifest.news);
  byId<HTMLSelectElement>('setting-memory').value = String(data.settings.memoryMb);
  byId<HTMLInputElement>('setting-width').value = String(data.settings.windowWidth);
  byId<HTMLInputElement>('setting-height').value = String(data.settings.windowHeight);
  byId<HTMLInputElement>('setting-game-dir').value = data.gameDir;
  byId<HTMLInputElement>('setting-manifest').value = data.settings.manifestUrl;
  byId<HTMLInputElement>('setting-discord').value = data.settings.discordUrl;
}

async function refresh(): Promise<void> {
  try {
    renderInfo(unwrap(await api.getInfo()));
  } catch (error) {
    showError(error);
  }
}

async function play(): Promise<void> {
  if (busy) {
    return;
  }
  busy = true;
  byId<HTMLButtonElement>('play-button').disabled = true;
  setProgress('Vérification des mods…', 0);
  try {
    const data = unwrap(await api.play());
    renderInfo(data);
    setProgress('Le launcher officiel va s’ouvrir.', 100);
    showToast(data.warning || 'Minecraft va s’ouvrir.');
  } catch (error) {
    showError(error);
  } finally {
    busy = false;
    byId<HTMLButtonElement>('play-button').disabled = false;
  }
}

async function repair(): Promise<void> {
  if (busy) {
    return;
  }
  busy = true;
  byId<HTMLButtonElement>('repair-button').disabled = true;
  setProgress('Réparation…', 0);
  try {
    renderInfo(unwrap(await api.repair()));
    setProgress('Réparation terminée.', 100);
    showToast('Les mods ont été vérifiés.');
  } catch (error) {
    showError(error);
  } finally {
    busy = false;
    byId<HTMLButtonElement>('repair-button').disabled = false;
  }
}

function showScreen(name: string): void {
  document.querySelectorAll<HTMLElement>('.screen').forEach((screen) => {
    screen.hidden = screen.id !== `screen-${name}`;
  });
  document.querySelectorAll<HTMLButtonElement>('[data-screen]').forEach((button) => {
    button.classList.toggle('active', button.dataset.screen === name);
  });
}

async function copyText(text: string): Promise<void> {
  if (navigator.clipboard) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  document.body.append(textarea);
  textarea.select();
  document.execCommand('copy');
  textarea.remove();
}

let audioContext: AudioContext | null = null;
let musicGain: GainNode | null = null;
let musicTimer: number | undefined;
let musicEnabled = true;
let musicStarted = false;

function playNote(frequency: number, start: number, duration: number): void {
  if (!audioContext || !musicGain) {
    return;
  }
  const oscillator = audioContext.createOscillator();
  const gain = audioContext.createGain();
  oscillator.type = 'sine';
  oscillator.frequency.value = frequency;
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(0.5, start + 0.05);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  oscillator.connect(gain);
  gain.connect(musicGain);
  oscillator.start(start);
  oscillator.stop(start + duration);
}

function scheduleMusic(): void {
  if (!audioContext || !musicEnabled) {
    return;
  }
  const notes = [261.63, 329.63, 392, 523.25, 392, 329.63];
  const now = audioContext.currentTime;
  notes.forEach((note, index) => playNote(note, now + index * 0.45, 0.4));
}

function startMusic(): void {
  if (musicStarted) {
    if (audioContext?.state === 'suspended') {
      void audioContext.resume();
    }
    return;
  }
  const AudioContextClass = window.AudioContext;
  if (!AudioContextClass) {
    return;
  }
  audioContext = new AudioContextClass();
  musicGain = audioContext.createGain();
  musicGain.gain.value = 0.04;
  musicGain.connect(audioContext.destination);
  musicStarted = true;
  scheduleMusic();
  musicTimer = window.setInterval(scheduleMusic, 2700);
  void audioContext.resume();
}

function toggleMusic(): void {
  musicEnabled = !musicEnabled;
  if (musicEnabled && !musicStarted) {
    startMusic();
  }
  if (audioContext && musicGain) {
    musicGain.gain.setTargetAtTime(musicEnabled ? 0.04 : 0, audioContext.currentTime, 0.05);
  }
  byId<HTMLButtonElement>('music-toggle').textContent = musicEnabled ? '🔊 Musique' : '🔇 Musique';
}

function createPetals(): void {
  const container = byId<HTMLDivElement>('petals');
  for (let index = 0; index < 14; index += 1) {
    const petal = document.createElement('span');
    petal.className = 'petal';
    petal.style.left = `${(index * 37) % 100}%`;
    petal.style.animationDuration = `${10 + (index % 5) * 2}s`;
    petal.style.animationDelay = `${-index * 1.7}s`;
    container.append(petal);
  }
}

function bindEvents(): void {
  document.querySelectorAll<HTMLButtonElement>('[data-screen]').forEach((button) => {
    button.addEventListener('click', () => showScreen(button.dataset.screen || 'home'));
  });
  byId<HTMLButtonElement>('play-button').addEventListener('click', () => void play());
  byId<HTMLButtonElement>('repair-button').addEventListener('click', () => void repair());
  byId<HTMLButtonElement>('music-toggle').addEventListener('click', toggleMusic);
  byId<HTMLFormElement>('settings-form').addEventListener('submit', (event) => {
    event.preventDefault();
    void (async () => {
      if (!currentInfo) {
        return;
      }
      try {
        const settings: LauncherSettings = {
          manifestUrl: byId<HTMLInputElement>('setting-manifest').value.trim(),
          discordUrl: byId<HTMLInputElement>('setting-discord').value.trim(),
          memoryMb: Number(byId<HTMLSelectElement>('setting-memory').value),
          windowWidth: Number(byId<HTMLInputElement>('setting-width').value),
          windowHeight: Number(byId<HTMLInputElement>('setting-height').value),
        };
        renderInfo(unwrap(await api.saveSettings(settings)));
        showToast('Réglages enregistrés.');
      } catch (error) {
        showError(error);
      }
    })();
  });
  byId<HTMLButtonElement>('screenshots-button').addEventListener('click', () => {
    void api.openScreenshots().then(unwrap).catch(showError);
  });
  byId<HTMLButtonElement>('discord-button').addEventListener('click', () => {
    void api.openDiscord().then(unwrap).catch(showError);
  });
  byId<HTMLButtonElement>('copy-error-button').addEventListener('click', () => {
    void (async () => {
      try {
        const report = unwrap(await api.getErrorReport());
        await copyText(report);
        showToast('Rapport copié. Tu peux le coller sur Discord.');
      } catch (error) {
        showError(error);
      }
    })();
  });
  document.addEventListener('pointerdown', () => {
    if (musicEnabled) {
      startMusic();
    }
  });
  api.onProgress((progress) => setProgress(progress.status, progress.progress, progress.detail));
}

createPetals();
bindEvents();
void refresh();
startMusic();
