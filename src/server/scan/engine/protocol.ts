import type { Recognition } from '../types.ts';

/** What the server process sends to the recognition process. It waits for the answer before it sends the next one. */
export type Request = { id: number } & (
  | { type: 'recognise'; file: string; preferredLang: Record<string, string> }
  | { type: 'fingerprint'; file: string }
);

export type Reply =
  | { type: 'ready' }
  /** The engine could not be loaded; the process ends. */
  | { type: 'failed'; message: string }
  | { type: 'answer'; id: number; value: Recognition | Int8Array }
  /** Something is wrong with the photo. German, for the user. */
  | { type: 'refused'; id: number; message: string }
  /** A mistake of the program, for the log. */
  | { type: 'error'; id: number; message: string };

/** Command line argument of the process, as JSON. */
export interface Setup {
  models: string;
  catalogDb: string;
  threads: number;
}
