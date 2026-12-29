/** What the server process tells the child process to do. */
export interface ChildTask {
  kind: 'catalog' | 'prices';
  game: string;
  dataDir: string;
  version: string;
  /** Price job only: products whose dollar price is needed. */
  wanted: number[];
}

/** What the child process reports. After the result the server closes the connection, which ends the child. */
export type ChildMessage =
  | { type: 'progress'; part: number | null; message: string }
  | { type: 'alive' }
  | { type: 'note'; message: string }
  | { type: 'result'; ok: boolean; message: string; changed: boolean };
