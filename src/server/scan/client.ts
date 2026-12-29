import type { Paths } from '../config.ts';
import type { Recogniser } from './types.ts';

export const createRecogniser = (_paths: Paths): Recogniser => {
  const missing = async (): Promise<never> => {
    throw new Error('Die Kartenerkennung ist noch nicht eingerichtet.');
  };
  return {
    state: () => ({ state: 'missing', progress: null, message: null }),
    warm: () => {},
    recognise: missing,
    fingerprint: missing,
    reload: async () => {},
    stop: async () => {},
  };
};
