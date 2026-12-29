import { useMemo } from 'react';
import { router } from '../../app/router.ts';
import { Button } from '../../ui/Button.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { EmptyState } from '../../ui/states.tsx';
import { readView } from './link.ts';
import { ReportScreen } from './ReportScreen.tsx';
import { StartScreen } from './StartScreen.tsx';

/** /auswertung and, with a view in the address, one report. */
export default function ReportsScreen({ view }: { view?: string }) {
  const known = useMemo(() => (view === undefined ? undefined : readView(view)), [view]);
  if (known) return <ReportScreen view={known} />;
  return known === null ? <Damaged /> : <StartScreen />;
}

const Damaged = () => (
  <Screen title="Auswertung" back={{ to: '/auswertung', label: 'Auswertung' }}>
    <EmptyState
      title="Diese Adresse ist unvollständig"
      text="Wahrscheinlich ist beim Kopieren ein Stück verloren gegangen. Deine gespeicherten Auswertungen sind davon nicht betroffen."
      action={<Button onClick={() => router.replace('/auswertung')}>Zu deinen Auswertungen</Button>}
    />
  </Screen>
);
