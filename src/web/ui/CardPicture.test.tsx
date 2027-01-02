import { act, fireEvent, render, waitFor } from '@testing-library/react';
import { expect, test } from 'vitest';
import { connection } from '../app/api.ts';
import { fakeServer } from '../testing.tsx';
import { CardPicture } from './CardPicture.tsx';

const showTwo = (width = 46) => {
  const { container } = render(
    <>
      <CardPicture game="pokemon" image="a" name="Pikachu" width={width} />
      <CardPicture game="pokemon" image="b" name="Raichu" width={width} />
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

test('the blank card stays while its picture is tried again', async () => {
  fakeServer({ 'GET /api/health': {} });
  const pictures = showTwo(100);
  expect(document.body.textContent).toBe('');
  fireEvent.error(pictures()[0]!);
  expect(document.body.textContent).toBe('Pikachu');
  await waitFor(() => expect(pictures()).toHaveLength(2));
  expect(document.body.textContent).toBe('Pikachu');
});

test('a picture that fails is gone before the browser can draw its sign for that', () => {
  fakeServer({ 'GET /api/health': {} });
  const pictures = showTwo();
  // Outside of act() React would render a moment later.
  pictures()[0]!.dispatchEvent(new Event('error'));
  expect(pictures()).toHaveLength(1);
});

const showOne = (image: string, width: number) => {
  const { container } = render(<CardPicture game="pokemon" image={image} name="Pikachu" width={width} />);
  return () => [...container.querySelectorAll('img')];
};

test('a large picture shows a small one until it has arrived', async () => {
  const pictures = showOne('c', 300);
  const [small, large] = pictures();
  expect(small!.src).toContain('/api/img/pokemon/240/c');
  fireEvent.load(small!);
  expect(pictures()).toEqual([small, large]);
  fireEvent.load(large!);
  await waitFor(() => expect(pictures()).toEqual([large]));
});

test('another picture in the same place takes over at once, but the one before does not stay when it takes long', async () => {
  const card = (image: string) => <CardPicture game="pokemon" image={image} name="Pikachu" width={300} />;
  const { container, rerender } = render(card('g'));
  const pictures = () => [...container.querySelectorAll('img')];
  fireEvent.load(pictures()[1]!);
  await waitFor(() => expect(pictures()).toHaveLength(1));
  const [large] = pictures();
  expect(large!.className).toBe('');
  rerender(card('h'));
  // Browsers go on painting the picture before in the same element.
  expect(pictures()[1]).toBe(large);
  expect(large!.src).toContain('/h');
  expect(large!.className).not.toBe('');
  fireEvent.load(large!);
  await waitFor(() => expect(pictures()).toEqual([large]));
  expect(large!.className).toBe('');
});

test('without a connection a large picture stays the one a list has shown, and is blank only without that', async () => {
  fakeServer({ 'GET /api/health': new Response(null, { status: 502 }) });
  const [listed] = showOne('d', 107)();
  // What an iPhone loads for this width.
  Object.defineProperty(listed, 'currentSrc', { value: 'http://localhost/api/img/pokemon/480/d' });
  fireEvent.load(listed!);
  const pictures = showOne('d', 376);
  const [small, large] = pictures();
  expect(small!.src).toBe('http://localhost/api/img/pokemon/480/d');
  fireEvent.error(large!);
  expect(pictures()).toEqual([small]);
  expect(document.body.textContent).toBe('');
  fireEvent.error(small!);
  expect(pictures()).toEqual([]);
  expect(document.body.textContent).toBe('Pikachu');
});

test('the picture of a product stays upright in its frame, whatever its format is', () => {
  const box = <CardPicture game="pokemon" image="w" name="Display" width={376} product="display" />;
  const { container } = render(box);
  const frame = container.querySelector('[data-product]')!;
  const picture = frame.querySelector('img')!;
  Object.defineProperties(picture, { naturalWidth: { value: 1000 }, naturalHeight: { value: 700 } });
  fireEvent.load(picture);
  expect(container.querySelector('[data-landscape]')).toBe(null);
  expect(showOne('w2', 46)()[0]!.closest('[data-product]')).toBe(null);
});

test('a card whose picture lies sideways has that format, too, and from then on before its picture is there', () => {
  const cards = () => [...document.querySelectorAll('[data-landscape]')];
  const [picture] = showOne('e', 46)();
  Object.defineProperties(picture, { naturalWidth: { value: 240 }, naturalHeight: { value: 172 } });
  expect(cards()).toHaveLength(0);
  fireEvent.load(picture!);
  expect(cards()).toHaveLength(1);
  showOne('e', 376);
  showOne('f', 376);
  expect(cards()).toHaveLength(2);
});
