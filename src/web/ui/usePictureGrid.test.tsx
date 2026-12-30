import { renderHook } from '@testing-library/react';
import { expect, onTestFinished, test, vi } from 'vitest';
import * as device from '../app/screen.ts';
import { usePictureGrid } from './usePictureGrid.ts';

const gridIn = (room: number) => {
  const place = document.createElement('div');
  Object.defineProperty(place, 'clientWidth', { value: room });
  return renderHook(() => usePictureGrid(place)).result.current;
};

test('a phone shows three pictures next to each other, and more of the same size when it is held sideways', () => {
  const wide = vi.spyOn(device, 'useWide').mockReturnValue(false);
  onTestFinished(() => wide.mockRestore());
  for (const width of [320, 375, 402, 440]) expect(gridIn(width - 32).perLine, String(width)).toBe(3);
  // One of them has to fit between the filters and the tabs.
  const upright = gridIn(402 - 32);
  for (const width of [667, 874]) {
    const sideways = gridIn(width - 32);
    expect(sideways.perLine).toBeGreaterThan(4);
    expect(Math.abs(sideways.width - upright.width)).toBeLessThan(10);
  }
});
