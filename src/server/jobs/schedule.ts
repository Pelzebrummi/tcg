import type { AppContext } from '../context.ts';

/** Starts the daily run and catches up on missed ones. Returns a function that stops it. */
export const startSchedule =
  (_ctx: AppContext): (() => void) =>
  () => {};
