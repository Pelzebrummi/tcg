import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, test } from 'vitest';
import { lookAround, show } from '../testing.tsx';
import { Stepper } from '../ui/fields.tsx';
import { Sheet, useCloseSheet } from '../ui/Sheet.tsx';
import { router, usePlace, useSheet } from './router.ts';
import { useKept } from './screen.ts';
import { useReturned, useUnsaved } from './unsaved.ts';

const MESSAGE = 'Änderungen nicht gespeichert';

const NoteForm = () => {
  const again = useReturned<{ note: string; count: number }>('note');
  const [note, setNote] = useState(again?.note ?? '');
  const [count, setCount] = useState(again?.count ?? 1);
  const settle = useUnsaved('note', note === '' && count === 1 ? null : { note, count }, MESSAGE);
  const close = useCloseSheet();
  const save = () => {
    settle();
    close();
  };
  return (
    <>
      <input aria-label="Notiz" value={note} onChange={(event) => setNote(event.target.value)} />
      <Stepper value={count} onChange={setCount} />
      <button type="button" onClick={save}>
        Speichern
      </button>
    </>
  );
};

const Card = () => {
  const sheet = useSheet('note');
  return (
    <>
      <button type="button" onClick={() => sheet.open(undefined)}>
        Bearbeiten
      </button>
      <Sheet sheet={sheet} title="Bearbeiten">
        <NoteForm />
      </Sheet>
    </>
  );
};

const openForm = async () => {
  const user = userEvent.setup();
  show(<Card />);
  await user.click(screen.getByText('Bearbeiten'));
  const field = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Notiz' });
  return { user, field };
};
const isClosed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));

test('a form that was closed too early comes back with everything in it, once', async () => {
  const { user, field } = await openForm();
  await user.type(field, 'von Tante Erna');
  // Not taken over yet, as long as the field has the focus.
  const pieces = screen.getByRole('textbox', { name: 'Stückzahl' });
  await user.clear(pieces);
  await user.type(pieces, '12');
  act(() => router.closeSheet());
  await isClosed();
  await user.click(await screen.findByRole('button', { name: 'Zurückholen' }));
  expect((await screen.findByRole<HTMLInputElement>('textbox', { name: 'Notiz' })).value).toBe('von Tante Erna');
  expect(screen.getByRole<HTMLInputElement>('textbox', { name: 'Stückzahl' }).value).toBe('12');

  await user.click(screen.getByText('Speichern'));
  await isClosed();
  lookAround();
  await user.click(screen.getByText('Bearbeiten'));
  expect((await screen.findByRole<HTMLInputElement>('textbox', { name: 'Notiz' })).value).toBe('');
});

test('nothing is said about a form that was saved or left as it was', async () => {
  const { user, field } = await openForm();
  act(() => router.closeSheet());
  await isClosed();
  expect(screen.queryByText(MESSAGE)).toBe(null);
  lookAround();
  await user.click(screen.getByText('Bearbeiten'));
  fireEvent.change(await screen.findByRole('textbox', { name: 'Notiz' }), { target: { value: 'doppelt' } });
  await user.click(screen.getByText('Speichern'));
  await isClosed();
  expect(screen.queryByText(MESSAGE)).toBe(null);
  expect(field.isConnected).toBe(false);
});

/** As in the collection: an entry may be gone by the time its form comes back. */
const Entries = () => {
  const sheet = useSheet<{ id: number }>('note');
  const [first, setFirst] = useState(1);
  return (
    <>
      {[1, 2].map((id) => (
        <button key={id} type="button" onClick={() => sheet.open({ id })}>{`Karte ${id}`}</button>
      ))}
      <button type="button" onClick={() => setFirst(2)}>
        Karte 1 löschen
      </button>
      <Sheet sheet={sheet} title="Bearbeiten">
        {({ id }) => (id < first ? <p>Gibt es nicht mehr</p> : <NoteForm />)}
      </Sheet>
    </>
  );
};

test('what was entered never turns up in the form for something else', async () => {
  const user = userEvent.setup();
  show(<Entries />);
  await user.click(screen.getByText('Karte 1'));
  await user.type(await screen.findByRole('textbox', { name: 'Notiz' }), 'von Tante Erna');
  act(() => router.closeSheet());
  await isClosed();
  await user.click(screen.getByText('Karte 1 löschen'));
  await user.click(await screen.findByRole('button', { name: 'Zurückholen' }));
  await screen.findByText('Gibt es nicht mehr');
  act(() => router.closeSheet());
  await isClosed();
  lookAround();
  await user.click(screen.getByText('Karte 2'));
  expect((await screen.findByRole<HTMLInputElement>('textbox', { name: 'Notiz' })).value).toBe('');
});

const NewCard = () => {
  const again = useReturned<string>('new');
  const [name, setName] = useKept('name', again ?? '');
  useUnsaved('new', name || null, MESSAGE);
  return <input aria-label="Name" value={name} onChange={(event) => setName(event.target.value)} />;
};
const App = () => {
  const { path, key } = usePlace();
  return path === '/neu' ? <NewCard key={key} /> : <p>{path}</p>;
};

test('a form on a screen of its own is only lost when nothing leads back to it', async () => {
  const user = userEvent.setup();
  router.tab('/sammlung');
  show(<App />);
  act(() => router.push('/neu'));
  await user.type(await screen.findByRole('textbox'), 'Glurak');
  act(() => router.switchTab('/mehr'));
  await screen.findByText('/mehr');
  expect(screen.queryByText(MESSAGE)).toBe(null);
  act(() => router.switchTab('/sammlung'));
  expect((await screen.findByRole<HTMLInputElement>('textbox')).value).toBe('Glurak');

  act(() => router.back('/'));
  await screen.findByText('/sammlung');
  await user.click(await screen.findByRole('button', { name: 'Zurückholen' }));
  expect((await screen.findByRole<HTMLInputElement>('textbox')).value).toBe('Glurak');
  act(() => router.back('/'));
  await screen.findByText('/sammlung');
});
