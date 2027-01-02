import { CONDITION_NAMES, CONDITIONS } from '#shared/conditions.ts';
import { useGames, useSettings } from '../../app/queries.ts';
import { Field, Fields, Segmented, Select, Switch } from '../../ui/fields.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Screen } from '../../ui/Screen.tsx';
import { Deductions } from './Deductions.tsx';
import { change } from './save.ts';
import css from './settings.module.css';

const THEMES = [
  { value: 'system', label: 'Wie das Gerät' },
  { value: 'light', label: 'Hell' },
  { value: 'dark', label: 'Dunkel' },
] as const;

const conditions = CONDITIONS.map((value) => ({ value, label: CONDITION_NAMES[value] }));

/** How the app looks and what it assumes for new cards. */
export default function SettingsScreen() {
  const { theme, preferredLang, defaultCondition, seriesMode, keepPhotos } = useSettings();
  const games = useGames().filter(({ languages }) => languages.length > 1);
  return (
    <Screen title="Einstellungen" back={{ to: '/mehr', label: 'Mehr' }} width="reading">
      <Paper title="Darstellung" padded>
        <Segmented label="Darstellung" value={theme} onChange={(next) => change({ theme: next })} options={THEMES} />
      </Paper>
      <Paper title="Neue Karten">
        <Fields bare>
          <Field
            label="Zustand"
            note="Ist beim Hinzufügen schon ausgewählt. Produkte gelten erst einmal als versiegelt."
          >
            <Select
              value={defaultCondition}
              onChange={(next) => change({ defaultCondition: next })}
              options={conditions}
            />
          </Field>
          <Field
            label="Serienmodus"
            note="Die Kamera bleibt nach jedem Foto offen. Bestätigen kannst du die Karten, wann du willst."
          >
            <Switch checked={seriesMode} onChange={(next) => change({ seriesMode: next })} />
          </Field>
          <Field
            label="Fotos behalten"
            note="Das Foto einer bestätigten Karte bleibt bei ihr in der Sammlung. Sonst wird es danach gelöscht."
          >
            <Switch checked={keepPhotos} onChange={(next) => change({ keepPhotos: next })} />
          </Field>
        </Fields>
      </Paper>
      {games.length > 0 && (
        <Paper title="Bevorzugte Sprache">
          <Fields bare>
            {games.map(({ id, name, languages }) => (
              <Field key={id} label={name}>
                <Select
                  value={preferredLang[id] ?? languages[0]!.code}
                  onChange={(code) => change({ preferredLang: { [id]: code } })}
                  options={languages.map((language) => ({ value: language.code, label: language.name }))}
                />
              </Field>
            ))}
          </Fields>
          <p className={css.note}>
            Sie steht in der Suche oben und gilt, wenn die Kamera die Sprache einer Karte nicht erkennt.
          </p>
        </Paper>
      )}
      <Deductions />
    </Screen>
  );
}
