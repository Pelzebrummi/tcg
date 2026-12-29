import { expect, test } from 'vitest';
import { comparableName, splitAdditions } from './names.ts';

test('takes stacked additions off the end of a product name', () => {
  expect(splitAdditions('Kestrel - Last Call (007) (Brawl Champ)')).toEqual({
    name: 'Kestrel - Last Call',
    additions: ['007', 'Brawl Champ'],
  });
  expect(splitAdditions(' Moth ')).toEqual({ name: 'Moth', additions: [] });
});

test('leaves brackets alone that belong to the name', () => {
  expect(splitAdditions("(Don't Look) Down (Epic)")).toEqual({ name: "(Don't Look) Down", additions: ['Epic'] });
  expect(splitAdditions('Mr.7(Moth) (Full Art)')).toEqual({ name: 'Mr.7(Moth)', additions: ['Full Art'] });
  expect(splitAdditions('(Parallel)')).toEqual({ name: '(Parallel)', additions: [] });
});

test('compares names of two sources without accents, case and punctuation', () => {
  expect(comparableName('El Capitán - “Last” Call!')).toBe(comparableName("el capitan: 'last' call"));
  expect(comparableName('Kestrel')).not.toBe(comparableName('Kestrels'));
});
