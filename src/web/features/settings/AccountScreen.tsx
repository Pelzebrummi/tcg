import { PlusIcon } from '@phosphor-icons/react/Plus';
import { useQuery } from '@tanstack/react-query';
import { useBootstrap } from '../../app/queries.ts';
import { useSheet } from '../../app/router.ts';
import { List, Row } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { ErrorState } from '../../ui/states.tsx';
import { type AccountRequest, AccountSheet } from './AccountSheet.tsx';
import { usersQuery } from './accounts.ts';
import { NewAccountSheet } from './NewAccountSheet.tsx';
import { PasswordSheet } from './PasswordSheet.tsx';
import css from './settings.module.css';

/** The accounts of other people. Only for administrators. */
const OtherAccounts = () => {
  const { user } = useBootstrap();
  const { data: users, error, refetch } = useQuery(usersQuery);
  const create = useSheet('new-account');
  const edit = useSheet<AccountRequest>('account');
  if (!users) return error && <ErrorState error={error} onRetry={() => void refetch()} />;
  return (
    <Paper title="Weitere Konten">
      <List>
        {users
          .filter(({ id }) => id !== user.id)
          .map(({ id, name }) => (
            <Row key={id} title={name} onClick={() => edit.open({ id, name })} caret />
          ))}
        <Row
          leading={<PlusIcon className={css.action} size={20} weight="bold" aria-hidden />}
          title={<span className={css.action}>Konto anlegen</span>}
          onClick={() => create.open(undefined)}
        />
      </List>
      <p className={css.note}>Jedes Konto hat seine eigene Sammlung. Niemand sieht die Karten der anderen.</p>
      <NewAccountSheet sheet={create} />
      <AccountSheet sheet={edit} />
    </Paper>
  );
};

/** Name and password, and for administrators the other accounts of this server. */
export default function AccountScreen() {
  const { user } = useBootstrap();
  const password = useSheet('password');
  return (
    <Screen title="Konto" back={{ to: '/mehr', label: 'Mehr' }} width="reading">
      <Paper title={user.name}>
        <List>
          <Row title="Passwort ändern" onClick={() => password.open(undefined)} caret />
        </List>
        {user.admin && (
          <p className={css.note}>
            Das ist das Hauptkonto. Es legt andere Konten an und kann die Aufgaben des Servers starten.
          </p>
        )}
      </Paper>
      {user.admin && <OtherAccounts />}
      <PasswordSheet sheet={password} />
    </Screen>
  );
}
