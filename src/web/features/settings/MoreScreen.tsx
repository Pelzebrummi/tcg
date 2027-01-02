import { BookOpenIcon } from '@phosphor-icons/react/BookOpen';
import { DatabaseIcon } from '@phosphor-icons/react/Database';
import { DeviceMobileIcon } from '@phosphor-icons/react/DeviceMobile';
import { FolderIcon } from '@phosphor-icons/react/Folder';
import { SlidersHorizontalIcon } from '@phosphor-icons/react/SlidersHorizontal';
import { UserCircleIcon } from '@phosphor-icons/react/UserCircle';
import { WarningIcon } from '@phosphor-icons/react/Warning';
import type { Status } from '#shared/api.ts';
import { CONDITION_NAMES } from '#shared/conditions.ts';
import type { GameMeta } from '#shared/game.ts';
import { useAction } from '../../app/action.ts';
import { connectPhone, hasLauncher, showFolders } from '../../app/launcher.ts';
import { useBootstrap } from '../../app/queries.ts';
import { useSheet } from '../../app/router.ts';
import { useStore } from '../../app/store.ts';
import { applyUpdate, updateReady } from '../../app/update.ts';
import { Button } from '../../ui/Button.tsx';
import { List, Row } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { ConfirmSheet } from '../../ui/Sheet.tsx';
import { outbox } from '../scan/outbox.ts';
import { versionText } from './device.ts';
import { jobsOf } from './jobs.ts';
import css from './settings.module.css';
import { signOut } from './signOut.ts';
import { isBusy, useStatus } from './useStatus.ts';
import { pricesFrom } from './when.ts';

const priceNews = ({ games, jobs }: Status): string =>
  jobs.some(isBusy) ? 'Wird gerade aktualisiert' : (pricesFrom(games) ?? 'Noch keine Preise');

/** How many things the page about data and prices has to say. */
const hintsOf = (status: Status, metas: readonly GameMeta[]): number => {
  const { games, recognition, backup } = jobsOf(status, metas);
  const jobs = [...games.flatMap((game) => game.jobs), ...recognition, backup];
  return (status.danger ? 1 : 0) + status.warnings.length + jobs.filter(({ problem }) => problem).length;
};

const Hints = ({ count }: { count: number }) => (
  <span className={css.hints}>
    <WarningIcon size={16} weight="fill" aria-hidden />
    {count === 1 ? '1 Hinweis' : `${count} Hinweise`}
  </span>
);

const unsentWarning = (count: number): string =>
  count === 1
    ? 'Ein Foto ist noch nicht auf dem Server und geht verloren. '
    : `${count} Fotos sind noch nicht auf dem Server und gehen verloren. `;

/** Leads to everything around the collection. */
export default function MoreScreen() {
  const { user, settings, games } = useBootstrap();
  const { data: status, error } = useStatus();
  const hasUpdate = useStore(updateReady);
  const leave = useSheet('sign-out');
  const [isLeaving, run] = useAction();
  const unsent = useStore(outbox).length;
  const hints = status ? hintsOf(status, games) : 0;
  return (
    <Screen title="Mehr" width="reading">
      {hasUpdate && (
        <Paper>
          <List>
            <Row
              title="Eine neue Version ist bereit"
              value={<span className={css.action}>Neu laden</span>}
              onClick={applyUpdate}
            />
          </List>
        </Paper>
      )}
      <Paper>
        <List>
          <Row
            leading={<DatabaseIcon size={24} aria-hidden />}
            title="Daten und Preise"
            // An empty line keeps the place until the server has answered.
            detail={status ? priceNews(status) : error ? 'Der Server antwortet gerade nicht' : '\u00a0'}
            value={hints > 0 ? <Hints count={hints} /> : undefined}
            to="/mehr/daten"
          />
          <Row
            leading={<SlidersHorizontalIcon size={24} aria-hidden />}
            title="Einstellungen"
            detail={`Neue Karten in ${CONDITION_NAMES[settings.defaultCondition]}, Abschläge ${settings.factors.on ? 'an' : 'aus'}`}
            to="/mehr/einstellungen"
          />
          {hasLauncher() && (
            <>
              <Row
                leading={<DeviceMobileIcon size={24} aria-hidden />}
                title="Handy verbinden"
                detail="Kartei im WLAN mit dem Handy öffnen"
                onClick={connectPhone}
              />
              <Row
                leading={<FolderIcon size={24} aria-hidden />}
                title="Ordner der Sammlung"
                detail="Wo Karten, Fotos und Sicherungen liegen"
                onClick={showFolders}
              />
            </>
          )}
          <Row
            leading={<UserCircleIcon size={24} aria-hidden />}
            title="Konto"
            detail={`Angemeldet als ${user.name}`}
            to="/mehr/konto"
          />
          <Row
            leading={<BookOpenIcon size={24} aria-hidden />}
            title="Quellen und Hinweise"
            detail="Woher Karten und Preise kommen"
            to="/mehr/quellen"
          />
        </List>
      </Paper>
      <div className={css.leave}>
        <Button wide busy={isLeaving} onClick={() => leave.open(undefined)}>
          Abmelden
        </Button>
        <p>Kartei {versionText(__VERSION__)}</p>
      </div>
      <ConfirmSheet
        sheet={leave}
        title="Von diesem Gerät abmelden?"
        text={`${unsent > 0 ? unsentWarning(unsent) : ''}Die Kopie deiner Sammlung wird von diesem Gerät gelöscht. Auf dem Server bleibt alles, wie es ist.`}
        confirm="Abmelden"
        danger={unsent > 0}
        onConfirm={() => run(signOut)}
      />
    </Screen>
  );
}
