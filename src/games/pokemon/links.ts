import type { Archive } from './archive.ts';
import { paintingFile } from './dataset.ts';
import { fullName } from './names.ts';

export interface CardLinks {
  /** Equal for the same card in all languages and print runs. */
  group: string;
  /** Name on the German card, if there is one. */
  german: string | null;
  /** Address `<set>/<card>` of the same card in English. */
  english: string | null;
  /** The same for Japanese, but only when it is the same printing and not merely the same picture and text. */
  japanese: string | null;
}

/** What belongs together, by set and card. The dataset keeps this per painting. */
export const readLinks = async (
  archive: Archive,
  onPart: (part: number) => void,
): Promise<Map<string, Map<string, CardLinks>>> => {
  const links = new Map<string, Map<string, CardLinks>>();
  const files = archive.names.filter((name) => name.startsWith('paintings/'));
  for (const [i, name] of files.entries()) {
    if (i % 500 === 0) onPart(i / files.length);
    // A painting in another shape only costs the links of its few cards.
    const painting = paintingFile.safeParse(await archive.json(name)).data;
    if (!painting) continue;
    const position = new Map(painting.cards.flatMap((cards, at) => cards.map((c) => [`${c.set}/${c.id}`, at])));
    for (const [set, cards] of Object.entries(painting.prints)) {
      const ofSet = links.get(set) ?? new Map<string, CardLinks>();
      links.set(set, ofSet);
      for (const [id, print] of Object.entries(cards)) {
        const at = position.get(`${set}/${id}`);
        // Cards of other paintings appear as context.
        if (at === undefined || (print.painting && print.painting.id !== painting.id)) continue;
        const { english, japanese, german } = print.links?.counterparts ?? {};
        const germanCard = german && painting.prints[german.set]?.[german.id];
        ofSet.set(id, {
          group: `${painting.id}-${at}`,
          german: germanCard ? fullName(germanCard, 'de') : null,
          english: english ? `${english.set}/${english.id}` : null,
          japanese: japanese && !japanese.via ? `${japanese.set}/${japanese.id}` : null,
        });
      }
    }
  }
  return links;
};
