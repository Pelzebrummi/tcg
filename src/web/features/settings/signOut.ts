import { ApiFailure, api } from '../../app/api.ts';
import { forgetEverything } from '../../app/queries.ts';
import { forgetPhotos } from '../scan/outbox.ts';

/** Ends the session and removes everything about the person from this device. */
export const signOut = async (): Promise<void> => {
  await api.post('/api/logout', undefined, { repeatable: true }).catch((error: unknown) => {
    // Already over, perhaps by the first attempt, whose answer got lost.
    if (!(error instanceof ApiFailure && error.code === 'login-required')) throw error;
  });
  await forgetPhotos();
  await forgetEverything();
  location.replace('/');
};
