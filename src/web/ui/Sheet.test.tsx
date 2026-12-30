import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, onTestFinished, test, vi } from 'vitest';
import { router, useSheet } from '../app/router.ts';
import { MoneyField, SearchField, Stepper } from './fields.tsx';
import { ConfirmSheet, Sheet } from './Sheet.tsx';

const Edit = ({ content }: { content: (data: { name: string }) => string }) => {
  const sheet = useSheet<{ name: string }>('edit');
  return (
    <>
      <button type="button" onClick={() => sheet.open({ name: 'Glurak' })}>
        Öffnen
      </button>
      <Sheet sheet={sheet} title="Bearbeiten">
        {content}
      </Sheet>
    </>
  );
};

test('a sheet works out its content only when it is open and closes with the back gesture', async () => {
  const content = vi.fn(({ name }: { name: string }) => `Karte ${name}`);
  render(<Edit content={content} />);
  expect(content).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Öffnen'));
  expect(await screen.findByText('Karte Glurak')).toBeTruthy();
  expect(router.place().sheets).toHaveLength(1);
  act(() => router.closeSheet());
  await waitFor(() => expect(screen.queryByText('Karte Glurak')).toBe(null));
  expect(router.place().sheets).toHaveLength(0);
});

test('a press beside the sheet closes it, but not the second click of a double click on what opened it', async () => {
  const user = userEvent.setup();
  render(<Edit content={({ name }) => `Karte ${name}`} />);
  await user.click(screen.getByText('Öffnen'));
  await screen.findByText('Karte Glurak');
  await user.click(document.body);
  expect(router.place().sheets).toHaveLength(1);
  const clock = vi.spyOn(performance, 'now').mockReturnValue(performance.now() + 1000);
  await user.click(document.body);
  clock.mockRestore();
  await waitFor(() => expect(router.place().sheets).toHaveLength(0));
});

const Draft = ({ name }: { name: string }) => {
  const [draft] = useState(name);
  return <p>Karte {draft}</p>;
};

const Add = () => {
  const sheet = useSheet<{ name: string }>('add');
  return (
    <>
      <button type="button" onClick={() => sheet.open({ name: 'Glurak' })}>
        Glurak
      </button>
      <button type="button" onClick={() => sheet.open({ name: 'Bauz' })}>
        Bauz
      </button>
      <Sheet sheet={sheet} title="Hinzufügen">
        {({ name }) => <Draft name={name} />}
      </Sheet>
    </>
  );
};

test('opened for another card while it still slides out, a sheet starts anew', async () => {
  // As in a browser: it stays on screen until its movement is over.
  Object.assign(Element.prototype, { getAnimations: () => [{ finished: new Promise(() => {}) }] });
  onTestFinished(() => {
    Reflect.deleteProperty(Element.prototype, 'getAnimations');
    router.closeSheet();
  });
  render(<Add />);
  fireEvent.click(screen.getByText('Glurak'));
  await screen.findByText('Karte Glurak');
  act(() => router.closeSheet());
  await waitFor(() => expect(router.place().sheets).toHaveLength(0));
  expect(screen.getByText('Karte Glurak')).toBeTruthy();
  fireEvent.click(screen.getByText('Bauz'));
  expect(await screen.findByText('Karte Bauz')).toBeTruthy();
});

const Steps = () => {
  const sheet = useSheet<{ field: string } | null>('steps');
  return (
    <>
      <button type="button" onClick={() => sheet.open(null)}>
        Filter
      </button>
      <Sheet sheet={sheet} title={(data) => data?.field ?? 'Alle Filter'}>
        {(data) => (
          <button type="button" onClick={() => sheet.open({ field: 'Sprache' })}>
            {data ? 'Seite zwei' : 'Seite eins'}
          </button>
        )}
      </Sheet>
    </>
  );
};

test('a sheet can lead one page deeper; back returns, closing leaves all pages', async () => {
  const user = userEvent.setup();
  render(<Steps />);
  await user.click(screen.getByText('Filter'));
  expect(screen.queryByRole('button', { name: 'Zurück' })).toBe(null);
  await user.click(await screen.findByText('Seite eins'));
  expect(await screen.findByRole('dialog', { name: 'Sprache' })).toBeTruthy();
  await user.click(screen.getByRole('button', { name: 'Zurück' }));
  expect(await screen.findByRole('dialog', { name: 'Alle Filter' })).toBeTruthy();
  await user.click(screen.getByText('Seite eins'));
  await user.click(await screen.findByRole('button', { name: 'Schließen' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  expect(router.place().sheets).toHaveLength(0);
});

const Find = () => {
  const sheet = useSheet('find');
  return (
    <>
      <button type="button" onClick={() => sheet.open(undefined)}>
        Suchen
      </button>
      <Sheet sheet={sheet} title="Suche">
        <SearchField value="" onChange={() => {}} placeholder="Name" autoFocus />
      </Sheet>
    </>
  );
};

test('the focus returns to where it was, also when a field of the sheet has taken it at once', async () => {
  const user = userEvent.setup();
  render(<Find />);
  await user.click(screen.getByText('Suchen'));
  expect(document.activeElement).toBe(await screen.findByPlaceholderText('Name'));
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  expect(document.activeElement).toBe(screen.getByText('Suchen'));
});

const Count = ({ onChange }: { onChange: (count: number) => void }) => {
  const sheet = useSheet('count');
  return (
    <>
      <button type="button" onClick={() => sheet.open(undefined)}>
        Zählen
      </button>
      <Sheet sheet={sheet} title="Stückzahl ändern">
        <Stepper value={3} onChange={onChange} />
      </Sheet>
    </>
  );
};

test('Escape takes back the number that is being typed, and only the next one closes the sheet', async () => {
  const user = userEvent.setup();
  const onChange = vi.fn();
  render(<Count onChange={onChange} />);
  await user.click(screen.getByText('Zählen'));
  const field = await screen.findByLabelText<HTMLInputElement>('Stückzahl');
  await user.clear(field);
  await user.type(field, '7{Escape}');
  expect(field.value).toBe('3');
  expect(screen.getByRole('dialog')).toBeTruthy();
  // Without the focus, the tab key would go on behind the sheet in Safari.
  expect(document.activeElement).toBe(field);
  await user.keyboard('{Escape}');
  await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  expect(onChange).not.toHaveBeenCalled();
});

const Buy = () => {
  const sheet = useSheet('buy');
  const [paid, setPaid] = useState<number | null>(null);
  return (
    <>
      <button type="button" onClick={() => sheet.open(undefined)}>
        Kaufen
      </button>
      <Sheet sheet={sheet} title="Kauf">
        <MoneyField label="Kaufpreis" value={paid} onChange={setPaid} />
      </Sheet>
    </>
  );
};

test('Enter takes what was typed in a field of the sheet, and with a real keyboard one goes on from there', async () => {
  const user = userEvent.setup();
  render(<Buy />);
  await user.click(screen.getByText('Kaufen'));
  const field = await screen.findByLabelText<HTMLInputElement>('Kaufpreis');
  await user.type(field, '12,5{Enter}');
  expect(field.value).toBe('12,50');
  expect(document.activeElement).toBe(field);
  // On the phone the keyboard goes away.
  vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
  await user.type(field, '{Enter}');
  expect(document.activeElement).not.toBe(field);
});

const Remove = ({ onConfirm }: { onConfirm: (id: number) => void }) => {
  const sheet = useSheet<number>('remove');
  return (
    <>
      <button type="button" onClick={() => sheet.open(7)}>
        Entfernen
      </button>
      <ConfirmSheet sheet={sheet} title="Konto löschen?" confirm="Löschen" danger onConfirm={onConfirm} />
    </>
  );
};

test('a question runs its action once and only after the answer', async () => {
  const onConfirm = vi.fn();
  render(<Remove onConfirm={onConfirm} />);
  fireEvent.click(screen.getByText('Entfernen'));
  fireEvent.click(await screen.findByText('Abbrechen'));
  await waitFor(() => expect(screen.queryByText('Konto löschen?')).toBe(null));
  expect(onConfirm).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText('Entfernen'));
  fireEvent.click(await screen.findByText('Löschen'));
  expect(onConfirm).toHaveBeenCalledExactlyOnceWith(7);
  await waitFor(() => expect(screen.queryByText('Konto löschen?')).toBe(null));
});
