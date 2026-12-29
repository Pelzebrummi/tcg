import type { Filter, ReportConfig } from '#shared/report/config.ts';
import { matchPath } from '../../app/router.ts';
import { type OpenedPart, type View, viewOf } from './view.ts';

/*
 * Every report has an address of its own. That is how other screens open the evaluation with a certain filter, and a
 * report is still there after going back or loading the app again.
 */

const encode = (value: unknown): string => {
  const bytes = new TextEncoder().encode(JSON.stringify(value));
  const text = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
  return text.replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
};

const decode = (view: string): unknown => {
  const text = atob(view.replaceAll('-', '+').replaceAll('_', '/'));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(text, (c) => c.charCodeAt(0))));
};

export const viewPath = ({ config, opened, name, saved }: View): string => {
  const way = { ...(opened.length > 0 && { opened, name }), ...(saved !== null && { saved }) };
  return `/auswertung/ansicht/${encode({ ...config, ...way })}`;
};

export const reportPath = (config: ReportConfig): string => viewPath(viewOf(config));

// ---- Reading. An address can come from anywhere, so nothing in it is taken for granted ------------------------------

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null;
const isText = (value: unknown): value is string => typeof value === 'string';
const isListOf = <T>(value: unknown, isPart: (part: unknown) => part is T): value is T[] =>
  Array.isArray(value) && value.every(isPart);
const isOr = (kind: 'number' | 'string', value: unknown): boolean => value === null || typeof value === kind;

const isFilter = (value: unknown): value is Filter => {
  if (!isObject(value) || !isText(value.field)) return false;
  switch (value.op) {
    case 'in':
    case 'notIn':
      return isListOf(value.values, isText);
    case 'range':
      return isOr('number', value.min) && isOr('number', value.max);
    case 'days':
      return isOr('string', value.from) && isOr('string', value.to);
    case 'last':
      return Number.isInteger(value.days) && Number(value.days) > 0;
    case 'known':
      return typeof value.known === 'boolean';
    default:
      return false;
  }
};
const isSortKey = (value: unknown): value is ReportConfig['sort'][number] =>
  isObject(value) && isText(value.field) && (value.dir === 'asc' || value.dir === 'desc');
const isOpened = (value: unknown): value is OpenedPart =>
  isObject(value) &&
  isText(value.label) &&
  (value.filter === null || isFilter(value.filter)) &&
  isListOf(value.levels, isText);

/** Null when the address is damaged. */
export const readView = (view: string): View | null => {
  let stored: unknown;
  try {
    stored = decode(view);
  } catch {
    return null;
  }
  if (!isObject(stored)) return null;
  const { search, filters, groupBy, sort, columns, opened, name, saved } = stored;
  if (!isText(search) || !isListOf(filters, isFilter) || !isListOf(sort, isSortKey)) return null;
  if (!isListOf(groupBy, isText) || !isListOf(columns, isText)) return null;
  return {
    config: { search, filters, groupBy, sort, columns },
    opened: isListOf(opened, isOpened) ? opened : [],
    name: isText(name) ? name : null,
    saved: Number.isInteger(saved) && Number(saved) > 0 ? Number(saved) : null,
  };
};

/** Null when the address is damaged. */
export const readReportPath = (view: string): ReportConfig | null => readView(view)?.config ?? null;

/** What a whole path shows. Null for other screens and damaged addresses. */
export const readViewPath = (path: string): View | null => {
  const view = matchPath('/auswertung/ansicht/:view', path)?.view;
  return view === undefined ? null : readView(view);
};
