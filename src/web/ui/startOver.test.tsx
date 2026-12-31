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

let clock = 0;
/** A list that begins at the top of the page. */
const setUp = () => {
  vi.useFakeTimers();
  // The keys of the test before have been pressed long ago.
  clock += 10_000;
  vi.advanceTimersByTime(clock);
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
  const { unmount } = render(<List />);
  const again = () => startOver(screen.getByTestId('list'));
  const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
  return { again, wait, unmount };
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
  await wait(300);
  expect(scrollY).toBe(0);
  glideTo(30);
  await wait(400);
  expect(scrollY).toBe(0);
});

test('a busy phone tells late that it glides, so the page has stood still only after some pictures without a movement', async () => {
  const { again, wait } = setUp();
  glideTo(3000);
  again();
  // No list has heard of these movements yet, and still the page is not led back while they last.
  for (let y = 100; y <= 2000; y += 100) {
    document.documentElement.scrollTop = y;
    await wait(30);
    expect(scrollY).toBe(y);
  }
  await wait(400);
  expect(scrollY).toBe(0);
});

const deeds: [string, () => Event][] = [
  ['touches the screen', () => new Event('touchstart')],
  ['turns the wheel', () => new Event('wheel')],
  ['clicks', () => new MouseEvent('mousedown')],
  ['presses a key', () => new KeyboardEvent('keydown', { key: ' ' })],
  ['goes back', () => new PopStateEvent('popstate')],
];
test.each(deeds)('someone who %s stays where that leads', async (_, deed) => {
  const { again, wait } = setUp();
  const home = () => fireEvent.keyDown(window, { key: 'Home' });
  for (const begin of [again, home]) {
    glideTo(3000);
    begin();
    await wait(80);
    glideTo(40);
    fireEvent(window, deed());
    glideTo(700);
    await wait(2000);
    expect(scrollY).toBe(700);
  }
});

test('that is so even if the page seemed to stand still, because a busy phone tells late of its movements', async () => {
  const { again, wait } = setUp();
  glideTo(3000);
  await wait(1000);
  again();
  expect(scrollY).toBe(0);
  glideTo(700);
  await wait(400);
  expect(scrollY).toBe(0);
});

test('a list that has gone by then does not move the page any more', async () => {
  const { again, wait, unmount } = setUp();
  glideTo(3000);
  again();
  unmount();
  glideTo(700);
  await wait(2000);
  expect(scrollY).toBe(700);
});
