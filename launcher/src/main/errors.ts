import type { ErrorPayload } from './types';

export class LauncherError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly solution: string = 'Réessaie ou demande de l’aide sur Discord.',
    public readonly details?: string,
  ) {
    super(message);
    this.name = 'LauncherError';
  }

  toPayload(): ErrorPayload {
    return {
      code: this.code,
      message: this.message,
      solution: this.solution,
      details: this.details,
    };
  }
}

export function asErrorPayload(error: unknown): ErrorPayload {
  if (error instanceof LauncherError) {
    return error.toPayload();
  }
  if (error instanceof Error) {
    return {
      code: 'unexpected',
      message: error.message,
      solution: 'Réessaie. Si le problème continue, copie le rapport d’erreur et envoie-le sur Discord.',
      details: error.stack,
    };
  }
  return {
    code: 'unexpected',
    message: 'Une erreur inattendue est survenue.',
    solution: 'Réessaie ou copie le rapport d’erreur pour demander de l’aide.',
    details: String(error),
  };
}
