import type { CollectionRow, PrintDetail, PrintSummary, SetRef } from './card.ts';
import type { CardCondition, Condition } from './conditions.ts';
import type { Day } from './days.ts';
import type { GameMeta } from './game.ts';
import type { Cents } from './money.ts';
import type { ProductType } from './products.ts';
import type { ReportConfig } from './report/config.ts';

/** Body of every answer that is not 2xx. `message` is German and may be shown as it is. */
export interface ApiError {
  code: string;
  message: string;
}

// ---- Session -------------------------------------------------------------------------------------------------------

export interface UserInfo {
  id: number;
  name: string;
  admin: boolean;
}

/** GET /api/session. `setup`: no account exists yet. */
export interface SessionInfo {
  state: 'setup' | 'login' | 'ready';
}

/**
 * POST /api/setup creates the first account, POST /api/login signs in. Both answer with SessionInfo.
 * POST /api/users creates another account and answers with UserInfo; GET /api/users answers with UserInfo[].
 * POST /api/logout and DELETE /api/users/:id have no body and answer 204.
 */
export interface Credentials {
  name: string;
  password: string;
}

/** POST /api/password, answers 204. A wrong `current` gives 400 with the code wrong-password. */
export interface PasswordChange {
  current: string;
  next: string;
}

/** POST /api/users/:id/password for other accounts, answers 204. */
export interface PasswordReset {
  next: string;
}

export interface Settings {
  /** Language offered first, per game. */
  preferredLang: Record<string, string>;
  /** Of new cards. Products are sealed unless someone says otherwise. */
  defaultCondition: CardCondition;
  /** Keep the photo of a confirmed scan with the entry. */
  keepPhotos: boolean;
  /** Keep the camera open after a photo and collect the results. */
  seriesMode: boolean;
  /** Optional deduction per condition in percent. Never applied to own prices. */
  factors: { on: boolean; percent: Record<Condition, number> };
  theme: 'system' | 'light' | 'dark';
}

/** GET /api/bootstrap: everything the app needs before the first screen. */
export interface Bootstrap {
  user: UserInfo;
  settings: Settings;
  games: GameMeta[];
}

// ---- Collection ----------------------------------------------------------------------------------------------------

/** GET /api/collection, with ETag. */
export interface Collection {
  rows: CollectionRow[];
}

/** Facts typed by hand for a card the catalogue does not know. */
export interface ManualCard {
  game: string;
  name: string;
  setName: string;
  number: string | null;
  rarity: string | null;
  /** Kind of a sealed product, which then has neither number nor rarity. Left out or null for a card. */
  product?: ProductType | null;
}

export interface EntryFields {
  variantKey: string;
  lang: string;
  condition: Condition;
  grader: string | null;
  grade: string | null;
  quantity: number;
  location: string | null;
  note: string | null;
  paid: Cents | null;
  paidOn: Day | null;
  ownPrice: Cents | null;
}

/** POST /api/entries. Either `printKey` or `manual` is set. */
export interface NewEntry extends Partial<EntryFields> {
  printKey?: string;
  manual?: ManualCard;
  /** Unique per intention. Sending the same id again returns the first result instead of adding twice. */
  requestId: string;
}

/** PATCH /api/entries/:id. With `count`, only that many pieces change and the rest stay as they are. */
export interface EntryPatch extends Partial<EntryFields> {
  /** Moves the entry to another print, for example to correct a scan or to link a manual card. */
  printKey?: string;
  /** Corrects a card entered by hand, in all entries with it. Not together with `printKey` or `count`. */
  manual?: ManualCard;
  count?: number;
  /** updatedAt of the row the user was looking at. */
  seen: string;
}

/** PATCH /api/entries: the same change for many entries. */
export interface BulkPatch {
  ids: number[];
  patch: Partial<Omit<EntryFields, 'variantKey' | 'lang'>>;
}

/** Answer to every change of the collection. The client replaces `rows` and drops `removed`. */
export interface ChangeResult {
  /** For POST /api/changes/:id/undo. */
  changeId: number;
  rows: CollectionRow[];
  removed: number[];
}

/** POST /api/history. All entries when `entryIds` is null. */
export interface HistoryQuery {
  entryIds: number[] | null;
  from: Day | null;
}

export interface HistoryPoint {
  day: Day;
  value: Cents;
  quantity: number;
  /** Pieces without a price on that day. */
  withoutPrice: number;
}

/** GET /api/history/change?from= What has changed the value of the collection since a day, together all of it. */
export interface ValueChange {
  /** What the pieces that are there on both days have gained or lost by their prices. */
  byPrices: Cents;
  /** What the added pieces are worth, less what the removed ones were. */
  byPieces: Cents;
  /** What the owner has changed about the others: another card or variant, a deduction, a price of their own. */
  byEdits: Cents;
}

// ---- Catalogue -----------------------------------------------------------------------------------------------------

/** GET /api/catalog/search?q=&game=&lang=&set=&kind=&offset= where kind is card, product or empty for both. */
export interface SearchResult {
  prints: PrintSummary[];
  /** Offset for the next page, null at the end. */
  next: number | null;
}

/** GET /api/catalog/sets?game=&lang= */
export interface SetInfo extends SetRef {
  /** Cards. Products never count as such, so that a set can be complete without them. */
  prints: number;
  /** Distinct cards of the set the user owns. */
  ownedPrints: number;
  products: number;
  ownedProducts: number;
}

/** GET /api/catalog/set?key= answers with every card of the set, by number, and then with its products. */
export type SetAnswer = PrintSummary[];

/** GET /api/catalog/print?key= */
export type PrintAnswer = PrintDetail;

/** GET /api/prices/history?print=&variant= */
export interface PriceHistory {
  points: { day: Day; value: Cents }[];
}

// ---- Scan ----------------------------------------------------------------------------------------------------------

export interface ScanCandidate {
  print: PrintSummary;
  /** Variant whose picture matched best, null when the picture does not tell. */
  variantKey: string | null;
}

/**
 * A photo from the moment it is taken until its card is confirmed or the photo is discarded.
 *
 * PUT /api/scans/:id takes the JPEG as the raw body and answers with ScanInfo once it is stored. The app picks the id,
 *   32 hex digits, so sending the same photo again after a lost connection does not create a second scan.
 * GET /api/scans lists the photos that still wait for a confirmation, oldest first.
 * GET /api/scans/:id?wait=1 answers as soon as the scan is finished, at the latest after 25 seconds.
 * GET /api/scans/:id/photo answers with a JPEG for the screen, 800 pixels at most on the longer side.
 * POST /api/scans/:id/retry recognises the photo again and answers with ScanInfo.
 * POST /api/scans/:id/confirm takes ScanConfirmation, adds the card and closes the scan. Sending it twice gives the
 *   same ChangeResult and adds the card once. Undoing the change opens the scan again.
 * DELETE /api/scans/:id discards the photo, 204, also when it is already gone.
 * POST /api/recognition/warm gets the recognition ready ahead of the first photo, 204.
 */
export interface ScanInfo {
  id: string;
  state: 'waiting' | 'working' | 'done' | 'failed';
  /** German: why it failed, or what a waiting scan waits for, for example the download of the recognition. */
  message: string | null;
  /** sure: one clear match. unsure: ask the person to choose. none: nothing similar found. */
  certainty: 'sure' | 'unsure' | 'none' | null;
  lang: string | null;
  candidates: ScanCandidate[];
}

/** The photo stays with the entry when the settings say so. */
export type ScanConfirmation = Omit<NewEntry, 'requestId'>;

// ---- Reports -------------------------------------------------------------------------------------------------------

/**
 * GET /api/reports answers with SavedReport[], sorted by name. POST /api/reports takes ReportInput and answers with the
 * new SavedReport. PATCH /api/reports/:id takes ReportChange and answers with SavedReport. DELETE /api/reports/:id, 204.
 */
export interface SavedReport {
  id: number;
  name: string;
  config: ReportConfig;
}

export type ReportInput = Pick<SavedReport, 'name' | 'config'>;

/** `before` is the configuration that is replaced. If it is another one by now, the answer is 409. */
export type ReportChange = Partial<ReportInput & { before: ReportConfig }>;

/** POST /api/reports/export. Answers with the file; its name is in content-disposition. */
export interface ExportRequest {
  title: string;
  format: 'pdf' | 'csv';
  config: ReportConfig;
}

// ---- Status --------------------------------------------------------------------------------------------------------

export interface JobState {
  id: string;
  state: 'waiting' | 'running' | 'done' | 'failed';
  /** 0 to 1, null when unknown. */
  progress: number | null;
  message: string | null;
  finishedAt: string | null;
}

/** GET /api/status */
export interface Status {
  version: string;
  games: {
    id: string;
    prints: number;
    products: number;
    /** Day of the imported catalogue. */
    catalogDay: Day | null;
    priceDay: Day | null;
    /** Problems the owner should know, for example an unknown Cardmarket expansion. */
    notes: string[];
  }[];
  recognition: {
    state: 'missing' | 'downloading' | 'ready' | 'failed';
    progress: number | null;
    message: string | null;
  };
  jobs: JobState[];
  backupDay: Day | null;
  /** German: why the whole collection will be lost, null when it is safe. Shown before everything else. */
  danger: string | null;
  /** Other German warnings, for example about little space. */
  warnings: string[];
}
