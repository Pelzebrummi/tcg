import { cardName } from '#shared/names.ts';
import type { Stage, WaitingPhoto } from './waiting.ts';

const TITLES: Record<Exclude<Stage, 'sure'>, string> = {
  sending: 'Karte wird erkannt',
  unsent: 'Noch nicht gesendet',
  refused: 'Foto nicht angenommen',
  working: 'Karte wird erkannt',
  unsure: 'Nicht sicher erkannt',
  none: 'Keine passende Karte gefunden',
  failed: 'Karte nicht erkannt',
};

/** What a photo is called: the name of its card, or how far it is. */
export const titleOf = ({ stage, candidates }: WaitingPhoto): string =>
  stage === 'sure' ? cardName(candidates[0]!.print) : TITLES[stage];

/** What else there is to say about it. */
export const textOf = ({ stage, message, candidates }: WaitingPhoto): string | null => {
  if (stage === 'unsent')
    return message
      ? `${message} Das Foto wird gesendet, sobald es wieder geht.`
      : 'Das Foto wird gesendet, sobald Kartei wieder erreichbar ist.';
  if (stage === 'unsure') return `Vielleicht ${cardName(candidates[0]!.print)}`;
  if (stage === 'none') return 'Suche sie nach Name, Set oder Nummer.';
  return message;
};
