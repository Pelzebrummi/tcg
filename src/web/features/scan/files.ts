import { toast } from '../../ui/Toaster.tsx';
import { addPhoto } from './outbox.ts';
import { photoOfFile } from './photo.ts';

/** More names would cover the screen, for example when a whole folder of HEIC photos cannot be read. */
const NAMED = 5;

const sayUnreadable = (files: readonly File[]) => {
  const names = files.slice(0, NAMED).map(({ name }) => `„${name}“`);
  if (files.length > NAMED) names.push(`${files.length - NAMED} weitere`);
  const list = new Intl.ListFormat('de-DE').format(names);
  const what =
    files.length === 1
      ? `${list} lässt sich nicht lesen.`
      : `${files.length} Dateien lassen sich nicht lesen: ${list}.`;
  toast(`${what} Am besten klappt es mit JPEG, PNG oder WebP.`, { kind: 'error' });
};

/** Turns picture files into photos on their way to the server. Answers with their ids. */
export const addFiles = async (files: readonly File[]): Promise<string[]> => {
  const ids: string[] = [];
  const unreadable: File[] = [];
  // One after the other, because an opened picture needs a lot of memory.
  for (const file of files) {
    try {
      ids.push(addPhoto(await photoOfFile(file)));
    } catch {
      unreadable.push(file);
    }
  }
  if (unreadable.length > 0) sayUnreadable(unreadable);
  return ids;
};
