import BetterSqlite3 from 'better-sqlite3';

/** A print as far as recognition needs it. */
export interface Print {
  key: string;
  game: string;
  langs: readonly string[];
  number: string | null;
  /** Equal for the same card in other languages and print runs. */
  group: string | null;
  /** Names of its set in different languages, which show that two sets are the same. */
  setNames: readonly string[];
  image: string | null;
  reprint: boolean;
}

/** A print that uses a picture; `variantKey` when the picture belongs to one of its variants only. */
export interface PictureUse {
  print: Print;
  variantKey: string | null;
}

export interface Prints {
  /** One picture may belong to several prints. */
  withPicture(image: string): PictureUse[];
  /** The same card in one of the languages or, without them, in all, whatever print run. */
  sameCard(group: string, game: string, langs: readonly string[] | null): Print[];
  /** All numbers of a game that have no total. */
  numbers(game: string): readonly string[];
  close(): void;
}

interface Row {
  key: string;
  game: string;
  langs: string;
  number: string | null;
  card_group: string | null;
  image: string | null;
  reprint: number;
  set_name: string;
  set_name_alt: string | null;
  variant: string | null;
}

const COLUMNS = `p.key, p.game, p.langs, p.number, p.card_group, p.image, p.reprint,
  s.name AS set_name, s.name_alt AS set_name_alt`;

const toPrint = (row: Row): Print => ({
  key: row.key,
  game: row.game,
  langs: row.langs.split(','),
  number: row.number,
  group: row.card_group,
  setNames: row.set_name_alt ? [row.set_name, row.set_name_alt] : [row.set_name],
  image: row.image,
  reprint: row.reprint === 1,
});

/** Reads the catalogue while imports may be writing to it. */
export const openPrints = (catalogDb: string): Prints => {
  const db = new BetterSqlite3(catalogDb, { readonly: true, fileMustExist: true });
  db.pragma('busy_timeout = 30000');
  const pictures = db.prepare(`
    SELECT ${COLUMNS}, NULL AS variant FROM print p JOIN card_set s ON s.id = p.set_id WHERE p.image = :image
    UNION ALL
    SELECT ${COLUMNS}, v.key FROM variant v JOIN print p ON p.id = v.print_id JOIN card_set s ON s.id = p.set_id
    WHERE v.image = :image`);
  const group = db.prepare(
    `SELECT ${COLUMNS}, NULL AS variant FROM print p JOIN card_set s ON s.id = p.set_id
     WHERE p.card_group = ? AND p.game = ?`,
  );
  const alone = db.prepare(`SELECT DISTINCT number FROM print WHERE game = ? AND number NOT LIKE '%/%'`);
  const numbers = new Map<string, readonly string[]>();
  return {
    withPicture: (image) =>
      (pictures.all({ image }) as Row[]).map((row) => ({ print: toPrint(row), variantKey: row.variant })),
    sameCard: (name, game, langs) =>
      (group.all(name, game) as Row[])
        .map(toPrint)
        .filter((print) => langs === null || print.langs.some((lang) => langs.includes(lang))),
    numbers: (game) => {
      const known = numbers.get(game) ?? (alone.pluck().all(game) as string[]);
      numbers.set(game, known);
      return known;
    },
    close: () => db.close(),
  };
};
