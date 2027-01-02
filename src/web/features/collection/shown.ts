import { useCallback, useDeferredValue, useMemo } from 'react';
import type { CollectionRow } from '#shared/card.ts';
import type { Kind } from '#shared/products.ts';
import type { Filter, ReportConfig } from '#shared/report/config.ts';
import { withKind } from '#shared/report/kind.ts';
import { runReport } from '#shared/report/run.ts';
import { useKept } from '../../app/screen.ts';
import { useReportFields, withFilter } from '../filter/filters.ts';
import type { Arrangement } from './arrange.ts';
import { groupsOf, linesOf } from './lines.ts';

const OPEN: ReadonlySet<string> = new Set();

/** The cards on screen: found by the search, let through by the filters, divided, in order, and not folded away. */
export const useShownCards = (rows: readonly CollectionRow[], { groupBy, sort }: Arrangement, perLine: number) => {
  const { field, dir } = sort;
  const fields = useReportFields();
  const [search, setSearch] = useKept('search', '');
  const [filters, setFilters] = useKept<Filter[]>('filters', []);
  const [folded, setFolded] = useKept('folded', OPEN);
  // What a search finds must not hide in a folded group.
  const [foldedHits, setFoldedHits] = useKept('folded-hits', OPEN);

  const config = useMemo(
    (): ReportConfig => ({
      search,
      filters,
      groupBy: groupBy ? [groupBy] : [],
      sort: [{ field, dir }],
      columns: [],
    }),
    // Not `sort` itself: after a change in another window it is another object that says the same.
    [search, filters, groupBy, field, dir],
  );
  // Typing comes first, the cards follow a moment later.
  const shown = useDeferredValue(config);
  const report = useMemo(() => runReport(rows, shown, fields), [rows, shown, fields]);
  const groups = useMemo(() => groupsOf(report), [report]);

  const isSearching = shown.search.trim() !== '';
  const foldedNow = isSearching ? foldedHits : folded;
  const setFoldedNow = isSearching ? setFoldedHits : setFolded;
  const lines = useMemo(() => linesOf(groups, foldedNow, perLine), [groups, foldedNow, perLine]);
  const view = useMemo(() => ({ shown, foldedNow, perLine }), [shown, foldedNow, perLine]);

  return {
    config,
    /** The order and filters of what is on screen, which may be a moment behind `config`. */
    shown,
    totals: report.totals,
    found: report.rows,
    lines,
    /** Stays the same while only the data changes. */
    view,
    folded: foldedNow,
    isAllFolded: groups.every(({ id }) => foldedNow.has(id)),
    fold: useCallback((id: string) => setFoldedNow((now) => now.symmetricDifference(new Set([id]))), [setFoldedNow]),
    foldAll: (fold: boolean) => setFoldedNow(fold ? new Set(groups.map(({ id }) => id)) : OPEN),
    setSearch: (text: string) => {
      setSearch(text);
      // Something typed over the old text is another search. A longer or shorter text still means the same one.
      const isSame = text.startsWith(search) || search.startsWith(text);
      if (!isSame || text.trim() === '') setFoldedHits(OPEN);
    },
    setFilters,
    /** Only the cards without a price. */
    findMissing: () => setFilters(withFilter(config, 'price', { field: 'price', op: 'known', known: false }).filters),
    /** Takes search and filters away, except for the kind that is to stay. */
    clear: (kind: Kind | null) => {
      setSearch('');
      setFoldedHits(OPEN);
      setFilters(withKind({ ...config, filters: [] }, kind).filters);
    },
  };
};
export type ShownCards = ReturnType<typeof useShownCards>;
