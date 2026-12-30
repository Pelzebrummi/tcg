import { MagnifyingGlassIcon } from '@phosphor-icons/react/MagnifyingGlass';
import { useCollection } from '../../app/queries.ts';
import { router } from '../../app/router.ts';
import { IconButton } from '../../ui/Button.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { ErrorState, Waiting } from '../../ui/states.tsx';
import { Danger } from '../settings/Danger.tsx';
import { Distribution } from './Distribution.tsx';
import { FirstSteps } from './FirstSteps.tsx';
import { Movers } from './Movers.tsx';
import css from './OverviewScreen.module.css';
import { ValuePaper } from './ValuePaper.tsx';

/** What the collection is worth, how that has changed and what it consists of. */
export default function OverviewScreen() {
  const { rows, isLoaded, error, reload } = useCollection();
  return (
    <Screen
      title="Übersicht"
      actions={
        <IconButton
          label="Karte suchen"
          icon={<MagnifyingGlassIcon size={24} />}
          onClick={() => router.push('/suchen')}
        />
      }
    >
      <Danger />
      {!isLoaded ? (
        error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : (
          <Waiting />
        )
      ) : rows.length === 0 ? (
        <FirstSteps />
      ) : (
        <div className={css.papers}>
          <ValuePaper rows={rows} />
          <Distribution rows={rows} />
          <Movers rows={rows} />
        </div>
      )}
    </Screen>
  );
}
