import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, onTestFinished, test, vi } from 'vitest';
import type { NewEntry } from '#shared/api.ts';
import { SAMPLE_DAY, sampleProduct, sampleRow } from '#shared/report/sample.ts';
import { removeEntries } from '../../app/changes.ts';
import { forgetScreens } from '../../app/memory.ts';
import { collectionQuery, queryClient } from '../../app/queries.ts';
import { router, useSheet } from '../../app/router.ts';
import {
  type Call,
  fakeServer,
  lookAround,
  refusal,
  sampleBox,
  samplePrint,
  setCollection,
  settings,
  show,
} from '../../testing.tsx';
import { GRADED_NOTE } from '../../ui/Price.tsx';
import { dismissToast } from '../../ui/Toaster.tsx';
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
const PATCH = 'PATCH /api/entries/7';
const openForm = async (button: string) => {
  fireEvent.click(screen.getByText('Öffnen'));
  return screen.findByRole('button', { name: button });
};
const result = (rows: ReturnType<typeof sampleRow>[]) => ({ changeId: 5, rows, removed: [] });
/** Closes the form with the back gesture and brings it back. */
const closeAndReturn = async (button: string) => {
  act(() => router.closeSheet());
  await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  fireEvent.click(await screen.findByRole('button', { name: 'Zurückholen' }));
  return screen.findByRole('button', { name: button });
};
const deducting = { settings: { ...settings, factors: { ...settings.factors, on: true } } };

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

  test('make the same text, whatever of it was known before', () => {
    const known = [{}, { lang: 'de' }, { variantKey: 'normal' }, { lang: 'de', variantKey: 'normal', quantity: 1 }];
    expect(new Set(known.map((chosen) => JSON.stringify(draftOf(german, settings, chosen)))).size).toBe(1);
  });

  test('never name a variant or language the card does not have', () => {
    expect(draftOf(german, settings, { variantKey: 'gibt-es-nicht', lang: 'fr' })).toMatchObject({
      variantKey: 'normal',
      lang: 'de',
    });
    const bilingual = { game: 'cyberpunk', product: null, langs: ['en', 'fr'], variants: german.variants };
    expect(draftOf(bilingual, settings, { lang: 'fr' }).lang).toBe('fr');
    expect(draftOf(bilingual, { ...settings, preferredLang: { cyberpunk: 'fr' } }, {}).lang).toBe('fr');
  });

  test('of a product are its own, whatever was said before about a card, and the other way round', () => {
    const box = sampleBox();
    expect(draftOf(box, { ...settings, defaultCondition: 'EX' }, {})).toMatchObject({ condition: 'SEALED' });
    expect(draftOf(box, settings, { condition: 'OPENED' })).toMatchObject({ condition: 'OPENED' });
    expect(draftOf(box, settings, { condition: 'GD', grader: 'PSA', grade: '9' })).toMatchObject({
      ...{ condition: 'SEALED', grader: null, grade: null },
    });
    expect(draftOf(german, settings, { condition: 'OPENED' })).toMatchObject({ condition: 'NM' });
  });
});

test('one edition per language is offered, the first one the card page names', () => {
  const siblings = [
    { key: 'en/old/94', lang: 'en', setName: 'Old', number: '094/100' },
    { key: 'ja/5', lang: 'ja', setName: 'テスト', number: '005/080' },
    { key: 'en/promo', lang: 'en', setName: 'Promos', number: null },
    { key: 'de/other/3', lang: 'de', setName: 'Anderes', number: '003/050' },
  ];
  const languages = [
    { code: 'de', name: 'Deutsch', short: 'DE' },
    { code: 'ja', name: 'Japanisch', short: 'JP' },
    { code: 'en', name: 'Englisch', short: 'EN' },
  ];
  expect(editionsOf({ key: 'de/1', langs: ['de'], siblings }, { languages })).toEqual([
    { id: 'de|de/1', printKey: 'de/1', lang: 'de', label: 'Deutsch' },
    { id: 'ja|ja/5', printKey: 'ja/5', lang: 'ja', label: 'Japanisch: テスト 005/080' },
    { id: 'en|en/old/94', printKey: 'en/old/94', lang: 'en', label: 'Englisch: Old 094/100' },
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
    // What would be changed now could no longer be saved.
    expect(screen.getByRole('radio', { name: 'GD' }).closest('[inert]')).toBeTruthy();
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

  test('after a lost answer counts once, with what the form says by then', async () => {
    const user = userEvent.setup();
    // The card is stored, but a proxy has answered.
    const lost = () => new Response('Bad gateway', { status: 502 });
    const server = fakeServer({ [PRINT]: german, 'POST /api/entries': lost });
    setCollection([]);
    show(<Add request={{ printKey: german.key }} />);
    await user.click(await openForm('In die Sammlung'));
    await screen.findByText(/nicht bereit/);
    server.on('POST /api/entries', ({ body }: Call) => ({ changeId: body.quantity, rows: [sampleRow()], removed: [] }));
    server.on('POST /api/changes/1/undo', { changeId: 9, rows: [], removed: [1] });
    await user.click(screen.getByRole('button', { name: 'Eins mehr' }));
    lookAround();
    await user.click(screen.getByRole('button', { name: 'In die Sammlung' }));
    expect(await screen.findByText('2 × Flammpfote hinzugefügt')).toBeTruthy();
    const sent = server.calls.filter(({ method }) => method === 'POST').map(({ url, body }) => [url, body?.quantity]);
    expect(sent).toEqual([
      ['/api/entries', 1],
      ['/api/entries', 1],
      ['/api/changes/1/undo', undefined],
      ['/api/entries', 2],
    ]);
    const [first, again, changed] = server.sent('POST /api/entries').map(({ body }) => body.requestId);
    expect(again).toBe(first);
    expect(changed).not.toBe(first);
  });

  test('counts once as well when its form is opened anew, and nothing is said that nobody knows', async () => {
    const user = userEvent.setup();
    const lost = () => new Response('Bad gateway', { status: 502 });
    const server = fakeServer({ [PRINT]: german, 'POST /api/entries': lost });
    setCollection([]);
    show(<Add request={{ printKey: german.key }} />);
    await user.click(await openForm('In die Sammlung'));
    await screen.findByText(/nicht bereit/);
    act(() => router.closeSheet());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
    expect(await screen.findByText('Flammpfote: Kartei hat nicht geantwortet')).toBeTruthy();
    expect(screen.queryByText(/Karte nicht hinzugefügt/)).toBe(null);
    // The next refresh shows that it had arrived.
    act(() => setCollection([sampleRow()]));
    server.on('POST /api/entries', result([sampleRow()]));
    lookAround();
    await user.click(await openForm('In die Sammlung'));
    expect(await screen.findByText('1 × Flammpfote war schon hinzugefügt')).toBeTruthy();
    const [first, again] = server.sent('POST /api/entries').map(({ body }) => body);
    expect(again).toEqual(first);
  });

  test('a card that has arrived and is already shown is not taken back for a second copy', async () => {
    const user = userEvent.setup();
    const lost = () => new Response('Bad gateway', { status: 502 });
    const server = fakeServer({ [PRINT]: german, 'POST /api/entries': lost });
    setCollection([]);
    show(<Add request={{ printKey: german.key }} />);
    await user.click(await openForm('In die Sammlung'));
    await screen.findByText(/nicht bereit/);
    act(() => router.closeSheet());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
    const bringBack = await screen.findByRole('button', { name: 'Zurückholen' });
    act(() => setCollection([sampleRow()]));
    server.on('POST /api/entries', result([sampleRow({ id: 2, condition: 'LP' })]));
    fireEvent.click(bringBack);
    const save = await screen.findByRole('button', { name: 'In die Sammlung' });
    await user.click(screen.getByRole('radio', { name: 'LP' }));
    lookAround();
    await user.click(save);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
    const sent = server.calls.filter(({ method }) => method === 'POST').map(({ url, body }) => [url, body?.condition]);
    expect(sent).toEqual([
      ['/api/entries', 'NM'],
      ['/api/entries', 'LP'],
    ]);
  });

  describe('closed after an answer got lost', () => {
    /** One copy as the form comes, sent and closed. */
    const loseOne = async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      onTestFinished(() => void vi.useRealTimers());
      const lost = () => new Response('Bad gateway', { status: 502 });
      const server = fakeServer({ [PRINT]: german, 'POST /api/entries': lost });
      setCollection([]);
      show(<Add request={{ printKey: german.key }} />);
      fireEvent.click(await openForm('In die Sammlung'));
      await screen.findByText(/nicht bereit/);
      act(() => router.closeSheet());
      await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
      server.on('POST /api/entries', ({ body }: Call) => ({
        changeId: body.condition === 'NM' ? 5 : 6,
        rows: [sampleRow({ id: body.condition === 'NM' ? 1 : 2, condition: body.condition })],
        removed: [],
      }));
      server.on('POST /api/changes/5/undo', { changeId: 7, rows: [], removed: [1] });
      return server;
    };
    const add = async (condition?: string) => {
      const save = await screen.findByRole('button', { name: 'In die Sammlung' });
      if (condition) fireEvent.click(screen.getByRole('radio', { name: condition }));
      lookAround();
      fireEvent.click(save);
      await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
    };
    const pass = (seconds: number) => act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
    const sentBy = (server: ReturnType<typeof fakeServer>) =>
      server.calls
        .filter(({ method }) => method === 'POST')
        .map(({ url, body }) => body?.condition ?? url.replace('/api/', ''));

    test.each([
      ['had arrived, and the collection shows it', [sampleRow({ condition: 'NM' })], ['NM', 'LP', 'NM']],
      ['is not to be seen in the collection', null, ['NM', 'NM', 'changes/5/undo', 'LP', 'NM']],
    ])('a copy that %s is offered again after another one was added, and counts once', async (_name, seen, sent) => {
      const server = await loseOne();
      if (seen) act(() => setCollection(seen));
      fireEvent.click(screen.getByText('Öffnen'));
      await add('LP');
      expect(await screen.findByText('1 × Flammpfote hinzugefügt')).toBeTruthy();
      await pass(8);
      expect(screen.getByText('Flammpfote: Kartei hat nicht geantwortet')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Zurückholen' }));
      await add();
      expect(sentBy(server)).toEqual(sent);
      const ids = server.sent('POST /api/entries').map(({ body }) => [body.condition, body.requestId]);
      const [first, last] = [ids[0]![1], ids.at(-1)![1]];
      // What was taken back in between is a new one.
      expect(last === first).toBe(seen !== null);
      await pass(8);
      expect(screen.queryByRole('button', { name: 'Zurückholen' })).toBe(null);
    });

    test('is not offered any more once the same card was added, however its details came about', async () => {
      const server = await loseOne();
      act(() => setCollection([sampleRow({ condition: 'NM' })]));
      fireEvent.click(screen.getByText('Öffnen'));
      await screen.findByRole('dialog');
      fireEvent.click(await screen.findByRole('radio', { name: 'LP' }));
      await add('NM');
      expect(await screen.findByText('1 × Flammpfote war schon hinzugefügt')).toBeTruthy();
      expect(sentBy(server)).toEqual(['NM', 'NM']);
      await pass(8);
      expect(screen.queryByRole('button', { name: 'Zurückholen' })).toBe(null);
    });

    test('and brought back, it is offered again when it is closed once more', async () => {
      await loseOne();
      act(() => setCollection([]));
      fireEvent.click(await screen.findByRole('button', { name: 'Zurückholen' }));
      await screen.findByRole('button', { name: 'In die Sammlung' });
      act(() => router.closeSheet());
      await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
      expect(await screen.findByRole('button', { name: 'Zurückholen' })).toBeTruthy();
      expect(screen.getByRole('status').textContent).toContain('Flammpfote: ');
    });
  });

  test('a form closed too early comes back with card, condition and number', async () => {
    const user = userEvent.setup();
    const japanese = samplePrint({ key: 'pokemon/japanese/testset/005', langs: ['ja'], siblings: [] });
    const server = fakeServer({
      [PRINT]: ({ url }: Call) => (url.includes('japanese') ? japanese : german),
      'POST /api/entries': result([sampleRow()]),
    });
    setCollection([]);
    show(<Add request={{ printKey: german.key }} />);
    await openForm('In die Sammlung');
    await user.selectOptions(screen.getByLabelText('Sprache'), screen.getByRole('option', { name: /Japanisch/ }));
    await user.click(screen.getByRole('radio', { name: 'EX' }));
    await user.click(screen.getByRole('button', { name: 'Eins mehr' }));
    const save = await closeAndReturn('In die Sammlung');
    await waitFor(() => expect(save).toHaveProperty('disabled', false));
    await user.click(save);
    await waitFor(() => expect(server.sent('POST /api/entries')).toHaveLength(1));
    expect(server.sent('POST /api/entries')[0]!.body).toMatchObject({
      printKey: japanese.key,
      lang: 'ja',
      condition: 'EX',
      quantity: 2,
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
    expect(screen.queryByText(/Karte nicht hinzugefügt/)).toBe(null);
  });

  test('a late answer closes nothing that was opened since', async () => {
    const user = userEvent.setup();
    let answer = (_: unknown) => {};
    const server = fakeServer({ [PRINT]: german });
    server.on('POST /api/entries', () => new Promise((resolve) => (answer = resolve)));
    setCollection([]);
    show(<Add request={{ printKey: german.key }} />);
    await user.click(await openForm('In die Sammlung'));
    await user.click(screen.getByRole('button', { name: 'Schließen' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
    await openForm('In die Sammlung');
    const go = vi.spyOn(history, 'go');
    onTestFinished(() => go.mockRestore());
    await act(async () => answer(result([sampleRow()])));
    expect(await screen.findByText('1 × Flammpfote hinzugefügt')).toBeTruthy();
    expect(go).not.toHaveBeenCalled();
  });

  test('shows what the copy will count after the deduction for its condition', async () => {
    const user = userEvent.setup();
    fakeServer({ [PRINT]: german });
    setCollection([]);
    show(<Add request={{ printKey: german.key }} />, deducting);
    await openForm('In die Sammlung');
    expect(screen.queryByText(/Abschlag/)).toBe(null);
    await user.click(screen.getByRole('radio', { name: 'PL' }));
    expect(screen.getByText('1,58 €')).toBeTruthy();
    expect(screen.getByText('mit 65 % Abschlag für den Zustand')).toBeTruthy();
  });

  test('an estimate is marked where it is chosen and beside the button, until an own price counts', async () => {
    const user = userEvent.setup();
    const [normal, reverse] = german.variants;
    const estimate = { ...normal!, price: { ...normal!.price, flags: ['estimate' as const] } };
    fakeServer({ [PRINT]: samplePrint({ variants: [estimate, reverse!] }) });
    setCollection([]);
    show(<Add request={{ printKey: german.key }} />);
    await openForm('In die Sammlung');
    expect(screen.getAllByText('Schätzung')).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: 'Kaufpreis, Lagerort und mehr' }));
    await user.type(screen.getByLabelText('Eigener Preis'), '5');
    expect(screen.getAllByText('Schätzung')).toHaveLength(1);
  });

  test('one price for all editions is said once, below the variants', async () => {
    const variants = german.variants.map((variant) => ({
      ...variant,
      price: { ...variant.price, flags: ['shared' as const] },
    }));
    fakeServer({ [PRINT]: samplePrint({ variants }) });
    setCollection([]);
    show(<Add request={{ printKey: german.key }} />);
    await openForm('In die Sammlung');
    expect(screen.getByText('Ein Preis für alle Auflagen.').closest('fieldset')).toBeTruthy();
  });

  test('for a graded card the form says that the market price is not for those, and moves nothing while one types', async () => {
    const user = userEvent.setup();
    fakeServer({ [PRINT]: german });
    setCollection([]);
    show(<Add request={{ printKey: german.key }} />);
    await openForm('In die Sammlung');
    await user.click(screen.getByRole('button', { name: 'Kaufpreis, Lagerort und mehr' }));
    expect(screen.queryByText(GRADED_NOTE)).toBe(null);
    await user.selectOptions(screen.getByLabelText('Gegradet von'), 'PSA');
    expect(screen.getByText(GRADED_NOTE)).toBeTruthy();
    await user.type(screen.getByLabelText('Eigener Preis'), '900');
    expect(screen.getByText(GRADED_NOTE)).toBeTruthy();
  });

  test('the further fields come into view when they are opened, with the link above them', async () => {
    const user = userEvent.setup();
    fakeServer({ [PRINT]: german });
    setCollection([]);
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    onTestFinished(() => scroll.mockRestore());
    show(<Add request={{ printKey: german.key }} />);
    await openForm('In die Sammlung');
    expect(scroll).not.toHaveBeenCalled();
    const link = screen.getByRole('button', { name: 'Kaufpreis, Lagerort und mehr' });
    await user.click(link);
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ block: 'nearest', behavior: 'smooth' });
    const shown = scroll.mock.contexts[0] as Element;
    expect([link, screen.getByLabelText('Notiz')].every((part) => shown.contains(part))).toBe(true);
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

describe('adding a product', () => {
  const box = sampleBox();
  const open = async (change = {}) => {
    const server = fakeServer({ [PRINT]: box, 'POST /api/entries': result([sampleProduct()]) });
    setCollection([]);
    show(<Add request={{ printKey: box.key }} />, { settings: { ...settings, defaultCondition: 'EX' }, ...change });
    return { server, save: await openForm('In die Sammlung') };
  };
  /** What the copy will count, beside the button. */
  const worth = (save: HTMLElement) => save.parentElement!.textContent;

  test('starts with a sealed one and asks for no grading', async () => {
    const user = userEvent.setup();
    const { save } = await open();
    expect(screen.getByRole<HTMLInputElement>('radio', { name: /^Versiegelt(?! mit)/ }).checked).toBe(true);
    expect(screen.getAllByRole('radio')).toHaveLength(3);
    expect(worth(save)).toContain('60,00\u00a0€');
    await user.click(screen.getByRole('button', { name: 'Kaufpreis, Lagerort und mehr' }));
    expect(screen.getByLabelText('Eigener Preis')).toBeTruthy();
    expect(screen.queryByLabelText('Gegradet von')).toBe(null);
  });

  test('that is opened asks for a price of ones own at once, because the market has none for it', async () => {
    const user = userEvent.setup();
    const { server, save } = await open();
    await user.click(screen.getByRole('radio', { name: /^Geöffnet/ }));
    expect(worth(save)).toContain('kein Preis');
    await user.type(screen.getByLabelText('Eigener Preis'), '35');
    expect(worth(save)).toContain('35,00\u00a0€');
    await user.click(screen.getByRole('button', { name: 'Kaufpreis, Lagerort und mehr' }));
    expect(screen.getAllByLabelText('Eigener Preis')).toHaveLength(1);
    await user.click(save);
    await waitFor(() => expect(server.sent('POST /api/entries')).toHaveLength(1));
    expect(server.sent('POST /api/entries')[0]!.body).toMatchObject({ condition: 'OPENED', ownPrice: 3500 });
  });

  test('that is sealed after all keeps a price of ones own in sight, and says that it counts', async () => {
    const user = userEvent.setup();
    const { save } = await open({ settings: deducting.settings });
    const details = screen.getByRole('button', { name: 'Kaufpreis, Lagerort und mehr' });
    await user.click(screen.getByRole('radio', { name: /^Geöffnet/ }));
    await user.type(screen.getByLabelText('Eigener Preis'), '35');
    expect(details.getAttribute('aria-expanded')).toBe('false');
    await user.click(screen.getByRole('radio', { name: /^Versiegelt(?! mit).*eigenen Preis/ }));
    expect(worth(save)).toContain('35,00\u00a0€');
    const field = screen.getByLabelText<HTMLInputElement>('Eigener Preis');
    expect(field.value).toBe('35,00');
    expect(screen.queryByRole('radio', { name: /Marktpreis|Abschlag/ })).toBe(null);
    await user.click(details);
    // The other way round it is in sight by itself.
    await user.click(screen.getByRole('radio', { name: /^Geöffnet/ }));
    expect(details.getAttribute('aria-expanded')).toBe('false');
    await user.clear(screen.getByLabelText('Eigener Preis'));
    await user.click(screen.getByRole('radio', { name: /^Versiegelt(?! mit).*Marktpreis/ }));
    expect(details.getAttribute('aria-expanded')).toBe('false');
    expect(worth(save)).toContain('60,00\u00a0€');
  });

  test('can be saved again after an amount that was none went away with its field', async () => {
    const user = userEvent.setup();
    const { save } = await open();
    await user.click(screen.getByRole('radio', { name: /^Geöffnet/ }));
    await user.type(screen.getByLabelText('Eigener Preis'), 'viel');
    expect(save).toHaveProperty('disabled', true);
    await user.click(screen.getByRole('radio', { name: /^Versiegelt(?! mit)/ }));
    expect(screen.queryByLabelText('Eigener Preis')).toBe(null);
    expect(save).toHaveProperty('disabled', false);
  });

  test('says of every condition what it means for the value', async () => {
    const user = userEvent.setup();
    const { save } = await open({ settings: deducting.settings });
    expect(screen.getByRole('radio', { name: /^Versiegelt(?! mit).*Marktpreis/ })).toBeTruthy();
    expect(screen.getByRole('radio', { name: /^Geöffnet.*nur mit einem eigenen Preis/ })).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: /^Versiegelt mit Schäden.*20 % Abschlag/ }));
    expect(worth(save)).toContain('48,00\u00a0€');
    expect(worth(save)).toContain('mit 20 % Abschlag für den Zustand');
  });

  test('with damage counts in full as long as deductions are off, and that is what it says', async () => {
    const user = userEvent.setup();
    const { save } = await open();
    await user.click(screen.getByRole('radio', { name: /^Versiegelt mit Schäden.*Marktpreis/ }));
    expect(worth(save)).toContain('60,00\u00a0€');
    expect(screen.queryByText(/Abschlag/)).toBe(null);
  });

  test('says „Produkt“ and „eins“ where it says „Karte“ and „eine“ for a card', async () => {
    const user = userEvent.setup();
    fakeServer({ [PRINT]: sampleBox({ owned: 1 }) });
    setCollection([]);
    show(<Add request={{ printKey: box.key }} />);
    await openForm('In die Sammlung');
    expect(screen.getByText('Du hast schon eins davon')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Eins mehr' }));
    act(() => router.closeSheet());
    expect(await screen.findByText(/Produkt nicht hinzugefügt/)).toBeTruthy();
  });
});

describe('editing a product', () => {
  const box = sampleBox();
  const boxes = sampleProduct({ id: 7, quantity: 3 });

  test('one of three can be opened, and the others stay as they are', async () => {
    const user = userEvent.setup();
    const server = fakeServer({ [PRINT]: box, [PATCH]: result([boxes]) });
    setCollection([boxes]);
    show(<Edit id={7} />);
    const save = await openForm('Speichern');
    const part = within(screen.getByText('Gilt für').parentElement!);
    await user.click(part.getByRole('button', { name: 'Eins weniger' }));
    expect(screen.getByText('Das andere bleibt, wie es ist.')).toBeTruthy();
    await user.click(part.getByRole('button', { name: 'Eins weniger' }));
    expect(screen.getByText('Die anderen 2 bleiben, wie sie sind.')).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: /^Geöffnet/ }));
    expect(save.parentElement!.textContent).toContain('kein Preis');
    await user.click(save);
    await waitFor(() => expect(server.sent(PATCH)).toHaveLength(1));
    expect(server.sent(PATCH)[0]!.body).toEqual({ condition: 'OPENED', count: 1, seen: boxes.updatedAt });
  });

  test('that was called opened by mistake counts the market price again', async () => {
    const user = userEvent.setup();
    fakeServer({ [PRINT]: box });
    const price = { value: null, origin: null, day: null, flags: [] };
    setCollection([{ ...boxes, quantity: 1, condition: 'OPENED', price }]);
    show(<Edit id={7} />);
    const save = await openForm('Speichern');
    expect(save.parentElement!.textContent).toContain('kein Preis');
    await user.click(screen.getByRole('radio', { name: /^Versiegelt(?! mit)/ }));
    expect(save.parentElement!.textContent).toContain('60,00\u00a0€');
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

  test('keeps the form with everything typed until the server has saved it', async () => {
    const user = userEvent.setup();
    const server = fakeServer({ [PRINT]: german, [PATCH]: () => Promise.reject(new TypeError('Load failed')) });
    setCollection([row]);
    show(<Edit id={7} />);
    const save = await openForm('Speichern');
    await user.type(screen.getByLabelText('Notiz'), 'Vom Flohmarkt');
    await user.click(save);
    expect(await screen.findByText(/nicht erreichbar/)).toBeTruthy();
    expect(screen.getByLabelText<HTMLTextAreaElement>('Notiz').value).toBe('Vom Flohmarkt');
    server.on(PATCH, result([{ ...row, note: 'Vom Flohmarkt' }]));
    lookAround();
    await user.click(save);
    expect(await screen.findByText('Geändert')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  });

  test('saves the number it shows, also when that was only shown in advance and then failed', async () => {
    const user = userEvent.setup();
    const server = fakeServer({ [PRINT]: german, [PATCH]: result([{ ...row, quantity: 5 }]) });
    setCollection([{ ...row, quantity: 5 }]);
    show(<Edit id={7} />);
    const save = await openForm('Speichern');
    act(() => setCollection([row]));
    await user.type(screen.getByLabelText('Notiz'), 'Vom Flohmarkt');
    await user.click(save);
    expect(await screen.findByText('Geändert')).toBeTruthy();
    expect(server.sent(PATCH)[0]!.body).toEqual({ quantity: 5, note: 'Vom Flohmarkt', seen: row.updatedAt });
  });

  test.each([
    ['was refused', refusal(400, 'invalid', 'Das geht nicht.')],
    ['got no answer', new Response('Bad gateway', { status: 502 })],
  ])('saves everything it shows, also what a form before has sent that %s', async (_, failure) => {
    const user = userEvent.setup();
    let fail = (_: Response) => {};
    const server = fakeServer({ [PRINT]: german, [PATCH]: () => new Promise((resolve) => (fail = resolve)) });
    setCollection([row]);
    show(<Edit id={7} />);
    await openForm('Speichern');
    await user.type(screen.getByLabelText('Notiz'), 'Vom Flohmarkt');
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(server.sent(PATCH)).toHaveLength(1));
    act(() => router.closeSheet());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));

    lookAround();
    await openForm('Speichern');
    expect(screen.getByLabelText<HTMLTextAreaElement>('Notiz').value).toBe('Vom Flohmarkt');
    await user.clear(screen.getByLabelText('Lagerort'));
    await user.type(screen.getByLabelText('Lagerort'), 'Kiste 7');
    await act(async () => fail(failure));
    server.on(PATCH, result([{ ...row, note: 'Vom Flohmarkt', location: 'Kiste 7' }]));
    server.on('POST /api/changes/5/undo', { changeId: 6, rows: [row], removed: [] });
    await user.click(screen.getByRole('button', { name: 'Speichern' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
    expect(server.sent(PATCH).at(-1)!.body).toEqual({
      location: 'Kiste 7',
      note: 'Vom Flohmarkt',
      seen: row.updatedAt,
    });
  });

  test('says nothing when it is opened after a lost answer only to look, and closed again', async () => {
    onTestFinished(forgetScreens);
    const user = userEvent.setup();
    fakeServer({ [PRINT]: german, [PATCH]: () => new Response('Bad gateway', { status: 502 }) });
    setCollection([row]);
    show(<Edit id={7} />);
    const save = await openForm('Speichern');
    await user.type(screen.getByLabelText('Notiz'), 'Vom Flohmarkt');
    await user.click(save);
    await screen.findByText(/nicht bereit/);
    const close = async () => {
      act(() => router.closeSheet());
      await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
    };
    await close();
    expect(screen.getByRole('status').textContent).toContain('Kartei hat nicht geantwortet');
    act(dismissToast);
    lookAround();
    await openForm('Speichern');
    await close();
    expect(screen.queryByRole('button', { name: 'Zurückholen' })).toBe(null);
  });

  test('takes back a wrong number that has arrived without an answer when it says the right one again', async () => {
    const user = userEvent.setup();
    const server = fakeServer({ [PRINT]: german, [PATCH]: () => new Response('Bad gateway', { status: 502 }) });
    setCollection([row]);
    show(<Edit id={7} />);
    const save = await openForm('Speichern');
    const quantity = screen.getByLabelText('Stückzahl');
    await user.clear(quantity);
    await user.type(quantity, '40');
    await user.click(save);
    await screen.findByText(/nicht bereit/);
    server.on(PATCH, { changeId: 5, rows: [{ ...row, quantity: 40 }], removed: [] });
    server.on('POST /api/changes/5/undo', { changeId: 6, rows: [row], removed: [] });
    await user.clear(quantity);
    await user.type(quantity, '4');
    lookAround();
    await user.click(save);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
    expect(server.sent('POST /api/changes/5/undo')).toHaveLength(1);
    expect(server.sent(PATCH).map(({ body }) => body.quantity)).toEqual([40, 40]);
  });

  test.each([
    ['arrives', () => result([{ ...row, note: 'Vom Flohmarkt', updatedAt: '9' }])],
    ['fails', () => refusal(404, 'not-found', 'Der Eintrag ist nicht mehr in deiner Sammlung.')],
  ])(
    'is locked while it is saving, and nobody hears of it when it %s after its entry was deleted',
    async (_, answer) => {
      const user = userEvent.setup();
      let arrive = (_: unknown) => {};
      const server = fakeServer({ [PRINT]: german, [PATCH]: () => new Promise((resolve) => (arrive = resolve)) });
      server.on('POST /api/entries/remove', { changeId: 6, rows: [], removed: [row.id] });
      server.on('GET /api/collection', { day: SAMPLE_DAY, rows: [] });
      setCollection([row]);
      show(<Edit id={7} />);
      const save = await openForm('Speichern');
      await user.type(screen.getByLabelText('Notiz'), 'Vom Flohmarkt');
      await user.click(save);
      await waitFor(() => expect(screen.getByLabelText('Notiz').closest('[inert]')).toBeTruthy());
      act(() => router.closeSheet());
      await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
      await act(async () => void (await removeEntries([row.id])));
      await act(async () => arrive(answer()));
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
      expect(screen.queryByRole('button', { name: /Zurückholen|Rückgängig/ })).toBe(null);
      // And it does not come back with the late answer.
      expect(queryClient.getQueryData(collectionQuery.queryKey)?.rows).toEqual([]);
    },
  );

  test('goes on with what another device has saved since, without losing or overwriting anything', async () => {
    const user = userEvent.setup();
    const theirs = { ...row, note: 'Vom Desktop', location: 'Ordner 2', updatedAt: '2026-12-29T18:00:00.000Z' };
    const server = fakeServer({
      [PRINT]: german,
      [PATCH]: refusal(409, 'conflict', 'Der Eintrag wurde inzwischen geändert.'),
      'GET /api/collection': { day: '2026-12-29', rows: [theirs] },
    });
    setCollection([row]);
    show(<Edit id={7} />);
    const save = await openForm('Speichern');
    await user.type(screen.getByLabelText('Notiz'), 'Vom Telefon');
    // A refresh has already brought the other state when the owner saves.
    act(() => setCollection([theirs]));
    await user.click(save);
    expect(await screen.findByText(/inzwischen auf einem anderen Gerät geändert/)).toBeTruthy();
    expect(screen.getByLabelText<HTMLTextAreaElement>('Notiz').value).toBe('Vom Telefon');
    expect(screen.getByLabelText<HTMLInputElement>('Lagerort').value).toBe('Ordner 2');
    server.on(PATCH, result([{ ...theirs, note: 'Vom Telefon' }]));
    lookAround();
    await user.click(save);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
    expect(server.sent(PATCH).map(({ body }) => body)).toEqual([
      { note: 'Vom Telefon', seen: row.updatedAt },
      { note: 'Vom Telefon', seen: theirs.updatedAt },
    ]);
  });

  test('is done when the entry already says so, because only the answer was lost', async () => {
    const user = userEvent.setup();
    const stored = { ...row, condition: 'GD' as const, updatedAt: '2026-12-29T18:00:00.000Z' };
    fakeServer({
      [PRINT]: german,
      [PATCH]: refusal(409, 'conflict', 'Der Eintrag wurde inzwischen geändert.'),
      'GET /api/collection': { day: '2026-12-29', rows: [stored] },
    });
    setCollection([row]);
    show(<Edit id={7} />);
    const save = await openForm('Speichern');
    await user.click(screen.getByRole('radio', { name: 'GD' }));
    await user.click(save);
    expect(await screen.findByText('Geändert')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
  });

  test('shows what the copy counts in another condition, also with a price only the entry still knows', async () => {
    const user = userEvent.setup();
    const [normal] = german.variants;
    const unpriced = { ...normal!, price: { ...normal!.price, value: null } };
    fakeServer({ [PRINT]: samplePrint({ variants: [unpriced] }) });
    setCollection([{ ...row, quantity: 1, condition: 'PL', price: { ...row.price, value: 158, full: 450 } }]);
    show(<Edit id={7} />, deducting);
    await openForm('Speichern');
    expect(screen.getByText('1,58 €')).toBeTruthy();
    await user.click(screen.getByRole('radio', { name: 'NM' }));
    expect(screen.getByText('4,50 €')).toBeTruthy();
    expect(screen.queryByText(/Abschlag/)).toBe(null);
  });

  test('of a graded card says from the start what the market price is for, so that nothing moves when the own price is emptied', async () => {
    const user = userEvent.setup();
    fakeServer({ [PRINT]: german });
    setCollection([{ ...row, grader: 'PSA', grade: '9', ownPrice: 9000 }]);
    show(<Edit id={7} />);
    await openForm('Speichern');
    expect(screen.getByLabelText<HTMLSelectElement>('Gegradet von').value).toBe('PSA');
    expect(screen.getByText(GRADED_NOTE)).toBeTruthy();
    await user.clear(screen.getByLabelText('Eigener Preis'));
    expect(screen.getByText(GRADED_NOTE)).toBeTruthy();
  });

  test('waits for the details of the card, which would push everything down, but not for long', async () => {
    let answer = (_: unknown) => {};
    fakeServer({ [PRINT]: () => new Promise((resolve) => (answer = resolve)) });
    setCollection([row]);
    show(<Edit id={7} />);
    fireEvent.click(screen.getByText('Öffnen'));
    expect(await screen.findByText('Wird geladen …')).toBeTruthy();
    expect(screen.queryByRole('radio', { name: 'NM' })).toBe(null);
    await act(async () => answer(german));
    expect(await screen.findByRole('radio', { name: /Reverse Holo/ })).toBeTruthy();
    expect(screen.getByRole('radio', { name: 'NM' })).toBeTruthy();
  });

  test('is there without the details when they do not come', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    onTestFinished(() => void vi.useRealTimers());
    fakeServer({ [PRINT]: () => new Promise(() => {}) });
    setCollection([row]);
    show(<Edit id={7} />);
    fireEvent.click(screen.getByText('Öffnen'));
    expect(await screen.findByText('Wird geladen …')).toBeTruthy();
    act(() => void vi.advanceTimersByTime(1500));
    expect(screen.getByRole('radio', { name: 'NM' })).toBeTruthy();
    expect(screen.queryByRole('radio', { name: /Reverse Holo/ })).toBe(null);
  });

  test('of some pieces names their number and hides the quantity', async () => {
    const user = userEvent.setup();
    const server = fakeServer({ [PRINT]: german, 'PATCH /api/entries/7': result([row]) });
    setCollection([row]);
    show(<Edit id={7} />);
    const save = await openForm('Speichern');
    const part = screen.getByText('Gilt für').parentElement!;
    await user.click(within(part).getByRole('button', { name: 'Eins weniger' }));
    expect(screen.getByText('Die andere bleibt, wie sie ist.')).toBeTruthy();
    expect(screen.queryByLabelText('Stückzahl')).toBe(null);
    await user.click(screen.getByRole('radio', { name: 'PO' }));
    await user.click(save);
    await waitFor(() => expect(server.sent('PATCH /api/entries/7')).toHaveLength(1));
    expect(server.sent('PATCH /api/entries/7')[0]!.body).toEqual({ condition: 'PO', count: 3, seen: row.updatedAt });
  });

  test('of some pieces counts once after a lost answer', async () => {
    const user = userEvent.setup();
    const server = fakeServer({ [PRINT]: german, [PATCH]: () => new Response('Bad gateway', { status: 502 }) });
    const requests = vi.spyOn(globalThis, 'fetch');
    setCollection([row]);
    show(<Edit id={7} />);
    const save = await openForm('Speichern');
    const part = screen.getByText('Gilt für').parentElement!;
    await user.click(within(part).getByRole('button', { name: 'Eins weniger' }));
    await user.click(screen.getByRole('radio', { name: 'GD' }));
    await user.click(save);
    await screen.findByText(/nicht bereit/);
    // It had arrived. The entry has one piece less by now, and the server would refuse a new change.
    const stored = [{ ...row, quantity: 1, updatedAt: '2026-12-29T18:00:00.000Z' }, sampleRow({ id: 8, quantity: 3 })];
    act(() => setCollection(stored));
    server.on(PATCH, result(stored));
    lookAround();
    await user.click(save);
    expect(await screen.findByText('3 von 4 geändert')).toBeTruthy();
    const sent = requests.mock.calls.filter(([, init]) => init?.method === 'PATCH').map(([, init]) => init!);
    const [first, again] = sent.map(({ headers, body }) => [new Headers(headers).get('idempotency-key'), body]);
    expect(first![0]).toBeTruthy();
    expect(again).toEqual(first);
  });

  test('comes back when it was closed before it was saved, but not when nothing was entered', async () => {
    const user = userEvent.setup();
    const server = fakeServer({ [PRINT]: german, [PATCH]: result([{ ...row, note: 'Vom Flohmarkt' }]) });
    setCollection([row]);
    show(<Edit id={7} />);
    await openForm('Speichern');
    act(() => router.closeSheet());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
    expect(screen.queryByText(/Änderungen nicht gespeichert/)).toBe(null);
    await openForm('Speichern');
    await user.type(screen.getByLabelText('Notiz'), 'Vom Flohmarkt');
    await user.click(screen.getAllByRole('button', { name: 'Eins weniger' }).at(-1)!);
    const save = await closeAndReturn('Speichern');
    expect(screen.getByText('Die andere bleibt, wie sie ist.')).toBeTruthy();
    await user.click(save);
    expect(await screen.findByText('3 von 4 geändert')).toBeTruthy();
    expect(server.sent(PATCH)[0]!.body).toEqual({ note: 'Vom Flohmarkt', count: 3, seen: row.updatedAt });
  });

  test('without a change sends nothing', async () => {
    const server = fakeServer({ [PRINT]: german });
    setCollection([row]);
    show(<Edit id={7} />);
    fireEvent.click(await openForm('Speichern'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));
    expect(server.calls.filter(({ method }) => method !== 'GET')).toEqual([]);
  });

  test('cannot be saved with an amount that is none, and says why', async () => {
    const user = userEvent.setup();
    fakeServer({ [PRINT]: german });
    setCollection([row]);
    show(<Edit id={7} />);
    const save = await openForm('Speichern');
    await user.clear(screen.getByLabelText('Bezahlt'));
    await user.type(screen.getByLabelText('Bezahlt'), 'drei');
    expect((save as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Kaufpreis, Lagerort und mehr' }));
    expect(screen.getByText(/Betrag wie 12,50/)).toBeTruthy();
  });
});
