import { CardsIcon } from '@phosphor-icons/react/Cards';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/MagnifyingGlass';
import { router } from '../../app/router.ts';
import { Button } from '../../ui/Button.tsx';
import { EmptyState } from '../../ui/states.tsx';
import { ScanButton } from '../scan/ScanButton.tsx';

/** The collection before the first card. */
export const EmptyCollection = () => (
  <EmptyState
    icon={<CardsIcon size={44} />}
    title="Noch keine Karten"
    text="Hier steht bald deine ganze Sammlung, nach Sets geordnet und mit ihrem Wert. Fotografiere deine Karten oder suche sie im Katalog."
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

export interface NoHitsProps {
  search: string;
  hasFilters: boolean;
  onClear: () => void;
}

/** Search or filters have left nothing over. */
export const NoHits = ({ search, hasFilters, onClear }: NoHitsProps) => {
  const text = search.trim();
  return (
    <EmptyState
      icon={<MagnifyingGlassIcon size={40} />}
      title="Keine Karte gefunden"
      text={
        text === ''
          ? 'Auf diese Filter passt keine Karte deiner Sammlung.'
          : `Zu „${text}“ ${hasFilters ? 'und diesen Filtern ' : ''}gibt es in deiner Sammlung keine Karte.`
      }
      action={
        <Button onClick={onClear}>
          {text === '' ? 'Filter entfernen' : hasFilters ? 'Suche und Filter entfernen' : 'Suche leeren'}
        </Button>
      }
    />
  );
};
