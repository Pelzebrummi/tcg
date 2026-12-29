import { screen, waitFor } from '@testing-library/react';
import { expect, test } from 'vitest';
import type { ScanInfo } from '#shared/api.ts';
import { fakeServer, show } from '../../testing.tsx';
import { sampleScan } from './testing.tsx';
import { photoAfter, useResults, useWaitingPhotos } from './waiting.ts';

const scan = (id: string, changes: Partial<ScanInfo> = {}) => sampleScan({ id, ...changes });
const open = (id: string) => scan(id, { state: 'waiting', certainty: null, candidates: [] });

const Stages = ({ lookingAt }: { lookingAt?: string }) => {
  useResults(lookingAt);
  return useWaitingPhotos().map(({ id, stage }) => <p key={id}>{`${id} ${stage}`}</p>);
};

test('results arrive one after the other, the photo one looks at first', async () => {
  const server = fakeServer({
    'GET /api/scans': [open('a'), open('b'), open('c')],
    'GET /api/scans/a': scan('a'),
    'GET /api/scans/b': scan('b', { certainty: 'unsure' }),
    'GET /api/scans/c': scan('c', { state: 'failed', certainty: null, candidates: [], message: 'Unscharf' }),
  });
  show(<Stages lookingAt="b" />);
  expect(await screen.findByText('a sure')).toBeTruthy();
  expect(await screen.findByText('b unsure')).toBeTruthy();
  expect(await screen.findByText('c failed')).toBeTruthy();
  const asked = server.calls.map(({ url }) => url).filter((url) => url.endsWith('?wait=1'));
  expect(asked).toEqual(['b', 'a', 'c'].map((id) => `/api/scans/${id}?wait=1`));
});

test('a result without a candidate counts as nothing found', async () => {
  fakeServer({ 'GET /api/scans': [scan('a', { candidates: [] })] });
  show(<Stages />);
  expect(await screen.findByText('a none')).toBeTruthy();
});

test('a photo that was finished on another device disappears', async () => {
  fakeServer({ 'GET /api/scans': [open('a'), scan('b')] });
  show(<Stages />);
  expect(await screen.findByText('b sure')).toBeTruthy();
  await waitFor(() => expect(screen.queryByText(/^a/)).toBe(null));
});

test('after a photo comes the next one that is still there, after the last the first', () => {
  expect(photoAfter('b', ['a', 'b', 'c', 'd'], ['a', 'd', 'e'])).toBe('d');
  expect(photoAfter('d', ['a', 'b', 'c', 'd'], ['a', 'c'])).toBe('a');
  expect(photoAfter('a', ['a'], [])).toBe(undefined);
});
