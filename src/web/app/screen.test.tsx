import { act, screen } from '@testing-library/react';
import { expect, test } from 'vitest';
import { show } from '../testing.tsx';
import { useKept } from './screen.ts';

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
