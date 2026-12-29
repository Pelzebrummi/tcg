import { cardName } from '#shared/names.ts';
import { useCollection } from '../../app/queries.ts';
import { useSheet } from '../../app/router.ts';
import { Button } from '../../ui/Button.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { type EditRequest, EditSheet } from '../entry/EditSheet.tsx';

/** One entry of the collection. */
export default function EntryScreen({ id }: { id: string }) {
  const { rows } = useCollection();
  const row = rows.find((entry) => entry.id === Number(id));
  const edit = useSheet<EditRequest>('edit');
  return (
    <Screen title={row ? cardName(row) : 'Eintrag'} back={{ to: '/sammlung', label: 'Sammlung' }}>
      <Button kind="primary" wide onClick={() => edit.open({ id: Number(id) })}>
        Bearbeiten
      </Button>
      <EditSheet sheet={edit} />
    </Screen>
  );
}
