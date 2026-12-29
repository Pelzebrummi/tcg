// ONNX files are protocol buffers. The search needs a single multiplication, and writing that model here is shorter
// than shipping one more file.

type Field = [number: number, value: number | string | Uint8Array | Field[]];

const varint = (value: number): number[] => {
  const bytes: number[] = [];
  let rest = value;
  for (; rest > 127; rest >>>= 7) bytes.push((rest & 127) | 128);
  return [...bytes, rest];
};

const encode = (fields: Field[]): Uint8Array =>
  Buffer.concat(
    fields.map(([number, value]) => {
      if (typeof value === 'number') return Buffer.from([...varint(number << 3), ...varint(value)]);
      const body = typeof value === 'string' ? Buffer.from(value) : value instanceof Uint8Array ? value : encode(value);
      return Buffer.concat([Buffer.from([...varint((number << 3) | 2), ...varint(body.length)]), body]);
    }),
  );

const UINT8 = 2;
const INT32 = 6;

/** A matrix whose sizes are only known when it is used. */
const matrix = (name: string, type: number, rows: string, columns: string): Field[] => [
  [1, name],
  [
    2,
    [
      [
        1,
        [
          [1, type],
          [
            2,
            [
              [1, [[2, rows]]],
              [1, [[2, columns]]],
            ],
          ],
        ],
      ],
    ],
  ],
];

/**
 * scores = (gallery - 128) x (crops - 128), all in whole numbers.
 * Unsigned times unsigned is on purpose: with signed bytes, processors without VNNI cut off large sums.
 */
export const searchModel = (): Uint8Array =>
  encode([
    [1, 8],
    [
      7,
      [
        [
          1,
          [
            [1, 'gallery'],
            [1, 'crops'],
            [1, 'middle'],
            [1, 'middle'],
            [2, 'scores'],
            [4, 'MatMulInteger'],
          ],
        ],
        [2, 'search'],
        [
          5,
          [
            [2, UINT8],
            [8, 'middle'],
            [9, Uint8Array.of(128)],
          ],
        ],
        [11, matrix('gallery', UINT8, 'pictures', 'dim')],
        [11, matrix('crops', UINT8, 'dim', 'count')],
        [12, matrix('scores', INT32, 'pictures', 'count')],
      ],
    ],
    [
      8,
      [
        [1, ''],
        [2, 13],
      ],
    ],
  ]);
