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
import { Sheet, useCloseSheet } from '../../ui/Sheet.tsx';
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

interface MenuProps extends Pick<ReportActionsProps, 'saved' | 'isChanged' | 'isEmpty'> {
  isRunning: boolean;
  onOpen: (page: Page) => void;
  onOverwrite: (report: SavedReport, close: () => void) => void;
  onRemove: (report: SavedReport) => void;
}

const Menu = ({ saved, isChanged, isEmpty, isRunning, onOpen, onOverwrite, onRemove }: MenuProps) => {
  const wide = useWide();
  const close = useCloseSheet();
  return (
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
              onClick={() => onOpen('pdf')}
            />
            <Row
              leading={<FileCsvIcon size={24} aria-hidden />}
              title="Als CSV"
              detail="Für Numbers, Excel und andere Tabellen"
              caret
              disabled={isEmpty}
              onClick={() => onOpen('csv')}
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
              onClick={() => onOpen('save')}
            />
          )}
          {saved && isChanged && (
            <Row
              leading={<FloppyDiskIcon size={24} aria-hidden />}
              title="Änderungen speichern"
              disabled={isRunning}
              onClick={() => onOverwrite(saved, close)}
            />
          )}
          {saved && (
            <>
              <Row
                leading={<PencilSimpleIcon size={24} aria-hidden />}
                title="Umbenennen"
                caret
                onClick={() => onOpen('rename')}
              />
              <Row
                leading={<CopyIcon size={24} aria-hidden />}
                title={isChanged ? 'Als neue Auswertung speichern' : 'Duplizieren'}
                caret
                onClick={() => onOpen('copy')}
              />
              <Row
                leading={<TrashIcon className={css.danger} size={24} aria-hidden />}
                title={<span className={css.danger}>Löschen</span>}
                disabled={isRunning}
                onClick={() => onRemove(saved)}
              />
            </>
          )}
        </List>
      </Paper>
    </div>
  );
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

  // Until the server has answered, one may have gone on. Whatever is on screen by then stays as it is.
  const create = async (newName: string) => {
    const { key } = router.place();
    const created = await createReport({ name: newName, config });
    // A group one has gone into stays where it is. Its report is among the own ones from now on.
    if (view.opened.length === 0 && router.place().key === key) router.rename(viewPath(viewOf(config, created.id)));
    toast(`„${newName}“ gespeichert`);
  };
  const overwrite = (report: SavedReport, close = () => {}) =>
    void run(async () => {
      await overwriteReport(report, config);
      close();
    });
  const remove = (report: SavedReport) =>
    void run(async () => {
      const { key } = router.place();
      await removeReport(report);
      if (router.place().key === key) router.tab('/auswertung');
    });

  const pages: Record<Page, () => ReactNode> = {
    menu: () => (
      <Menu
        saved={saved}
        isChanged={isChanged}
        isEmpty={isEmpty}
        isRunning={isRunning}
        onOpen={sheet.open}
        onOverwrite={overwrite}
        onRemove={remove}
      />
    ),
    save: () => <SaveForm initial={suggestedName(name)} onSave={create} />,
    copy: () => <SaveForm initial={suggestedName(saved?.name ?? name, ' (Kopie)')} onSave={create} />,
    rename: () =>
      saved && <SaveForm initial={saved.name} own={saved.name} onSave={(newName) => renameReport(saved, newName)} />,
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
      onClick={() => (saved ? overwrite(saved) : sheet.open('save'))}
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
