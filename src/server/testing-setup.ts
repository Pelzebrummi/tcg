import { rmSync } from 'node:fs';
import type { TestProject } from 'vitest/node';
import { buildSamples } from './testing.ts';

/** Runs once before all server tests. */
export default async (project: TestProject): Promise<() => void> => {
  const samples = await buildSamples();
  project.provide('samples', samples);
  return () => rmSync(samples, { recursive: true, force: true, maxRetries: 5, retryDelay: 50 });
};
