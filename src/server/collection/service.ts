import type { BulkPatch, ChangeResult, EntryPatch, NewEntry, Settings } from '#shared/api.ts';
import type { CollectionRow } from '#shared/card.ts';
import { type Condition, conditionsFor } from '#shared/conditions.ts';
import type { Day } from '#shared/days.ts';
import type { ProductType } from '#shared/products.ts';
import type { AppContext } from '../context.ts';
import type { Db } from '../db/open.ts';
import { badRequest, conflict } from '../http.ts';
import { loadMissing } from '../prices/wanted.ts';
import { getSettings } from '../settings/service.ts';
import { type Edit, runChange } from './changes.ts';
import { type EntryDraft, type EntryRow, livingEntries } from './entries.ts';
import {
  bulkPatchInput,
  type EntryChange,
  entryPatchInput,
  idsInput,
  MAX_QUANTITY,
  newEntryInput,
  read,
} from './input.ts';
import { rowsOf } from './rows.ts';
import { catalogTarget, changedTarget, correctedTarget, manualTarget, productOf, type Target } from './target.ts';
import type { StoredFacts } from './value.ts';

/** The whole collection of a user. One transaction, so an import finishing meanwhile cannot mix two catalogues. */
export const listCollection = (ctx: AppContext, userId: number): CollectionRow[] =>
  ctx.db.transaction(() => rowsOf(ctx, userId, livingEntries(ctx.db, userId)))();

/** Adds the pieces of `line` to `twin`, a line for exactly the same cards. */
const pour = (edit: Edit, line: EntryDraft, twin: EntryRow): void => {
  const quantity = twin.quantity + line.quantity;
  if (quantity > MAX_QUANTITY) throw badRequest(`Mehr als ${MAX_QUANTITY} Stück pro Eintrag sind nicht möglich.`);
  const days = [twin.own_price_day, line.own_price_day].filter((day) => day !== null).sort();
  const facts = JSON.parse(twin.facts) as StoredFacts;
  // Without a price at the moment, the last known one counts, and only one of them may still have it.
  facts.market ??= (JSON.parse(line.facts) as StoredFacts).market;
  edit.update(twin, {
    quantity,
    photo: twin.photo ?? line.photo,
    own_price_day: days.at(-1) ?? null,
    facts: JSON.stringify(facts),
  });
};

/** Returns the entry in which the pieces are then. */
const place = (edit: Edit, line: EntryDraft): EntryRow => {
  const twin = edit.twin(line);
  if (!twin) return edit.insert(line);
  pour(edit, line, twin);
  return twin;
};

/** An edited entry that now equals another line joins it. */
const mergeEqual = (edit: Edit, entry: EntryRow): void => {
  const twin = edit.twin(entry, entry.id);
  if (!twin) return;
  pour(edit, entry, twin);
  edit.remove(entry);
  edit.moved(entry.id, twin.id, entry.quantity);
};

const usualCondition = (product: ProductType | null, settings: Settings): Condition =>
  product ? 'SEALED' : settings.defaultCondition;

type State = Pick<EntryRow, 'condition' | 'grader' | 'grade'>;

/** Cards and products have scales of their own, and nobody grades a box. */
const checkState = ({ facts, condition, grader, grade }: State & Pick<EntryRow, 'facts'>): void => {
  const product = productOf({ facts });
  if (!conditionsFor(product).includes(condition))
    throw badRequest(`Dieser Zustand passt nicht zu ${product ? 'einem Produkt' : 'einer Karte'}.`);
  if (product && (grader !== null || grade !== null)) throw badRequest('Produkte haben kein Grading.');
};

/** What an entry keeps of its state when it is about `target` from now on. */
const stateFor = (target: Target, { facts, condition, grader, grade }: EntryRow, settings: Settings): State => {
  const product = productOf(target);
  return Boolean(product) === Boolean(productOf({ facts }))
    ? { condition, grader, grade }
    : { condition: usualCondition(product, settings), grader: null, grade: null };
};

/**
 * Adds cards to the collection. `photo` is the name of a file in the photo folder. If the line already has a photo,
 * the new one is not used: compare `rows[0].photo`.
 */
export const addEntry = (
  ctx: AppContext,
  userId: number,
  input: NewEntry,
  photo: string | null = null,
): ChangeResult => {
  const entry = read(newEntryInput, input);
  const result = runChange(
    ctx,
    userId,
    'add',
    (edit, today) => {
      const settings = getSettings(ctx.db, userId);
      const target = entry.manual
        ? manualTarget(ctx, entry.manual, entry, settings)
        : catalogTarget(ctx, userId, { ...entry, printKey: entry.printKey! }, settings);
      const ownPrice = entry.ownPrice ?? null;
      const line: EntryDraft = {
        ...target,
        condition: entry.condition ?? usualCondition(productOf(target), settings),
        grader: entry.grader ?? null,
        grade: entry.grade ?? null,
        quantity: entry.quantity ?? 1,
        location: entry.location ?? null,
        note: entry.note ?? null,
        paid: entry.paid ?? null,
        paid_on: entry.paidOn ?? null,
        own_price: ownPrice,
        own_price_day: ownPrice === null ? null : today,
        photo,
        added_at: ctx.now().toISOString(),
      };
      checkState(line);
      place(edit, line);
    },
    entry.requestId,
  );
  loadMissing(ctx, result.rows);
  return result;
};

const patched = (entry: EntryRow, change: EntryChange, today: Day) => {
  const ownPrice = change.ownPrice === undefined ? entry.own_price : change.ownPrice;
  return {
    condition: change.condition ?? entry.condition,
    grader: change.grader === undefined ? entry.grader : change.grader,
    grade: change.grade === undefined ? entry.grade : change.grade,
    quantity: change.quantity ?? entry.quantity,
    location: change.location === undefined ? entry.location : change.location,
    note: change.note === undefined ? entry.note : change.note,
    paid: change.paid === undefined ? entry.paid : change.paid,
    paid_on: change.paidOn === undefined ? entry.paid_on : change.paidOn,
    own_price: ownPrice,
    own_price_day: ownPrice === entry.own_price ? entry.own_price_day : ownPrice === null ? null : today,
  } satisfies Partial<EntryDraft>;
};

/** Joins entries that have become equal, from the newest to the oldest, so that the oldest line remains. */
const mergeAll = (edit: Edit, ids: readonly number[]): void => {
  for (const id of ids.toReversed()) mergeEqual(edit, edit.get([id])[0]!);
};

/** Ids of the other entries with the same card, for example in another condition. */
const othersOfCard = (db: Db, { id, user_id, print_key }: EntryRow): number[] =>
  db
    .prepare('SELECT id FROM main.entry WHERE print_key = ? AND user_id = ? AND id <> ? AND removed_at IS NULL')
    .pluck()
    .all(print_key, user_id, id) as number[];

export const patchEntry = (
  ctx: AppContext,
  userId: number,
  id: number,
  input: EntryPatch,
  requestId: string | null = null,
): ChangeResult => {
  const { seen, count, ...change } = read(entryPatchInput, input);
  const work = (edit: Edit, today: Day) => {
    const entry = edit.get([id])[0]!;
    if (entry.updated_at !== seen)
      throw conflict('Der Eintrag wurde inzwischen geändert. Bitte sieh ihn dir noch einmal an.');
    if (count !== undefined && count > entry.quantity)
      throw badRequest(
        `Von ${productOf(entry) ? 'diesem Produkt' : 'dieser Karte'} sind nur ${entry.quantity} Stück eingetragen.`,
      );
    const settings = getSettings(ctx.db, userId);
    const target = changedTarget(ctx, userId, entry, change, settings);
    const state = stateFor(target, entry, settings);
    const next = { ...target, ...patched({ ...entry, ...state }, change, today) };
    checkState(next);
    const { manual, lang } = change;
    if (manual) {
      const others = edit.get(othersOfCard(ctx.db, entry));
      for (const other of others) {
        const corrected = correctedTarget(ctx, other, manual, lang, settings);
        edit.update(other, { ...corrected, ...stateFor(corrected, other, settings) });
      }
      edit.update(entry, next);
      mergeAll(
        edit,
        [entry.id, ...others.map(({ id }) => id)].sort((a, b) => a - b),
      );
    } else if (count === undefined || count === entry.quantity) {
      mergeEqual(edit, edit.update(entry, next));
    } else {
      edit.update(entry, { quantity: entry.quantity - count });
      edit.moved(entry.id, place(edit, { ...entry, ...next, quantity: count }).id, count);
    }
  };
  const result = runChange(ctx, userId, 'edit', work, requestId);
  loadMissing(ctx, result.rows);
  return result;
};

/** The same change for many entries. */
export const patchEntries = (
  ctx: AppContext,
  userId: number,
  input: BulkPatch,
  requestId: string | null = null,
): ChangeResult => {
  const { ids, patch } = read(bulkPatchInput, input);
  const work = (edit: Edit, today: Day) => {
    // All are changed before any are merged. Otherwise a merged sum could be overwritten by the next one's change.
    const changed = edit.get(ids).map((entry) => {
      const next = patched(entry, patch, today);
      checkState({ ...next, facts: entry.facts });
      return edit.update(entry, next).id;
    });
    mergeAll(edit, changed);
  };
  return runChange(ctx, userId, 'bulk', work, requestId);
};

export const removeEntries = (
  ctx: AppContext,
  userId: number,
  input: { ids: number[] },
  requestId: string | null = null,
): ChangeResult => {
  const { ids } = read(idsInput, input);
  const work = (edit: Edit) => {
    for (const entry of edit.get(ids)) edit.remove(entry);
  };
  return runChange(ctx, userId, 'remove', work, requestId);
};
