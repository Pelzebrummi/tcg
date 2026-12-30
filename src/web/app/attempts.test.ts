import { beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import type { ChangeResult } from '#shared/api.ts';
import { fakeServer } from '../testing.tsx';
import { ApiFailure } from './api.ts';
import { type About, isUnanswered, renewAttempts, sendOnce, takeBackLost } from './attempts.ts';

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
    sent.push(`${content} ${'abcdef'[ids.indexOf(id)]}`);
    return answer(content);
  };
  return { sent, send };
};

const later = () => ({ ...form, stand: 'Dienstag' });

test('what got no answer goes out with the same id again', async () => {
  const { sent, send } = track();
  answer.mockRejectedValueOnce(lost);
  await expect(sendOnce(form, 'NM', send)).rejects.toThrow();
  expect(isUnanswered(form)).toBe(true);
  await sendOnce(form, 'NM', send);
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

test('and also when the form says again what the server knew before', async () => {
  const { sent, send } = track();
  const server = fakeServer({ 'POST /api/changes/3/undo': { changeId: 9, rows: [], removed: [] } });
  answer.mockRejectedValueOnce(lost);
  await expect(sendOnce(form, '120', send)).rejects.toThrow();
  await takeBackLost(later(), send);
  expect(sent).toEqual(['120 a']);
  await takeBackLost(form, send);
  expect(sent).toEqual(['120 a', '120 a']);
  expect(server.sent('POST /api/changes/3/undo')).toHaveLength(1);
  expect(isUnanswered(form)).toBe(false);
});

test('a form that was opened later shows whether it had arrived, and means something of its own', async () => {
  const { sent, send } = track();
  for (const content of ['EX', 'NM']) {
    answer.mockRejectedValueOnce(lost);
    await expect(sendOnce(form, 'NM', send)).rejects.toThrow();
    await sendOnce(later(), content, send);
  }
  expect(sent).toEqual(['NM a', 'EX b', 'NM c', 'NM d']);
});

test('only a new card is the same one for some minutes, wherever its form was opened', async () => {
  const { sent, send } = track();
  const now = vi.spyOn(Date, 'now');
  onTestFinished(() => now.mockRestore());
  const MINUTES = 60_000;
  const add = (about: About, minute: number) => {
    now.mockReturnValue(minute * MINUTES);
    return sendOnce(about, 'NM', send, 10 * MINUTES);
  };
  answer.mockRejectedValueOnce(lost);
  await expect(add(form, 0)).rejects.toThrow();
  answer.mockRejectedValueOnce(lost);
  await expect(add(later(), 9)).rejects.toThrow();
  await add(form, 18);
  expect(sent).toEqual(['NM a', 'NM a', 'NM a']);

  answer.mockRejectedValueOnce(lost);
  await expect(add(form, 20)).rejects.toThrow();
  // The owner has had time to see it in the list, and adds another copy.
  await add(later(), 31);
  expect(sent.slice(3)).toEqual(['NM b', 'NM c']);

  answer.mockRejectedValueOnce(lost);
  await expect(add(form, 40)).rejects.toThrow();
  // The same form, brought back after a long time.
  now.mockReturnValue(400 * MINUTES);
  renewAttempts(form);
  await add(later(), 401);
  expect(sent.slice(5)).toEqual(['NM d', 'NM d']);
});

test('once a later one is saved, nothing before it counts any more', async () => {
  const { sent, send } = track();
  answer.mockRejectedValueOnce(lost);
  await expect(sendOnce(form, 'Kiste 7', send)).rejects.toThrow();
  await sendOnce(later(), 'Ordner 1', send);
  await sendOnce(form, 'Kiste 7', send);
  expect(sent).toEqual(['Kiste 7 a', 'Ordner 1 b', 'Kiste 7 c']);
});

test('an added card only ends what was tried for the same one', async () => {
  const { sent, send } = track();
  const add = (stand: string, content: string) => sendOnce({ ...form, stand }, content, send, 60_000);
  answer.mockRejectedValueOnce(lost);
  await expect(add('Montag', 'NM')).rejects.toThrow();
  await add('Dienstag', 'LP');
  // Whether the first one has arrived is as unknown as before.
  await add('Mittwoch', 'NM');
  await add('Mittwoch', 'NM');
  expect(sent).toEqual(['NM a', 'LP b', 'NM a', 'NM c']);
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
