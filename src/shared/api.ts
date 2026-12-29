import type { CollectionRow, PrintDetail, PrintSummary, SetRef } from './card.ts';
import type { Condition } from './conditions.ts';
import type { Day } from './days.ts';
import type { GameMeta } from './game.ts';
import type { Cents } from './money.ts';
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
  user: UserInfo | null;
  version: string;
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
  defaultCondition: Condition;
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
  version: string;
}

// ---- Collection ----------------------------------------------------------------------------------------------------

/** GET /api/collection, with ETag. */
export interface Collection {
  day: Day;
  rows: CollectionRow[];
}

/** Facts typed by hand for a card the catalogue does not know. */
export interface ManualCard {
  game: string;
  name: string;
  setName: string;
  number: string | null;
  rarity: string | null;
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

// ---- Catalogue -----------------------------------------------------------------------------------------------------

/** GET /api/catalog/search?q=&game=&lang=&set=&offset= */
export interface SearchResult {
  prints: PrintSummary[];
  /** Offset for the next page, null at the end. */
  next: number | null;
}

/** GET /api/catalog/sets?game=&lang= */
export interface SetInfo extends SetRef {
  game: string;
  lang: string;
  prints: number;
  /** Distinct prints of the set the user owns. */
  ownedPrints: number;
}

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
  /** The printed number was read and fits. */
  numberFits: boolean;
}

/**
 * GET /api/scans/:id?wait=1 answers as soon as the scan is finished, at the latest after 25 seconds.
 * POST /api/scans takes the JPEG as the raw body and answers once the photo is stored.
 */
export interface ScanInfo {
  id: string;
  createdAt: string;
  state: 'waiting' | 'working' | 'done' | 'failed';
  /** German explanation when failed. */
  message: string | null;
  /** sure: one clear match. unsure: ask the person to choose. none: nothing similar found. */
  certainty: 'sure' | 'unsure' | 'none' | null;
  lang: string | null;
  candidates: ScanCandidate[];
}

// ---- Reports -------------------------------------------------------------------------------------------------------

export interface SavedReport {
  id: number;
  name: string;
  config: ReportConfig;
  updatedAt: string;
}

/** POST /api/reports/export. Answers with the file. */
export interface ExportRequest {
  title: string;
  format: 'pdf' | 'csv';
  config: ReportConfig;
}

// ---- Status --------------------------------------------------------------------------------------------------------

export interface JobState {
  id: string;
  /** German, for example "Preise für Pokémon". */
  label: string;
  state: 'waiting' | 'running' | 'done' | 'failed';
  /** 0 to 1, null when unknown. */
  progress: number | null;
  message: string | null;
  startedAt: string | null;
  finishedAt: string | null;
}

/** GET /api/status */
export interface Status {
  version: string;
  games: {
    id: string;
    prints: number;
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
  /** German warnings, for example about the storage location. */
  warnings: string[];
}
