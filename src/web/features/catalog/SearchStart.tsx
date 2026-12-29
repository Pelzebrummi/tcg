import { ClockCounterClockwiseIcon } from '@phosphor-icons/react/ClockCounterClockwise';
import { PencilSimpleIcon } from '@phosphor-icons/react/PencilSimple';
import { StackIcon } from '@phosphor-icons/react/Stack';
import { useWide } from '../../app/screen.ts';
import { List, Row } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { enterByHand } from './manual.ts';
import css from './SearchStart.module.css';

export interface SearchStartProps {
  /** Latest first. */
  recent: readonly string[];
  onSearch: (text: string) => void;
}

/** What the search offers before anything is typed. */
export const SearchStart = ({ recent, onSearch }: SearchStartProps) => {
  const wide = useWide();
  return (
    <>
      {recent.length > 0 && (
        <Paper title="Zuletzt gesucht">
          <List>
            {recent.map((text) => (
              <Row
                key={text}
                leading={<ClockCounterClockwiseIcon size={20} aria-hidden />}
                title={text}
                onClick={() => onSearch(text)}
              />
            ))}
          </List>
        </Paper>
      )}
      <Paper title="Ohne Suche">
        <List>
          <Row
            leading={<StackIcon size={22} aria-hidden />}
            title="Alle Sets"
            detail="Karten eines Sets der Reihe nach ansehen"
            to="/sets"
          />
          <Row
            leading={<PencilSimpleIcon size={22} aria-hidden />}
            title="Selbst eintragen"
            detail="Eine Karte, die der Katalog nicht kennt"
            onClick={() => enterByHand({})}
            caret
          />
        </List>
      </Paper>
      {wide && (
        <p className={css.keys}>
          Mit den Pfeiltasten gehst du durch die Treffer. Enter öffnet eine Karte, + fügt sie hinzu.
        </p>
      )}
    </>
  );
};
