import { WarningIcon } from '@phosphor-icons/react/Warning';
import type { Status } from '#shared/api.ts';
import { piecesText } from '#shared/counts.ts';
import { useGames } from '../../app/queries.ts';
import { useSheet } from '../../app/router.ts';
import { List } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { ErrorState, Waiting } from '../../ui/states.tsx';
import { Danger } from './Danger.tsx';
import { DevicePaper } from './DevicePaper.tsx';
import { JobRow } from './JobRow.tsx';
import { JobSheet } from './JobSheet.tsx';
import { jobsOf } from './jobs.ts';
import css from './settings.module.css';
import { useStatus } from './useStatus.ts';

/** What the server has, what it is doing and what is wrong. */
const ServerPapers = ({ status }: { status: Status }) => {
  const { games, recognition, backup } = jobsOf(status, useGames());
  const sheet = useSheet<string>('job');
  return (
    <>
      {games.map(({ id, name, prints, products, jobs, notes }) => (
        <Paper key={id} title={name} aside={piecesText({ cards: prints, products })}>
          <List>
            {jobs.map((job) => (
              <JobRow key={job.id} job={job} onOpen={sheet.open} />
            ))}
          </List>
          {notes.map((note) => (
            <p key={note} className={css.note}>
              {note}
            </p>
          ))}
        </Paper>
      ))}
      <Paper title="Kartenerkennung">
        <List>
          {recognition.map((job) => (
            <JobRow key={job.id} job={job} onOpen={sheet.open} />
          ))}
        </List>
      </Paper>
      <Paper>
        <List>
          <JobRow job={backup} onOpen={sheet.open} />
        </List>
      </Paper>
      <JobSheet sheet={sheet} jobs={[...games.flatMap(({ jobs }) => jobs), ...recognition, backup]} />
    </>
  );
};

/** Catalogue, prices, recognition and backup on the server, and what works on this device. */
export default function StatusScreen() {
  const { data: status, error, refetch } = useStatus();
  return (
    <Screen title="Daten und Preise" back={{ to: '/mehr', label: 'Mehr' }}>
      <Danger />
      {status && status.warnings.length > 0 && (
        <ul className={css.warnings}>
          {status.warnings.map((warning) => (
            <li key={warning}>
              <WarningIcon size={20} weight="fill" aria-hidden />
              {warning}
            </li>
          ))}
        </ul>
      )}
      {!status && !error ? (
        <Waiting />
      ) : (
        <div className={css.columns}>
          <div className={css.column}>
            {status ? <ServerPapers status={status} /> : <ErrorState error={error} onRetry={() => void refetch()} />}
          </div>
          <DevicePaper serverVersion={status?.version ?? null} />
        </div>
      )}
    </Screen>
  );
}
