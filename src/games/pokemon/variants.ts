import type { VariantInput } from '../types.ts';
import type { RawCard, RawVariant, Vocabulary } from './dataset.ts';
import { EDITIONS, ERRORS, FINISHES, MATERIALS, STAMPS, TELLS } from './labels.ts';
import { remembered } from './remembered.ts';

/** Editions that stand in front of the finish: 1. Edition Holo. The others follow it. */
const LEADING = new Set(['first_edition', 'unlimited', 'shadowless']);
const PICTURE_ID = /^[0-9a-f]{32}$/;

export const pictureId = (id: string | undefined): string | null => (id && PICTURE_ID.test(id) ? id : null);

const known = Object.entries(TELLS).sort(([a], [b]) => b.length - a.length);

/** German if the text consists of known sentences only, otherwise as it is. */
export const germanTell = (text: string, germanSpecies: (english: string) => string): string => {
  const silhouette = /^A small coloured (.+) silhouette at the bottom right of the card: the mark of the /.exec(text);
  if (silhouette) {
    return `Kleine farbige Silhouette von ${germanSpecies(silhouette[1]!)} unten rechts; Karte aus einem fertigen Deck.`;
  }
  const parts: string[] = [];
  for (let rest = text.trim(); rest; ) {
    const sentence = known.find(([english]) => rest.startsWith(english));
    if (!sentence) return text;
    parts.push(sentence[1]);
    rest = rest.slice(sentence[0].length).trimStart();
  }
  return parts.join(' ');
};

export interface VariantLabels {
  finish(code: string | undefined): string | null;
  edition(code: string | undefined): string | null;
  stamp(code: string | undefined): string | null;
  material(code: string | undefined): string | null;
  error(code: string | undefined): string | null;
  tell(text: string | null | undefined): string | null;
}

/** Labels for coded values, with the names of the dataset's vocabulary for everything without a translation. */
export const variantLabels = (vocabulary: Vocabulary, germanSpecies: (english: string) => string): VariantLabels => {
  const label =
    (german: Record<string, string>, group: Record<string, { label: string }>) =>
    (code: string | undefined): string | null =>
      code === undefined ? null : (german[code] ?? group[code]?.label ?? code.replaceAll('_', ' '));
  const plainStamp = label(STAMPS, vocabulary.stamp);
  const stamp = remembered((code) => {
    const text = plainStamp(code) ?? '';
    if (STAMPS[code]) return text;
    const name = text.replace(/(?: logo)?(?: stamp)?$/i, '');
    const [, species, before = '', after = before] = /^(.+?)( \d+)? silhouette( \d+)?$/i.exec(name) ?? [];
    return species ? `Silhouette ${germanSpecies(species)}${after}` : `Stempel „${name.replaceAll('"', '')}“`;
  });
  const tell = remembered((text) => germanTell(text, germanSpecies));
  return {
    finish: label(FINISHES, vocabulary.finish),
    edition: label(EDITIONS, vocabulary.edition),
    material: label(MATERIALS, vocabulary.material),
    error: label(ERRORS, vocabulary.errorState),
    stamp: (code) => (code === undefined ? null : stamp(code)),
    tell: (text) => (text ? tell(text) : null),
  };
};

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const labelOf = (v: RawVariant, labels: VariantLabels, sharedStamp: boolean): string => {
  const leading = v.edition !== undefined && LEADING.has(v.edition);
  const edition = labels.edition(v.edition);
  const finish = leading && v.finish === 'non_holo' ? null : labels.finish(v.finish);
  const error = labels.error(v.errorState);
  const parts = [
    [leading ? edition : null, finish].filter(Boolean).join(' '),
    leading ? null : edition,
    labels.material(v.material),
    sharedStamp ? null : labels.stamp(v.stamp),
    error && `Fehldruck: ${error}`,
  ];
  return capital(parts.filter(Boolean).join(', ')) || 'Standard';
};

const repeated = (labels: readonly string[]): Set<string> =>
  new Set(labels.filter((label, i) => labels.indexOf(label) !== i));

/** Labels that tell the variants of one card apart. */
const uniqueLabels = (variants: readonly RawVariant[], labels: VariantLabels): string[] => {
  // A stamp all variants have says nothing about the difference between them.
  const sharedStamp = variants.every((v) => v.stamp === variants[0]!.stamp);
  const first = variants.map((v) => labelOf(v, labels, sharedStamp));
  const twice = repeated(first);
  const coded = first.map((label, i) => {
    const code = variants[i]!.serialCode;
    return twice.has(label) && code ? `${label}, Code ${code}` : label;
  });
  const stillTwice = repeated(coded);
  const used = new Map<string, number>();
  return coded.map((label) => {
    if (!stillTwice.has(label)) return label;
    const n = (used.get(label) ?? 0) + 1;
    used.set(label, n);
    return n === 1 ? label : `${label} (${n})`;
  });
};

/** The variants of a card without prices. */
export const variantsOf = (card: RawCard, labels: VariantLabels): VariantInput[] => {
  const cardPicture = pictureId(card.picture?.front?.image);
  const names = uniqueLabels(card.variants, labels);
  return card.variants.map((v, i) => {
    // `of` marks another variant's photo that stands in for a missing one.
    const own = v.picture?.front?.of === undefined ? pictureId(v.picture?.front?.image) : null;
    const shown = own ?? cardPicture;
    return {
      key: v.id,
      label: names[i]!,
      finish: labels.finish(v.finish),
      edition: labels.edition(v.edition),
      stamp: labels.stamp(v.stamp),
      tell: labels.tell(v.tell?.text),
      image: own === cardPicture ? null : own,
      // The mask only lines up with the picture it was made for.
      foil: v.foil ? { effect: v.foil.effect, mask: v.foil.image === shown ? pictureId(v.foil.mask) : null } : null,
      isDefault: v.id === card.defaultVariant,
    };
  });
};
