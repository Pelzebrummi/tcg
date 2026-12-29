import type { Cents } from '#shared/money.ts';

export interface Scale {
  min: number;
  max: number;
  /** Values of the horizontal lines, from bottom to top. */
  ticks: number[];
}

const niceStep = (rough: number): number => {
  const power = 10 ** Math.floor(Math.log10(rough));
  const factor = [1, 2, 2.5, 5, 10].find((f) => f * power >= rough * 0.999) ?? 10;
  return Math.max(1, factor * power);
};

/**
 * Round limits and lines for amounts. The scale does not start at zero, because a history shows changes. Tiny changes
 * still stay small: the scale always spans at least 6 % of the value.
 */
export const scaleFor = (values: readonly Cents[], lines = 3): Scale => {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const spread = Math.max(high - low, high * 0.06, 10);
  const middle = (low + high) / 2;
  const step = niceStep(spread / lines);
  const min = Math.max(0, Math.floor((middle - spread / 2) / step) * step);
  const max = Math.ceil((middle + spread / 2) / step) * step;
  const count = Math.round((max - min) / step);
  // Every second line is enough when rounding made more of them than wanted.
  const stride = count > lines + 1 ? 2 : 1;
  const ticks: number[] = [];
  for (let i = 0; i <= count; i += stride) ticks.push(min + i * step);
  return { min, max, ticks };
};
