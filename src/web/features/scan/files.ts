import { toast } from '../../ui/Toaster.tsx';
import { addPhoto } from './outbox.ts';
import { photoOfFile } from './photo.ts';

/** Turns picture files into photos on their way to the server. Answers with their ids. */
export const addFiles = async (files: readonly File[]): Promise<string[]> => {
  const ids: string[] = [];
  // One after the other, because an opened picture needs a lot of memory.
  for (const file of files) {
    try {
      ids.push(addPhoto(await photoOfFile(file)));
    } catch {
      toast(`„${file.name}“ lässt sich nicht lesen. Am besten klappt es mit JPEG, PNG oder WebP.`, { kind: 'error' });
    }
  }
  return ids;
};
