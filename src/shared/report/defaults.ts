import type { FieldId, ReportConfig } from './config.ts';
import { withKind } from './kind.ts';

export type Device = 'phone' | 'desktop' | 'pdf';

/** The phone shows name, set, number and language of every card in one cell, so there is room for few others. */
export const DEFAULT_COLUMNS: Record<Device, readonly FieldId[]> = {
  phone: ['name', 'set', 'number', 'lang', 'quantity', 'value'],
  desktop: [
    'name',
    'set',
    'number',
    'lang',
    'rarity',
    'variant',
    'condition',
    'location',
    'quantity',
    'price',
    'value',
    'change30',
  ],
  pdf: ['name', 'set', 'number', 'lang', 'variant', 'condition', 'quantity', 'price', 'value'],
};

const report = (changes: Partial<ReportConfig>): ReportConfig => ({
  search: '',
  filters: [],
  groupBy: [],
  sort: [{ field: 'value', dir: 'desc' }],
  columns: [...DEFAULT_COLUMNS.pdf],
  ...changes,
});

/** The whole collection, most valuable entries first. */
export const defaultConfig = (device: Device): ReportConfig => report({ columns: [...DEFAULT_COLUMNS[device]] });

export interface ReadyReport {
  id: string;
  name: string;
  /** The question it answers. */
  hint: string;
  config: ReportConfig;
}

export const READY_REPORTS: readonly ReadyReport[] = [
  {
    id: 'sets',
    name: 'Wert nach Set',
    hint: 'Welche Sets sind am meisten wert?',
    config: report({ groupBy: ['set'] }),
  },
  {
    id: 'sprachen',
    name: 'Wert nach Sprache',
    hint: 'Wie verteilt sich der Wert auf Spiele und Sprachen?',
    config: report({ groupBy: ['game', 'lang'] }),
  },
  {
    id: 'wertvollste',
    name: 'Wertvollste Karten',
    hint: 'Welche einzelnen Karten sind am teuersten?',
    config: withKind(
      report({
        filters: [{ field: 'price', op: 'known', known: true }],
        sort: [{ field: 'price', dir: 'desc' }],
      }),
      'card',
    ),
  },
  {
    id: 'gewinner',
    name: 'Gewinner der letzten 30 Tage',
    hint: 'Was ist im Wert gestiegen?',
    config: report({
      filters: [{ field: 'change30', op: 'range', min: 1, max: null }],
      sort: [{ field: 'change30', dir: 'desc' }],
      columns: ['name', 'set', 'number', 'lang', 'variant', 'quantity', 'value', 'change30', 'change7'],
    }),
  },
  {
    id: 'verlierer',
    name: 'Verlierer der letzten 30 Tage',
    hint: 'Was ist im Wert gefallen?',
    config: report({
      filters: [{ field: 'change30', op: 'range', min: null, max: -1 }],
      sort: [{ field: 'change30', dir: 'asc' }],
      columns: ['name', 'set', 'number', 'lang', 'variant', 'quantity', 'value', 'change30', 'change7'],
    }),
  },
  {
    id: 'ohne-preis',
    name: 'Ohne Preis',
    hint: 'Was fehlt im Gesamtwert?',
    config: report({
      filters: [{ field: 'price', op: 'known', known: false }],
      groupBy: ['set'],
      sort: [
        { field: 'quantity', dir: 'desc' },
        { field: 'name', dir: 'asc' },
      ],
      columns: ['name', 'set', 'number', 'lang', 'variant', 'condition', 'quantity', 'priceFlag'],
    }),
  },
  {
    id: 'ab-50',
    name: 'Ab 50 €',
    hint: 'Was lohnt sich zu graden oder zu versichern?',
    config: report({
      filters: [{ field: 'price', op: 'range', min: 5000, max: null }],
      sort: [{ field: 'price', dir: 'desc' }],
      columns: [
        'name',
        'set',
        'number',
        'lang',
        'variant',
        'condition',
        'grading',
        'location',
        'quantity',
        'price',
        'value',
      ],
    }),
  },
  {
    id: 'kaeufe',
    name: 'Käufe nach Monat',
    hint: 'Wann habe ich wie viel ausgegeben, und was ist daraus geworden?',
    config: report({
      filters: [{ field: 'paidOn', op: 'known', known: true }],
      groupBy: ['paidOn'],
      sort: [{ field: 'paidOn', dir: 'desc' }],
      columns: ['paidOn', 'name', 'set', 'number', 'lang', 'quantity', 'paidTotal', 'value', 'gain'],
    }),
  },
];
