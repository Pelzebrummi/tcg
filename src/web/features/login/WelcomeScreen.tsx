import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import type { Bootstrap, Credentials, SessionInfo } from '#shared/api.ts';
import { useAction } from '../../app/action.ts';
import { ApiFailure, api, messageOf } from '../../app/api.ts';
import { bootstrapQuery, queryClient } from '../../app/queries.ts';
import { Button } from '../../ui/Button.tsx';
import { Field, Fields, TextField } from '../../ui/fields.tsx';
import { goToNextField, goToProblem } from '../../ui/form.ts';
import { Paper } from '../../ui/Paper.tsx';
import { ErrorState, Waiting } from '../../ui/states.tsx';
import css from './WelcomeScreen.module.css';

const sessionQuery = {
  queryKey: ['session'],
  queryFn: () => api.get<SessionInfo>('/api/session'),
};

const NOT_KEPT =
  'Die Anmeldung hat geklappt, aber dieser Browser hat sie nicht behalten. Erlaube Cookies für diese Adresse und versuche es noch einmal.';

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
  const [problem, setProblem] = useState<{ field: keyof Credentials; text: string } | null>(null);
  const [isBusy, run] = useAction();
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (problem) goToProblem(form.current);
  }, [problem]);

  const signIn = async () => {
    setProblem(null);
    try {
      const body: Credentials = { name, password };
      // While somebody types, the connection of the page has often been closed.
      await api.post<SessionInfo>(isNew ? '/api/setup' : '/api/login', body, { repeatable: true });
      // Asked for here, because the app takes this form off the screen while the query runs.
      queryClient.setQueryData(bootstrapQuery.queryKey, await api.get<Bootstrap>('/api/bootstrap'));
    } catch (error) {
      const isForgotten = error instanceof ApiFailure && error.code === 'login-required';
      setProblem({ field: 'password', text: isForgotten ? NOT_KEPT : messageOf(error) });
      // The account may exist by now, also when somebody else was faster.
      if (isNew) void queryClient.invalidateQueries({ queryKey: ['session'] });
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === '') setProblem({ field: 'name', text: 'Bitte gib deinen Namen ein.' });
    else if (password === '') setProblem({ field: 'password', text: 'Bitte gib dein Passwort ein.' });
    else void run(signIn);
  };
  const problemAt = (field: keyof Credentials) => (problem?.field === field ? problem.text : null);

  return (
    <main className={css.page}>
      <img className={css.icon} src="/icons/icon.svg" alt="" width={76} height={76} />
      <h1>{isNew ? 'Deine Kartei einrichten' : 'Kartei'}</h1>
      <p className={css.intro}>
        {isNew
          ? 'Lege dein Konto an. Es verwaltet die App und kann später weitere Konten anlegen.'
          : 'Melde dich an, um deine Sammlung zu sehen.'}
      </p>
      <form ref={form} onKeyDown={goToNextField} onSubmit={submit}>
        <Paper>
          <Fields bare>
            <Field label="Name" error={problemAt('name')}>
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
            <Field label="Passwort" note={isNew ? 'Mindestens 8 Zeichen.' : undefined} error={problemAt('password')}>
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
