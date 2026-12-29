import { FileCsvIcon } from '@phosphor-icons/react/FileCsv';
import { FilePdfIcon } from '@phosphor-icons/react/FilePdf';
import { useQuery } from '@tanstack/react-query';
import type { ExportRequest } from '#shared/api.ts';
import { useAction } from '../../app/action.ts';
import { messageOf } from '../../app/api.ts';
import { Button } from '../../ui/Button.tsx';
import { List, Row } from '../../ui/List.tsx';
import { Paper } from '../../ui/Paper.tsx';
import { SheetFooter } from '../../ui/Sheet.tsx';
import css from './ExportPage.module.css';
import { canShare, download, exportReport, share } from './exportFile.ts';

export interface ExportPageProps {
  request: ExportRequest;
  /** What the file contains. */
  contents: string;
  onCancel: () => void;
  onDone: () => void;
}

const size = new Intl.NumberFormat('de-DE', { maximumSignificantDigits: 2 });
const sizeOf = ({ size: bytes }: File) =>
  bytes < 1e6 ? `${size.format(Math.max(1, bytes / 1e3))} kB` : `${size.format(bytes / 1e6)} MB`;

/**
 * Makes a file on the phone. It starts as soon as the page is open, because the share sheet only appears right after a
 * tap: the button waits for the file. Leaving the page ends the work.
 */
export const ExportPage = ({ request, contents, onCancel, onDone }: ExportPageProps) => {
  const [isSharing, run] = useAction();
  const { data, error, isFetching, refetch } = useQuery({
    queryKey: ['export', request],
    queryFn: ({ signal }) => exportReport(request, signal),
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: 0,
  });
  const Icon = request.format === 'pdf' ? FilePdfIcon : FileCsvIcon;
  const isPossible = data !== undefined && canShare(data);

  const handOver = (file: File) =>
    run(async () => {
      if (!isPossible) download(file);
      else if (!(await share(file))) return;
      onDone();
    });
  return (
    <>
      <Paper>
        <List>
          <Row
            leading={<Icon size={34} aria-hidden />}
            title={request.title}
            detail={
              <>
                {contents}
                <span className={css.state} role="status">
                  {data ? `Fertig, ${sizeOf(data)}` : !error && 'Das kann einen Moment dauern.'}
                </span>
                {error && !isFetching && (
                  <span className={css.problem} role="alert">
                    {messageOf(error)}
                  </span>
                )}
              </>
            }
          />
        </List>
      </Paper>
      <SheetFooter>
        <div className={css.foot}>
          {error && !isFetching ? (
            <Button kind="primary" wide onClick={() => void refetch()}>
              Erneut versuchen
            </Button>
          ) : (
            <Button kind="primary" wide busy={!data || isSharing} onClick={() => data && handOver(data)}>
              {data ? (isPossible ? 'Teilen' : 'Herunterladen') : 'Wird erstellt …'}
            </Button>
          )}
          <Button wide onClick={onCancel}>
            Abbrechen
          </Button>
        </div>
      </SheetFooter>
    </>
  );
};
