import { act, fireEvent, render, screen } from '@testing-library/react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { useLongList } from './longList.ts';
import { startOver } from './startOver.ts';

const List = () => {
  const list = useLongList({ count: 1000, estimateSize: () => 50 });
  return <div data-testid="list" style={{ height: list.getTotalSize() }} />;
};

/** The page goes on by itself, as after a flick with the finger. */
const glideTo = (y: number) => {
  window.scrollTo(0, y);
  fireEvent.scroll(window);
};

/** A list that begins at the top of the page. */
const setUp = () => {
  vi.useFakeTimers();
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => new DOMRect(0, -scrollY));
  // Browsers tell of every movement with the next picture.
  const { scrollTo } = window;
  vi.spyOn(window, 'scrollTo').mockImplementation((...place: unknown[]) => {
    scrollTo.apply(window, place as [number, number]);
    requestAnimationFrame(() => fireEvent.scroll(window));
  });
  onTestFinished(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
    window.scrollTo(0, 0);
  });
  render(<List />);
  const again = () => startOver(screen.getByTestId('list'));
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  return { again, wait };
};

test('a page that still glides is led to the start again when it stands still, also a second time', async () => {
  const { again, wait } = setUp();
  glideTo(3000);
  again();
  expect(scrollY).toBe(0);
  // Safari carries on with the glide in spite of it.
  for (const y of [40, 90, 130, 150]) {
    await wait(80);
    glideTo(y);
  }
  await wait(80);
  expect(scrollY).toBe(150);
  await wait(200);
  expect(scrollY).toBe(0);
  glideTo(30);
  await wait(400);
  expect(scrollY).toBe(0);
});

test('someone who scrolls on is left where they are', async () => {
  const { again, wait } = setUp();
  const key = new KeyboardEvent('keydown', { key: 'End' });
  const bar = new MouseEvent('mousedown', { clientX: innerWidth });
  for (const event of [new Event('touchstart'), new Event('wheel'), key, bar]) {
    glideTo(3000);
    again();
    await wait(80);
    glideTo(40);
    fireEvent(window, event);
    glideTo(700);
    await wait(2000);
    expect(scrollY).toBe(700);
  }
});

test('nobody looks after a page that has not been gliding', async () => {
  const { again, wait } = setUp();
  glideTo(3000);
  await wait(1000);
  again();
  expect(scrollY).toBe(0);
  // For example with the bar at the edge of the window.
  glideTo(700);
  await wait(2000);
  expect(scrollY).toBe(700);
});
