import { SourceError } from '#server/net.ts';
import type { PriceRef, SourceIo } from '../types.ts';

/** A source that answers from memory. Everything that is not listed is missing, as on a real server. */
export const fakeSource = (
  answers: Record<string, unknown>,
  previous: Map<string, PriceRef> = new Map(),
): SourceIo & { notes: string[]; gaps: string[] } => {
  const notes: string[] = [];
  const gaps: string[] = [];
  const answer = (url: string): unknown => {
    if (!(url in answers)) throw new SourceError(`${new URL(url).host} antwortet mit Fehler 404.`, 404);
    return structuredClone(answers[url]);
  };
  return {
    notes,
    gaps,
    signal: new AbortController().signal,
    text: async (url) => String(answer(url)),
    json: async <T>(url: string) => answer(url) as T,
    download: async () => {
      throw new Error('not available in this test');
    },
    progress: () => {},
    note: (message) => {
      notes.push(message);
    },
    incomplete: (message) => {
      gaps.push(message);
    },
    previousPrices: () => previous,
  };
};
