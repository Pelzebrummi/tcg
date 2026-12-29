import type { ExportRequest } from '#shared/api.ts';
import { send } from '../../app/api.ts';

const TYPES: Record<ExportRequest['format'], string> = { pdf: 'application/pdf', csv: 'text/csv' };

/** The name from content-disposition. The variant with * also knows letters beyond ASCII. */
const nameIn = (header: string): string | null => {
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header)?.[1];
  if (encoded) {
    try {
      return decodeURIComponent(encoded);
    } catch {
      // A damaged name is no reason to lose the file.
    }
  }
  return /filename="([^"]+)"/i.exec(header)?.[1] ?? null;
};

/** Without the characters that Windows or iOS do not allow in file names. */
const plain = (title: string): string =>
  title
    .replace(/[\\/:*?"<>|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Lets the server write a report. Large ones with a chart and hundreds of cards take a while. */
export const exportReport = async (request: ExportRequest, signal: AbortSignal): Promise<File> => {
  const options = { body: request, signal, timeout: 5 * 60_000, repeatable: true };
  const response = await send('POST', '/api/reports/export', options);
  const name = nameIn(response.headers.get('content-disposition') ?? '');
  const { title, format } = request;
  return new File([await response.blob()], name ?? `${plain(title)}.${format}`, { type: TYPES[format] });
};

/**
 * On the phone the share sheet is the way to print, send or keep a file. It only exists with HTTPS. On the desktop
 * everybody expects a download.
 */
export const canShare = (file: File): boolean =>
  matchMedia('(hover: none) and (pointer: coarse)').matches && navigator.canShare?.({ files: [file] }) === true;

/** Opens the share sheet. Has to be called directly by a tap. False when the person closed it without choosing. */
export const share = async (file: File): Promise<boolean> => {
  try {
    await navigator.share({ files: [file] });
    return true;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return false;
    throw error;
  }
};

export const download = (file: File): void => {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  // The browser needs the address until it has written the file.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
};
