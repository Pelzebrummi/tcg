# Sealed Products Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Booster boxes, trainer boxes and other sealed products can be searched, added, valued every night and reported exactly like cards, for Pokémon and Cyberpunk.

**Architecture:** A product is a print with a type. It lives in the same catalogue tables, the same `entry` table and the same lists as a card; `product: null` means card. Each game module writes its products during its own import, from Cardmarket's public list of sealed products, with pictures from TCGplayer. Everything above the catalogue asks for the type only where words, conditions or counts differ.

**Tech Stack:** unchanged, see `2026-12-29-kartei.md`. No new dependency.

**Spec:** `docs/superpowers/specs/2027-01-02-versiegelte-produkte-design.md`

## Global Constraints

Everything under "Global Constraints" of `2026-12-29-kartei.md` still applies. In addition:

- What exists stays as it is: entries, values, histories, saved reports and settings written before this change read as before. A record without `product` is a card.
- German names: Display, Booster, Boosterbundle, Top-Trainer-Box, Blister, Tin, Box, Deck, Case, Sonstiges. Conditions: „Versiegelt“, „Versiegelt mit Schäden“, „Geöffnet“. The raw keys never reach the screen, the PDF or the CSV.
- A screen that is about one product says „Produkt“ where it says „Karte“ for a card, and shows neither number nor grading.
- Products never count as cards: not in „x von y Karten“, not in `minPrints`, not in the 80 % check of an import, not in the recognition.
- No list of products, no price and no picture goes into the repository. Hand-made tables with ids of sets are fine.
- tcgcsv: a list whose group has not changed since the copy on disk is not fetched again.

## Review Focus

1. **Data from before the update** (entries, stored facts, settings without the new percentages, saved reports) → all of it reads as cards and the total is the same cent for cent. (Tasks 2, 7, 8)
2. **Product list of Cardmarket missing, empty or suddenly a tenth of its size** → the import is refused, and the old catalogue keeps its cards and products. (Tasks 2, 6)
3. **TCGplayer unreachable during an import** → products still arrive, pictures known before stay, and a note says so. (Task 6)
4. **One of three sealed displays is opened** → the entry is split, the opened one reads „kein Preis“, the other two keep price, change and history. (Task 7)
5. **An announced set enters the catalogue after its products were bought** → the entry finds its product again under the real set, because the key does not contain the set. (Task 6)

---

## File Structure

```
src/shared/products.ts            types, their names, order; words „Karte“/„Produkt“
src/shared/conditions.ts          card scale and product scale, which one applies
src/games/types.ts                PrintInput.product, SourceIo.json with the time of the last change
src/games/lib/sealed.ts           type, search words and order from a marketplace name; pairing with TCGplayer
src/games/lib/cardmarket.ts       + cardmarketSealed(), sealedVersion()
src/games/pokemon/products.ts     sets, languages, German names, pictures of the Pokémon products
src/games/pokemon/expansions.json hand-made: Cardmarket expansions without a set of cards
src/games/cyberpunk/products.ts   the same for Cyberpunk; hand-made pairs in overrides.json
src/web/features/catalog/ProductList.tsx   products of a set below its cards
```

Everything else is a change to an existing file, named in its task.

---

### Task 1: Shared vocabulary

**Files:** Create `src/shared/products.ts`, `src/shared/products.test.ts`. Modify `src/shared/{card,api,conditions,counts,valuation}.ts` and their tests.

**Interfaces – Produces:**

```ts
// products.ts
PRODUCTS = ['display','booster','bundle','etb','blister','tin','box','deck','case','other'] as const   // also the order in lists
type ProductType; PRODUCT_NAMES: Record<ProductType, string>; isProductType(value: unknown): value is ProductType
productSort(type: ProductType): number            // behind every printed number, in the order of PRODUCTS
kindWord(facts: { product?: ProductType | null }): 'Karte' | 'Produkt'
// conditions.ts
CONDITIONS (cards, unchanged), PRODUCT_CONDITIONS = ['SEALED','DAMAGED','OPENED'], ALL_CONDITIONS
type CardCondition, ProductCondition, Condition = CardCondition | ProductCondition
conditionsFor(product: ProductType | null): readonly Condition[]
conditionText(condition: Condition): string       // NM stays NM, SEALED becomes Versiegelt
// counts.ts
productsText(count: number): string; piecesText(counts: { cards: number; products: number }): string
// valuation.ts
hasMarketPrice(condition: Condition): boolean     // false only for OPENED
// card.ts, api.ts
CardFacts.product: ProductType | null; SetInfo.products, SetInfo.ownedProducts: number
ManualCard.product: ProductType | null; Settings.defaultCondition: CardCondition
```

- [ ] **Step 1:** Tests: `piecesText({cards: 12, products: 3})` is `12 Karten und 3 Produkte`, `{0, 1}` is `1 Produkt`, `{0, 0}` is `0 Karten`; `conditionsFor('etb')` is `PRODUCT_CONDITIONS`, `conditionsFor(null)` is `CONDITIONS`; `productSort('display') > numberSort('SWSH999')` and `productSort('display') < productSort('case')`; `DEFAULT_FACTORS.DAMAGED` is 80, `SEALED` and `OPENED` are 100; `shareOf({condition: 'DAMAGED', grader: null, ownPrice: null}, {on: true, percent: DEFAULT_FACTORS})` is 80.
- [ ] **Step 2:** Run `npx vitest run src/shared`, expect failures about the missing names. Implement. Run again, expect pass.
- [ ] **Step 3:** Commit.

### Task 2: Products in the catalogue

**Files:** Modify `src/games/types.ts`, `src/server/db/{catalog-schema,catalog-writer}.ts`, `src/server/jobs/catalog.ts`, `src/server/samples.ts`; tests `src/server/db/db.test.ts`, `src/server/jobs/catalog.test.ts`.

**Interfaces – Produces:** `PrintInput.product?: ProductType | null`; `ImportStats.products: number`; columns `print.product TEXT`, `card_set.products INTEGER`; `card_set.prints` keeps counting cards only. The sample catalogue gains `pokemon/products/5001/de` („Optimale Ordnung Top-Trainer-Box“, `etb`, product 5001 at 60,00 €), `…/5001/en`, `pokemon/products/5002/de` („Optimale Ordnung Display“, `display`, without a price), all in the group of their number, and `cyberpunk/products/9500` („Welcome to Night City Booster Box“, `display`, 95,00 €).

Decision: `CARDS_VERSION` becomes 3, and a catalogue of version 2 gets the two columns with `ALTER TABLE` instead of being dropped, so search and collection keep working until the new import is through. `number_sort` of a product is `productSort(type)`.

- [ ] **Step 1:** Tests: a version 2 catalogue opened with `openCatalogDb` keeps its prints and its `catalog:%` rows, and every print has `product` null; an import of two cards and one product yields `prints: 2, products: 1`; an import whose products fall below 80 % of the previous number is refused with „Der Katalog enthält nur 1 Produkt, bisher waren es 10.“, and the same for cards as before; a set may consist of products only; the job message reads „6 Karten und 3 Produkte aus 4 Sets übernommen.“
- [ ] **Step 2:** Run `npx vitest run src/server/db src/server/jobs`, expect failures. Implement. Run again, expect pass.
- [ ] **Step 3:** Commit.

### Task 3: Search and sets

**Files:** Modify `src/server/catalog/{read,card-index,search,sets,routes}.ts`, `src/shared/api.ts`; tests `search.test.ts`, `catalog.test.ts`.

**Interfaces – Consumes:** Task 2. **Produces:** `GET /api/catalog/search?kind=card|product`; `PrintSummary.product`; `GET /api/sets` with `products`, `ownedProducts`; the cards of a set come first, then its products by `productSort` and name.

Decision: for a product, a word that is part of its set's name counts as a match of the set, or every box would stand before the cards of „Obsidianflammen“. Ranking is exactness, own name before set name, card before product, preferred language before others. `byNumber` never finds products.

- [ ] **Step 1:** Tests against the sample: „optimale ordnung“ lists the cards of the German set before its products; „optimale ordnung display“ finds `5002/de` first; „etb“ and „trainer box“ find `5001/de` before `5001/en`; `kind=product` with „optimale“ finds products only, `kind=card` none; „5001“ finds nothing; `listSets` reports `prints: 4, products: 2` for the German set; a set of products only appears in the list.
- [ ] **Step 2:** Run `npx vitest run src/server/catalog`, expect failures. Implement. Run again, expect pass.
- [ ] **Step 3:** Commit.

### Task 4: What every game needs for its products

**Files:** Create `src/games/lib/sealed.ts`, `sealed.test.ts`. Modify `src/games/lib/{cardmarket,tcgcsv}.ts`, `src/games/types.ts`, `src/server/jobs/{copies,source-io}.ts` and their tests.

**Interfaces – Produces:**

```ts
// cardmarket.ts
interface SealedProduct { id: number; name: string; type: ProductType; expansion: number }
cardmarketSealed(io, game: number): Promise<SealedProduct[]>   // without coins, lots and sets of singles; names tidied
sealedVersion(products: readonly SealedProduct[]): string      // changes when a product appears, goes or is renamed
// sealed.ts
productType(category: string, name: string): ProductType | null   // null: coins, lots, sets of singles
searchWords(type: ProductType): string[]                          // for PrintInput.aka: ETB, TTB, Trainerbox, Booster Box ...
pairOffers(products: readonly Pick<SealedProduct, 'id' | 'name'>[], offers: readonly TcgItem[], setNames: readonly string[]): Map<number, TcgItem>
// tcgcsv.ts
TcgGroup.changed: Date | null; TcgItem = TcgProduct without finishes
client.items(group: TcgGroup): Promise<TcgItem[]>                 // one request, none when nothing changed
// types.ts
SourceIo.json<T>(url: string, changed?: Date | null): Promise<T>  // changed: when the source last changed this file
```

Decisions: the type comes from the name where it is clear and else from Cardmarket's category; an unknown category is `other`, so a new kind of product is not lost. A name that ends in „Box/Booster/Bundle/Blister/Tin Case“ is `case`, „… Display“ is `display`, „Pencil Case“ and „Case File“ are neither. `pairOffers` compares sets of words after removing the names of the set and words without meaning, and only accepts a match that is unique on both sides. tcgcsv mirrors TCGplayer once a day, so a copy counts as current only when it was made more than 24 hours after the change.

- [ ] **Step 1:** Tests: a table of 30 real names with their types, among them „Back to School 2023 Pencil Case“ → `tin`, „Mini Tin Display“ → `display`, „6 Booster Box Case“ → `case`, „Booster Bundle“ → `bundle`, „Pokémon Coins“ → null; `""Charizard""  Theme Deck` becomes `"Charizard" Theme Deck`; `sealedVersion` ignores the order; `pairOffers` pairs „Obsidian Flames Booster Box“ with „Obsidian Flames Booster Box“ but leaves both of two equal offers alone, and tells „Booster Box“ from „Booster Box Case“ and from „Booster Box (18 Boosters)“.
- [ ] **Step 2:** Tests for the copies: a list whose group changed two days before the copy is not fetched again after a week; one that changed after it, or less than 24 hours before, is.
- [ ] **Step 3:** Run `npx vitest run src/games/lib src/server/jobs`, expect failures. Implement. Run again, expect pass.
- [ ] **Step 4:** Commit.

### Task 5: Cyberpunk products

**Files:** Create `src/games/cyberpunk/products.ts`, `products.test.ts`. Modify `catalog.ts`, `overrides.json`, `meta.ts`.

**Interfaces – Consumes:** Task 4. **Produces:** `writeProducts(out: CatalogWriter, sets: readonly SetRow[], market: readonly SealedProduct[], offers: readonly TcgItem[]): void`. Keys `cyberpunk/products/<Cardmarket id>`, or `cyberpunk/products/tcg-<TCGplayer id>` for what only TCGplayer sells; each pair declares `moved` from the second to the first. Languages are those of the set. What belongs to no set goes to the set `cyberpunk/products` („Sonderprodukte“).

- [ ] **Step 1:** Tests with the recorded names: the Beta booster box belongs to `cyberpunk/MS01-WNC/beta` with all its languages, type `display`, both price references and the picture; a starter deck display that only TCGplayer sells has a dollar price; an expansion nobody knows lands in „Sonderprodukte“; `The Heist - Demo Deck` is there; the number of cards per set is unchanged.
- [ ] **Step 2:** Run `npx vitest run src/games/cyberpunk`, expect failures. Implement. Run again, expect pass.
- [ ] **Step 3:** Run `node src/games/lib/probe.ts cyberpunk` against the copies of today. Expected: 557 cards, at least 20 products, all 20 of Cardmarket with a price.
- [ ] **Step 4:** Commit.

### Task 6: Pokémon products

**Files:** Create `src/games/pokemon/products.ts`, `products.test.ts`, `expansions.json`. Modify `catalog.ts`, `knowledge.ts`, `prices.ts`, `index.ts`, `meta.ts`, `testing.ts`.

**Interfaces – Consumes:** Task 4, `GermanNames`. **Produces:** `createProducts(io, known): { see(set: SetInput, english: string | null, print: PrintInput): void; write(out: CatalogWriter): Promise<void> }`; keys `pokemon/products/<Cardmarket id>/<lang>` with one `group` for all languages.

Decisions:
- **Set and languages.** The set of an expansion is, per language, the one most of its single cards belong to. An expansion without cards takes name, series and languages from `expansions.json`. One that is in neither file is a new set: named by the words its products have in common, in the series of the newest set, Japanese if only TCGplayer's Japanese category has a group of that name, simplified Chinese with Cardmarket's code `C…C:`, else in the languages of the newest English set.
- **Names.** `germanProduct(name, setEnglish, setGerman, names): string | null` replaces the set's name and the type and translates Pokémon in the rest; when one word stays unknown the whole name stays English. German prints carry the German name, others the English one with the German as `nameAlt`. Search words and the English name are `aka`.
- **Pictures.** All lists of TCGplayer's two Pokémon categories are read once, later only changed ones. Groups belong to an expansion when at least 5 cards, and a fifth of the best group, are in both. When that fails, the pictures and dollar references of the previous import stay and a note says „TCGplayer war nicht erreichbar. Neue Produkte haben noch kein Bild.“
- **Version.** Checksum of the card data plus `sealedVersion`.

- [ ] **Step 1:** Tests on small made-up files: a product appears once per language of its set with one group; the announced set exists with its products and, in the next import, the same key belongs to the real set; unknown Chinese expansions are `zh-Hans`; `germanProduct('Obsidian Flames Pokémon Center Elite Trainer Box', …)` is „Obsidianflammen Pokémon-Center-Top-Trainer-Box“, `… Booster Box (18 Boosters)` is „Obsidianflammen Display (18 Booster)“, `… Charizard ex Premium Collection` is null only when the Pokémon is unknown, `World Championships Deck` stays English; without the product list the import fails; without TCGplayer the picture of the previous import stays.
- [ ] **Step 2:** Run `npx vitest run src/games/pokemon`, expect failures. Implement. Run again, expect pass.
- [ ] **Step 3:** Run `node src/games/lib/probe.ts pokemon` with the files fetched today as copies. Expected: 231.723 cards as before, over 4.500 products from Cardmarket, at least 80 % with a price, at least 1.700 with a picture, no set named after a single letter. Read 60 random names and every set of products.
- [ ] **Step 4:** Commit.

### Task 7: Collection, value and recognition

**Files:** Modify `src/server/collection/{input,target,service,value,entries,rows}.ts`, `src/server/settings/{service,routes}.ts`, `src/server/scan/new-pictures.ts`, `src/server/status` and their tests.

**Interfaces – Produces:** `CollectionRow.product`; `POST /api/entries` without `condition` gives a product `SEALED`; `manual.product` in add, scan confirmation and correction; `Status.games[].products`.

Decisions: a condition of the other kind, and grading on a product, answer 400 („Dieser Zustand passt nicht zu einem Produkt.“, „Dieser Zustand passt nicht zu einer Karte.“, „Produkte haben kein Grading.“). When an entry changes its kind by assignment or correction and brings no condition, it starts with the usual one of the new kind and loses its grading. `OPENED` has no market price, no basis for a comparison and no history of the market. A product typed by hand has no number and no rarity.

- [ ] **Step 1:** Tests: the sample box is worth 60,00 € sealed, 48,00 € damaged with deductions on, nothing opened, 30,00 € opened with that own price; splitting one of three and opening it leaves the other two at 60,00 € with their change; stored facts without `product` read as null and the sample total is unchanged; assigning a hand-typed card to the box makes it `SEALED`; a bulk change to `EX` over a card and a product answers 400 and changes nothing; a manual product becomes a card by correction and back; settings saved without `DAMAGED` read 80; the fingerprint job skips products.
- [ ] **Step 2:** Run `npx vitest run src/server/collection src/server/settings src/server/scan src/server/status`, expect failures. Implement. Run again, expect pass.
- [ ] **Step 3:** Commit.

### Task 8: Reports, PDF and CSV

**Files:** Modify `src/shared/report/{field,fields,totals,defaults,sample}.ts`, `src/server/reports/{csv,export}.ts`, `src/server/reports/pdf/*.ts` and their tests.

**Interfaces – Produces:** report fields `kind` („Karte oder Produkt“, values `card`/`product` named „Karten“/„Produkte“) and `product` („Produktart“, missing „Karten“, present „Produkte“); `Totals.cards`, `Totals.products`.

Decisions: „Wertvollste Karten“ filters on `kind` = card, „Karten ohne Preis“ becomes „Ohne Preis“, „Karten ab 50 €“ becomes „Ab 50 €“. Conditions sort cards first, then products. CSV gets a column „Art“ with „Karte“ or the type, behind the name; the others keep their place and order.

- [ ] **Step 1:** Tests: grouping by `kind` yields „Karten“ and „Produkte“ with their sums; a filter on `product` = `etb`; a saved report without the new fields gives the same result as before; the CSV has „Top-Trainer-Box“ and „Versiegelt“; the PDF summary says „3 Karten und 1 Produkt“.
- [ ] **Step 2:** Run `npx vitest run src/shared/report src/server/reports`, expect failures. Implement. Run again, expect pass.
- [ ] **Step 3:** Commit.

### Task 9: Searching, looking at and adding a product

**Files:** Modify in `src/web`: `features/catalog/*`, `features/entry/*`, `features/card/*`, `ui/CardPicture.tsx`; create `features/catalog/ProductList.tsx`; tests beside them.

Decisions: the search gets a select „Art“ (Alle, Karten, Produkte), kept like game and language, and preset to the kind of the entry when assigning. A picture of a product is shown whole on white (`object-fit: contain`) in the frame of a card, never turned. The page of a set lists its products below the cards, with picture, name and price; they have a count of their own. The form offers the three conditions in words, each with one line on what it means for the value, and no grading. The price paper of an opened product says „Der Marktpreis gilt nur für versiegelte Ware.“ The form for typing something by hand begins with „Karte“/„Produkt“; a product has a type instead of number and rarity.

- [ ] **Step 1:** Tests: choosing „Produkte“ sends `kind=product`; the add sheet of a box shows „Versiegelt“ chosen and no „Grading“; choosing „Geöffnet“ shows „kein Preis“ in the save bar; the set page shows „1 von 4 Karten“ and below it „2 Produkte“; a hand-typed product posts `product: 'tin'` without number; the card page of a box has no field „Nummer“.
- [ ] **Step 2:** Run `npx vitest run src/web/features/{catalog,entry,card,scan}`, expect failures. Implement. Run again, expect pass.
- [ ] **Step 3:** Commit.

### Task 10: Collection, overview, reports and settings on screen

**Files:** Modify in `src/web`: `features/{collection,filter,overview,reports,settings}/*`, `app/Shell.tsx`, `ui/Price.tsx`; tests beside them.

Decisions: the switch „Alle, Karten, Produkte“ stands above the summary as soon as the collection has a product. It writes the filter `kind`, which the line of filters then does not repeat. The overview shows „Karten“ and „Produkte“ with their shares below the total, each leading to the filtered collection, and only when both exist. When several entries are edited together, condition and grading are offered only if all are of one kind. The deductions get a line „Versiegelt mit Schäden“.

- [ ] **Step 1:** Tests: without a product there is no switch and every text is the one from before; with one, „Produkte“ filters, the count reads „1 Produkt“, and the chip line has no second filter; the overview links both shares; the sheet for several entries hides the condition for a mixed selection; the settings save `DAMAGED`.
- [ ] **Step 2:** Run `npx vitest run src/web`, expect failures. Implement. Run again, expect pass.
- [ ] **Step 3:** Commit.

### Task 11: Words, demo and the whole

**Files:** Modify `README.md`, `docs/neues-tcg.md`, `docs/oberflaeche.md`, `THIRD-PARTY.md` if a source is named there, `tools/demo/seed.ts`, `tests/e2e/collection.spec.ts`; create `tests/e2e/products.spec.ts`.

- [ ] **Step 1:** `tests/e2e/products.spec.ts`: search „etb“, add the box twice, see „2 Produkte“ and 120,00 €, open one of them, see 60,00 € and „1 ohne Preis“, filter by „Produkte“, download the CSV and find „Top-Trainer-Box“. At 390 × 844 and 1440 × 900.
- [ ] **Step 2:** The guide for a further game explains `product` in `PrintInput` and the helpers of Task 4. README no longer says that Kartei does not know sealed products.
- [ ] **Step 3:** `npm run check`, `npm run build`, `npm run test:e2e`. All green.
- [ ] **Step 4:** Demo data with products in the browser at phone and desktop size: search, set, add sheet, product page, collection with switch, overview, report, settings. Look at each screenshot.
- [ ] **Step 5:** Commit.
