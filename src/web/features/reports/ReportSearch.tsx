import { type Ref, useEffect, useRef, useState } from 'react';
import { SearchField } from '../../ui/fields.tsx';

export interface ReportSearchProps {
  value: string;
  onChange: (value: string) => void;
  ref?: Ref<HTMLInputElement>;
}

/** The server does not save longer ones. */
const LONGEST = 200;

/** Search within a report. The report follows after a short pause, because every change of it is a new address. */
export const ReportSearch = ({ value, onChange, ref }: ReportSearchProps) => {
  /** Null while there is nothing the report does not know yet. */
  const [typed, setTyped] = useState<string | null>(null);
  const latest = useRef(onChange);
  useEffect(() => {
    latest.current = onChange;
  });
  useEffect(() => {
    if (typed === null) return;
    const timer = setTimeout(() => {
      setTyped(null);
      latest.current(typed.slice(0, LONGEST));
    }, 180);
    return () => clearTimeout(timer);
  }, [typed]);
  return <SearchField ref={ref} value={typed ?? value} onChange={setTyped} placeholder="In der Auswertung suchen" />;
};
