import { expect, test } from 'vitest';
import { halfFloats, readCharacters } from './sources.ts';

test('reads 16-bit numbers from a NumPy file', () => {
  const text = "{'descr': '<f2', 'fortran_order': False, 'shape': (2, 3), }";
  const header = Buffer.from(`\x93NUMPY\x01\x00\x00\x00${text.padEnd(117)}\n`, 'latin1');
  header.writeUInt16LE(118, 8);
  // 0, 1, -2, 0.5, the smallest number above zero, 65504
  const data = Buffer.from(new Uint16Array([0x0000, 0x3c00, 0xc000, 0x3800, 0x0001, 0x7bff]).buffer);
  const read = halfFloats(Buffer.concat([header, data]), 2, 3);
  expect([...read(0)]).toEqual([0, 1, -2]);
  expect([...read(1)]).toEqual([0.5, 2 ** -24, 65504]);
  expect(() => halfFloats(Buffer.concat([header, data]), 3, 3)).toThrow(/shape/);
});

test('reads the characters of the text model, blank first and space last', () => {
  const yml = [
    'PostProcess:',
    '  name: CTCLabelDecode',
    '  character_dict:',
    '  - "\\u3000"',
    '  - 一',
    "  - ''''",
    "  - '!'",
    "  - '\"'",
    '  - "\\\\"',
    '  - A',
    '',
  ].join('\n');
  expect(readCharacters(yml)).toEqual(['', '\u3000', '一', "'", '!', '"', '\\', 'A', ' ']);
  expect(() => readCharacters('Global:\n  model_name: x\n')).toThrow(/character_dict/);
});
