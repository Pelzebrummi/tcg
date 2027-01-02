import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test } from 'vitest';
import type { ScanCandidate, ScanInfo } from '#shared/api.ts';
import type { PrintDetail } from '#shared/card.ts';
import { sampleRow } from '#shared/report/sample.ts';
import { queryClient, scansQuery } from '../../app/queries.ts';
import { router } from '../../app/router.ts';
import { type Call, lookAround, samplePrint } from '../../testing.tsx';
import { CALM_MS } from './confirm.ts';
import { onPhone, openScan, sampleScan } from './testing.tsx';

const flame = samplePrint();
const water = samplePrint({ key: 'pokemon/german/testset/002', name: 'Wasserling', number: '002/100' });
const candidate = (print: PrintDetail, variantKey: string | null = null): ScanCandidate => {
  return { print, variantKey };
};
const scan = (id: string, changes: Partial<ScanInfo> = {}) => sampleScan({ id, ...changes });
const nothing: Partial<ScanInfo> = { certainty: 'none', lang: null, candidates: [] };

const open = async (scans: ScanInfo[], changes = {}) => {
  const server = await openScan(scans, changes);
  server.on('GET /api/catalog/print', ({ url }: { url: string }) =>
    url.includes(encodeURIComponent(water.key)) ? water : flame,
  );
  for (const [index, { id }] of scans.entries()) {
    server.on(`POST /api/scans/${id}/confirm`, ({ body }: Call) => {
      const { name } = body.printKey === water.key ? water : flame;
      return { changeId: index + 1, rows: [sampleRow({ id: index + 1, name })], removed: [] };
    });
    server.on(`DELETE /api/scans/${id}`, new Response(null, { status: 204 }));
  }
  const confirmed = (id: string) => server.sent(`POST /api/scans/${id}/confirm`).map(({ body }) => body);
  const undone = (changeId: number) => server.sent(`POST /api/changes/${changeId}/undo`);
  server.on('GET /api/scans', () => scans.filter(({ id }, index) => confirmed(id).length === undone(index + 1).length));
  return { ...server, confirmed };
};

let x = 0;
/** Taps a button where the finger has just been. */
const tapThere = async (name: string | RegExp) => {
  const target = await screen.findByRole('button', { name });
  await userEvent.pointer({ keys: '[MouseLeft]', target, coords: { clientX: x, clientY: 0 } });
};
/** Taps a button somewhere else. */
const tap = async (name: string | RegExp) => {
  x += 100;
  await tapThere(name);
};
const title = async (name: string) => within(await screen.findByRole('dialog', { name }));
const isClosed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBe(null));

describe('one photo', () => {
  test('a clear match is added once, however fast one taps, and can be taken back', async () => {
    const server = await open([scan('a', { candidates: [candidate(flame, 'reverse')] })]);
    await tap('Flammpfote');
    await title('Neue Karte');
    const save = screen.getByRole('button', { name: 'In die Sammlung' });
    act(() => {
      save.click();
      save.click();
    });
    await isClosed();
    expect(server.confirmed('a')).toHaveLength(1);
    expect(server.confirmed('a')[0]).toMatchObject({
      printKey: flame.key,
      variantKey: 'reverse',
      lang: 'de',
      condition: 'NM',
      quantity: 1,
    });
    server.on('POST /api/changes/1/undo', { changeId: 2, rows: [], removed: [1] });
    expect(screen.getByText('1 × Flammpfote hinzugefügt')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Flammpfote' })).toBe(null);
    await tap('Rückgängig');
    expect(server.sent('POST /api/changes/1/undo')).toHaveLength(1);
    expect(await screen.findByText('1 × Flammpfote entfernt, das Foto wartet wieder')).toBeTruthy();
    // Nobody has to wait for the next look at the list.
    expect(await screen.findByRole('button', { name: 'Flammpfote' })).toBeTruthy();
  });

  test('is added with what the recognition knows, also when the details of the card do not load', async () => {
    const server = await open([scan('a')]);
    server.on('GET /api/catalog/print', new Response(null, { status: 503 }));
    await tap('Flammpfote');
    await tap('In die Sammlung');
    await isClosed();
    expect(server.confirmed('a')).toMatchObject([{ printKey: flame.key, variantKey: 'normal' }]);
  });

  test('an unsure result starts with the cards to choose from, never with a filled-in form', async () => {
    const server = await open([
      scan('a', { certainty: 'unsure', candidates: [candidate(flame), candidate(water, 'reverse')] }),
    ]);
    expect(screen.queryByRole('button', { name: /übernehmen/ })).toBe(null);
    await tap('Nicht sicher erkannt');
    await title('Welche Karte ist es?');
    expect(screen.queryByRole('button', { name: 'In die Sammlung' })).toBe(null);
    await tap(/^Wasserling/);
    await title('Neue Karte');
    await tap('In die Sammlung');
    await isClosed();
    expect(server.confirmed('a')).toMatchObject([{ printKey: water.key, variantKey: 'reverse' }]);
  });

  test('the cards to choose from name the language that was read, where there are such copies', async () => {
    const english = (name: string, langs: string[]) => candidate(samplePrint({ key: name, name, lang: 'en', langs }));
    const candidates = [english('Feuerfuchs', ['en', 'de']), english('Wasserwolf', ['en'])];
    await open([scan('a', { certainty: 'unsure', lang: 'de', candidates })]);
    await tap('Nicht sicher erkannt');
    expect((await screen.findByRole('button', { name: /^Feuerfuchs/ })).textContent).toContain('Deutsch');
    expect(screen.getByRole('button', { name: /^Wasserwolf/ }).textContent).toContain('Englisch');
  });

  test('a wrong match leads to the other candidates', async () => {
    const server = await open([scan('a', { candidates: [candidate(flame), candidate(water)] })]);
    await tap('Flammpfote');
    await tap('Nicht die richtige?');
    const others = await title('Welche Karte ist es?');
    expect(others.queryByRole('button', { name: /^Flammpfote/ })).toBe(null);
    await tap(/^Wasserling/);
    await tap('In die Sammlung');
    await isClosed();
    expect(server.confirmed('a')).toMatchObject([{ printKey: water.key }]);
  });

  test('without a match the search opens, and a card without a place there is entered by hand', async () => {
    const server = await open([scan('a', nothing)]);
    server.on('GET /api/catalog/search', { total: 1, prints: [water] });
    await tap('Keine passende Karte gefunden');
    await title('Karte suchen');
    await userEvent.type(screen.getByRole('searchbox'), 'wasser');
    expect(await screen.findByRole('button', { name: /^Wasserling/ })).toBeTruthy();
    await userEvent.clear(screen.getByRole('searchbox'));
    await tap('Selbst eintragen');
    await title('Selbst eintragen');
    await userEvent.type(screen.getByLabelText('Name'), 'Sonderdruck');
    await tap('In die Sammlung');
    await isClosed();
    expect(server.confirmed('a')).toMatchObject([{ manual: { name: 'Sonderdruck' }, quantity: 1 }]);
    expect(server.confirmed('a')[0]).not.toHaveProperty('printKey');
  });

  test('what was photographed can also be entered as a product', async () => {
    const server = await open([scan('a', nothing)]);
    await tap('Keine passende Karte gefunden');
    await tap('Selbst eintragen');
    await userEvent.type(await screen.findByLabelText('Name'), 'Messe-Tin');
    await userEvent.click(screen.getByRole('radio', { name: 'Produkt' }));
    await userEvent.selectOptions(screen.getByLabelText('Produktart'), 'Tin');
    await tap('In die Sammlung');
    await isClosed();
    expect(server.confirmed('a')).toMatchObject([
      { manual: { name: 'Messe-Tin', product: 'tin' }, condition: 'SEALED' },
    ]);
  });

  test('the search is as it was after going back from a card that was not the right one', async () => {
    const server = await open([scan('a', nothing)]);
    server.on('GET /api/catalog/search', { total: 1, prints: [water] });
    await tap('Keine passende Karte gefunden');
    await title('Karte suchen');
    await userEvent.type(screen.getByRole('searchbox'), 'wasser');
    await tap(/^Wasserling/);
    await title('Neue Karte');
    await tap('Zurück');
    await title('Karte suchen');
    expect(screen.getByRole('searchbox')).toHaveProperty('value', 'wasser');
    expect(await screen.findByRole('button', { name: /^Wasserling/ })).toBeTruthy();
  });

  test('keeps what was already said about its card as long as it is not added', async () => {
    const server = await open([scan('a')]);
    await tap('Flammpfote');
    await userEvent.click(screen.getByRole('radio', { name: 'EX' }));
    await tap('Schließen');
    await isClosed();
    // As after a look into the collection.
    act(() => router.tab('/sammlung'));
    act(() => router.tab('/scannen'));
    await tap('Flammpfote');
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'EX' }).checked).toBe(true);
    await tap('In die Sammlung');
    await isClosed();
    expect(server.confirmed('a')).toMatchObject([{ condition: 'EX' }]);
  });

  test('keeps what was typed about a card the catalogue does not know', async () => {
    await open([scan('a', nothing)]);
    await tap('Keine passende Karte gefunden');
    await tap('Selbst eintragen');
    await userEvent.type(await screen.findByLabelText('Name'), 'Sonderdruck');
    await userEvent.click(screen.getByRole('radio', { name: 'EX' }));
    await tap('Zurück');
    await title('Karte suchen');
    await tap('Selbst eintragen');
    expect((await screen.findByLabelText<HTMLInputElement>('Name')).value).toBe('Sonderdruck');
    expect(screen.getByRole<HTMLInputElement>('radio', { name: 'EX' }).checked).toBe(true);
  });

  test('that could not be added keeps its form and can be added again', async () => {
    const server = await open([scan('a')]);
    const answer = { code: 'internal', message: 'Auf dem Server ist ein Fehler aufgetreten.' };
    server.on('POST /api/scans/a/confirm', new Response(JSON.stringify(answer), { status: 500 }));
    await tap('Flammpfote');
    await tap('Eins mehr');
    await tap('In die Sammlung');
    expect(await screen.findByText('Auf dem Server ist ein Fehler aufgetreten.')).toBeTruthy();
    server.on('POST /api/scans/a/confirm', { changeId: 1, rows: [sampleRow({ id: 1 })], removed: [] });
    await tap('In die Sammlung');
    await isClosed();
    expect(server.confirmed('a')).toMatchObject([{ quantity: 2 }, { quantity: 2 }]);
  });

  test.each([
    ['of the catalogue', {}, () => tap('Flammpfote')],
    [
      'entered by hand',
      nothing,
      async () => {
        await tap('Keine passende Karte gefunden');
        await tap('Selbst eintragen');
        await userEvent.type(await screen.findByLabelText('Name'), 'Sonderdruck');
      },
    ],
  ])('a card %s cannot be changed any more while it is being added', async (_which, changes, enter) => {
    const server = await open([scan('a', changes)]);
    server.on('POST /api/scans/a/confirm', () => new Promise(() => {}));
    await enter();
    const condition = await screen.findByRole('radio', { name: 'EX' });
    expect(condition.closest('[inert]')).toBe(null);
    await tap('In die Sammlung');
    await waitFor(() => expect(condition.closest('[inert]')).toBeTruthy());
    expect(server.confirmed('a')).toHaveLength(1);
  });

  describe('whose card was added although the answer got lost', () => {
    const lose = async () => {
      const server = await open([scan('a')]);
      server.on('POST /api/scans/a/confirm', () => {
        throw new TypeError('Failed to fetch');
      });
      await tap('Flammpfote');
      await tap('In die Sammlung');
      await screen.findByText(/^Kartei ist gerade nicht erreichbar/);
      server.on('POST /api/scans/a/confirm', { changeId: 1, rows: [sampleRow({ id: 1 })], removed: [] });
      server.on('POST /api/changes/1/undo', { changeId: 2, rows: [], removed: [1] });
      return server;
    };

    test('says so when the photo is missing from the list', async () => {
      const server = await lose();
      act(() => queryClient.setQueryData(scansQuery.queryKey, []));
      expect(await screen.findByText('1 × Flammpfote hinzugefügt')).toBeTruthy();
      await isClosed();
      const [first, ...others] = server.confirmed('a');
      expect(others).toEqual([first, first]);
      await tap('Rückgängig');
      expect(server.sent('POST /api/changes/1/undo')).toHaveLength(1);
    });

    test('is added as the form says now, not as it was before', async () => {
      const server = await lose();
      await tap('Eins mehr');
      await tap('In die Sammlung');
      await screen.findByText('2 × Flammpfote hinzugefügt');
      const sent = server.calls.filter(({ method }) => method === 'POST').slice(-3);
      expect(sent.map(({ url, body }) => [url, body?.quantity])).toEqual([
        ['/api/scans/a/confirm', 1],
        ['/api/changes/1/undo', undefined],
        ['/api/scans/a/confirm', 2],
      ]);
    });
  });

  const failed: Partial<ScanInfo> = {
    state: 'failed',
    certainty: null,
    candidates: [],
    message: 'Das Foto ist unscharf.',
  };
  test.each([
    ['that could not be recognised', 'Karte nicht erkannt', 'Das Foto ist unscharf.', failed],
    ['without a match', 'Keine passende Karte gefunden', 'Im Katalog gibt es keine Karte, die so aussieht.', nothing],
  ])('%s says why and can be tried again', async (_which, name, reason, changes) => {
    const server = await open([scan('a', changes)]);
    server.on('GET /api/catalog/search', { total: 1, prints: [water] });
    server.on('POST /api/scans/a/retry', scan('a', { state: 'waiting', certainty: null, candidates: [] }));
    server.on('GET /api/scans/a', scan('a'));
    await tap(name);
    expect((await screen.findByRole('dialog')).textContent).toContain(reason);
    await tap('Erneut versuchen');
    expect(await screen.findByRole('button', { name: 'In die Sammlung' })).toBeTruthy();
  });

  test('is only discarded after a question', async () => {
    const server = await open([scan('a')]);
    await tap('Flammpfote');
    await tap('Verwerfen');
    await title('Foto verwerfen?');
    await tap('Abbrechen');
    await title('Neue Karte');
    expect(server.sent('DELETE /api/scans/a')).toHaveLength(0);
    await tap('Verwerfen');
    await userEvent.click((await title('Foto verwerfen?')).getByRole('button', { name: 'Verwerfen' }));
    await isClosed();
    expect(server.sent('DELETE /api/scans/a')).toHaveLength(1);
  });

  test('without a match may just be a bad one, so it goes without a question until something is entered', async () => {
    const server = await open([scan('a', nothing)]);
    await tap('Keine passende Karte gefunden');
    await tap('Selbst eintragen');
    await tap('Verwerfen');
    await title('Foto verwerfen?');
    await tap('Abbrechen');
    await tap('Zurück');
    const page = await title('Karte suchen');
    expect(page.getByText(/verwirf das Foto und mach ein neues\.$/)).toBeTruthy();
    await tap('Verwerfen');
    await isClosed();
    expect(server.sent('DELETE /api/scans/a')).toHaveLength(1);
  });

  test('is not added by the second of two quick taps that was meant for something else', async () => {
    const server = await open([scan('a')]);
    await tap('Flammpfote');
    await tap('Verwerfen');
    await tap('Abbrechen');
    await title('Neue Karte');
    await tapThere('In die Sammlung');
    expect(server.confirmed('a')).toHaveLength(0);
    lookAround(CALM_MS);
    await tapThere('In die Sammlung');
    expect(server.confirmed('a')).toHaveLength(1);
  });

  test('that was finished on another device leaves the screen', async () => {
    await open([scan('a')]);
    await tap('Flammpfote');
    await title('Neue Karte');
    act(() => queryClient.setQueryData(scansQuery.queryKey, []));
    await isClosed();
  });
});

describe('several photos', () => {
  const two = [scan('a'), scan('b', { candidates: [candidate(water)] })];

  test('on the phone every photo is a matter of its own', async () => {
    onPhone();
    const server = await open(two);
    await tap('Flammpfote');
    await tap('In die Sammlung');
    await isClosed();
    expect(server.confirmed('a')).toHaveLength(1);
    expect(server.confirmed('b')).toHaveLength(0);
  });

  test('in series mode the next one follows, and a second quick tap does not count for it', async () => {
    onPhone();
    const server = await open(two, { seriesMode: true });
    await tap('Flammpfote');
    await tap('In die Sammlung');
    await screen.findByRole('heading', { name: 'Wasserling' });
    await tap('In die Sammlung');
    expect(server.confirmed('b')).toHaveLength(0);
    lookAround(CALM_MS);
    await tap('In die Sammlung');
    await isClosed();
    expect(server.confirmed('b')).toMatchObject([{ printKey: water.key }]);
  });

  test('taking a card back leaves the next one on the screen', async () => {
    onPhone();
    const server = await open(two, { seriesMode: true });
    await tap('Flammpfote');
    await tap('In die Sammlung');
    await screen.findByRole('heading', { name: 'Wasserling' });
    server.on('POST /api/changes/1/undo', { changeId: 3, rows: [], removed: [1] });
    await tap('Rückgängig');
    await waitFor(() => expect(queryClient.getQueryData(scansQuery.queryKey)).toHaveLength(2));
    expect(screen.getByRole('heading', { name: 'Wasserling' })).toBeTruthy();
  });

  test('on the desktop Enter confirms one after the other, but not when the key is held down', async () => {
    const server = await open(two);
    await tap('Flammpfote');
    await title('Neue Karte');
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Enter' });
    await screen.findByRole('heading', { name: 'Wasserling' });
    lookAround(CALM_MS);
    const save = screen.getByRole('button', { name: 'In die Sammlung' });
    expect(document.activeElement).toBe(save);
    expect(fireEvent.keyDown(save, { key: 'Enter', repeat: true })).toBe(false);
    await userEvent.keyboard('{Enter}');
    await isClosed();
    expect(server.confirmed('a')).toHaveLength(1);
    expect(server.confirmed('b')).toHaveLength(1);
  });

  test('clear matches are taken over from the list as they usually are, one tap for each', async () => {
    const server = await open([
      ...two,
      scan('c', { certainty: 'unsure', candidates: [candidate(flame), candidate(water)] }),
    ]);
    const accept = await screen.findAllByRole('button', { name: /übernehmen$/ });
    expect(accept).toHaveLength(2);
    await userEvent.click(accept[0]!);
    await screen.findByText('1 × Flammpfote hinzugefügt');
    expect(server.confirmed('a')).toMatchObject([{ variantKey: 'normal', condition: 'NM', quantity: 1, lang: 'de' }]);
    await tap('Wasserling übernehmen');
    expect(server.confirmed('b')).toHaveLength(0);
    lookAround(CALM_MS);
    await tap('Wasserling übernehmen');
    await screen.findByText('1 × Wasserling hinzugefügt');
    expect(server.confirmed('b')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Nicht sicher erkannt' })).toBeTruthy();
  });

  test('the list marks a price nobody should take at face value', async () => {
    const [normal] = flame.variants;
    const guessed = samplePrint({ variants: [{ ...normal!, price: { ...normal!.price, flags: ['estimate'] } }] });
    await open([scan('a', { candidates: [candidate(guessed)] }), scan('b')]);
    expect(await screen.findAllByText('Schätzung')).toHaveLength(1);
  });

  test('the list says that a card is already owned, also when it was added a moment ago', async () => {
    const owned = (print: PrintDetail, count: number) => ({ candidates: [candidate({ ...print, owned: count })] });
    const server = await open([scan('a'), scan('b'), scan('c', owned(water, 3))]);
    expect(await screen.findByText('Du hast schon 3 davon')).toBeTruthy();
    server.on('GET /api/scans', [scan('b', owned(flame, 1)), scan('c', owned(water, 3))]);
    await userEvent.click(screen.getAllByRole('button', { name: 'Flammpfote übernehmen' })[0]!);
    expect(await screen.findByText('Du hast schon eine davon')).toBeTruthy();
  });
});
