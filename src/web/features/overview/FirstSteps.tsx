import { CameraIcon } from '@phosphor-icons/react/Camera';
import { CardsIcon } from '@phosphor-icons/react/Cards';
import { useQuery } from '@tanstack/react-query';
import type { Status } from '#shared/api.ts';
import { statusQuery, useGames } from '../../app/queries.ts';
import { router } from '../../app/router.ts';
import { Button } from '../../ui/Button.tsx';
import { List, Row } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { EmptyState } from '../../ui/states.tsx';

const count = new Intl.NumberFormat('de-DE');
const percent = new Intl.NumberFormat('de-DE', { style: 'percent' });

interface Step {
  id: string;
  title: string;
  state: string;
  isDone: boolean;
}

/** What the server still has to fetch after the installation. */
const stepsOf = ({ games, jobs, recognition }: Status, names: ReadonlyMap<string, string>): Step[] => {
  const steps = games.map(({ id, prints }): Step => {
    const job = jobs.find((entry) => entry.id === `catalog:${id}`);
    const progress = job?.state === 'running' && job.progress !== null ? ` ${percent.format(job.progress)}` : '';
    const waiting = job?.state === 'failed' ? (job.message ?? 'fehlgeschlagen') : `wird geladen${progress}`;
    return {
      id,
      title: `Karten für ${names.get(id) ?? id}`,
      state: prints > 0 ? `${count.format(prints)} Karten` : waiting,
      isDone: prints > 0,
    };
  });
  const loading = recognition.progress === null ? '' : ` ${percent.format(recognition.progress)}`;
  steps.push({
    id: 'recognition',
    title: 'Kartenerkennung',
    state:
      recognition.state === 'ready'
        ? 'bereit'
        : recognition.state === 'failed'
          ? (recognition.message ?? 'fehlgeschlagen')
          : `wird geladen${loading}`,
    isDone: recognition.state === 'ready',
  });
  return steps;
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
        text="Fotografiere deine erste Karte. Nach deiner Bestätigung steht sie mit ihrem Preis in der Sammlung."
        action={
          <>
            <Button kind="primary" icon={<CameraIcon size={20} weight="fill" />} onClick={() => router.tab('/scannen')}>
              Karte scannen
            </Button>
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
