import { screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
import type { GameMeta } from '#shared/game.ts';
import { bootstrap, show } from '../../testing.tsx';
import SourcesScreen from './SourcesScreen.tsx';

test('every game names its sources with links and its notice', () => {
  const game = {
    ...bootstrap.games[0]!,
    id: 'neu',
    name: 'Ein neues Spiel',
    attribution: [{ label: 'Kartendaten: Beispiel (CC BY 4.0)', url: 'https://www.example.com/cards' }],
    notice: 'Steht in keiner Verbindung zum Verlag.',
  };
  show(<SourcesScreen />, { games: [...bootstrap.games, game] });
  const card = within(screen.getByRole('heading', { name: 'Ein neues Spiel' }).closest('section')!);
  expect(card.getByText('Steht in keiner Verbindung zum Verlag.')).toBeTruthy();
  const link = card.getByRole<HTMLAnchorElement>('link', { name: /Beispiel \(CC BY 4\.0\)/ });
  expect(link.href).toBe('https://www.example.com/cards');
  // Leaves the app open, and does not tell the other page where this server is.
  expect(link.target).toBe('_blank');
  expect(link.rel).toBe('noreferrer');
});

const requests = () => within(screen.getByRole('heading', { name: 'Was nach außen geht' }).closest('section')!);

test('lists what the server fetches for every game, with one row for each address', () => {
  const [first, second] = bootstrap.games;
  const lists = { host: 'preise.example.com', about: 'Die Preislisten.' };
  show(<SourcesScreen />, {
    games: [
      { ...first!, requests: [{ host: 'karten.example.com', about: 'Pokémon-Karten.' }, lists] },
      { ...second!, requests: [{ host: 'karten.example.com', about: 'Cyberpunk-Karten.' }, lists] },
    ],
  });
  expect(requests().getByText('karten.example.com').nextSibling?.textContent).toBe('Pokémon-Karten. Cyberpunk-Karten.');
  expect(requests().getByText('preise.example.com').nextSibling?.textContent).toBe('Die Preislisten.');
});

test('names every address in the code of the server and no other', () => {
  const games = import.meta.glob<GameMeta>('../../../games/*/meta.ts', { eager: true, import: 'meta' });
  // What stands in meta.ts are links, which the browser of the reader opens.
  const files = import.meta.glob<string>(
    ['../../../{games,server}/**/*.ts', '!../../../games/*/meta.ts', '!../../../**/*.test.ts'],
    { eager: true, import: 'default', query: '?raw' },
  );
  const links = new Set(['www.cardmarket.com', 'www.tcgplayer.com']);
  const code = Object.values(files).join('\n');
  const hosts = new Set([...code.matchAll(/https:\/\/([\w.-]+)/g)].map(([, host]) => host!)).difference(links);
  show(<SourcesScreen />, { games: Object.values(games) });
  for (const host of hosts) expect(requests().getByText(host)).toBeTruthy();
  expect(requests().getAllByRole('listitem')).toHaveLength(hosts.size);
});

test('names what the licences of the recognition ask for', () => {
  show(<SourcesScreen />);
  expect(screen.getByRole('link', { name: /Built with DINOv3/ })).toBeTruthy();
  expect(screen.getByRole('link', { name: /PP.OCR.*Apache License 2\.0/ })).toBeTruthy();
});
