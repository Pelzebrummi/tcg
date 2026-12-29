import { useState } from 'react';
import { useBootstrap } from '../../app/queries.ts';
import { Field, Fields, TextField } from '../../ui/fields.tsx';
import { Sheet, type SheetControl } from '../../ui/Sheet.tsx';
import { changePassword, passwordProblem } from './accounts.ts';
import { SheetForm, useSubmit } from './SheetForm.tsx';

const PasswordForm = ({ close }: { close: () => void }) => {
  const { user } = useBootstrap();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const form = useSubmit(close);
  const refusal = form.refusal('wrong-password');
  const missing = current === '' ? 'Bitte gib dein bisheriges Passwort ein.' : null;
  const problem = passwordProblem(next);
  const difference = !problem && again !== next ? 'Die beiden neuen Passwörter sind verschieden.' : null;

  const save = () =>
    form.submit(!missing && !problem && !difference, () => changePassword({ current, next }), 'Passwort geändert');
  return (
    <SheetForm form={form} action="Passwort ändern" isExplained={refusal !== null} onSubmit={save}>
      <p>Alle anderen Geräte werden dabei abgemeldet.</p>
      {/* Tells the password manager which of its entries to update. */}
      <input type="text" name="username" autoComplete="username" value={user.name} readOnly hidden />
      <Fields>
        <Field label="Bisheriges Passwort" stacked error={refusal ?? (form.attempt && missing)}>
          <TextField
            value={current}
            onChange={setCurrent}
            type="password"
            autoComplete="current-password"
            enterKeyHint="next"
          />
        </Field>
        <Field label="Neues Passwort" stacked note="Mindestens 8 Zeichen." error={form.attempt && problem}>
          <TextField
            value={next}
            onChange={setNext}
            type="password"
            autoComplete="new-password"
            enterKeyHint="next"
            maxLength={200}
          />
        </Field>
        <Field label="Neues Passwort wiederholen" stacked error={form.attempt && difference}>
          <TextField value={again} onChange={setAgain} type="password" autoComplete="new-password" maxLength={200} />
        </Field>
      </Fields>
    </SheetForm>
  );
};

/** Changes the password of the signed-in person. */
export const PasswordSheet = ({ sheet }: { sheet: SheetControl<undefined> }) => (
  <Sheet sheet={sheet} title="Passwort ändern" tall>
    <PasswordForm close={sheet.close} />
  </Sheet>
);
