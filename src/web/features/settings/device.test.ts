import { expect, test } from 'vitest';
import { checkDevice, type DeviceFacts } from './device.ts';

/** An iPhone on which everything is set up. */
const good: DeviceFacts = {
  kind: 'ios',
  isSecure: true,
  hasCamera: true,
  startsOffline: true,
  isInstalled: true,
  storage: { used: 12_345_678, isKept: true },
  appVersion: '1.0.0',
  serverVersion: '1.0.0',
};
const stateOf = (facts: Partial<DeviceFacts>) =>
  Object.fromEntries(checkDevice({ ...good, ...facts }).map(({ id, state }) => [id, state]));
const textOf = (id: string, facts: Partial<DeviceFacts>) =>
  checkDevice({ ...good, ...facts }).find((check) => check.id === id)!.text;

test('everything is fine on an installed app with HTTPS', () => {
  expect(new Set(Object.values(stateOf({})))).toEqual(new Set(['ok']));
});

test('without HTTPS the cause is named once and the rest follows from it', () => {
  const plain = { isSecure: false, hasCamera: false, startsOffline: false, storage: null };
  expect(stateOf(plain)).toMatchObject({ secure: 'todo', camera: 'todo', offline: 'todo' });
  expect(textOf('secure', plain)).toContain('https');
  expect(textOf('camera', plain)).toContain('sicheren Verbindung');
  expect(textOf('offline', plain)).toContain('sicheren Verbindung');
});

test('how to put the app on the home screen depends on the device', () => {
  expect(textOf('installed', { isInstalled: false, kind: 'ios' })).toContain('„Zu Home-Bildschirm hinzufügen“');
  expect(textOf('installed', { isInstalled: false, kind: 'android' })).toContain('Menü');
});

test('a computer needs neither camera nor home screen', () => {
  const desktop = { kind: 'desktop' as const, hasCamera: false, isInstalled: false };
  expect(stateOf(desktop)).toMatchObject({ camera: 'none', installed: 'none' });
});

test('the version tells which side is behind', () => {
  expect(textOf('version', {})).toBe('App und Server haben Version 1.0.0.');
  expect(stateOf({ serverVersion: '1.1.0' }).version).toBe('todo');
  expect(textOf('version', { serverVersion: '1.1.0' })).toContain('1.1.0');
  // Without an answer of the server there is nothing to compare.
  expect(stateOf({ serverVersion: null }).version).toBe('ok');
  expect(textOf('version', { serverVersion: null })).toBe('Die App hat Version 1.0.0.');
});

test('the storage says how much is used and whether the browser may clear it', () => {
  expect(textOf('storage', {})).toContain('12 MB');
  expect(stateOf({ storage: { used: 0, isKept: false } }).storage).toBe('ok');
  expect(textOf('storage', { storage: { used: 0, isKept: false } })).toContain('löschen');
});
