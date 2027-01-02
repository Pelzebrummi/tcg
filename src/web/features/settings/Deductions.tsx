import { CONDITION_NAMES, CONDITIONS, type Condition } from '#shared/conditions.ts';
import { useSettings } from '../../app/queries.ts';
import { Field, Fields, Select, Switch } from '../../ui/fields.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { change } from './save.ts';
import css from './settings.module.css';

/** Sealed goods are what the market price is for, and opened ones have none that something could be taken off. */
const USED: readonly Condition[] = [...CONDITIONS, 'DAMAGED'];

const STEPS = Array.from({ length: 20 }, (_, i) => i * 5);

/** Stored is the share of the price that remains, shown is what is taken off. */
const optionsFor = (share: number) => {
  const taken = 100 - share;
  const steps = STEPS.includes(taken) ? STEPS : [...STEPS, taken].sort((a, b) => a - b);
  return steps.map((step) => ({ value: String(100 - step), label: `${step} %` }));
};

/** Percentages the owner takes off the market price of used cards and damaged products. */
export const Deductions = () => {
  const { on, percent } = useSettings().factors;
  return (
    <Paper title="Abschläge nach Zustand">
      <Fields bare>
        <Field
          label="Abschläge anwenden"
          note="Marktpreise unterscheiden keinen Zustand, deshalb kannst du für gebrauchte Karten und beschädigte Produkte einen Teil abziehen. Die Prozente sind deine eigene Schätzung und ändern nie einen eigenen Preis."
        >
          <Switch checked={on} onChange={(next) => change({ factors: { on: next } })} />
        </Field>
        {on &&
          USED.map((condition) => (
            <Field key={condition} label={CONDITION_NAMES[condition]}>
              <Select
                value={String(percent[condition])}
                onChange={(share) => change({ factors: { percent: { [condition]: Number(share) } } })}
                options={optionsFor(percent[condition])}
              />
            </Field>
          ))}
      </Fields>
      {on && (
        <p className={css.note}>
          Gegradete Karten bekommen keinen Abschlag, und geöffnete Produkte zählen nur mit einem eigenen Preis. Im
          Verlauf zählen die Abschläge ab heute, frühere Tage bleiben, wie sie waren.
        </p>
      )}
    </Paper>
  );
};
