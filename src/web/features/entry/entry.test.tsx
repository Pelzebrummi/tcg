import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test } from 'vitest';
import type { NewEntry } from '#shared/api.ts';
import { sampleRow } from '#shared/report/sample.ts';
import { useSheet } from '../../app/router.ts';
import { fakeServer, refusal, samplePrint, setCollection, settings, show } from '../../testing.tsx';
import { AddSheet } from './AddSheet.tsx';
import { type AddRequest, draftOf, editionsOf } from './draft.ts';
import { type EditRequest, EditSheet } from './EditSheet.tsx';

const Add = ({ request }: { request: AddRequest }) => {
  const sheet = useSheet<AddRequest>('add');
  return (
    <>
      <button type="button" onClick={() => sheet.open(request)}>
        Öffnen
      </button>
      <AddSheet sheet={sheet} />
    </>
  );
};
const Edit = ({ id }: { id: number }) => {
  const sheet = useSheet<EditRequest>('edit');
  return (
    <>
      <button type="button" onClick={() => sheet.open({ id })}>
        Öffnen
      </button>
      <EditSheet sheet={sheet} />
    </>
  );
};
const german = samplePrint();
const PRINT = 'GET /api/catalog/print';
const openForm = async (button: string) => {
  fireEvent.click(screen.getByText('Öffnen'));
  return screen.findByRole('button', { name: button });
};
const result = (rows: ReturnType<typeof sampleRow>[]) => ({ changeId: 5, rows, removed: [] });

describe('values a form starts with', () => {
  test('come from the card and the settings', () => {
    expect(draftOf(german, settings, {})).toMatchObject({
      variantKey: 'normal',
      lang: 'de',
      condition: 'NM',
      quantity: 1,
    });
    expect(draftOf(german, { ...settings, defaultCondition: 'EX' }, { variantKey: 'reverse' })).toMatchObject({
      variantKey: 'reverse',
      condition: 'EX',
    });
  });

  test('never name a variant or language the card does not have', () => {
    expect(draftOf(german, settings, { variantKey: 'gibt-es-nicht', lang: 'fr' })).toMatchObject({
      variantKey: 'normal',
      lang: 'de',
    });
    const bilingual = { game: 'cyberpunk', langs: ['en', 'fr'], variants: german.variants };
    expect(draftOf(bilingual, settings, { lang: 'fr' }).lang).toBe('fr');
    expect(draftOf(bilingual, { ...settings, preferredLang: { cyberpunk: 'fr' } }, {}).lang).toBe('fr');
  });
});

test('one edition per language is offered, the one with the same number first', () => {
  const siblings = [
    { key: 'en/new/9', lang: 'en', setName: 'New', number: '009/100' },
    { key: 'en/old/1', lang: 'en', setName: 'Old', number: '001/100' },
    { key: 'de/other/3', lang: 'de', setName: 'Anderes', number: '003/050' },
    { key: 'ja/5', lang: 'ja', setName: 'テスト', number: '005/080' },
  ];
  const languages = [
    { code: 'de', name: 'Deutsch', short: 'DE' },
    { code: 'ja', name: 'Japanisch', short: 'JP' },
    { code: 'en', name: 'Englisch', short: 'EN' },
  ];
  expect(editionsOf({ key: 'de/1', langs: ['de'], number: '001/100', siblings }, { languages })).toEqual([
    { id: 'de|de/1', printKey: 'de/1', lang: 'de', label: 'Deutsch' },
    { id: 'ja|ja/5', printKey: 'ja/5', lang: 'ja', label: 'Japanisch: テスト 005/080' },
    { id: 'en|en/old/1', printKey: 'en/old/1', lang: 'en', label: 'Englisch: Old 001/100' },
  ]);
});

describe('adding a card', () => {
  test('sends what the form shows, exactly once', async () => {
    const user = userEvent.setup();
    const server = fakeServer({ [PRINT]: german });
    setCollection([]);
    let finish = (_: unknown) => {};
    server.on('POST /api/entries', () => new Promise((resolve) => (finish = resolve)));
    show(<Add request={{ printKey: german.key }} />);
    const save = await openForm('In die Sammlung');
    await user.click(screen.getByRole('radio', { name: /Reverse Holo/ }));
    await user.click(screen.getByRole('button', { name: 'Eins mehr' }));
    await user.click(screen.getByRole('radio', { name: 'EX' }));
    expect(screen.getByText('24,00 €')).toBeTruthy();
    act(() => {
      save.click();
      save.click();
    });
    await waitFor(() => expect(server.sent('POST /api/entries')).toHaveLength(1));
    const entry = server.sent('POST /api/entries')[0]!.body as NewEntry;
    expect(entry).toMatchObject({
      printKey: german.key,
      variantKey: 'reverse',
      condition: 'EX',
      quantity: 2,
      lang: 'de',
    });
    finish(result([sampleRow({ quantity: 2 })]));
    expect(await screen.findByText('2 × Flammpfote hinzugefügt')).toBeTruthy();
    expect(server.sent('POST /api/entries')).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  });

  test('a refusal leaves the form open and trying again uses the same request id', async () => {
    const user = userEvent.setup();
    const server = fakeServer({ [PRINT]: german });
    setCollection([]);
    server.on('POST /api/entries', refusal(500, 'internal', 'Auf dem Server ist ein Fehler aufgetreten.'));
    show(<Add request={{ printKey: german.key }} />);
    await user.click(await openForm('In die Sammlung'));
    expect(await screen.findByText('Auf dem Server ist ein Fehler aufgetreten.')).toBeTruthy();
    server.on('POST /api/entries', result([sampleRow()]));
    await user.click(screen.getByRole('button', { name: 'In die Sammlung' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
    const ids = server.sent('POST /api/entries').map(({ body }) => body.requestId);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(1);
  });

  test('another language exchanges the card and keeps the rest', async () => {
    const user = userEvent.setup();
    const japanese = samplePrint({
      key: 'pokemon/japanese/testset/005',
      lang: 'ja',
      langs: ['ja'],
      name: 'ヒノ',
      nameAlt: 'Flammpfote',
      variants: [german.variants[0]!],
      siblings: [{ key: german.key, lang: 'de', setName: 'Testset', number: '001/100' }],
    });
    const server = fakeServer({ [`${PRINT}?key=${encodeURIComponent(german.key)}`]: german });
    server.on(`${PRINT}?key=${encodeURIComponent(japanese.key)}`, japanese);
    server.on('POST /api/entries', result([sampleRow()]));
    setCollection([]);
    show(<Add request={{ printKey: german.key, variantKey: 'reverse' }} />);
    await openForm('In die Sammlung');
    await user.click(screen.getByRole('button', { name: 'Eins mehr' }));
    await user.selectOptions(screen.getByLabelText('Sprache'), 'Japanisch: テスト 005/080');
    expect(await screen.findByText('ヒノ')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'In die Sammlung' }));
    await waitFor(() => expect(server.sent('POST /api/entries')).toHaveLength(1));
    expect(server.sent('POST /api/entries')[0]!.body).toMatchObject({
      printKey: japanese.key,
      lang: 'ja',
      variantKey: 'normal',
      quantity: 2,
    });
  });
});

describe('editing an entry', () => {
  const row = sampleRow({ id: 7, quantity: 4, variantKey: 'normal', location: 'Ordner 1', paid: 300 });

  test('sends only what has changed', async () => {
    const user = userEvent.setup();
    const server = fakeServer({ [PRINT]: german, 'PATCH /api/entries/7': result([{ ...row, condition: 'GD' }]) });
    setCollection([row]);
    show(<Edit id={7} />);
    const save = await openForm('Speichern');
    await user.click(screen.getByRole('radio', { name: 'GD' }));
    await user.clear(screen.getByLabelText('Lagerort'));
    await user.click(save);
    await waitFor(() => expect(server.sent('PATCH /api/entries/7')).toHaveLength(1));
    expect(server.sent('PATCH /api/entries/7')[0]!.body).toEqual({
      condition: 'GD',
      location: null,
      seen: row.updatedAt,
    });
    expect(await screen.findByText('Geändert')).toBeTruthy();
  });

  test('of some pieces names their number and hides the quantity', async () => {
    const user = userEvent.setup();
    const server = fakeServer({ [PRINT]: german, 'PATCH /api/entries/7': result([row]) });
    setCollection([row]);
    show(<Edit id={7} />);
    const save = await openForm('Speichern');
    const part = screen.getByText('Gilt für').parentElement!;
    await user.click(within(part).getByRole('button', { name: 'Eins weniger' }));
    expect(screen.getByText('Die anderen 1 bleiben, wie sie sind.')).toBeTruthy();
    expect(screen.queryByLabelText('Stückzahl')).toBe(null);
    await user.click(screen.getByRole('radio', { name: 'PO' }));
    await user.click(save);
    await waitFor(() => expect(server.sent('PATCH /api/entries/7')).toHaveLength(1));
    expect(server.sent('PATCH /api/entries/7')[0]!.body).toEqual({ condition: 'PO', count: 3, seen: row.updatedAt });
  });

  test('without a change sends nothing', async () => {
    const server = fakeServer({ [PRINT]: german });
    setCollection([row]);
    show(<Edit id={7} />);
    fireEvent.click(await openForm('Speichern'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
    expect(server.calls.filter(({ method }) => method !== 'GET')).toEqual([]);
  });

  test('cannot be saved with an amount that is none', async () => {
    const user = userEvent.setup();
    fakeServer({ [PRINT]: german });
    setCollection([row]);
    show(<Edit id={7} />);
    const save = await openForm('Speichern');
    await user.clear(screen.getByLabelText('Bezahlt'));
    await user.type(screen.getByLabelText('Bezahlt'), 'drei');
    expect((save as HTMLButtonElement).disabled).toBe(true);
  });
});
