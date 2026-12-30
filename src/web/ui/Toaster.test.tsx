import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, onTestFinished, test, vi } from 'vitest';
import { dismissToast, Toaster, type ToastOptions, toast } from './Toaster.tsx';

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
