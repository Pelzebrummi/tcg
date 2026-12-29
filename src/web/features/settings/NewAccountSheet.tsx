import { useState } from 'react';
import { Field, Fields, TextField } from '../../ui/fields.tsx';
import { Sheet, type SheetControl } from '../../ui/Sheet.tsx';
import { createUser, passwordProblem } from './accounts.ts';
import { SheetForm, useSubmit } from './SheetForm.tsx';

const NewAccountForm = ({ close }: { close: () => void }) => {
  const [typed, setTyped] = useState('');
  const [password, setPassword] = useState('');
  const form = useSubmit(close);
  const refusal = form.refusal('conflict');
  const name = typed.trim();
  const missing = name === '' ? 'Bitte gib einen Namen ein.' : null;
  const problem = passwordProblem(password);

  const save = () =>
    form.submit(!missing && !problem, () => createUser({ name, password }), `Konto für ${name} angelegt`);
  return (
    <SheetForm form={form} action="Konto anlegen" isExplained={refusal !== null} onSubmit={save}>
      <p>Das neue Konto beginnt mit einer leeren Sammlung. Gib Namen und Passwort an die Person weiter.</p>
      <Fields>
        <Field label="Name" error={refusal ?? (form.attempt && missing)}>
          <TextField value={typed} onChange={setTyped} autoCapitalize="words" enterKeyHint="next" maxLength={40} />
        </Field>
        <Field
          label="Passwort"
          note="Mindestens 8 Zeichen. Nach dem Anmelden kann die Person es selbst ändern."
          error={form.attempt && problem}
        >
          {/* Readable, because it has to be passed on. */}
          <TextField value={password} onChange={setPassword} autoCapitalize="none" maxLength={200} />
        </Field>
      </Fields>
    </SheetForm>
  );
};

/** Creates an account for another person. */
export const NewAccountSheet = ({ sheet }: { sheet: SheetControl<undefined> }) => (
  <Sheet sheet={sheet} title="Konto anlegen" tall>
    <NewAccountForm close={sheet.close} />
  </Sheet>
);
