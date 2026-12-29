import { expect, test } from 'vitest';
import { defaultConfig } from '#shared/report/defaults.ts';
import { matchPath } from '../../app/router.ts';
import { readReportPath, readViewPath, reportPath, viewPath } from './link.ts';
import { type View, viewOf } from './view.ts';

const config = {
  ...defaultConfig('phone'),
  search: 'Glurak リザードン & 100 %',
  filters: [
    { field: 'set', op: 'in' as const, values: ['pokemon/german/perfect-order', ''] },
    { field: 'addedAt', op: 'last' as const, days: 30 },
  ],
  groupBy: ['game', 'lang'],
};
const viewIn = (path: string) => matchPath('/auswertung/ansicht/:view', path)!.view!;
/** An address with any content, for example from another version of the app. */
const damaged = (changes: object) => viewIn(reportPath({ ...config, ...changes }));

test('a report survives the way through its address', () => {
  const path = reportPath(config);
  expect(path).toMatch(/^\/auswertung\/ansicht\/[\w-]+$/);
  expect(readReportPath(viewIn(path))).toEqual(config);
});

test('the address also knows the way into the report and the saved one behind it', () => {
  const view: View = {
    config,
    opened: [
      { label: 'Perfekte Ordnung', filter: config.filters[0]!, levels: ['set'] },
      { label: 'Einzelne Karten', filter: null, levels: [] },
    ],
    name: 'Wert nach Set',
    saved: 7,
  };
  const path = viewPath(view);
  expect(readViewPath(path)).toEqual(view);
  expect(readReportPath(viewIn(path))).toEqual(config);
  expect(viewPath(viewOf(config))).toBe(reportPath(config));
  expect(readViewPath('/auswertung')).toBe(null);
});

test('a damaged address is no report', () => {
  for (const view of ['', 'abc', 'bnVsbA', 'e30', '%%%']) expect(readReportPath(view)).toBe(null);
  const broken = [
    { filters: [null] },
    { filters: [{ field: 'set', op: 'in' }] },
    { filters: [{ field: 'set', op: 'in', values: [1] }] },
    { filters: [{ field: 'price', op: 'range', min: '1', max: null }] },
    { filters: [{ field: 'paidOn', op: 'days', from: 5, to: null }] },
    { filters: [{ field: 'paidOn', op: 'last', days: '30' }] },
    { filters: [{ field: 'paidOn', op: 'later' }] },
    { groupBy: [7] },
    { columns: 'name' },
    { sort: [{ field: 'name' }] },
  ];
  for (const changes of broken) expect(readReportPath(damaged(changes)), JSON.stringify(changes)).toBe(null);
});

test('an unknown way into the report does not make it unreadable', () => {
  expect(readReportPath(damaged({ opened: [{ label: 'Set' }], saved: 'x' }))).toEqual(config);
  expect(readViewPath(reportPath({ ...config, ...{ opened: 'x', name: 5, saved: -1 } }))).toEqual(viewOf(config));
});
