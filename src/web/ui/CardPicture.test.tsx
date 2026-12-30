import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { expect, test } from 'vitest';
import { connection } from '../app/api.ts';
import { fakeServer } from '../testing.tsx';
import { CardPicture } from './CardPicture.tsx';

const showTwo = () => {
  const { container } = render(
    <>
      <CardPicture game="pokemon" image="a" name="Pikachu" width={46} />
      <CardPicture game="pokemon" image="b" name="Raichu" width={46} />
    </>,
  );
  return () => [...container.querySelectorAll('img')];
};

test('a picture that fails notices that the server is gone, and is loaded when it is back, but no other one', async () => {
  fakeServer({ 'GET /api/health': new Response(null, { status: 502 }) });
  const pictures = showTwo();
  const [lost, loaded] = pictures();
  fireEvent.error(lost!);
  await waitFor(() => expect(connection.get()).toBe(false));
  expect(pictures()).toEqual([loaded]);
  act(() => connection.set(true));
  expect(pictures()).toHaveLength(2);
  expect(pictures()[1]).toBe(loaded);
});

test('a picture that fails although the server is there gets one more try', async () => {
  const server = fakeServer({ 'GET /api/health': {} });
  const pictures = showTwo();
  fireEvent.error(pictures()[0]!);
  await waitFor(() => expect(pictures()).toHaveLength(2));
  fireEvent.error(pictures()[0]!);
  await act(async () => {});
  expect(pictures()).toHaveLength(1);
  expect(server.sent('GET /api/health')).toHaveLength(1);
});
