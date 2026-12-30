import { useAction } from '../../app/action.ts';
import { api } from '../../app/api.ts';
import { queryClient, statusQuery, useBootstrap } from '../../app/queries.ts';
import { Button } from '../../ui/Button.tsx';
import { List, Row } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Sheet, type SheetControl, SheetFooter } from '../../ui/Sheet.tsx';
import { JobProgress, Problem } from './JobRow.tsx';
import type { Job } from './jobs.ts';
import { shortState } from './jobs.ts';
import css from './settings.module.css';
import { momentWord } from './when.ts';

/** What a job does, how it went last, and for administrators the button that starts it. */
const JobDetails = ({ job }: { job: Job }) => {
  const { admin } = useBootstrap().user;
  const [isStarting, run] = useAction();
  const { id, about, result, state, problem } = job;
  const start = async () => {
    await api.post(`/api/jobs/${id}`, undefined, { repeatable: true });
    await queryClient.invalidateQueries({ queryKey: statusQuery.queryKey });
  };
  const isRunning = state?.state === 'running';
  const isWaiting = state?.state === 'waiting';
  return (
    <div className={css.sheet}>
      <p>{about}</p>
      <Paper>
        <List>
          <Row title="Stand" value={result} />
          {isRunning && (
            <Row
              title={state.message ?? 'Läuft'}
              value={shortState(job)}
              detail={<JobProgress value={state.progress} />}
            />
          )}
          {problem && (
            <Row
              title={<Problem text={problem} />}
              detail={
                state?.state === 'failed' && state.finishedAt
                  ? `Zuletzt versucht ${momentWord(state.finishedAt)}`
                  : undefined
              }
            />
          )}
          {state?.state === 'done' && state.finishedAt && (
            <Row title={state.message} detail={`Zuletzt ausgeführt ${momentWord(state.finishedAt)}`} />
          )}
        </List>
      </Paper>
      {admin && (
        <SheetFooter>
          <Button kind="primary" wide busy={isStarting} disabled={isRunning || isWaiting} onClick={() => run(start)}>
            {isRunning ? 'Läuft' : isWaiting ? 'Wartet' : 'Jetzt ausführen'}
          </Button>
        </SheetFooter>
      )}
    </div>
  );
};

/** `jobs` are current, the sheet only remembers which of them is open. */
export const JobSheet = ({ sheet, jobs }: { sheet: SheetControl<string>; jobs: readonly Job[] }) => {
  const find = (wanted: string) => jobs.find(({ id }) => id === wanted);
  return (
    <Sheet sheet={sheet} title={(id) => find(id)?.fullTitle ?? ''}>
      {(id) => {
        const job = find(id);
        return job && <JobDetails job={job} />;
      }}
    </Sheet>
  );
};
