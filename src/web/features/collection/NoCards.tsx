import { CardsIcon } from '@phosphor-icons/react/Cards';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/MagnifyingGlass';
import type { Kind } from '#shared/products.ts';
import { router } from '../../app/router.ts';
import { Button } from '../../ui/Button.tsx';
import { EmptyState } from '../../ui/states.tsx';
import { ScanButton } from '../scan/ScanButton.tsx';

/** The collection before the first card. */
export const EmptyCollection = () => (
  <EmptyState
    icon={<CardsIcon size={44} />}
    title="Noch keine Karten"
    text="Hier steht bald deine ganze Sammlung, nach Sets geordnet und mit ihrem Wert. Fotografiere deine Karten oder suche sie im Katalog. Displays, Trainer-Boxen und andere versiegelte Produkte findest du über die Suche."
    action={
      <>
        <ScanButton />
        <Button kind="plain" onClick={() => router.push('/suchen')}>
          Ohne Foto suchen
        </Button>
      </>
    }
  />
);

const WORDS: Record<Kind | 'both', { title: string; none: string; fits: string }> = {
  card: {
    title: 'Keine Karte gefunden',
    none: 'keine Karte',
    fits: 'Auf diese Filter passt keine Karte deiner Sammlung.',
  },
  product: {
    title: 'Kein Produkt gefunden',
    none: 'kein Produkt',
    fits: 'Auf diese Filter passt kein Produkt deiner Sammlung.',
  },
  both: { title: 'Nichts gefunden', none: 'nichts', fits: 'Auf diese Filter passt nichts in deiner Sammlung.' },
};

export interface NoHitsProps {
  search: string;
  hasFilters: boolean;
  /** What could have been found here, null for cards and products. */
  kind: Kind | null;
  onClear: () => void;
}

/** Search or filters have left nothing over. */
export const NoHits = ({ search, hasFilters, kind, onClear }: NoHitsProps) => {
  const { title, none, fits } = WORDS[kind ?? 'both'];
  const text = search.trim();
  if (text === '') {
    return (
      <EmptyState
        icon={<MagnifyingGlassIcon size={40} />}
        title={title}
        text={hasFilters ? fits : `In deiner Sammlung ist noch ${none}.`}
        action={<Button onClick={onClear}>{hasFilters ? 'Filter entfernen' : 'Alles zeigen'}</Button>}
      />
    );
  }
  return (
    <EmptyState
      icon={<MagnifyingGlassIcon size={40} />}
      title={title}
      text={`Zu „${text}“ ${hasFilters ? 'und diesen Filtern ' : ''}gibt es in deiner Sammlung ${none}.`}
      action={<Button onClick={onClear}>{hasFilters ? 'Suche und Filter entfernen' : 'Suche leeren'}</Button>}
    />
  );
};
