import type { GameModule } from '#games/types.ts';
import type { Db } from '../db/open.ts';
import type { Net } from '../net.ts';

/** How a job shows that it is alive and how far it is. All texts are German. */
export interface WorkEvents {
  /** `part` runs from 0 to 1, null when unknown. */
  progress(part: number | null, message: string): void;
  /** A sign of life without news. */
  alive(): void;
  /** A problem the owner should know, shown with the game's status. */
  note(message: string): void;
}

/** What a catalogue or price job works with. It runs in a child process and is the only one writing to catalog.db. */
export interface Work {
  /** catalog.db as `main`. */
  db: Db;
  catalogFile: string;
  module: GameModule;
  net: Net;
  /** Download folder of the game. */
  dir: string;
  now: () => Date;
  signal: AbortSignal;
  events: WorkEvents;
}

export interface WorkResult {
  /** German summary. */
  message: string;
  /** Something new was stored. */
  changed: boolean;
}
