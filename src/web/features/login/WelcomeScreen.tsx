import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import type { Credentials, SessionInfo } from '#shared/api.ts';
import { api, messageOf } from '../../app/api.ts';
import { bootstrapQuery, queryClient } from '../../app/queries.ts';
import { Button } from '../../ui/Button.tsx';
import { Field, Fields, TextField } from '../../ui/fields.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { ErrorState, Waiting } from '../../ui/states.tsx';
import css from './WelcomeScreen.module.css';

const sessionQuery = {
  queryKey: ['session'],
  queryFn: () => api.get<SessionInfo>('/api/session'),
};

/** Sign-in, and on a new server the form for the first account. */
const WelcomeScreen = () => {
  const { data, error, refetch } = useQuery(sessionQuery);
  if (error) return <ErrorState error={error} onRetry={() => void refetch()} />;
  if (!data) return <Waiting />;
  return <AccountForm isNew={data.state === 'setup'} />;
};

const AccountForm = ({ isNew }: { isNew: boolean }) => {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [isBusy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === '' || password === '') {
      setProblem('Bitte gib Namen und Passwort ein.');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const body: Credentials = { name, password };
      await api.post<SessionInfo>(isNew ? '/api/setup' : '/api/login', body);
      await queryClient.refetchQueries({ queryKey: bootstrapQuery.queryKey });
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(false);
      // Somebody else may have created the first account in the meantime.
      if (isNew) void queryClient.invalidateQueries({ queryKey: ['session'] });
    }
  };

  return (
    <main className={css.page}>
      <img className={css.icon} src="/icons/icon.svg" alt="" width={76} height={76} />
      <h1>{isNew ? 'Deine Kartei einrichten' : 'Kartei'}</h1>
      <p className={css.intro}>
        {isNew
          ? 'Lege dein Konto an. Es verwaltet die App und kann später weitere Konten anlegen.'
          : 'Melde dich an, um deine Sammlung zu sehen.'}
      </p>
      <form onSubmit={submit}>
        <Paper>
          <Fields bare>
            <Field label="Name">
              <TextField
                value={name}
                onChange={setName}
                name="username"
                autoComplete="username"
                autoCapitalize="words"
                enterKeyHint="next"
                maxLength={40}
              />
            </Field>
            <Field label="Passwort" note={isNew ? 'Mindestens 8 Zeichen.' : undefined} error={problem}>
              <TextField
                value={password}
                onChange={setPassword}
                type="password"
                name="password"
                autoComplete={isNew ? 'new-password' : 'current-password'}
                enterKeyHint="go"
              />
            </Field>
          </Fields>
        </Paper>
        <Button type="submit" kind="primary" wide busy={isBusy}>
          {isNew ? 'Konto anlegen' : 'Anmelden'}
        </Button>
      </form>
    </main>
  );
};

export default WelcomeScreen;
