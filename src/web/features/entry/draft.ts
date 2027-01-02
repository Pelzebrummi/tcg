import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import type { EntryFields, Settings } from '#shared/api.ts';
import type { PrintDetail, PrintSummary, VariantInfo } from '#shared/card.ts';
import { conditionsFor, usualCondition } from '#shared/conditions.ts';
import type { GameMeta } from '#shared/game.ts';
import { setName } from '#shared/names.ts';
import { printQuery, useGame, useSettings } from '../../app/queries.ts';

/** Which card is added, with what is already known about the copy. */
export interface AddRequest {
  printKey: string;
  variantKey?: string | null;
  lang?: string | null;
}

/** The label names a stamp only when it tells the variants of the card apart. */
export const variantTitle = ({ label, stamp }: Pick<VariantInfo, 'label' | 'stamp'>): string =>
  stamp && !label.includes(stamp) ? `${label}, ${stamp}` : label;

/** A complete form for a card or a product: what was chosen so far, and the usual values for everything else. */
export const draftOf = (
  print: Pick<PrintSummary, 'game' | 'product' | 'langs' | 'variants'>,
  settings: Pick<Settings, 'defaultCondition' | 'preferredLang'>,
  { variantKey, lang, condition, ...details }: Partial<EntryFields>,
): EntryFields => {
  const { product } = print;
  const usual = print.variants.find(({ isDefault }) => isDefault) ?? print.variants[0];
  const preferred = settings.preferredLang[print.game];
  const isPrinted = (code: string | undefined): code is string => code !== undefined && print.langs.includes(code);
  return {
    // Always in this order, because attempts to add a card are compared as text.
    // What is typed by hand may have been called a card before, and that has a scale of its own.
    condition: condition && conditionsFor(product).includes(condition) ? condition : usualCondition(product, settings),
    grader: null,
    grade: null,
    quantity: 1,
    location: null,
    note: null,
    paid: null,
    paidOn: null,
    ownPrice: null,
    ...details,
    ...(product && { grader: null, grade: null }),
    // The card may have been exchanged since the choice.
    variantKey: print.variants.some(({ key }) => key === variantKey) ? variantKey! : (usual?.key ?? ''),
    lang: isPrinted(lang) ? lang : isPrinted(preferred) ? preferred : (print.langs[0] ?? ''),
  };
};

export interface Edition {
  /** For a selection field. */
  id: string;
  printKey: string;
  lang: string;
  label: string;
}

/**
 * The card in all its languages, the shown one first. Some prints exist in several languages, others have a print of
 * their own for each. Of several print runs in another language the server names the one that fits best first.
 */
export const editionsOf = (
  print: Pick<PrintDetail, 'key' | 'langs' | 'siblings'>,
  { languages }: Pick<GameMeta, 'languages'>,
): Edition[] => {
  const nameOf = (lang: string) => languages.find(({ code }) => code === lang)?.name ?? lang;
  const own = print.langs.map((lang) => ({
    id: `${lang}|${print.key}`,
    printKey: print.key,
    lang,
    label: nameOf(lang),
  }));
  const others = [...Map.groupBy(print.siblings, ({ lang }) => lang)]
    .filter(([lang]) => !print.langs.includes(lang))
    .map(([lang, [first]]) => {
      const best = first!;
      const label = `${nameOf(lang)}: ${[best.setName, best.number].filter(Boolean).join(' ')}`;
      return { id: `${lang}|${best.key}`, printKey: best.key, lang, label };
    });
  const order = (lang: string) => languages.findIndex(({ code }) => code === lang);
  return [...own, ...others.sort((a, b) => order(a.lang) - order(b.lang))];
};

/** What the person has said about the copy so far. */
export interface Chosen {
  printKey: string;
  fields: Partial<EntryFields>;
}

/** What is known before the person says anything. */
export const chosenIn = ({ printKey, variantKey, lang }: AddRequest): Chosen => ({
  printKey,
  fields: { ...(variantKey ? { variantKey } : {}), ...(lang ? { lang } : {}) },
});

/**
 * A form that describes a new copy of a card. The card itself can be exchanged, for example for its language. With what
 * a list or a scan already knows about the card, the form is there without waiting. Where the choice is kept is up to
 * the form.
 */
export const useDraft = (
  request: AddRequest,
  known: PrintSummary | undefined,
  [{ printKey, fields }, setChosen]: [Chosen, (next: (current: Chosen) => Chosen) => void],
) => {
  const settings = useSettings();
  const start = useMemo(() => known && { ...known, text: null, siblings: [], published: [], links: [] }, [known]);
  const { data, error, isPlaceholderData, refetch } = useQuery({
    ...printQuery(printKey),
    placeholderData: (previous) => previous ?? start,
  });
  // Also when its details cannot be loaded.
  const print = data ?? (start?.key === printKey ? start : undefined);
  const game = useGame(print?.game ?? '');
  const editions = useMemo(() => (print ? editionsOf(print, game) : []), [print, game]);
  const draft = print ? draftOf(print, settings, fields) : null;
  const untouched = print ? draftOf(print, settings, chosenIn(request).fields) : null;
  return {
    print,
    error,
    /** Another card was chosen and is still being loaded. */
    isExchanging: isPlaceholderData && print?.key !== printKey,
    reload: () => void refetch(),
    editions,
    draft,
    isChanged: printKey !== request.printKey || JSON.stringify(draft) !== JSON.stringify(untouched),
    change: (changes: Partial<EntryFields>) =>
      setChosen((current) => ({ ...current, fields: { ...current.fields, ...changes } })),
    /** Exchanges the card and keeps condition, quantity and so on. */
    exchange: ({ printKey: next, lang }: Pick<Edition, 'printKey' | 'lang'>) =>
      setChosen(({ fields: before }) => ({ printKey: next, fields: { ...before, lang } })),
  };
};

/** "Optimale Ordnung, 119/088" */
export const placeOf = (print: Pick<PrintSummary, 'set' | 'number'>): string =>
  [setName(print.set), print.number].filter(Boolean).join(', ');
