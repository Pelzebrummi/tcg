import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useEffect, useState } from 'react';
import { describe, expect, onTestFinished, test, vi } from 'vitest';
import { router, usePlace } from '../app/router.ts';
import { Link } from './Link.tsx';
import { movePage } from './longList.ts';
import { Screen } from './Screen.tsx';

/** Long lists only draw their lines once they know how much room there is. */
const Cards = ({ isLate }: { isLate: boolean }) => {
  const [isDrawn, setDrawn] = useState(!isLate);
  useEffect(() => {
    const timer = setTimeout(() => setDrawn(true), 30);
    return () => clearTimeout(timer);
  }, []);
  return (
    <Screen title="Karten">
      <Link to="/karte/a">Glurak</Link>
      {isDrawn && <Link to="/karte/b">Bauz</Link>}
    </Screen>
  );
};
const Card = () => (
  <Screen title="Bauz" back={{ to: '/', label: 'Karten' }}>
    <Link to="/sets">Set</Link>
  </Screen>
);
const App = ({ isLate = false }: { isLate?: boolean }) => {
  const { key, path } = usePlace();
  return path === '/' ? <Cards key={key} isLate={isLate} /> : <Card key={key} />;
};

describe('where one was', () => {
  /** A window of 800 pixels on a page of any height, which one has left at 700. */
  const open = () => {
    let height = 800;
    const observers = new Set<() => void>();
    class Observer {
      run: () => void;
      constructor(run: () => void) {
        this.run = run;
      }
      observe() {
        observers.add(this.run);
      }
      disconnect() {
        observers.delete(this.run);
      }
    }
    vi.stubGlobal('ResizeObserver', Observer);
    const root = document.documentElement;
    Object.defineProperty(root, 'clientHeight', { configurable: true, value: 800 });
    Object.defineProperty(root, 'scrollHeight', { configurable: true, get: () => height });
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    const scrollOf = vi.spyOn(router, 'scrollOf').mockReturnValue(700);
    onTestFinished(() => {
      Reflect.deleteProperty(root, 'clientHeight');
      Reflect.deleteProperty(root, 'scrollHeight');
      vi.unstubAllGlobals();
      vi.useRealTimers();
      scrollTo.mockRestore();
      scrollOf.mockRestore();
    });
    vi.useFakeTimers();
    render(<App />);
    const grow = (to: number) => {
      height = to;
      for (const run of [...observers]) run();
      return scrollTo.mock.calls.splice(0);
    };
    return { scrollTo, grow };
  };

  test('the first screen begins there after the page was loaded anew', () => {
    expect(open().scrollTo.mock.calls).toEqual([[0, 700]]);
  });

  test('unless a list has led to its cards by itself meanwhile, in a window of another size', () => {
    const { scrollTo, grow } = open();
    grow(800);
    movePage(300);
    scrollTo.mockClear();
    expect(grow(1000)).toEqual([]);
    expect(grow(1600)).toEqual([]);
  });

  test('one gets there as soon as the server has delivered enough to scroll', () => {
    const { grow } = open();
    grow(800);
    expect(grow(1000)).toEqual([[0, 700]]);
    expect(grow(1600)).toEqual([[0, 700]]);
    // From now on the page stays where it is, whatever is added.
    expect(grow(2400)).toEqual([]);
  });

  test('nobody is moved who has gone on by themselves, or much later', () => {
    const { grow } = open();
    grow(800);
    fireEvent.pointerDown(document.body);
    expect(grow(1600)).toEqual([]);
    cleanup();
    const later = open();
    later.grow(800);
    vi.advanceTimersByTime(60_000);
    expect(later.grow(1600)).toEqual([]);
  });
});

describe('on an iPhone whose status bar takes 62 pixels away from the app', () => {
  const turn = (height: number, y: number) => {
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(height);
    window.scrollTo(0, y);
    fireEvent(window, new Event('resize'));
  };
  const open = (height: number, y: number) => {
    vi.spyOn(window.screen, 'height', 'get').mockReturnValue(874);
    turn(height, y);
    render(<App />);
    onTestFinished(() => {
      vi.restoreAllMocks();
      window.scrollTo(0, 0);
    });
  };

  test.each([
    ['at once', 402],
    ['after it had the whole glass', 874],
  ])('the page stays where it is when the bar comes back %s', (_when, height) => {
    open(height, 0);
    turn(812, 62);
    expect(scrollY).toBe(0);
  });

  test('but not when someone scrolls that far', () => {
    open(812, 0);
    window.scrollTo(0, 62);
    fireEvent.scroll(window);
    expect(scrollY).toBe(62);
    turn(402, 0);
    turn(812, 80);
    expect(scrollY).toBe(80);
  });
});

test.each([
  ['', false],
  [', also when its list is drawn a moment later', true],
])('a new screen starts with its title, and back again one is at the link that led there%s', async (_when, isLate) => {
  const user = userEvent.setup();
  render(<App isLate={isLate} />);
  await user.click(await screen.findByRole('link', { name: 'Bauz' }));
  expect(document.activeElement).toBe(await screen.findByRole('heading', { name: 'Bauz' }));
  await user.click(screen.getByRole('button', { name: 'Karten' }));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Bauz' })));
});

test('whoever uses fingers sees no frame around the link that has the focus again', async () => {
  const user = userEvent.setup();
  render(<App />);
  await user.click(screen.getByRole('link', { name: 'Bauz' }));
  const touch = vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
  const focus = vi.spyOn(HTMLElement.prototype, 'focus');
  onTestFinished(() => {
    touch.mockRestore();
    focus.mockRestore();
  });
  act(() => router.back('/'));
  const link = await screen.findByRole('link', { name: 'Bauz' });
  await waitFor(() => expect(document.activeElement).toBe(link));
  expect(focus.mock.lastCall).toEqual([{ preventScroll: true, focusVisible: false }]);
});

test('without that link it is the title again, and whoever has moved on is left alone', async () => {
  const user = userEvent.setup();
  render(<App isLate />);
  act(() => router.push('/sets'));
  await screen.findByRole('heading', { name: 'Bauz' });
  act(() => router.back('/'));
  await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Karten' })));

  await user.click(await screen.findByRole('link', { name: 'Bauz' }));
  await user.click(await screen.findByRole('button', { name: 'Karten' }));
  const other = await screen.findByRole('link', { name: 'Glurak' });
  act(() => other.focus());
  await screen.findByRole('link', { name: 'Bauz' });
  expect(document.activeElement).toBe(other);
});
