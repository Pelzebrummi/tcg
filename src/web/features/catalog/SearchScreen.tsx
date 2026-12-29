import { PencilSimpleIcon } from '@phosphor-icons/react/PencilSimple';
import { useEffect, useRef } from 'react';
import type { PrintSummary } from '#shared/card.ts';
import { fold } from '#shared/text.ts';
import { cardPath, router, useSheet } from '../../app/router.ts';
import { usePreference, useWide } from '../../app/screen.ts';
import { useBack } from '../../app/useBack.ts';
import { Button } from '../../ui/Button.tsx';
import { AddSheet } from '../entry/AddSheet.tsx';
import type { AddRequest } from '../entry/draft.ts';
import { enterByHand } from './manual.ts';
import { SearchFrame } from './SearchFrame.tsx';
import { SearchStart } from './SearchStart.tsx';
import { useKeptCardSearch } from './search.ts';

const RECENT = 6;

/** Finds a card of the catalogue by name, set or number and adds it. */
export default function SearchScreen() {
  const back = useBack();
  const wide = useWide();
  const search = useKeptCardSearch();
  const [recent, setRecent] = usePreference<string[]>('recent-searches', []);
  const add = useSheet<AddRequest>('add');
  const field = useRef<HTMLInputElement>(null);
  const isAdded = useRef(false);
  const { q, game, lang } = search.wish;
  const text = q.trim();

  /** Only searches that led to a card are worth remembering. */
  const remember = () => setRecent([text, ...recent.filter((other) => fold(other) !== fold(text))].slice(0, RECENT));
  const openCard = ({ key }: PrintSummary) => {
    remember();
    router.push(cardPath(key));
  };
  const openForm = ({ key }: PrintSummary) => {
    if (add.isOpen) return;
    remember();
    add.open({ printKey: key, lang: lang || null });
  };

  useEffect(() => {
    if (add.isOpen || !isAdded.current) return;
    isAdded.current = false;
    // On the phone the keyboard would cover the results.
    if (!wide) return;
    field.current?.focus({ preventScroll: true });
    field.current?.select();
  }, [add.isOpen, wide]);

  return (
    <SearchFrame
      title="Karte hinzufügen"
      back={back}
      search={search}
      field={field}
      start={<SearchStart recent={recent} onSearch={(next) => search.change({ q: next })} />}
      onPick={openCard}
      onAdd={openForm}
      otherwise={
        <Button
          icon={<PencilSimpleIcon size={18} weight="bold" aria-hidden />}
          onClick={() => enterByHand({ name: text, ...(game && { game }) })}
        >
          Selbst eintragen
        </Button>
      }
    >
      <AddSheet
        sheet={add}
        known={search.prints?.find(({ key }) => key === add.data?.printKey)}
        autoFocus={wide}
        onAdded={() => {
          isAdded.current = true;
        }}
      />
    </SearchFrame>
  );
}
