import { WarningIcon } from '@phosphor-icons/react/Warning';
import { Row } from '../../ui/List.tsx';
import { Progress } from '../../ui/Progress.tsx';
import { type Job, shortState } from './jobs.ts';
import css from './settings.module.css';

/** A bar below the line that says what is being done. */
export const JobProgress = ({ value }: { value: number | null }) => (
  <span className={css.progress}>
    <Progress value={value ?? 0} />
  </span>
);

export const Problem = ({ text }: { text: string }) => (
  <span className={css.problem}>
    <WarningIcon size={16} weight="fill" aria-hidden />
    {text}
  </span>
);

/** A job of the server on the card it belongs to. */
export const JobRow = ({ job, onOpen }: { job: Job; onOpen: (id: string) => void }) => {
  const { id, title, state, problem } = job;
  const isRunning = state?.state === 'running';
  return (
    <Row
      title={title}
      value={shortState(job)}
      detail={
        isRunning ? (
          <>
            {state.message}
            <JobProgress value={state.progress} />
          </>
        ) : problem ? (
          <Problem text={problem} />
        ) : undefined
      }
      onClick={() => onOpen(id)}
      caret
    />
  );
};
