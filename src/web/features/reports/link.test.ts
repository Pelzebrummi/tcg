import { expect, test } from 'vitest';
import { defaultConfig } from '#shared/report/defaults.ts';
import { matchPath } from '../../app/router.ts';
import { readReportPath, reportPath } from './link.ts';

test('a report survives the way through its address', () => {
  const config = {
    ...defaultConfig('phone'),
    search: 'Glurak リザードン & 100 %',
    filters: [{ field: 'set', op: 'in' as const, values: ['pokemon/german/perfect-order', ''] }],
    groupBy: ['game', 'lang'],
  };
  const path = reportPath(config);
  expect(path).toMatch(/^\/auswertung\/ansicht\/[\w-]+$/);
  expect(readReportPath(matchPath('/auswertung/ansicht/:view', path)!.view!)).toEqual(config);
});

test('a damaged address is no report', () => {
  for (const view of ['', 'abc', 'bnVsbA', 'e30', '%%%']) expect(readReportPath(view)).toBe(null);
});
