/** Every 16-bit floating point number, by its bits. */
const halfTable = (): Float32Array =>
  Float32Array.from({ length: 65536 }, (_, bits) => {
    const exponent = (bits >> 10) & 31;
    const fraction = bits & 1023;
    const size =
      exponent === 0
        ? fraction * 2 ** -24
        : exponent === 31
          ? fraction
            ? Number.NaN
            : Number.POSITIVE_INFINITY
          : (1024 + fraction) * 2 ** (exponent - 25);
    return bits & 0x8000 ? -size : size;
  });

/** Gives access to the rows of a NumPy file (version 1) with 16-bit floating point numbers. */
export const halfFloats = (file: Buffer, rows: number, columns: number): ((row: number) => Float32Array) => {
  const start = 10 + file.readUInt16LE(8);
  const header = file.toString('latin1', 10, start);
  if (!header.includes("'<f2'") || !header.includes(`(${rows}, ${columns})`) || header.includes('True'))
    throw new Error(`Unexpected type or shape: ${header.trim()}`);
  if (file.length !== start + rows * columns * 2) throw new Error('The file is incomplete');
  const values = halfTable();
  return (row) =>
    Float32Array.from({ length: columns }, (_, i) => values[file.readUInt16LE(start + (row * columns + i) * 2)]!);
};

/** The characters of a PaddleOCR reading model by class: nothing, the dictionary of its inference.yml, a space. */
export const readCharacters = (yml: string): string[] => {
  const lines = yml.split('\n');
  const from = lines.findIndex((line) => line.trim() === 'character_dict:') + 1;
  if (from === 0) throw new Error('character_dict is missing');
  const characters: string[] = [];
  for (const line of lines.slice(from)) {
    const value = /^ {2}- (.*?)\r?$/.exec(line)?.[1];
    if (value === undefined) break;
    if (value.length > 1 && value.startsWith("'")) characters.push(value.slice(1, -1).replaceAll("''", "'"));
    else if (value.length > 1 && value.startsWith('"')) characters.push(JSON.parse(value) as string);
    else characters.push(value);
  }
  return ['', ...characters, ' '];
};
