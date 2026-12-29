import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { type ReactNode, type RefObject, useEffect, useMemo, useRef, useState } from 'react';
import type { HistoryPoint } from '#shared/api.ts';
import type { Day } from '#shared/days.ts';
import { messageOf } from '../../app/api.ts';
import { pointsSince } from '../../app/history.ts';
import { historyQuery } from '../../app/queries.ts';
import { useWide } from '../../app/screen.ts';
import { Button } from '../../ui/Button.tsx';
import { HistoryChart } from '../../ui/chart/HistoryChart.tsx';
import { cx } from '../../ui/cx.ts';
import { Waiting } from '../../ui/states.tsx';
import css from './ReportHistory.module.css';

/** Whether an element is on screen right now. */
const useInView = (element: RefObject<HTMLElement | null>): boolean => {
  const [isInView, setInView] = useState(false);
  useEffect(() => {
    if (!element.current) return;
    const observer = new IntersectionObserver((entries) => setInView(entries.at(-1)!.isIntersecting));
    observer.observe(element.current);
    return () => observer.disconnect();
  }, [element]);
  return isInView;
};

type Ids = number[] | null;
const isSameList = (a: Ids, b: Ids): boolean =>
  a === b || (a !== null && b !== null && a.length === b.length && a.every((id, at) => id === b[at]));

/** The first cards at once, later ones when nothing has changed for a moment. */
const useSettled = (ids: Ids): { settled: Ids; isSettled: boolean } => {
  const [settled, setSettled] = useState(ids);
  const isSettled = isSameList(ids, settled);
  useEffect(() => {
    if (isSettled) return;
    const timer = setTimeout(() => setSettled(ids), 300);
    return () => clearTimeout(timer);
  }, [ids, isSettled]);
  return { settled, isSettled };
};

const whyNoLine = (all: readonly HistoryPoint[]): string => {
  if (all.length < 2) return 'Der Verlauf beginnt heute. Ab morgen steht hier eine Linie, jeden Tag ein Stück mehr.';
  // Without a price the sum is 0, which would look as if the cards were worth nothing.
  return all.every(({ value }) => value === 0)
    ? 'Für diese Karten gab es bisher keinen Preis.'
    : 'In diesem Zeitraum gab es für diese Karten keinen Preis.';
};

export interface ReportHistoryProps {
  /** What the cards are called together. */
  name: string;
  /** Ids of the entries, null for the whole collection. */
  ids: Ids;
  from: Day;
}

/** The value of exactly these cards over time. Its room is there from the start, so nothing moves when it arrives. */
export const ReportHistory = ({ name, ids, from }: ReportHistoryProps) => {
  const wide = useWide();
  const box = useRef<HTMLDivElement>(null);
  const isInView = useInView(box);
  // Every tick in the filter sheet changes the cards, but only the last choice is worth a request.
  const { settled, isSettled } = useSettled(ids);
  const { data, error, isPlaceholderData, refetch } = useQuery({
    ...historyQuery(settled),
    enabled: isInView,
    placeholderData: keepPreviousData,
  });
  const points = useMemo(() => pointsSince(data ?? [], from), [data, from]);

  let content: ReactNode = (
    <div className={css.waiting}>
      <Waiting />
    </div>
  );
  if (error && !data) {
    content = (
      <div className={css.words} role="alert">
        <p>{messageOf(error)}</p>
        <Button kind="plain" onClick={() => void refetch()}>
          Erneut versuchen
        </Button>
      </div>
    );
  } else if (data && points.length > 1 && points.some(({ value }) => value > 0)) {
    content = <HistoryChart points={points} label={`Wert im Verlauf: ${name}`} height={wide ? 220 : 160} />;
  } else if (data) content = <p className={css.words}>{whyNoLine(data)}</p>;
  return (
    <div ref={box} className={cx(css.history, (isPlaceholderData || !isSettled) && css.outdated)}>
      {content}
    </div>
  );
};
