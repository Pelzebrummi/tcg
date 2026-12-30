import { CopyIcon } from '@phosphor-icons/react/Copy';
import { DotsThreeIcon } from '@phosphor-icons/react/DotsThree';
import { ExportIcon } from '@phosphor-icons/react/Export';
import { FileCsvIcon } from '@phosphor-icons/react/FileCsv';
import { FilePdfIcon } from '@phosphor-icons/react/FilePdf';
import { FloppyDiskIcon } from '@phosphor-icons/react/FloppyDisk';
import { PencilSimpleIcon } from '@phosphor-icons/react/PencilSimple';
import { TrashIcon } from '@phosphor-icons/react/Trash';
import type { ReactNode } from 'react';
import type { SavedReport } from '#shared/api.ts';
import { useAction } from '../../app/action.ts';
import { useCollection } from '../../app/queries.ts';
import { router, useSheet } from '../../app/router.ts';
import { useWide } from '../../app/screen.ts';
import { Button, IconButton } from '../../ui/Button.tsx';
import { List, Row } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { Sheet } from '../../ui/Sheet.tsx';
import { toast } from '../../ui/Toaster.tsx';
import { useReportFields } from '../filter/filters.ts';
import { ExportButtons } from './ExportButtons.tsx';
import { ExportPage } from './ExportPage.tsx';
import { viewPath } from './link.ts';
import { contentsOf, suggestedName } from './names.ts';
import css from './ReportActions.module.css';
import { SaveForm } from './SaveForm.tsx';
import { createReport, overwriteReport, removeReport, renameReport, useSavedReports } from './savedReports.ts';
import { type View, viewOf } from './view.ts';

export interface ReportActionsProps {
  view: View;
  /** What is on screen, as a name for a file or a new report. */
  name: string;
  /** The own report that is on screen as a whole. */
  saved: SavedReport | null;
  /** Something is different from what was saved. */
  isChanged: boolean;
  /** No cards, so there is nothing to export. */
  isEmpty: boolean;
}

type Page = 'menu' | 'save' | 'copy' | 'rename' | 'pdf' | 'csv';
const TITLES: Record<Page, string> = {
  menu: 'Auswertung',
  save: 'Speichern',
  copy: 'Als neue Auswertung',
  rename: 'Umbenennen',
  pdf: 'Als PDF',
  csv: 'Als CSV',
};

/** Keeps a report under a name, changes the saved one and hands it over as a file. */
export const ReportActions = ({ view, name, saved, isChanged, isEmpty }: ReportActionsProps) => {
  const wide = useWide();
  const fields = useReportFields();
  const { rows } = useCollection();
  const { isLoaded } = useSavedReports();
  const sheet = useSheet<Page>('aktionen');
  const [isRunning, run] = useAction();
  const { config } = view;

  const create = async (newName: string) => {
    const created = await createReport({ name: newName, config });
    // A group one has gone into stays where it is. Its report is among the own ones from now on.
    if (view.opened.length === 0) router.rename(viewPath(viewOf(config, created.id)));
    sheet.close();
    toast(`„${newName}“ gespeichert`);
  };
  const overwrite = (report: SavedReport) =>
    run(async () => {
      await overwriteReport(report, config);
      sheet.close();
    });
  const remove = (report: SavedReport) =>
    run(async () => {
      await removeReport(report);
      router.tab('/auswertung');
    });

  const pages: Record<Page, () => ReactNode> = {
    menu: () => (
      <div className={css.menu}>
        {!wide && (
          <Paper>
            <List>
              <Row
                leading={<FilePdfIcon size={24} aria-hidden />}
                title="Als PDF"
                detail="Zum Drucken und Verschicken"
                caret
                disabled={isEmpty}
                onClick={() => sheet.open('pdf')}
              />
              <Row
                leading={<FileCsvIcon size={24} aria-hidden />}
                title="Als CSV"
                detail="Für Numbers, Excel und andere Tabellen"
                caret
                disabled={isEmpty}
                onClick={() => sheet.open('csv')}
              />
            </List>
          </Paper>
        )}
        <Paper title={saved?.name}>
          <List>
            {!saved && (
              <Row
                leading={<FloppyDiskIcon size={24} aria-hidden />}
                title="Speichern"
                detail="Mit einem Namen unter deinen Auswertungen"
                caret
                onClick={() => sheet.open('save')}
              />
            )}
            {saved && isChanged && (
              <Row
                leading={<FloppyDiskIcon size={24} aria-hidden />}
                title="Änderungen speichern"
                disabled={isRunning}
                onClick={() => void overwrite(saved)}
              />
            )}
            {saved && (
              <>
                <Row
                  leading={<PencilSimpleIcon size={24} aria-hidden />}
                  title="Umbenennen"
                  caret
                  onClick={() => sheet.open('rename')}
                />
                <Row
                  leading={<CopyIcon size={24} aria-hidden />}
                  title={isChanged ? 'Als neue Auswertung speichern' : 'Duplizieren'}
                  caret
                  onClick={() => sheet.open('copy')}
                />
                <Row
                  leading={<TrashIcon className={css.danger} size={24} aria-hidden />}
                  title={<span className={css.danger}>Löschen</span>}
                  disabled={isRunning}
                  onClick={() => void remove(saved)}
                />
              </>
            )}
          </List>
        </Paper>
      </div>
    ),
    save: () => <SaveForm initial={suggestedName(name)} onSave={create} />,
    copy: () => <SaveForm initial={suggestedName(saved?.name ?? name, ' (Kopie)')} onSave={create} />,
    rename: () =>
      saved && (
        <SaveForm
          initial={saved.name}
          own={saved.name}
          onSave={async (newName) => {
            await renameReport(saved, newName);
            sheet.close();
          }}
        />
      ),
    pdf: () => exportPage('pdf'),
    csv: () => exportPage('csv'),
  };
  const exportPage = (format: 'pdf' | 'csv') => (
    <ExportPage
      request={{ title: name, format, config }}
      contents={contentsOf(config, fields, rows)}
      onCancel={sheet.back}
      onDone={sheet.close}
    />
  );
  // An own report is only recognised as one when the list of them has arrived.
  const save = (saved ? isChanged : isLoaded || view.saved === null) && (
    <Button
      kind={wide ? 'secondary' : 'plain'}
      busy={isRunning}
      onClick={() => (saved ? void overwrite(saved) : sheet.open('save'))}
    >
      Speichern
    </Button>
  );
  return (
    <>
      {wide ? (
        <div className={css.buttons}>
          <ExportButtons title={name} config={config} disabled={isEmpty} />
          {save}
          {saved && (
            <IconButton
              label="Mehr zu dieser Auswertung"
              icon={<DotsThreeIcon size={22} weight="bold" />}
              onClick={() => sheet.open('menu')}
            />
          )}
        </div>
      ) : (
        <>
          {/* A group is part of its report. The menu keeps it as one of its own. */}
          {view.opened.length === 0 && save}
          <IconButton label="Speichern und teilen" icon={<ExportIcon size={24} />} onClick={() => sheet.open('menu')} />
        </>
      )}
      <Sheet sheet={sheet} title={(page) => TITLES[page]} shape="dialog">
        {(page) => pages[page]()}
      </Sheet>
    </>
  );
};
