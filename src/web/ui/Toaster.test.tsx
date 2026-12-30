import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import { dismissToast, isOffered, Toaster, type ToastOptions, toast } from './Toaster.tsx';

const { happyDOM } = window as unknown as { happyDOM: { setViewport(size: { width: number; height: number }): void } };

const run = vi.fn();
const undo = { label: 'Rückgängig', run };
const say = (options?: ToastOptions) => {
  render(<Toaster />);
  act(() => toast('Glurak gelöscht', options));
};
const button = () => screen.getByRole('button');
const isShown = () => screen.queryByText('Glurak gelöscht') !== null;
const wait = (seconds: number) => act(() => vi.advanceTimersByTime(seconds * 1000));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  act(dismissToast);
  run.mockReset();
  vi.useRealTimers();
});

test.each([
  ['the pointer', () => fireEvent.pointerEnter(button()), () => fireEvent.pointerLeave(button())],
  ['the focus', () => act(() => button().focus()), () => act(() => button().blur())],
])('the time of a message stands still while %s is on it, and starts anew afterwards', (_name, come, leave) => {
  say({ action: undo });
  wait(6);
  come();
  wait(100);
  expect(isShown()).toBe(true);
  leave();
  wait(6);
  expect(isShown()).toBe(true);
  wait(2);
  expect(isShown()).toBe(false);
});

test('a finger on a message holds it only for as long as it lies there', () => {
  say({ action: undo });
  wait(5);
  // On a row of the list the message lies on, again and again.
  for (let times = 0; times < 3; times++) {
    fireEvent.pointerEnter(button(), { pointerType: 'touch' });
    wait(3);
    expect(isShown()).toBe(true);
    fireEvent.pointerLeave(button(), { pointerType: 'touch' });
  }
  wait(1);
  expect(isShown()).toBe(true);
  wait(2);
  expect(isShown()).toBe(false);
});

test.each([
  [1024, 'for a minute', 59],
  [402, 'no longer than others on the phone, where it covers the list', 6],
])('at a width of %i a message that is to stay does so %s', (width, _name, seconds) => {
  happyDOM.setViewport({ width, height: 800 });
  onTestFinished(() => happyDOM.setViewport({ width: 1024, height: 768 }));
  say({ action: undo, stays: true });
  wait(seconds);
  expect(isShown()).toBe(true);
  wait(2);
  expect(isShown()).toBe(false);
});

const pressUndo = (target: Element, change: KeyboardEventInit = {}) =>
  fireEvent.keyDown(target, { key: 'z', ctrlKey: true, ...change });

test.each([
  ['Ctrl', {}],
  ['Cmd', { ctrlKey: false, metaKey: true }],
])('%s+Z does what the button "Rückgängig" does, once', (_name, change) => {
  say({ action: undo });
  // Otherwise the browser takes back what was typed last as well.
  expect(pressUndo(document.body, change)).toBe(false);
  expect(isShown()).toBe(false);
  pressUndo(document.body, change);
  expect(run).toHaveBeenCalledTimes(1);
});

test.each(['Zurückholen', 'Erneut versuchen', 'Neu laden'])('Ctrl+Z leaves a message with "%s" alone', (label) => {
  say({ action: { label, run } });
  expect(pressUndo(document.body)).toBe(true);
  expect(isShown()).toBe(true);
  expect(run).not.toHaveBeenCalled();
});

test('Ctrl+Z in a text field takes back what was typed there, and Ctrl+Shift+Z means the opposite', () => {
  render(<input aria-label="Suche" />);
  render(<input type="checkbox" />);
  say({ action: undo });
  pressUndo(screen.getByLabelText('Suche'));
  pressUndo(document.body, { key: 'Z', shiftKey: true });
  expect(run).not.toHaveBeenCalled();
  pressUndo(screen.getByRole('checkbox'));
  expect(run).toHaveBeenCalledTimes(1);
});

test('Ctrl+Z means the form as long as one is open', () => {
  const { unmount } = render(<div role="dialog" data-open="" />);
  say({ action: undo });
  expect(pressUndo(document.body)).toBe(true);
  expect(run).not.toHaveBeenCalled();
  unmount();
  pressUndo(document.body);
  expect(run).toHaveBeenCalledTimes(1);
});

/** What is on screen, and how long the button is still there. */
const shown = () => screen.queryByRole('status')?.textContent || screen.queryByRole('alert')?.textContent || null;
const sayAll = (...messages: [string, ToastOptions?][]) => {
  render(<Toaster />);
  for (const [text, options] of messages) act(() => toast(text, options));
};
const bringBack = { label: 'Zurückholen', run };

test('what one can still do about something comes back when a newer message has gone, until its own time is over', () => {
  sayAll(['Glurak nicht gespeichert', { kind: 'error', action: bringBack }]);
  wait(20);
  act(() => toast('Pikachu hinzugefügt', { action: undo }));
  expect(shown()).toBe('Pikachu hinzugefügtRückgängig');
  wait(8);
  expect(shown()).toBe('Glurak nicht gespeichertZurückholen');
  // The minute goes on while it is covered.
  wait(30);
  expect(shown()).toBe('Glurak nicht gespeichertZurückholen');
  wait(3);
  expect(shown()).toBe(null);
});

test('an undo step whose time is over does not come back, and neither does what only says something', () => {
  sayAll(['Gespeichert'], ['Glurak gelöscht', { action: undo }]);
  wait(2);
  act(() => toast('Pikachu gelöscht', { action: undo }));
  wait(8);
  expect(shown()).toBe(null);
});

test('what would be lost with its message waits for up to a minute below the others', () => {
  sayAll(['Glurak nicht gespeichert', { action: bringBack, isKept: true }]);
  wait(6);
  for (const name of ['Pikachu', 'Evoli']) act(() => toast(`${name} hinzugefügt`, { action: undo }));
  wait(8);
  expect(shown()).toBe('Glurak nicht gespeichertZurückholen');
  wait(8);
  expect(shown()).toBe(null);
});

test('comes back for long enough to be read', () => {
  sayAll(['Glurak nicht gespeichert', { kind: 'error', action: bringBack }]);
  wait(51);
  act(() => toast('Pikachu hinzugefügt', { action: undo }));
  wait(7);
  // Two seconds would be left, nobody can do anything with them.
  expect(shown()).toBe(null);
});

test('several come back one after the other, the newest first, and each only once', () => {
  sayAll(
    ['Glurak nicht gespeichert', { kind: 'error', action: bringBack }],
    ['Evoli nicht gespeichert', { kind: 'error', action: bringBack }],
  );
  fireEvent.click(button());
  expect(shown()).toBe('Glurak nicht gespeichertZurückholen');
  fireEvent.click(button());
  expect(shown()).toBe(null);
  expect(run).toHaveBeenCalledTimes(2);
});

test('a message stays until its action is done, so that a second tap does not hit the one below', async () => {
  let finish = () => {};
  const takeBack = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)).then(() => toast('Erledigt')));
  sayAll(['Evoli geändert', { action: undo }], ['Glurak geändert', { action: { label: 'Rückgängig', run: takeBack } }]);
  fireEvent.click(button());
  fireEvent.click(button());
  pressUndo(document.body);
  // Also with a slow connection.
  wait(20);
  expect(shown()).toBe('Glurak geändertRückgängig');
  expect(takeBack).toHaveBeenCalledTimes(1);
  await act(async () => finish());
  expect(shown()).toBe('Erledigt');
  expect(run).not.toHaveBeenCalled();
});

test('a message can be taken away with its action, also when others cover it', () => {
  const evoli = { label: 'Zurückholen', run };
  sayAll(
    ['Glurak nicht gespeichert', { kind: 'error', action: bringBack }],
    ['Evoli nicht gespeichert', { kind: 'error', action: evoli }],
  );
  act(() => dismissToast(bringBack));
  expect(shown()).toBe('Evoli nicht gespeichertZurückholen');
  act(() => dismissToast(evoli));
  expect(shown()).toBe(null);
});

test('what there is nothing more to do about does not come back', () => {
  let isDeleted = false;
  sayAll(['Glurak nicht gespeichert', { kind: 'error', action: bringBack, isOver: () => isDeleted }]);
  isDeleted = true;
  act(() => toast('Glurak gelöscht', { action: undo }));
  expect(isOffered(bringBack)).toBe(false);
  wait(8);
  expect(shown()).toBe(null);
});

test('nothing comes back once all messages were sent away', () => {
  sayAll(['Glurak nicht gespeichert', { kind: 'error', action: bringBack }], ['Pikachu hinzugefügt', { action: undo }]);
  act(dismissToast);
  expect(shown()).toBe(null);
});

test('what is not urgent waits until nothing else is on screen that one can still do something about', () => {
  const update: [string, ToastOptions] = [
    'Eine neue Version ist bereit.',
    { action: { label: 'Neu laden', run }, waits: true },
  ];
  sayAll(['Glurak nicht gespeichert', { kind: 'error', action: bringBack }], update);
  expect(shown()).toBe('Glurak nicht gespeichertZurückholen');
  wait(61);
  expect(shown()).toBe('Eine neue Version ist bereit.Neu laden');
  wait(6);
  expect(shown()).toBe('Eine neue Version ist bereit.Neu laden');
  wait(2);
  expect(shown()).toBe(null);
  act(() => toast('Gespeichert'));
  act(() => toast(...update));
  expect(shown()).toBe('Eine neue Version ist bereit.Neu laden');
});

test('no time passes while the app is not on screen, neither for what one sees nor for what waits below', () => {
  const hidden = vi.spyOn(document, 'hidden', 'get');
  onTestFinished(() => hidden.mockRestore());
  const show = (isShown: boolean) => {
    hidden.mockReturnValue(!isShown);
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
  };
  sayAll(['Glurak nicht gespeichert', { kind: 'error', action: bringBack }], ['Pikachu hinzugefügt', { action: undo }]);
  wait(5);
  show(false);
  wait(600);
  show(true);
  expect(shown()).toBe('Pikachu hinzugefügtRückgängig');
  wait(6);
  expect(shown()).toBe('Pikachu hinzugefügtRückgängig');
  wait(2);
  expect(shown()).toBe('Glurak nicht gespeichertZurückholen');
});
