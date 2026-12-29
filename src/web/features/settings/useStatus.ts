import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import type { JobState, Status } from '#shared/api.ts';
import { queryClient, statusQuery } from '../../app/queries.ts';

export const isBusy = ({ state }: JobState): boolean => state === 'waiting' || state === 'running';
const hasWork = (status: Status | undefined) => status?.jobs.some(isBusy) ?? false;

/** What the server is doing. Asks again and again only while a job runs or waits. */
export const useStatus = () => {
  const status = useQuery({ ...statusQuery, refetchInterval: ({ state }) => hasWork(state.data) && 2000 });
  const working = hasWork(status.data);
  const wasWorking = useRef(false);
  useEffect(() => {
    // New prices and cards change nearly everything on screen.
    if (wasWorking.current && !working)
      void queryClient.invalidateQueries({ predicate: ({ queryKey }) => queryKey[0] !== statusQuery.queryKey[0] });
    wasWorking.current = working;
  }, [working]);
  return status;
};
