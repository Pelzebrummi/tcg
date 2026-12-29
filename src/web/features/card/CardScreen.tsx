import { useQuery } from '@tanstack/react-query';
import { cardName } from '#shared/names.ts';
import { printQuery } from '../../app/queries.ts';
import { useSheet } from '../../app/router.ts';
import { Button } from '../../ui/Button.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { AddSheet } from '../entry/AddSheet.tsx';
import type { AddRequest } from '../entry/draft.ts';

/** A card of the catalogue. */
export default function CardScreen({ printKey }: { printKey: string }) {
  const { data: print } = useQuery(printQuery(printKey));
  const add = useSheet<AddRequest>('add');
  return (
    <Screen title={print ? cardName(print) : 'Karte'} back={{ to: '/sammlung', label: 'Sammlung' }}>
      <Button kind="primary" wide onClick={() => add.open({ printKey })}>
        In die Sammlung
      </Button>
      <AddSheet sheet={add} />
    </Screen>
  );
}
