import { act, screen } from '@testing-library/react';
import { useState } from 'react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { show } from '../testing.tsx';
import { useKept, useOnLeave, usePreference } from './screen.ts';

let add: (count: number) => void;
const Count = () => {
  const [count, setCount] = useKept('count', 1);
  add = (more) => setCount((now) => now + more);
  return <output>{count}</output>;
};

test('what a field only hands over when its screen is already gone is kept as well', () => {
  const { unmount } = show(<Count />);
  act(() => add(1));
  unmount();
  add(10);
  show(<Count />);
  expect(screen.getByText('12')).toBeTruthy();
});

const Field = () => {
  const [taken, take] = useState('');
  useOnLeave(() => take('12'));
  return <output>{taken}</output>;
};

test('what a field only hands over when the app goes to the background is there before the page may be gone', () => {
  show(<Field />);
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  onTestFinished(() => visibility.mockRestore());
  document.dispatchEvent(new Event('visibilitychange'));
  expect(screen.getByText('12')).toBeTruthy();
});

const View = () => {
  const [view, setView] = usePreference<Record<string, string>>('view', { columns: 'usual' });
  return (
    <button type="button" onClick={() => setView({ ...view, sort: 'name' })}>
      {view.columns}
    </button>
  );
};

test('a choice leaves the ones alone that another window has made since', () => {
  show(<View />);
  localStorage.setItem('kartei-view', '{"columns":"all"}');
  // This is how the browser tells every window except the one that has stored something.
  act(() => void dispatchEvent(new StorageEvent('storage', { key: 'kartei-view' })));
  act(() => screen.getByRole('button', { name: 'all' }).click());
  expect(JSON.parse(localStorage.getItem('kartei-view')!)).toEqual({ columns: 'all', sort: 'name' });
});
