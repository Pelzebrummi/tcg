import { messageOf } from '../../app/api.ts';
import { type SettingsChange, saveSettings } from '../../app/queries.ts';
import { toast } from '../../ui/Toaster.tsx';

/** Every setting saves by itself. What the server refuses goes back to its old value, with the reason. */
export const change = (settings: SettingsChange): void => {
  saveSettings(settings).catch((error: unknown) => toast(messageOf(error), { kind: 'error' }));
};
