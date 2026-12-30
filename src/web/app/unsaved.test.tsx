import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { bootstrap, lookAround, show } from '../testing.tsx';
import { Stepper } from '../ui/fields.tsx';
import { Sheet, useCloseSheet } from '../ui/Sheet.tsx';
import { dismissToast } from '../ui/Toaster.tsx';
import { bootstrapQuery, queryClient } from './queries.ts';
import { router, usePlace, useSheet } from './router.ts';
import { useKept } from './screen.ts';
import { offerOpenForm, useReturned, useUnsaved } from './unsaved.ts';

const MESSAGE = 'Änderungen nicht gespeichert';
const about = { card: 'Glurak', stand: '' };
/** What becomes of a form that is saved. */
const send = vi.fn(async () => {});

const NoteForm = () => {
  const again = useReturned<{ note: string; count: number }>('note');
  const [note, setNote] = useState(again?.note ?? '');
  const [count, setCount] = useState(again?.count ?? 1);
  const isChanged = note !== '' || count !== 1;
  const [isSaving, run] = useUnsaved('note', {
    ...{ entered: { note, count }, isChanged, name: 'Glurak', message: MESSAGE, about },
  });
  const close = useCloseSheet();
  const save = async () => {
    await send();
    close();
  };
  return (
    <>
      <input aria-label="Notiz" value={note} onChange={(event) => setNote(event.target.value)} />
      <Stepper value={count} onChange={setCount} />
      <button type="button" aria-busy={isSaving} onClick={() => run(save)}>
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
  const { unmount } = show(<Card />);
  await user.click(screen.getByText('Bearbeiten'));
  const field = await screen.findByRole<HTMLInputElement>('textbox', { name: 'Notiz' });
  return { user, field, unmount };
};
const isClosed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
const note = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Notiz' }).value;
const pieces = () => screen.getByRole<HTMLInputElement>('textbox', { name: 'Stückzahl' });

test('a form that was closed too early comes back with everything in it, once', async () => {
  const { user, field } = await openForm();
  await user.type(field, 'von Tante Erna');
  // Not taken over yet, as long as the field has the focus.
  await user.clear(pieces());
  await user.type(pieces(), '12');
  act(() => router.closeSheet());
  await isClosed();
  await user.click(await screen.findByRole('button', { name: 'Zurückholen' }));
  await waitFor(() => expect(note()).toBe('von Tante Erna'));
  expect(pieces().value).toBe('12');

  await user.click(screen.getByText('Speichern'));
  await isClosed();
  lookAround();
  await user.click(screen.getByText('Bearbeiten'));
  await waitFor(() => expect(note()).toBe(''));
});

test('it also comes back when the same form is open again, which is offered in turn', async () => {
  const { user, field } = await openForm();
  await user.type(field, 'von Tante Erna');
  act(() => router.closeSheet());
  await isClosed();
  lookAround();
  await user.click(screen.getByText('Bearbeiten'));
  await waitFor(() => expect(note()).toBe(''));
  fireEvent.change(screen.getByRole('textbox', { name: 'Notiz' }), { target: { value: 'vom Flohmarkt' } });
  for (const typed of ['von Tante Erna', 'vom Flohmarkt']) {
    await user.click(await screen.findByRole('button', { name: 'Zurückholen' }));
    await waitFor(() => expect(note()).toBe(typed));
    await screen.findByText(MESSAGE);
  }
  act(dismissToast);
  await user.click(screen.getByText('Speichern'));
  await isClosed();
});

test('a form that was left while it was saving is offered as soon as that has failed, with its name', async () => {
  const { user, field } = await openForm();
  let fail = (_: Error) => {};
  send.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
  await user.type(field, 'von Tante Erna');
  await user.click(screen.getByText('Speichern'));
  act(() => router.closeSheet());
  await isClosed();
  expect(screen.queryByText(MESSAGE)).toBe(null);
  await act(async () => fail(new Error('Speichern nicht möglich.')));
  expect(screen.getByRole('alert').textContent).toContain(`Glurak: ${MESSAGE}`);
  await user.click(screen.getByRole('button', { name: 'Zurückholen' }));
  await waitFor(() => expect(note()).toBe('von Tante Erna'));
  await user.click(screen.getByText('Speichern'));
  await isClosed();
});

test('after a reload the form that was open is offered once, and to nobody else', async () => {
  queryClient.setQueryData(bootstrapQuery.queryKey, bootstrap);
  onTestFinished(() => queryClient.clear());
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  onTestFinished(() => visibility.mockRestore());
  /** Another app comes to the front, and iOS throws this one out of memory. */
  const goAway = () =>
    act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
      await new Promise((resolve) => setTimeout(resolve));
    });
  const { user, field, unmount } = await openForm();
  await user.type(field, 'von Tante Erna');
  await user.clear(pieces());
  await user.type(pieces(), '12');
  await goAway();
  act(() => offerOpenForm(2));
  expect(screen.queryByText(MESSAGE)).toBe(null);

  await goAway();
  unmount();
  router.closeSheet();
  show(<Card />);
  act(() => offerOpenForm(1));
  await user.click(await screen.findByRole('button', { name: 'Zurückholen' }));
  await waitFor(() => expect(note()).toBe('von Tante Erna'));
  expect(pieces().value).toBe('12');
  act(() => offerOpenForm(1));
  expect(screen.queryByText(MESSAGE)).toBe(null);
  await user.click(screen.getByText('Speichern'));
  await isClosed();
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
  await waitFor(() => expect(note()).toBe(''));
});

const NewCard = () => {
  const [name, setName] = useKept('name', '');
  useUnsaved('new', { isChanged: name !== '', name, message: MESSAGE, about });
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
