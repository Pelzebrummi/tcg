import { useGames } from '../../app/queries.ts';
import { EmptyState, type EmptyStateProps, Waiting } from '../../ui/states.tsx';
import { useStatus } from '../settings/useStatus.ts';

/** An empty search or list. Right after the installation the missing catalogue is the reason, and that is what it says. */
export const NoCards = ({ game, ...empty }: EmptyStateProps & { /** Empty for all games. */ game: string }) => {
  const games = useGames();
  const { data: status, isPending } = useStatus();
  if (isPending) return <Waiting />;
  const isMissing = (id: string) => status?.games.some((entry) => entry.id === id && entry.prints === 0);
  const missing = games.filter(({ id }) => (game === '' || id === game) && isMissing(id));
  if (missing.length === 0) return <EmptyState {...empty} />;
  const failure = (id: string) => status!.jobs.find((job) => job.id === `catalog:${id}` && job.state === 'failed');
  return (
    <EmptyState
      title="Der Katalog fehlt noch"
      text={missing
        .map(({ id, name }) => {
          const failed = failure(id);
          return failed
            ? `Die Karten für ${name} ließen sich nicht laden. ${failed.message ?? ''} Kartei versucht es später noch einmal.`
            : `Die Karten für ${name} werden noch geladen. Sobald sie da sind, stehen sie hier.`;
        })
        .join(' ')}
      // While it is still loading, nobody should type in what will be there in a minute.
      action={missing.some(({ id }) => failure(id)) && empty.action}
    />
  );
};
