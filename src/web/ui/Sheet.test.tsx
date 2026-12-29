import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { expect, test, vi } from 'vitest';
import { router, useSheet } from '../app/router.ts';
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
