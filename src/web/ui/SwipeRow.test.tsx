import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, onTestFinished, test, vi } from 'vitest';
import { SwipeRow } from './SwipeRow.tsx';

const NAMES = ['Glurak', 'Bauz'];

/** A list of two rows. Each opens its card and has an action behind it. */
const setUp = () => {
  const move = (row: Element, scrollLeft: number) => fireEvent.scroll(row, { target: { scrollLeft } });
  const scrollTo = vi.spyOn(Element.prototype, 'scrollTo').mockImplementation(function (this: Element) {
    move(this, 0);
  });
  onTestFinished(() => scrollTo.mockRestore());
  const run = vi.fn((_what: string) => {});
  render(
    <ul>
      {NAMES.map((name) => (
        <li key={name}>
          <SwipeRow actions={[{ label: `${name} löschen`, icon: null, run: () => run(`${name} löschen`) }]}>
            <button type="button" onClick={() => run(name)}>
              {name}
            </button>
          </SwipeRow>
        </li>
      ))}
    </ul>,
  );
  const rowOf = (name: string) => screen.getByText(name).closest('li')!.firstElementChild!;
  return {
    run,
    push: (name: string) => {
      fireEvent.pointerDown(screen.getByText(name));
      move(rowOf(name), 156);
    },
    pushed: () => NAMES.filter((name) => rowOf(name).scrollLeft > 0),
  };
};

test('at most one row is open, and only until something else is touched or the page scrolls', () => {
  const listen = vi.spyOn(window, 'addEventListener');
  onTestFinished(() => listen.mockRestore());
  const { push, pushed } = setUp();
  // Lists have thousands of rows.
  expect(listen).not.toHaveBeenCalled();
  push('Glurak');
  expect(pushed()).toEqual(['Glurak']);
  push('Bauz');
  expect(pushed()).toEqual(['Bauz']);
  fireEvent.pointerDown(document.body);
  expect(pushed()).toEqual([]);
  push('Glurak');
  expect(pushed()).toEqual(['Glurak']);
  const place = vi.spyOn(Element.prototype, 'getBoundingClientRect');
  onTestFinished(() => place.mockRestore());
  // The list has only kept the row where it is, because cards have come above it.
  fireEvent.scroll(window);
  expect(pushed()).toEqual(['Glurak']);
  place.mockReturnValue(new DOMRect(0, -10, 402, 80));
  fireEvent.scroll(window);
  expect(pushed()).toEqual([]);
});

test('while a row is open, a tap on it or on another one only closes it', async () => {
  const user = userEvent.setup();
  const { run, push, pushed } = setUp();
  for (const name of NAMES) {
    push('Glurak');
    await user.click(screen.getByText(name));
    expect(pushed()).toEqual([]);
  }
  expect(run).not.toHaveBeenCalled();
  await user.click(screen.getByText('Bauz'));
  expect(run.mock.calls).toEqual([['Bauz']]);
});

test('the actions work with the first tap, and screen readers pass by them', async () => {
  const user = userEvent.setup();
  const { run, push, pushed } = setUp();
  expect(screen.getAllByRole('button').map(({ textContent }) => textContent)).toEqual(NAMES);
  push('Glurak');
  await user.click(screen.getByText('Glurak löschen'));
  expect(run.mock.calls).toEqual([['Glurak löschen']]);
  expect(pushed()).toEqual([]);
});
