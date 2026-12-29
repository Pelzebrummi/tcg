import { expect, test } from 'vitest';
import { formatShare } from './words.ts';

test('a share gets as many digits as it needs', () => {
  expect([1, 0.264, 0.0996, 0.0994, 0.034, 0.0006, 0.0004, 0].map((share) => formatShare(share))).toEqual([
    '100\u00a0%',
    '26\u00a0%',
    '10\u00a0%',
    '9,9\u00a0%',
    '3,4\u00a0%',
    '0,1\u00a0%',
    'unter 0,1\u00a0%',
    '0\u00a0%',
  ]);
});
