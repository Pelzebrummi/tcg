import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { expect, test } from 'vitest';
import { connection } from '../../app/api.ts';
import { fakeServer } from '../../testing.tsx';
import { PhotoPicture } from './PhotoPicture.tsx';

test('an own photo that could not be loaded comes as soon as the server is there again', async () => {
  fakeServer({ 'GET /api/health': new Response(null, { status: 502 }) });
  const { container } = render(<PhotoPicture src="/api/scans/a/photo" />);
  const picture = () => container.querySelector('img');
  fireEvent.error(picture()!);
  await waitFor(() => expect(connection.get()).toBe(false));
  expect(picture()).toBe(null);
  act(() => connection.set(true));
  expect(picture()).not.toBe(null);
});
