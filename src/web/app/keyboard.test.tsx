import { render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useAboveKeyboard } from './keyboard.ts';

/** A bar of 72 pixels above the tabs, on a screen of 812 pixels. */
const Bar = ({ position = 'fixed' }: { position?: 'fixed' | 'static' }) => {
  const bar = useRef<HTMLDivElement>(null);
  useAboveKeyboard(bar);
  return (
    <div ref={bar} data-testid="bar" style={{ position }}>
      <input aria-label="Stückzahl" />
      <button type="button">Bearbeiten</button>
    </div>
  );
};

let view: EventTarget & { height: number; offsetTop: number; scale: number };
/** What iOS tells the page about the part that can be seen. */
const seen = (change: Partial<{ height: number; offsetTop: number; scale: number }>) => {
  Object.assign(view, change);
  view.dispatchEvent(new Event('resize'));
  vi.advanceTimersByTime(200);
};
const lifted = () => screen.getByTestId('bar').style.translate;

beforeEach(() => {
  vi.useFakeTimers();
  view = Object.assign(new EventTarget(), { height: 812, offsetTop: 0, scale: 1 });
  vi.stubGlobal('visualViewport', view);
  vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(690);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(72);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('a bar whose field has the focus stands right above the keyboard, and goes back with it', () => {
  render(<Bar />);
  const field = screen.getByLabelText('Stückzahl');
  field.focus();
  seen({ height: 476 });
  // 762 is its lower edge, 476 the upper edge of the keyboard.
  expect(lifted()).toBe('0 -286px');
  field.blur();
  seen({ height: 812 });
  expect(lifted()).toBe('');
});

test('where iOS has moved the whole page, the bar stays in its place', () => {
  render(<Bar />);
  screen.getByLabelText('Stückzahl').focus();
  seen({ height: 476, offsetTop: 336 });
  expect(lifted()).toBe('');
});

test('the keyboard of another field, a magnified page and a bar in the text move nothing', () => {
  const { rerender } = render(<Bar />);
  seen({ height: 476 });
  expect(lifted()).toBe('');
  screen.getByRole('button').focus();
  seen({ height: 476 });
  expect(lifted()).toBe('');
  screen.getByLabelText('Stückzahl').focus();
  seen({ height: 476, scale: 2 });
  expect(lifted()).toBe('');
  rerender(<Bar position="static" />);
  seen({ height: 476, scale: 1 });
  expect(lifted()).toBe('');
});

test('after the screen is gone nothing happens any more', () => {
  const { unmount } = render(<Bar />);
  const field = screen.getByLabelText('Stückzahl');
  field.focus();
  view.dispatchEvent(new Event('resize'));
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});
