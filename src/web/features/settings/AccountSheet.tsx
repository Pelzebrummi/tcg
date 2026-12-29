import { useState } from 'react';
import { Field, Fields, TextField } from '../../ui/fields.tsx';
import { List, Row } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Sheet, type SheetControl } from '../../ui/Sheet.tsx';
import { deleteUser, isSameName, passwordProblem, resetPassword } from './accounts.ts';
import { SheetForm, useSubmit } from './SheetForm.tsx';
import css from './settings.module.css';

export interface AccountRequest {
  id: number;
  name: string;
  /** What to do with the account. Without it the sheet offers both. */
  page?: 'password' | 'delete';
}
interface PageProps {
  account: AccountRequest;
  close: () => void;
}

const ResetForm = ({ account: { id, name }, close }: PageProps) => {
  const [next, setNext] = useState('');
  const form = useSubmit(close);
  const problem = passwordProblem(next);
  const save = () => form.submit(!problem, () => resetPassword(id, { next }), `Neues Passwort für ${name} gespeichert`);
  return (
    <SheetForm form={form} action="Speichern" onSubmit={save}>
      <p>{name} wird auf allen Geräten abgemeldet und braucht dann das neue Passwort.</p>
      <Fields>
        <Field label="Neues Passwort" note="Mindestens 8 Zeichen." error={form.attempt && problem} stacked>
          {/* Readable, because it has to be passed on. */}
          <TextField value={next} onChange={setNext} autoCapitalize="none" maxLength={200} />
        </Field>
      </Fields>
    </SheetForm>
  );
};

const DeleteForm = ({ account: { id, name }, close }: PageProps) => {
  const [typed, setTyped] = useState('');
  const form = useSubmit(close);
  const remove = () => form.submit(true, () => deleteUser(id), `Konto von ${name} gelöscht`);
  return (
    <SheetForm form={form} action="Endgültig löschen" danger disabled={!isSameName(typed, name)} onSubmit={remove}>
      <p>
        Die ganze Sammlung von {name} wird endgültig gelöscht, dazu alle Fotos, Kaufpreise und Auswertungen. Das lässt
        sich nicht rückgängig machen. Die Sicherungen auf dem Server enthalten die Daten noch, bis neuere sie ersetzt
        haben.
      </p>
      <Fields>
        <Field label={`Tippe zur Bestätigung „${name}“ ein.`} stacked>
          <TextField value={typed} onChange={setTyped} autoCapitalize="words" />
        </Field>
      </Fields>
    </SheetForm>
  );
};

const TITLES = { password: 'Neues Passwort', delete: 'Konto löschen' };

/** What an administrator can do with the account of another person. */
export const AccountSheet = ({ sheet }: { sheet: SheetControl<AccountRequest> }) => (
  <Sheet sheet={sheet} title={({ name, page }) => (page ? TITLES[page] : name)} tall>
    {(account) =>
      account.page === 'password' ? (
        <ResetForm account={account} close={sheet.close} />
      ) : account.page === 'delete' ? (
        <DeleteForm account={account} close={sheet.close} />
      ) : (
        <Paper>
          <List>
            <Row title="Neues Passwort vergeben" onClick={() => sheet.open({ ...account, page: 'password' })} caret />
            <Row
              title={<span className={css.dangerous}>Konto löschen</span>}
              onClick={() => sheet.open({ ...account, page: 'delete' })}
              caret
            />
          </List>
        </Paper>
      )
    }
  </Sheet>
);
