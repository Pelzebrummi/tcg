import type { ReportConfig } from '#shared/report/config.ts';

/*
 * Every report has an address of its own. That is how other screens open the evaluation with a certain filter, and a
 * report is still there after going back or loading the app again.
 */

export const reportPath = (config: ReportConfig): string => {
  const bytes = new TextEncoder().encode(JSON.stringify(config));
  const text = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
  return `/auswertung/ansicht/${text.replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')}`;
};

const isConfig = (value: unknown): value is ReportConfig => {
  const config = value as ReportConfig | null;
  return (
    typeof config === 'object' &&
    typeof config?.search === 'string' &&
    [config.filters, config.groupBy, config.sort, config.columns].every(Array.isArray)
  );
};

/** Null when the address is damaged. */
export const readReportPath = (view: string): ReportConfig | null => {
  try {
    const text = atob(view.replaceAll('-', '+').replaceAll('_', '/'));
    const config: unknown = JSON.parse(new TextDecoder().decode(Uint8Array.from(text, (c) => c.charCodeAt(0))));
    return isConfig(config) ? config : null;
  } catch {
    return null;
  }
};
