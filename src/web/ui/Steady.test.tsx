import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { Choice, Choices } from './Choice.tsx';
import { Steady } from './Steady.tsx';

const LINE = 50;

/** The way it stands in a sheet: what was chosen above, everything to choose from below. */
const Page = () => {
  const [chosen, setChosen] = useState(['Set']);
  return (
    <div data-testid="page" style={{ overflowY: 'auto' }}>
      {chosen.map((name) => (
        <button key={name} type="button" onClick={() => setChosen((now) => now.filter((other) => other !== name))}>
          {name} entfernen
        </button>
      ))}
      <Steady>
        <Choices label="Karte">
          {['Set', 'Sprache', 'Spiel'].map((name) => (
            <Choice
              key={name}
              title={name}
              checked={chosen.includes(name)}
              onChange={(isOn) => {
                if (isOn && chosen.length === 2) return;
                setChosen((now) => (isOn ? [...now, name] : now.filter((other) => other !== name)));
              }}
            />
          ))}
        </Choices>
      </Steady>
    </div>
  );
};

/** A layout as far as it matters here: every button is a line, and the page can be scrolled only as far as it goes. */
const lay = () => {
  render(<Page />);
  const page = screen.getByTestId('page');
  const part = screen.getByRole('group', { name: 'Karte' }).parentElement!;
  const top = () => screen.queryAllByRole('button').length * LINE + Number.parseFloat(part.style.marginTop || '0');
  part.getBoundingClientRect = () => ({ top: top() - page.scrollTop }) as DOMRect;
  page.scrollBy = ((_: number, by: number) => {
    page.scrollTop = Math.max(0, page.scrollTop + by);
  }) as typeof page.scrollBy;
  return { page, part, at: () => part.getBoundingClientRect().top };
};
const tick = (name: string) => fireEvent.click(screen.getByRole('checkbox', { name }));

test('what is ticked stays under the finger while something above it grows or shrinks', () => {
  const { page, part, at } = lay();
  // Browsers do something similar by themselves, but not at the top of a page.
  expect(page.style.overflowAnchor).toBe('none');
  page.scrollTop = 20;
  const before = at();
  for (const name of ['Sprache', 'Sprache', 'Spiel', 'Set', 'Spiel']) {
    tick(name);
    expect(at(), name).toBe(before);
  }
  // Nothing is chosen any more. As far as the page cannot be scrolled back there is room above the choices instead,
  expect([page.scrollTop, part.style.marginTop]).toEqual([0, '30px']);
  // which goes first when something is chosen again.
  tick('Set');
  expect(at()).toBe(before);
  expect([page.scrollTop, part.style.marginTop]).toEqual([20, '0px']);
});

test('a tap above it moves nothing, also after one that was refused', async () => {
  const rect = vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(() => ({ top: screen.queryAllByRole('button').length * LINE }) as DOMRect);
  onTestFinished(() => rect.mockRestore());
  render(<Page />);
  const page = screen.getByTestId('page');
  fireEvent.click(screen.getByRole('checkbox', { name: 'Sprache' }));
  const scrollBy = vi.fn();
  page.scrollBy = scrollBy;
  fireEvent.click(screen.getByRole('checkbox', { name: 'Spiel' }));
  await new Promise((done) => setTimeout(done));
  fireEvent.click(screen.getByRole('button', { name: 'Set entfernen' }));
  expect(scrollBy).not.toHaveBeenCalled();
});
