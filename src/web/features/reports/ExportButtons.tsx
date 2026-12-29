import { useState } from 'react';
import type { ExportRequest } from '#shared/api.ts';
import { messageOf } from '../../app/api.ts';
import { Button } from '../../ui/Button.tsx';
import { toast } from '../../ui/Toaster.tsx';
import css from './ExportButtons.module.css';
import { download, exportReport } from './exportFile.ts';

export interface ExportButtonsProps extends Pick<ExportRequest, 'title' | 'config'> {
  disabled: boolean;
}

const FORMATS = [
  { format: 'pdf', label: 'Als PDF' },
  { format: 'csv', label: 'Als CSV' },
] as const;

/** Downloads the report as a file, for the desktop. While a file is being made, the work can be cancelled. */
export const ExportButtons = ({ title, config, disabled }: ExportButtonsProps) => {
  const [running, setRunning] = useState<{ format: ExportRequest['format']; controller: AbortController } | null>(null);
  const start = async (format: ExportRequest['format']) => {
    const controller = new AbortController();
    setRunning({ format, controller });
    try {
      download(await exportReport({ title, format, config }, controller.signal));
    } catch (error) {
      if (!controller.signal.aborted) toast(messageOf(error), { kind: 'error' });
    }
    setRunning(null);
  };
  return (
    <>
      {running && (
        <span className={css.running}>
          <span role="status">{running.format === 'pdf' ? 'Das PDF wird erstellt …' : 'Die CSV wird erstellt …'}</span>
          <Button kind="plain" onClick={() => running.controller.abort()}>
            Abbrechen
          </Button>
        </span>
      )}
      {FORMATS.map(({ format, label }) => (
        <Button
          key={format}
          busy={running?.format === format}
          disabled={disabled || running !== null}
          onClick={() => void start(format)}
        >
          {label}
        </Button>
      ))}
    </>
  );
};
