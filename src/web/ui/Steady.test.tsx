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

test('what is ticked stays under the finger while something above it grows or shrinks', () => {
  const rect = vi
    .spyOn(HTMLElement.prototype, 'getBoundingClientRect')
    .mockImplementation(() => ({ top: screen.queryAllByRole('button').length * LINE }) as DOMRect);
  onTestFinished(() => rect.mockRestore());
  render(<Page />);
  const page = screen.getByTestId('page');
  // Browsers do something similar by themselves, but not at the top of a page.
  expect(page.style.overflowAnchor).toBe('none');
  const scrollBy = vi.fn();
  page.scrollBy = scrollBy;
  const scrolled = () => scrollBy.mock.calls.splice(0);
  const tick = (name: string) => fireEvent.click(screen.getByRole('checkbox', { name }));

  tick('Sprache');
  expect(scrolled()).toEqual([[0, LINE]]);
  tick('Sprache');
  expect(scrolled()).toEqual([[0, -LINE]]);
  tick('Set');
  expect(scrolled()).toEqual([[0, -LINE]]);
  tick('Set');
  tick('Sprache');
  expect(scrolled()).toEqual([
    [0, LINE],
    [0, LINE],
  ]);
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
