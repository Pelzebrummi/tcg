import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { bootstrap, lookAround, show } from '../testing.tsx';
import { Stepper } from '../ui/fields.tsx';
import { Sheet, useCloseSheet } from '../ui/Sheet.tsx';
import { dismissToast, toast } from '../ui/Toaster.tsx';
import { bootstrapQuery, queryClient } from './queries.ts';
import { router, usePlace, useSheet } from './router.ts';
import { useKept } from './screen.ts';
import { offerOpenForm, useReturned, useUnsaved } from './unsaved.ts';

const MESSAGE = 'Änderungen nicht gespeichert';
const OFFER = `Glurak: ${MESSAGE}`;
/** What becomes of a form that is saved. */
const send = vi.fn(async () => {});
/** Whether the entry was deleted here. */
let isGone = false;

const NoteForm = ({ card }: { card: string }) => {
  const again = useReturned<{ note: string; count: number }>('note');
  const [note, setNote] = useState(again?.note ?? '');
  const [count, setCount] = useState(again?.count ?? 1);
  const isChanged = note !== '' || count !== 1;
  const [isSaving, run] = useUnsaved('note', {
    entered: { note, count },
    isChanged,
    name: card,
    message: MESSAGE,
    about: { card, stand: '' },
    isOver: () => isGone,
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
  const sheet = useSheet<string>('note');
  return (
    <>
      {['Glurak', 'Evoli'].map((card) => (
        <button key={card} type="button" onClick={() => sheet.open(card)}>
          {card === 'Glurak' ? 'Bearbeiten' : 'Evoli bearbeiten'}
        </button>
      ))}
      <Sheet sheet={sheet} title="Bearbeiten">
        {(card) => <NoteForm card={card} />}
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
    // It did not go because somebody has closed it, so that is said for longer.
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain(OFFER));
  }
  act(dismissToast);
  await user.click(screen.getByText('Speichern'));
  await isClosed();
});

test('once a card was saved in a second try, the first one is not offered any more, but that of another card is', async () => {
  const { user, field } = await openForm();
  await user.type(field, 'von Tante Erna');
  for (const [card, typed] of [
    ['Evoli bearbeiten', 'vom Flohmarkt'],
    ['Bearbeiten', 'von Tante Erna'],
  ] as const) {
    act(() => router.closeSheet());
    await isClosed();
    lookAround();
    await user.click(screen.getByText(card));
    await waitFor(() => expect(note()).toBe(''));
    fireEvent.change(screen.getByRole('textbox', { name: 'Notiz' }), { target: { value: typed } });
  }
  await user.click(screen.getByText('Speichern'));
  await isClosed();
  expect(await screen.findByText(`Evoli: ${MESSAGE}`)).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Zurückholen' }));
  await waitFor(() => expect(note()).toBe('vom Flohmarkt'));
  await user.click(screen.getByText('Speichern'));
  await isClosed();
  expect(screen.queryByRole('button', { name: 'Zurückholen' })).toBe(null);
});

test('a form is not offered any more once its entry is gone', async () => {
  onTestFinished(() => {
    isGone = false;
  });
  const { user, field } = await openForm();
  await user.type(field, 'von Tante Erna');
  act(() => router.closeSheet());
  await screen.findByRole('button', { name: 'Zurückholen' });
  isGone = true;
  act(() => toast('Glurak gelöscht', { action: { label: 'Rückgängig', run: () => {} } }));
  await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
  expect(screen.queryByRole('button', { name: 'Zurückholen' })).toBe(null);
});

test('a form that was left while it was saving is offered as soon as that has failed, with its name', async () => {
  const { user, field } = await openForm();
  let fail = (_: Error) => {};
  send.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
  await user.type(field, 'von Tante Erna');
  await user.click(screen.getByText('Speichern'));
  act(() => router.closeSheet());
  await isClosed();
  expect(screen.queryByText(OFFER)).toBe(null);
  await act(async () => fail(new Error('Speichern nicht möglich.')));
  expect(screen.getByRole('alert').textContent).toContain(OFFER);
  await user.click(screen.getByRole('button', { name: 'Zurückholen' }));
  await waitFor(() => expect(note()).toBe('von Tante Erna'));
  await user.click(screen.getByText('Speichern'));
  await isClosed();
});

test('the offer comes back when a message about something else has covered it', async () => {
  const { user, field } = await openForm();
  await user.type(field, 'von Tante Erna');
  act(() => router.closeSheet());
  await screen.findByRole('button', { name: 'Zurückholen' });
  act(() => toast('1 × Evoli hinzugefügt', { action: { label: 'Rückgängig', run: () => {} } }));
  expect(screen.queryByText(OFFER)).toBe(null);
  await user.click(screen.getByRole('button', { name: 'Rückgängig' }));
  await user.click(screen.getByRole('button', { name: 'Zurückholen' }));
  await waitFor(() => expect(note()).toBe('von Tante Erna'));
  await user.click(screen.getByText('Speichern'));
  await isClosed();
});

/** Somebody is signed in, and other apps come to the front. */
const onDevice = () => {
  queryClient.setQueryData(bootstrapQuery.queryKey, bootstrap);
  onTestFinished(() => queryClient.clear());
  const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
  onTestFinished(() => visibility.mockRestore());
  return {
    /** The app is written down in case iOS throws it out of memory. */
    goAway: () =>
      act(async () => {
        document.dispatchEvent(new Event('visibilitychange'));
        await new Promise((resolve) => setTimeout(resolve));
      }),
  };
};
/** What the device still knows when the page is loaded anew. */
const written = (): string => sessionStorage.getItem('kartei-window') ?? '';

test('a number that is still being typed is written down as well when another app comes to the front', async () => {
  const { goAway } = onDevice();
  const { user } = await openForm();
  await user.clear(pieces());
  await user.type(pieces(), '12');
  await goAway();
  expect(written()).toContain('"entered":{"note":"","count":12}');
  act(() => router.closeSheet());
  await isClosed();
});

test('a form that is still being saved is written down, also when it was sent as it had come', async () => {
  const { goAway } = onDevice();
  const { user } = await openForm();
  let arrive = () => {};
  send.mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
  await user.click(screen.getByText('Speichern'));
  await goAway();
  expect(written()).toContain('"form":"note"');
  await act(async () => arrive());
  await isClosed();
  expect(written()).not.toContain('"form":"note"');
});

test('a form that was closed while it was saving is written down as well until the answer is there', async () => {
  const { goAway } = onDevice();
  const { user, field } = await openForm();
  let arrive = () => {};
  send.mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
  await user.type(field, 'von Tante Erna');
  await user.click(screen.getByText('Speichern'));
  act(() => router.closeSheet());
  await isClosed();
  await goAway();
  expect(written()).toContain('von Tante Erna');
  await act(async () => arrive());
  expect(written()).not.toContain('von Tante Erna');
  await goAway();
  expect(written()).not.toContain('von Tante Erna');
});

test('a form that is saved while the app is away is not offered any more after a reload', async () => {
  const { goAway } = onDevice();
  const { user, field } = await openForm();
  let arrive = () => {};
  send.mockReturnValueOnce(new Promise((resolve) => (arrive = resolve)));
  await user.type(field, 'von Tante Erna');
  await user.click(screen.getByText('Speichern'));
  await goAway();
  // Nobody knows yet whether it arrives.
  expect(written()).toContain('von Tante Erna');
  await act(async () => arrive());
  await isClosed();
  expect(written()).not.toContain('von Tante Erna');
});

test('after a reload everything that would be lost is offered: what was open, and what was offered already', async () => {
  const { goAway } = onDevice();
  const { user, field, unmount } = await openForm();
  await user.type(field, 'von Tante Erna');
  act(() => router.closeSheet());
  await isClosed();
  await screen.findByRole('button', { name: 'Zurückholen' });
  lookAround();
  await user.click(screen.getByText('Evoli bearbeiten'));
  await waitFor(() => expect(note()).toBe(''));
  fireEvent.change(screen.getByRole('textbox', { name: 'Notiz' }), { target: { value: 'vom Flohmarkt' } });
  await goAway();
  unmount();
  act(dismissToast);
  router.closeSheet();
  show(<Card />);
  act(() => offerOpenForm(1));
  for (const typed of ['vom Flohmarkt', 'von Tante Erna']) {
    await user.click(await screen.findByRole('button', { name: 'Zurückholen' }));
    await waitFor(() => expect(note()).toBe(typed));
    // What was brought back is not among the lost ones any more.
    act(() => router.closeSheet());
    await isClosed();
    await user.click(await screen.findByRole('button', { name: 'Zurückholen' }));
    await waitFor(() => expect(note()).toBe(typed));
    await user.click(screen.getByText('Speichern'));
    await isClosed();
    lookAround();
  }
  expect(screen.queryByRole('button', { name: 'Zurückholen' })).toBe(null);
});

test('after a reload the form that was open is offered once, and to nobody else', async () => {
  const { goAway } = onDevice();
  const { user, field, unmount } = await openForm();
  await user.type(field, 'von Tante Erna');
  await user.clear(pieces());
  await user.type(pieces(), '12');
  await goAway();
  act(() => offerOpenForm(2));
  expect(screen.queryByText(OFFER)).toBe(null);

  await goAway();
  unmount();
  router.closeSheet();
  show(<Card />);
  act(() => offerOpenForm(1));
  await user.click(await screen.findByRole('button', { name: 'Zurückholen' }));
  await waitFor(() => expect(note()).toBe('von Tante Erna'));
  expect(pieces().value).toBe('12');
  act(() => offerOpenForm(1));
  expect(screen.queryByText(OFFER)).toBe(null);
  await user.click(screen.getByText('Speichern'));
  await isClosed();
});

test('nothing is said about a form whose entry is gone, however it was left', async () => {
  isGone = true;
  onTestFinished(() => {
    isGone = false;
  });
  const { user, field } = await openForm();
  await user.type(field, 'von Tante Erna');
  act(() => router.closeSheet());
  await isClosed();
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.queryByText(OFFER)).toBe(null);

  lookAround();
  let fail = (_: Error) => {};
  send.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
  await user.click(screen.getByText('Bearbeiten'));
  fireEvent.change(await screen.findByRole('textbox', { name: 'Notiz' }), { target: { value: 'vom Flohmarkt' } });
  await user.click(screen.getByText('Speichern'));
  act(() => router.closeSheet());
  await isClosed();
  await act(async () => fail(new Error('Der Eintrag ist nicht mehr in deiner Sammlung.')));
  expect(screen.queryByRole('alert')?.textContent).toBe('');
});

test('nothing is said about a form that was saved or left as it was', async () => {
  const { user, field } = await openForm();
  act(() => router.closeSheet());
  await isClosed();
  expect(screen.queryByText(OFFER)).toBe(null);
  lookAround();
  await user.click(screen.getByText('Bearbeiten'));
  fireEvent.change(await screen.findByRole('textbox', { name: 'Notiz' }), { target: { value: 'doppelt' } });
  await user.click(screen.getByText('Speichern'));
  await isClosed();
  expect(screen.queryByText(OFFER)).toBe(null);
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
        {({ id }) => (id < first ? <p>Gibt es nicht mehr</p> : <NoteForm card="Glurak" />)}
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
  const about = { card: 'new', stand: '' };
  const [, run] = useUnsaved('new', { isChanged: name !== '', name, message: MESSAGE, about });
  return (
    <>
      <input aria-label="Name" value={name} onChange={(event) => setName(event.target.value)} />
      <button type="button" onClick={() => run(send)}>
        Speichern
      </button>
    </>
  );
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
  expect(screen.queryByText(OFFER)).toBe(null);
  act(() => router.switchTab('/sammlung'));
  expect((await screen.findByRole<HTMLInputElement>('textbox')).value).toBe('Glurak');

  act(() => router.back('/'));
  await screen.findByText('/sammlung');
  await user.click(await screen.findByRole('button', { name: 'Zurückholen' }));
  expect((await screen.findByRole<HTMLInputElement>('textbox')).value).toBe('Glurak');
  act(() => router.back('/'));
  await screen.findByText('/sammlung');
});

test('a form on a screen of its own is offered as well when saving fails while one is in another tab', async () => {
  const user = userEvent.setup();
  router.tab('/sammlung');
  show(<App />);
  act(() => router.push('/neu'));
  await user.type(await screen.findByRole('textbox'), 'Glurak');
  let fail = (_: Error) => {};
  send.mockReturnValueOnce(new Promise((_, reject) => (fail = reject)));
  await user.click(screen.getByText('Speichern'));
  act(() => router.switchTab('/mehr'));
  await screen.findByText('/mehr');
  await act(async () => fail(new Error('Speichern nicht möglich.')));
  // What it says has to make sense here, too.
  expect(screen.getByRole('alert').textContent).toContain(OFFER);
  await user.click(screen.getByRole('button', { name: 'Zurückholen' }));
  expect((await screen.findByRole<HTMLInputElement>('textbox')).value).toBe('Glurak');
  await user.click(screen.getByText('Speichern'));
  act(() => router.back('/'));
  await screen.findByText('/sammlung');
});
