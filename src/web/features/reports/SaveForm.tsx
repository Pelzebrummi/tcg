import { type FormEvent, useId, useState } from 'react';
import { useAction } from '../../app/action.ts';
import { Button } from '../../ui/Button.tsx';
import { Field, Fields, TextField } from '../../ui/fields.tsx';
import { SheetFooter, useCloseSheet } from '../../ui/Sheet.tsx';
import { MAX_NAME } from './names.ts';
import { useSavedReports } from './savedReports.ts';

export interface SaveFormProps {
  /** Suggestion that is selected, so that typing replaces it. */
  initial: string;
  /** Own name of the report, which is no name somebody else has. */
  own?: string;
  onSave: (name: string) => Promise<void>;
}

/** Asks for the name of a report. Its sheet closes when that is saved. */
export const SaveForm = ({ initial, own, onSave }: SaveFormProps) => {
  const id = useId();
  const [name, setName] = useState(initial);
  const [isSaving, run] = useAction();
  const close = useCloseSheet();
  const { reports } = useSavedReports();
  const text = name.trim();
  const isTaken = text !== own && reports.some((report) => report.name === text);
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (text === '') return;
    run(async () => {
      await onSave(text);
      close();
    });
  };
  return (
    <form id={id} onSubmit={save}>
      <Fields>
        <Field label="Name" stacked note={isTaken ? 'So heißt schon eine deiner Auswertungen.' : undefined}>
          <TextField
            value={name}
            onChange={setName}
            maxLength={MAX_NAME}
            autoFocus
            onFocus={(event) => event.target.select()}
          />
        </Field>
      </Fields>
      <SheetFooter>
        <Button kind="primary" wide type="submit" form={id} busy={isSaving} disabled={text === ''}>
          Speichern
        </Button>
      </SheetFooter>
    </form>
  );
};
