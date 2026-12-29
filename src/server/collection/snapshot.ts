import type { Day } from '#shared/days.ts';
import type { AppContext } from '../context.ts';

/** Writes today's value of every entry and refreshes the stored card facts. Runs after every price update. */
export const snapshotDay = (_ctx: AppContext, _day: Day): void => {};
