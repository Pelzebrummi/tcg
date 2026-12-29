import { api } from '../../app/api.ts';
import { forgetEverything } from '../../app/queries.ts';
import { forgetPhotos } from '../scan/outbox.ts';

/** Ends the session and removes everything about the person from this device. */
export const signOut = async (): Promise<void> => {
  await api.post('/api/logout');
  await forgetPhotos();
  await forgetEverything();
  location.replace('/');
};
