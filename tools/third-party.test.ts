import { globSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

/** First column of the tables, which may name several packages. */
const listed = new Set(
  [...readFileSync('THIRD-PARTY.md', 'utf8').matchAll(/^\| ([^|]+?) +\|/gm)].flatMap(([, names]) => names!.split(', ')),
);

interface Package {
  dev?: boolean;
  devOptional?: boolean;
  os?: string[];
  cpu?: string[];
}
const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as { packages: Record<string, Package> };

const HOW = 'Bitte mit Lizenz und Copyright in THIRD-PARTY.md eintragen';

test.each(['linux', 'win32'])('every package the server needs on %s is named with its licence', (system) => {
  const missing = Object.entries(lock.packages)
    .filter(([path, { dev, devOptional }]) => path !== '' && !dev && !devOptional)
    .filter(([, { os = [system], cpu = ['x64'] }]) => os.includes(system) && cpu.includes('x64'))
    .map(([path]) => path.slice(path.lastIndexOf('node_modules/') + 'node_modules/'.length))
    // The Dockerfile and desktop/build.ts delete these again.
    .filter((name) => !/^@img\/sharp-(.*musl.*|wasm32)$/.test(name))
    .filter((name) => !listed.has(name));
  expect(missing, HOW).toEqual([]);
});

test('every package the web app imports is named with its licence', () => {
  const imported = globSync('src/web/**/*.{ts,tsx}', { exclude: ['**/*.test.*', '**/test*'] }).flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/from '((?:@[\w-]+\/)?[a-z][\w-]*)/g)].map(([, name]) => name!),
  );
  expect(new Set(imported)).toContain('react');
  expect(
    [...new Set(imported)].filter((name) => !listed.has(name)),
    HOW,
  ).toEqual([]);
});
