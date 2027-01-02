import { CardsIcon } from '@phosphor-icons/react/Cards';
import { useQuery } from '@tanstack/react-query';
import type { JobState, Status } from '#shared/api.ts';
import { cardsText } from '#shared/counts.ts';
import { statusQuery, useGames } from '../../app/queries.ts';
import { router } from '../../app/router.ts';
import { Button } from '../../ui/Button.tsx';
import { List, Row } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { EmptyState } from '../../ui/states.tsx';
import { ScanButton } from '../scan/ScanButton.tsx';

const percent = new Intl.NumberFormat('de-DE', { style: 'percent' });

interface Step {
  id: string;
  title: string;
  state: string;
  isDone: boolean;
}

const FAILED = 'fehlgeschlagen';
const READY = 'bereit';

/** How far something is that is not there yet. */
const progressOf = (job: JobState | undefined): string => {
  if (job?.state === 'failed') return job.message ?? FAILED;
  if (job?.state === 'waiting') return 'wartet';
  return typeof job?.progress === 'number' ? `wird geladen ${percent.format(job.progress)}` : 'wird geladen';
};

/** What went wrong matters more than what runs, and that more than what waits. */
const mostTelling = (jobs: readonly JobState[]): JobState | undefined =>
  jobs.find(({ state }) => state === 'failed') ?? jobs.find(({ state }) => state === 'running') ?? jobs[0];

/** What the server still has to fetch after the installation, in the order in which it does. */
const stepsOf = ({ games, jobs, recognition }: Status, names: ReadonlyMap<string, string>): Step[] => {
  const jobOf = (id: string) => jobs.find((job) => job.id === id);
  // A game without prices has a job that is done and still no day.
  const openPrices = games.flatMap(({ id, priceDay }) => {
    const job = priceDay ? undefined : jobOf(`prices:${id}`);
    return job && job.state !== 'done' ? job : [];
  });
  const isReady = recognition.state === 'ready';
  return [
    ...games.map(({ id, prints }) => ({
      id,
      title: `Karten für ${names.get(id) ?? id}`,
      state: prints > 0 ? cardsText(prints) : progressOf(jobOf(`catalog:${id}`)),
      isDone: prints > 0,
    })),
    {
      id: 'prices',
      title: 'Preise',
      state: openPrices.length > 0 ? progressOf(mostTelling(openPrices)) : READY,
      isDone: openPrices.length === 0,
    },
    {
      id: 'recognition',
      title: 'Kartenerkennung',
      state: isReady
        ? READY
        : recognition.state === 'failed'
          ? (recognition.message ?? FAILED)
          : progressOf(jobOf('assets')),
      isDone: isReady,
    },
  ];
};

/** The overview of an empty collection. Right after the installation it also shows what is still being fetched. */
export const FirstSteps = () => {
  const games = useGames();
  const names = new Map(games.map(({ id, name }) => [id, name]));
  const { data: status } = useQuery({
    ...statusQuery,
    refetchInterval: ({ state }) =>
      state.data && stepsOf(state.data, names).every(({ isDone }) => isDone) ? false : 2000,
  });
  const steps = status ? stepsOf(status, names) : [];
  return (
    <>
      <EmptyState
        icon={<CardsIcon size={44} />}
        title="Noch keine Karten"
        text="Fotografiere deine erste Karte. Nach deiner Bestätigung steht sie mit ihrem Preis in der Sammlung. Displays, Trainer-Boxen und andere versiegelte Produkte findest du über die Suche."
        action={
          <>
            <ScanButton />
            <Button kind="plain" onClick={() => router.push('/suchen')}>
              Ohne Foto suchen
            </Button>
          </>
        }
      />
      {steps.some(({ isDone }) => !isDone) && (
        <Paper title="Wird eingerichtet">
          <List>
            {steps.map(({ id, title, state }) => (
              <Row key={id} title={title} value={state} />
            ))}
          </List>
        </Paper>
      )}
    </>
  );
};
