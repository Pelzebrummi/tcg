import { act, fireEvent, render } from '@testing-library/react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { movePage, useLongList } from './longList.ts';

const List = () => {
  const list = useLongList({ count: 1000, estimateSize: () => 50 });
  return <div style={{ height: list.getTotalSize() }} />;
};

/** The page goes on by itself, as after a flick with the finger. */
const glideTo = (y: number) => {
  window.scrollTo(0, y);
  fireEvent.scroll(window);
};

const setUp = () => {
  vi.useFakeTimers();
  onTestFinished(() => {
    vi.useRealTimers();
    window.scrollTo(0, 0);
  });
  render(<List />);
  const look = vi.fn(() => scrollY);
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  return { look, wait };
};

test('a page that still glides is looked at when it stands still, not already when it has been where it should go', async () => {
  const { look, wait } = setUp();
  glideTo(3000);
  movePage(0, look);
  expect(scrollY).toBe(0);
  fireEvent.scroll(window);
  // Safari carries on with the glide in spite of it.
  for (const y of [40, 90, 130, 150]) {
    await wait(80);
    glideTo(y);
  }
  expect(look).not.toHaveBeenCalled();
  await wait(1000);
  expect(look.mock.results.map(({ value }) => value)).toEqual([150]);
});

test('someone who scrolls on is left where they are', async () => {
  const { look, wait } = setUp();
  for (const type of ['touchstart', 'wheel']) {
    glideTo(3000);
    movePage(0, look);
    await wait(80);
    glideTo(40);
    fireEvent(window, new Event(type));
    glideTo(700);
    await wait(2000);
    expect(look).not.toHaveBeenCalled();
  }
});

test('nobody looks after a page that has not been gliding', async () => {
  const { look, wait } = setUp();
  glideTo(3000);
  await wait(1000);
  movePage(0, look);
  expect(scrollY).toBe(0);
  await wait(1000);
  expect(look).not.toHaveBeenCalled();
});
