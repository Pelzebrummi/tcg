import { screen, within } from '@testing-library/react';
import { expect, test } from 'vitest';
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

test('names what the licences of the recognition ask for', () => {
  show(<SourcesScreen />);
  expect(screen.getByRole('link', { name: /Built with DINOv3/ })).toBeTruthy();
  expect(screen.getByRole('link', { name: /PP.OCR.*Apache License 2\.0/ })).toBeTruthy();
});
