import { QueryClient, queryOptions, useQuery } from '@tanstack/react-query';
import type { PersistedClient, Persister, PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import { del, get, set } from 'idb-keyval';
import { createContext, useContext, useMemo } from 'react';
import type { Bootstrap, Collection, HistoryPoint, SavedReport, ScanInfo, Settings, Status } from '#shared/api.ts';
import type { CollectionRow, PrintDetail } from '#shared/card.ts';
import type { GameMeta } from '#shared/game.ts';
import { api, send } from './api.ts';

export const queryClient = new QueryClient({
  defaultOptions: {
    // A phone in the home network can reach the server without being "online", so requests are always tried.
    queries: { networkMode: 'always', retry: false, staleTime: 60_000, gcTime: 15 * 60_000 },
    mutations: { networkMode: 'always', retry: false },
  },
});

// ---- What survives closing the app ---------------------------------------------------------------------------------

/** Queries with this mark are stored on the device, so the app starts with them and works without the server. */
const offline = { meta: { offline: true }, gcTime: Number.POSITIVE_INFINITY } as const;
const STORE = 'kartei-cache';

/** Writes at most every two seconds, because a large collection takes a moment to store. */
export const createPersister = (delay = 2000): Persister => {
  let latest: PersistedClient | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const write = () => {
    timer = undefined;
    // A full or forbidden storage only costs the offline copy.
    if (latest) set(STORE, latest).catch(() => {});
  };
  return {
    persistClient: (client) => {
      latest = client;
      timer ??= setTimeout(write, delay);
    },
    restoreClient: () => get<PersistedClient>(STORE).catch(() => undefined),
    removeClient: () => {
      clearTimeout(timer);
      timer = undefined;
      latest = undefined;
      return del(STORE).catch(() => {});
    },
  };
};

export const persister = createPersister();

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister,
  maxAge: Number.POSITIVE_INFINITY,
  // Raise the number when the shape of stored answers changes.
  buster: '1',
  dehydrateOptions: {
    shouldDehydrateQuery: (query) => query.meta?.offline === true && query.state.status === 'success',
  },
};

/** Forgets everything about the person who was signed in. */
export const forgetEverything = async (): Promise<void> => {
  queryClient.clear();
  await persister.removeClient();
  if ('caches' in window)
    for (const name of await caches.keys()) if (name.startsWith('kartei-')) await caches.delete(name);
};

// ---- Queries -------------------------------------------------------------------------------------------------------

export const bootstrapQuery = queryOptions({
  queryKey: ['bootstrap'],
  queryFn: ({ signal }) => api.get<Bootstrap>('/api/bootstrap', { signal }),
  ...offline,
});

type StoredCollection = Collection & { etag: string | null };

export const collectionQuery = queryOptions({
  queryKey: ['collection'],
  queryFn: async ({ signal }): Promise<StoredCollection> => {
    const known = queryClient.getQueryData<StoredCollection>(['collection']);
    const headers = known?.etag ? { 'if-none-match': known.etag } : undefined;
    const response = await send('GET', '/api/collection', { signal, headers, timeout: 60_000 });
    if (response.status === 304 && known) return known;
    return { ...((await response.json()) as Collection), etag: response.headers.get('etag') };
  },
  ...offline,
});

export const statusQuery = queryOptions({
  queryKey: ['status'],
  queryFn: ({ signal }) => api.get<Status>('/api/status', { signal }),
  staleTime: 5_000,
});

/** Value on every recorded day, of the whole collection or of some entries. */
export const historyQuery = (entryIds: number[] | null) =>
  queryOptions({
    queryKey: ['history', entryIds],
    queryFn: async ({ signal }) => {
      const body = { entryIds, from: null };
      return (await api.post<{ points: HistoryPoint[] }>('/api/history', body, { signal, repeatable: true })).points;
    },
    ...(entryIds === null ? offline : {}),
  });

/** Everything about one card of the catalogue. */
export const printQuery = (printKey: string) =>
  queryOptions({
    queryKey: ['print', printKey],
    queryFn: ({ signal }) => api.get<PrintDetail>(`/api/catalog/print?key=${encodeURIComponent(printKey)}`, { signal }),
    staleTime: 5 * 60_000,
  });

/** Photos that are not confirmed yet, oldest first. */
export const scansQuery = queryOptions({
  queryKey: ['scans'],
  queryFn: ({ signal }) => api.get<ScanInfo[]>('/api/scans', { signal }),
  staleTime: 5_000,
});

export const reportsQuery = queryOptions({
  queryKey: ['reports'],
  queryFn: ({ signal }) => api.get<SavedReport[]>('/api/reports', { signal }),
  ...offline,
});

// ---- Known everywhere inside the shell -----------------------------------------------------------------------------

export const BootstrapContext = createContext<Bootstrap | null>(null);

export const useBootstrap = (): Bootstrap => {
  const bootstrap = useContext(BootstrapContext);
  if (!bootstrap) throw new Error('useBootstrap needs the shell around it');
  return bootstrap;
};

export const useSettings = (): Settings => useBootstrap().settings;
export const useGames = (): GameMeta[] => useBootstrap().games;

/** The game with this id. For a game this version does not know, a plain stand-in. */
export const useGame = (id: string): GameMeta => {
  const games = useGames();
  return useMemo(() => games.find((game) => game.id === id) ?? unknownGame(id), [games, id]);
};

const unknownGame = (id: string): GameMeta => ({
  id,
  name: id,
  short: id,
  languages: [],
  facets: [],
  categories: {},
  attribution: [],
  notice: '',
});

/** Saves some settings. The answer carries all of them. */
export const saveSettings = async (changes: Partial<Settings>): Promise<void> => {
  const settings = await api.patch<Settings>('/api/settings', changes);
  queryClient.setQueryData(bootstrapQuery.queryKey, (old) => old && { ...old, settings });
  // Own prices and deductions change values of the whole collection.
  if (changes.factors) await queryClient.invalidateQueries({ queryKey: collectionQuery.queryKey });
};

const NO_ROWS: CollectionRow[] = [];

export interface CollectionState {
  rows: CollectionRow[];
  /** False until the first answer or offline copy is there. */
  isLoaded: boolean;
  error: Error | null;
  /** When the data came from the server. */
  updatedAt: Date | null;
  reload: () => void;
}

export const useCollection = (): CollectionState => {
  const { data, error, dataUpdatedAt, refetch } = useQuery(collectionQuery);
  return {
    rows: data?.rows ?? NO_ROWS,
    isLoaded: data !== undefined,
    error,
    updatedAt: dataUpdatedAt ? new Date(dataUpdatedAt) : null,
    reload: () => void refetch(),
  };
};
