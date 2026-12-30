import { beforeEach, expect, test, vi } from 'vitest';
import type { ChangeResult } from '#shared/api.ts';
import { fakeServer } from '../testing.tsx';
import { ApiFailure } from './api.ts';
import { type About, isUnanswered, sendOnce } from './attempts.ts';

const lost = new TypeError('Load failed');
const refused = new ApiFailure(409, 'conflict', 'Zu spät.');
/** Every form of these tests is about another card. */
let form: About;
let count = 0;
beforeEach(() => {
  form = { card: `Karte ${++count}`, stand: 'Montag' };
});

const answer = vi.fn(
  async (content: string): Promise<ChangeResult> => ({ changeId: content.length, rows: [], removed: [] }),
);
/** What reaches the server, with the same letter for the same request id. */
const track = () => {
  const ids: string[] = [];
  const sent: string[] = [];
  const send = async (content: string, id: string) => {
    if (!ids.includes(id)) ids.push(id);
    sent.push(`${content} ${'abc'[ids.indexOf(id)]}`);
    return answer(content);
  };
  return { sent, send };
};

test('what got no answer goes out with the same id again, also from a form that was opened later', async () => {
  const { sent, send } = track();
  answer.mockRejectedValueOnce(lost);
  await expect(sendOnce(form, 'NM', send)).rejects.toThrow();
  expect(isUnanswered(form)).toBe(true);
  await sendOnce({ ...form, stand: 'Dienstag' }, 'NM', send);
  expect(isUnanswered(form)).toBe(false);
  await sendOnce(form, 'NM', send);
  expect(sent).toEqual(['NM a', 'NM a', 'NM b']);
});

test('it is taken back first when the form says something else by then', async () => {
  const { sent, send } = track();
  const server = fakeServer({ 'POST /api/changes/2/undo': { changeId: 9, rows: [], removed: [] } });
  answer.mockRejectedValueOnce(lost);
  await expect(sendOnce(form, 'NM', send)).rejects.toThrow();
  await sendOnce(form, 'EX+', send);
  expect(sent).toEqual(['NM a', 'NM a', 'EX+ b']);
  expect(server.sent('POST /api/changes/2/undo')).toHaveLength(1);
});

test('but not for a form that was opened later, which has shown whether it had arrived', async () => {
  const { sent, send } = track();
  answer.mockRejectedValueOnce(lost);
  await expect(sendOnce(form, 'NM', send)).rejects.toThrow();
  await sendOnce({ ...form, stand: 'Dienstag' }, 'EX', send);
  expect(sent).toEqual(['NM a', 'EX b']);
});

test('what was refused is over, and the next attempt is a new one', async () => {
  const { sent, send } = track();
  answer.mockRejectedValueOnce(refused);
  await expect(sendOnce(form, 'NM', send)).rejects.toThrow('Zu spät.');
  expect(isUnanswered(form)).toBe(false);
  await sendOnce(form, 'NM', send);
  expect(sent).toEqual(['NM a', 'NM b']);
});

test('nothing is unanswered as long as the answer may still come', async () => {
  const { send } = track();
  let finish = (_: ChangeResult) => {};
  answer.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  const saving = sendOnce(form, 'NM', send);
  expect(isUnanswered(form)).toBe(false);
  finish({ changeId: 1, rows: [], removed: [] });
  await saving;
});
