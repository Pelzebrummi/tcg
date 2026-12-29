import { expect, test } from 'vitest';
import { createThrottle } from './throttle.ts';

const clock = () => {
  let ms = Date.parse('2026-12-29T12:00:00Z');
  return { now: () => new Date(ms), pass: (seconds: number) => (ms += seconds * 1000) };
};

const waiting = (run: () => unknown): string | null => {
  try {
    run();
    return null;
  } catch (error) {
    return (error as Error).message;
  }
};

test('the wait starts after five failures and doubles up to 15 minutes', () => {
  const time = clock();
  const throttle = createThrottle(time.now);
  const attempt = () => throttle.begin('anna', '10.0.0.1');
  for (let i = 0; i < 5; i++) attempt();
  const waits: number[] = [];
  for (let i = 0; i < 7; i++) {
    let seconds = 0;
    while (waiting(attempt)) {
      time.pass(1);
      seconds++;
    }
    waits.push(seconds);
  }
  expect(waits).toEqual([30, 60, 120, 240, 480, 900, 900]);
});

test('the message names the remaining time', () => {
  const time = clock();
  const throttle = createThrottle(time.now);
  const attempt = () => throttle.begin('anna', '10.0.0.1');
  for (let i = 0; i < 5; i++) attempt();
  expect(waiting(attempt)).toContain('30 Sekunden');
  time.pass(29);
  expect(waiting(attempt)).toContain('1 Sekunde.');
  time.pass(1);
  attempt();
  time.pass(60);
  attempt();
  expect(waiting(attempt)).toContain('2 Minuten');
});

test('attempts count from their start, so many at once do not slip through', () => {
  const throttle = createThrottle(clock().now);
  const started = Array.from({ length: 50 }, () => waiting(() => throttle.begin('anna', '10.0.0.1')));
  expect(started.filter((message) => message === null)).toHaveLength(5);
});

test('a success forgets the name, and does not count against the address', () => {
  const throttle = createThrottle(clock().now);
  for (let i = 0; i < 4; i++) throttle.begin('anna', '10.0.0.1');
  throttle.begin('anna', '10.0.0.1').succeeded();
  for (let i = 0; i < 4; i++) throttle.begin('anna', '10.0.0.2');
  // Four failures are still on the address: one more is allowed, the next one is not.
  throttle.begin('ben', '10.0.0.1');
  expect(waiting(() => throttle.begin('carl', '10.0.0.1'))).toContain('Sekunden');
});

test('an IPv6 connection counts with its whole network, an IPv4 address by itself', () => {
  const throttle = createThrottle(clock().now);
  let guests = 0;
  const attempt = (address: string) => waiting(() => throttle.begin(`guest ${guests++}`, address));
  for (const address of ['2001:0:0:b::', '2001:0:0:b::1', '2001::b:0:0:0:2', '2001::b:1:2:3:4', '2001:0:0:b:5:6:7:8'])
    expect(attempt(address)).toBeNull();
  expect(attempt('2001:0:0:b::9')).toContain('30 Sekunden');
  expect(attempt('2001:0:0:c::9')).toBeNull();
  // This is how clients with IPv4 appear on a socket for both.
  for (let i = 1; i <= 6; i++) expect(attempt(`::ffff:10.0.0.${i}`)).toBeNull();
  for (let i = 0; i < 4; i++) attempt('10.0.0.1');
  expect(attempt('::ffff:10.0.0.1')).toContain('30 Sekunden');
});

test('a flood of invented names does not wash out the failures for a name', () => {
  const throttle = createThrottle(clock().now);
  for (let i = 0; i < 4; i++) throttle.begin('anna', `10.0.0.${i}`);
  for (let i = 0; i < 20_000; i++) throttle.begin(`guest ${i}`, `2001:db8:${i.toString(16)}::1`);
  throttle.begin('anna', '10.0.0.5');
  expect(waiting(() => throttle.begin('anna', '10.0.0.6'))).toContain('30 Sekunden');
});

test('old failures are forgotten', () => {
  const time = clock();
  const throttle = createThrottle(time.now);
  for (let i = 0; i < 4; i++) throttle.begin('anna', '10.0.0.1');
  time.pass(3601);
  for (let i = 0; i < 5; i++) throttle.begin('anna', '10.0.0.1');
  expect(waiting(() => throttle.begin('anna', '10.0.0.1'))).toContain('30 Sekunden');
});
