import { Field, Fields, Select } from '../../ui/fields.tsx';
import type { Edition } from './draft.ts';

export interface EditionFieldProps {
  editions: readonly Edition[];
  /** The edition that is shown. */
  printKey: string;
  lang: string;
  onChange: (edition: Edition) => void;
}

/** The language of a card. Another one may exchange the card for its print in that language. */
export const EditionField = ({ editions, printKey, lang, onChange }: EditionFieldProps) => {
  const shown = editions.find((edition) => edition.printKey === printKey && edition.lang === lang);
  return (
    <Fields>
      <Field label="Sprache">
        <Select
          value={shown?.id ?? ''}
          onChange={(id) => onChange(editions.find((edition) => edition.id === id)!)}
          options={editions.map(({ id, label }) => ({ value: id, label }))}
        />
      </Field>
    </Fields>
  );
};
