import { useIsRestoring, useQuery } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { useEffect } from 'react';
import WelcomeScreen from '../features/login/WelcomeScreen.tsx';
import { ErrorState, Waiting } from '../ui/states.tsx';
import { Toaster } from '../ui/Toaster.tsx';
import { ApiFailure } from './api.ts';
import { bootstrapQuery, persistOptions, queryClient } from './queries.ts';
import { Shell } from './Shell.tsx';
import { applyTheme } from './theme.ts';

/** Shows the app with what is stored on the device, or asks for the account. */
const Gate = () => {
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

/** Every start asks the server for news, also when the stored data is only a moment old. */
const refresh = () => void queryClient.invalidateQueries();

export const App = () => (
  <PersistQueryClientProvider client={queryClient} persistOptions={persistOptions} onSuccess={refresh}>
    <Gate />
    <Toaster />
  </PersistQueryClientProvider>
);
