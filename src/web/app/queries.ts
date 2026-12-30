import { focusManager, type Query, QueryClient, queryOptions, useQuery } from '@tanstack/react-query';
import type { PersistedClient, Persister, PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import { del, get, set } from 'idb-keyval';
import { createContext, useContext, useMemo } from 'react';
import type {
  Bootstrap,
  Collection,
  HistoryPoint,
  PriceHistory,
  SavedReport,
  ScanInfo,
  Settings,
  Status,
  ValueChange,
} from '#shared/api.ts';
import type { CollectionRow, PrintDetail } from '#shared/card.ts';
import type { Day } from '#shared/days.ts';
import type { GameMeta } from '#shared/game.ts';
import { api, send, withQuery } from './api.ts';
import { forgetScreens } from './memory.ts';
import { useStore } from './store.ts';
import { unansweredChanges, withChanges } from './unanswered.ts';

export const queryClient = new QueryClient({
  defaultOptions: {
    // A phone in the home network can reach the server without being "online", so requests are always tried.
    queries: { networkMode: 'always', retry: false, staleTime: 60_000, gcTime: 15 * 60_000 },
    mutations: { networkMode: 'always', retry: false },
  },
});

// A window on the desktop is visible all the time. Only the focus says that somebody comes back to it, perhaps from the
// phone.
focusManager.setEventListener((look) => {
  const listen = () => look();
  const events = ['visibilitychange', 'focus'];
  for (const event of events) addEventListener(event, listen);
  return () => {
    for (const event of events) removeEventListener(event, listen);
  };
});

// ---- What survives closing the app ---------------------------------------------------------------------------------

/** Queries with this mark are stored on the device, so the app starts with them and works without the server. */
const offline = { meta: { offline: true }, gcTime: Number.POSITIVE_INFINITY } as const;
const STORE = 'kartei-cache';

/** The storage of iOS sometimes never answers. Nobody waits for it longer than two seconds. */
export const inTime = <T>(answer: Promise<T>): Promise<T | undefined> =>
  Promise.race([answer, new Promise<undefined>((resolve) => setTimeout(resolve, 2000))]).catch(() => undefined);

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
      // An app without any data yet must not replace a copy that was only too slow to be read.
      if (client.clientState.queries.length === 0) return;
      latest = client;
      timer ??= setTimeout(write, delay);
    },
    restoreClient: () => inTime(get<PersistedClient>(STORE)),
    removeClient: () => {
      clearTimeout(timer);
      timer = undefined;
      latest = undefined;
      return inTime(del(STORE));
    },
  };
};

export const persister = createPersister();

export const persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> = {
  persister,
  maxAge: Number.POSITIVE_INFINITY,
  // A copy from before an update that changed the answers of the server is not read.
  buster: __DATA_SHAPE__,
  dehydrateOptions: {
    // A query whose refresh has failed counts as failed, but the data it still has is all the next start may get.
    shouldDehydrateQuery: (query) => query.meta?.offline === true && query.state.data !== undefined,
  },
};

/** Forgets everything about the person who was signed in. */
export const forgetEverything = async (): Promise<void> => {
  forgetScreens();
  queryClient.clear();
  await persister.removeClient();
  if ('caches' in window)
    for (const name of await caches.keys()) if (name.startsWith('kartei-')) await caches.delete(name);
  try {
    localStorage.clear();
  } catch {
    // Where storage is forbidden, nothing was stored.
  }
};

// ---- Queries -------------------------------------------------------------------------------------------------------

export const bootstrapQuery = queryOptions({
  queryKey: ['bootstrap'],
  queryFn: ({ signal }) => api.get<Bootstrap>('/api/bootstrap', { signal }),
  ...offline,
});

type StoredCollection = Collection & { etag: string | null };

/** What the server derives from the collection: the number of owned copies and the history of the value. */
export const isDerived = ({ queryKey }: Query): boolean =>
  ['print', 'search', 'sets', 'history'].includes(String(queryKey[0]));

export const collectionQuery = queryOptions({
  queryKey: ['collection'],
  queryFn: async ({ signal }): Promise<StoredCollection> => {
    const known = queryClient.getQueryData<StoredCollection>(['collection']);
    const headers = known?.etag ? { 'if-none-match': known.etag } : undefined;
    const asked = Date.now();
    const response = await send('GET', '/api/collection', { signal, headers, timeout: 60_000 });
    if (response.status === 304 && known) return known;
    if (headers) {
      // Changed elsewhere, and with it everything derived that was not asked for in the same moment.
      const predicate = (query: Query) => isDerived(query) && query.state.dataUpdatedAt < asked;
      void queryClient.invalidateQueries({ predicate }, { cancelRefetch: false });
    }
    return { ...((await response.json()) as Collection), etag: response.headers.get('etag') };
  },
  // Asking whether something has changed elsewhere costs next to nothing. After a change here the answer is everything.
  staleTime: ({ state }) => (state.data?.etag ? 5_000 : 60_000),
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

/** What has changed the value of the collection since a day. Out of date as soon as the history is. */
export const valueChangeQuery = (from: Day) =>
  queryOptions({
    queryKey: ['history', 'change', from],
    queryFn: ({ signal }) => api.get<ValueChange>(withQuery('/api/history/change', { from }), { signal }),
  });

/** Everything about one card of the catalogue. */
export const printQuery = (printKey: string) =>
  queryOptions({
    queryKey: ['print', printKey],
    queryFn: ({ signal }) => api.get<PrintDetail>(`/api/catalog/print?key=${encodeURIComponent(printKey)}`, { signal }),
    staleTime: 5 * 60_000,
  });

/** What a variant of a card was worth, oldest first: the days on which that changed, and the current price. */
export const priceHistoryQuery = (printKey: string, variantKey: string) =>
  queryOptions({
    queryKey: ['prices', printKey, variantKey],
    queryFn: async ({ signal }) => {
      const path = withQuery('/api/prices/history', { print: printKey, variant: variantKey });
      return (await api.get<PriceHistory>(path, { signal })).points;
    },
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
  languages: [],
  facets: [],
  categories: {},
  attribution: [],
  requests: [],
  notice: '',
});

/** Settings to change. Inner objects only need what changes, for example { factors: { on: true } }. */
export interface SettingsChange extends Partial<Omit<Settings, 'factors'>> {
  factors?: { on?: boolean; percent?: Partial<Settings['factors']['percent']> };
}

const withChange = (settings: Settings, { preferredLang, factors, ...rest }: SettingsChange): Settings => ({
  ...settings,
  ...rest,
  preferredLang: { ...settings.preferredLang, ...preferredLang },
  factors: { ...settings.factors, ...factors, percent: { ...settings.factors.percent, ...factors?.percent } },
});

/** What the server has said last, while it still owes answers to these changes. */
let confirmed: Settings | undefined;
const unanswered: SettingsChange[] = [];
let lastRequest: Promise<unknown> = Promise.resolve();

const showSettings = () => {
  // An older answer that is still on its way must not overwrite the change.
  void queryClient.cancelQueries({ queryKey: bootstrapQuery.queryKey });
  queryClient.setQueryData(
    bootstrapQuery.queryKey,
    (old) => old && { ...old, settings: unanswered.reduce(withChange, confirmed ?? old.settings) },
  );
};

/** Saves some settings. They count at once; if the server refuses them, they go back and the promise fails. */
export const saveSettings = async (change: SettingsChange): Promise<void> => {
  if (unanswered.length === 0) confirmed = queryClient.getQueryData(bootstrapQuery.queryKey)?.settings;
  unanswered.push(change);
  showSettings();
  // One after the other, so that the last choice is also the last one on the server.
  const request = lastRequest.then(() => api.patch<Settings>('/api/settings', change, { repeatable: true }));
  lastRequest = request.catch(() => {});
  try {
    confirmed = await request;
  } finally {
    unanswered.splice(unanswered.indexOf(change), 1);
    showSettings();
  }
  if (!change.factors) return;
  // Deductions change the value of the whole collection, and with it today's point of the history.
  void queryClient.invalidateQueries({ queryKey: ['history'] });
  await queryClient.invalidateQueries({ queryKey: collectionQuery.queryKey });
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
  const changes = useStore(unansweredChanges);
  return {
    rows: withChanges(data?.rows ?? NO_ROWS, changes),
    isLoaded: data !== undefined,
    error,
    updatedAt: dataUpdatedAt ? new Date(dataUpdatedAt) : null,
    reload: () => void refetch(),
  };
};
