import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { ReportChange, ReportInput, SavedReport } from '#shared/api.ts';
import type { ReportConfig } from '#shared/report/config.ts';
import { isSame } from '#shared/report/same.ts';
import { api, isRefused, messageOf } from '../../app/api.ts';
import { UNDONE } from '../../app/changes.ts';
import { queryClient, reportsQuery } from '../../app/queries.ts';
import { toast } from '../../ui/Toaster.tsx';

const names = new Intl.Collator('de', { numeric: true });
export const byName = (reports: readonly SavedReport[]): SavedReport[] =>
  reports.toSorted((a, b) => names.compare(a.name, b.name));

export interface SavedReports {
  /** By name. Empty until they are known. */
  reports: SavedReport[];
  isLoaded: boolean;
}

export const useSavedReports = (): SavedReports => {
  const { data } = useQuery(reportsQuery);
  return useMemo(() => ({ reports: byName(data ?? []), isLoaded: data !== undefined }), [data]);
};

/** Shows a change at once in every list, and asks the server for what may have changed on other devices. */
const update = async (change: (reports: SavedReport[]) => SavedReport[]): Promise<void> => {
  // An older answer that is still on its way must not overwrite the change.
  await queryClient.cancelQueries({ queryKey: reportsQuery.queryKey });
  queryClient.setQueryData(reportsQuery.queryKey, (known) => known && change(known));
  void queryClient.invalidateQueries({ queryKey: reportsQuery.queryKey });
};

/** Says what happened and offers to take it back. */
const toastWithUndo = (text: string, undo: () => Promise<unknown>): void =>
  toast(text, {
    action: {
      label: 'Rückgängig',
      run: () =>
        undo().then(
          () => toast(UNDONE),
          (error: unknown) => toast(messageOf(error), { kind: 'error' }),
        ),
    },
  });

/** A new report that was sent without an answer. Nobody knows whether it is stored. */
let unanswered: ReportInput | null = null;

const findStored = async (input: ReportInput): Promise<SavedReport | undefined> => {
  const reports = await queryClient.fetchQuery({ ...reportsQuery, staleTime: 0 });
  return reports.find(({ name, config }) => isSame({ name, config }, input));
};

export const createReport = async (input: ReportInput): Promise<SavedReport> => {
  try {
    const stored = isSame(unanswered, input) ? await findStored(input) : undefined;
    const created = stored ?? (await api.post<SavedReport>('/api/reports', input));
    unanswered = null;
    await update((reports) => [...reports.filter(({ id }) => id !== created.id), created]);
    return created;
  } catch (error) {
    unanswered = isRefused(error) ? null : input;
    // The form says whether there is a report with this name by now.
    void queryClient.invalidateQueries({ queryKey: reportsQuery.queryKey });
    throw error;
  }
};

/** What the own reports contained when this device last showed them unchanged, or saved them. */
const shown = new Map<number, ReportConfig>();

/**
 * Called with what a report shows on screen. Returns what it has to show instead when it was changed on another
 * device and nothing was changed here. Otherwise the version it started with is kept for saving.
 */
export const follow = ({ id, config: latest }: SavedReport, config: ReportConfig): ReportConfig | null => {
  const start = shown.get(id);
  const isUntouched = start !== undefined && isSame(start, config);
  if (start === undefined || isUntouched || isSame(latest, config)) shown.set(id, latest);
  return isUntouched && !isSame(latest, config) ? latest : null;
};

const change = async (id: number, part: ReportChange): Promise<void> => {
  try {
    const changed = await api.patch<SavedReport>(`/api/reports/${id}`, part);
    if (part.config) shown.set(id, changed.config);
    await update((reports) => reports.map((report) => (report.id === id ? changed : report)));
  } catch (error) {
    // Another device may have changed or deleted it.
    void queryClient.invalidateQueries({ queryKey: reportsQuery.queryKey });
    throw error;
  }
};

export const renameReport = async ({ id, name: before }: SavedReport, name: string): Promise<void> => {
  await change(id, { name });
  toastWithUndo('Umbenannt', () => change(id, { name: before }));
};

/** The report keeps its name and shows something else from now on. */
export const overwriteReport = async ({ id, config: latest }: SavedReport, config: ReportConfig): Promise<void> => {
  const before = shown.get(id) ?? latest;
  await change(id, { config, before });
  toastWithUndo('Gespeichert', () => change(id, { config: before, before: config }));
};

export const removeReport = async ({ id, name, config }: SavedReport): Promise<void> => {
  await api.delete(`/api/reports/${id}`);
  await update((reports) => reports.filter((report) => report.id !== id));
  toastWithUndo(`„${name}“ gelöscht`, () => createReport({ name, config }));
};
