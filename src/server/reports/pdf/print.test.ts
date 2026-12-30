import { monitorEventLoopDelay } from 'node:perf_hooks';
import { expect, test } from 'vitest';
import { DEFAULT_FACTORS } from '#shared/conditions.ts';
import { formatMoney } from '#shared/money.ts';
import { defaultConfig } from '#shared/report/defaults.ts';
import { reportFields } from '#shared/report/fields.ts';
import { runReport } from '#shared/report/run.ts';
import { SAMPLE_DAY, SAMPLE_GAMES, sampleRows } from '#shared/report/sample.ts';
import { printPdf } from './print.ts';
import type { PdfTask } from './task.ts';
import { linesOf, readPdf } from './testing.ts';

const taskWith = (count: number): PdfTask => ({
  title: `${count} Karten`,
  day: SAMPLE_DAY,
  config: { ...defaultConfig('pdf'), groupBy: ['game', 'set', 'rarity'] },
  phrases: [],
  rows: sampleRows(count),
  history: [],
  games: SAMPLE_GAMES,
  factors: { on: false, percent: DEFAULT_FACTORS },
});
const never = new AbortController().signal;
const processes = () => process.getActiveResourcesInfo().filter((name) => name === 'ProcessWrap').length;

// The limits are several times what was measured, so a busy machine does not fail the test.
test('5,000 cards are printed in seconds while the server keeps answering, and the process ends', async () => {
  const task = taskWith(5000);
  const delay = monitorEventLoopDelay({ resolution: 10 });
  delay.enable();
  const start = performance.now();
  const file = await printPdf(task, never);
  const ms = performance.now() - start;
  delay.disable();
  if (process.env.KARTEI_TIMES) {
    process.stdout.write(`5000 cards: ${Math.round(ms)} ms, longest pause ${Math.round(delay.max / 1e6)} ms\n`);
  }
  expect(ms).toBeLessThan(20_000);
  expect(delay.max / 1e6).toBeLessThan(500);
  await expect.poll(processes).toBe(0);

  const { totals } = runReport(task.rows, task.config, reportFields(SAMPLE_GAMES));
  const lines = readPdf(file).flatMap(linesOf);
  expect(lines).toContain(formatMoney(totals.value!).replaceAll('\u00a0', ' '));
}, 45_000);

test('one PDF is written at a time, and neither a failed nor a cancelled one holds up the next', async () => {
  let most = 0;
  const watch = setInterval(() => {
    most = Math.max(most, processes());
  }, 5);
  const controller = new AbortController();
  const failed = printPdf({ ...taskWith(1), rows: null as never }, never);
  const cancelled = printPdf(taskWith(5000), controller.signal);
  const waiting = new AbortController();
  const skipped = printPdf(taskWith(5000), waiting.signal);
  const last = printPdf(taskWith(3), never);
  waiting.abort(new Error('nobody waits'));

  await expect(failed).rejects.toThrow(TypeError);
  await expect.poll(processes).toBe(1);
  controller.abort(new Error('gone'));
  await expect(cancelled).rejects.toThrow('gone');
  await expect(skipped).rejects.toThrow('nobody waits');
  expect(linesOf(readPdf(await last)[0]!)[0]).toBe('3 Karten');
  clearInterval(watch);
  expect(most).toBe(1);
}, 30_000);
