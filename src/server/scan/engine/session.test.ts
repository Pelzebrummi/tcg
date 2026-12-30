import { expect, test, vi } from 'vitest';
import { openSession } from './session.ts';

// Stands in for the library. It looks for the switch when the first session is opened.
vi.mock('onnxruntime-node', () => ({
  InferenceSession: { create: async () => process.env.ORT_DISABLE_TELEMETRY },
}));

test('the library is told not to report to its maker', async () => {
  expect(await openSession('model.onnx', 1)).toBe('1');
});
