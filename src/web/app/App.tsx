import { useIsRestoring, useQuery } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useEffect } from 'react';
import WelcomeScreen from '../features/login/WelcomeScreen.tsx';
import { ErrorState, Waiting } from '../ui/states.tsx';
import { Toaster } from '../ui/Toaster.tsx';
import { ApiFailure, api, connection } from './api.ts';
import { bootstrapQuery, persistOptions, queryClient } from './queries.ts';
import { Shell } from './Shell.tsx';
import { useStore } from './store.ts';
import { applyTheme } from './theme.ts';

const refresh = () => void queryClient.invalidateQueries();

/** While the server cannot be reached, looks for it every few seconds. When it is back, everything is asked for anew. */
const useReconnect = () => {
  const isConnected = useStore(connection);
  useEffect(() => {
    if (isConnected) return;
    const look = () => {
      if (!document.hidden) api.get('/api/health', { timeout: 4000, repeatable: false }).then(refresh, () => {});
    };
    const timer = setInterval(look, 5000);
    addEventListener('online', look);
    return () => {
      clearInterval(timer);
      removeEventListener('online', look);
    };
  }, [isConnected]);
};

/** Shows the app with what is stored on the device, or asks for the account. */
const Gate = () => {
  useReconnect();
  const isRestoring = useIsRestoring();
  const { data, error, refetch } = useQuery(bootstrapQuery);
  const theme = data?.settings.theme;
  useEffect(() => {
    if (theme) applyTheme(theme);
  }, [theme]);

  if (data) return <Shell bootstrap={data} />;
  if (isRestoring) return null;
  if (error instanceof ApiFailure && error.status === 401) return <WelcomeScreen />;
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  return <Waiting text="Verbinde mit deiner Kartei …" />;
};

export const App = () => (
  // Every start asks the server for news, also when the stored data is only a moment old.
  <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions} onSuccess={refresh}>
    <Gate />
    <Toaster />
  </PersistQueryClientProvider>
);
