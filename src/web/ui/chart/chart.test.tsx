import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { BarList } from './BarList.tsx';
import { HistoryChart } from './HistoryChart.tsx';
import { scaleFor } from './scale.ts';

describe('scale', () => {
  test('has round lines that enclose all values', () => {
    const { min, max, ticks } = scaleFor([101_234, 118_900, 130_050]);
    expect(min).toBeLessThanOrEqual(101_234);
    expect(max).toBeGreaterThanOrEqual(130_050);
    expect(ticks.length).toBeGreaterThanOrEqual(3);
    expect(ticks.length).toBeLessThanOrEqual(5);
    for (const tick of ticks) expect(tick % 1000).toBe(0);
  });
  test('does not blow up tiny changes', () => {
    const { min, max } = scaleFor([100_000, 100_100]);
    expect(max - min).toBeGreaterThanOrEqual(6000);
  });
  test('works for one value, for cents and never goes below zero', () => {
    expect(scaleFor([5000]).ticks.length).toBeGreaterThan(1);
    expect(scaleFor([2, 4]).min).toBe(0);
    expect(scaleFor([0, 0]).max).toBeGreaterThan(0);
  });
});

describe('history', () => {
  const points = [
    { day: '2026-12-01', value: 1000 },
    { day: '2026-12-10', value: 1500 },
    { day: '2026-12-29', value: 1200 },
  ];
  test('tells the latest value and follows the arrow keys', () => {
    render(<HistoryChart points={points} label="Wert der Sammlung" />);
    const chart = screen.getByRole('slider', { name: 'Wert der Sammlung' });
    expect(chart.getAttribute('aria-valuetext')).toBe('29.12.2026: 12,00\u00a0€');
    fireEvent.keyDown(chart, { key: 'ArrowLeft' });
    expect(chart.getAttribute('aria-valuetext')).toBe('10.12.2026: 15,00\u00a0€');
    fireEvent.keyDown(chart, { key: 'Home' });
    fireEvent.keyDown(chart, { key: 'ArrowLeft' });
    expect(chart.getAttribute('aria-valuetext')).toBe('01.12.2026: 10,00\u00a0€');
  });
  test('starts beside the amounts, not behind them', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(350);
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        disconnect() {}
      },
    );
    vi.spyOn(SVGGraphicsElement.prototype, 'getBBox').mockReturnValue(new DOMRect(0, 0, 42, 100));
    const { container } = render(<HistoryChart points={points} label="Wert" />);
    const starts = [...container.querySelectorAll('path')].map((path) =>
      Number(/^M([\d.]+)/.exec(path.getAttribute('d')!)![1]),
    );
    expect(starts).toHaveLength(2);
    for (const start of starts) expect(start).toBeGreaterThan(42);

    const chart = screen.getByRole('slider');
    fireEvent.pointerMove(chart, { clientX: starts[0] });
    expect(chart.getAttribute('aria-valuetext')).toContain('01.12.2026');
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  test('survives a single day and no data', () => {
    const { container, rerender } = render(<HistoryChart points={points.slice(0, 1)} label="Preis" />);
    expect(screen.getByRole('slider').getAttribute('aria-valuetext')).toBe('01.12.2026: 10,00\u00a0€');
    rerender(<HistoryChart points={[]} label="Preis" />);
    expect(container.textContent).toBe('');
  });
});

test('bars open what they stand for', () => {
  const open = vi.fn();
  render(
    <BarList
      bars={[
        { id: 'a', label: 'Mega-Entwicklung', value: 300, text: '3,00 €' },
        { id: 'b', label: 'Beta', value: 0, text: '0,00 €' },
      ]}
      onSelect={open}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: /Beta/ }));
  expect(open).toHaveBeenCalledWith('b');
});
