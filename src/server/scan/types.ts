import type { Status } from '#shared/api.ts';

export interface Recognition {
  certainty: 'sure' | 'unsure' | 'none';
  /** Language read from the card, null when it could not be told. */
  lang: string | null;
  /** Best first, at most 12, every print once. */
  candidates: RecognisedPrint[];
}

export interface RecognisedPrint {
  printKey: string;
  variantKey: string | null;
  /** Cosine similarity of the pictures. */
  similarity: number;
  /** Similarity plus the bonus for a matching number. Decides the order. */
  score: number;
  numberFits: boolean;
}

/** Runs in its own process, because the models need much memory and seconds of computing time. */
export interface Recogniser {
  state(): Status['recognition'];
  /** Starts the process ahead of the first photo, for example when the scan screen opens. */
  warm(): void;
  recognise(photo: string, preferredLang: Record<string, string>): Promise<Recognition>;
  /** Fingerprint of an upright card picture, 512 values. */
  fingerprint(picture: string): Promise<Int8Array>;
  /** Re-reads model, gallery and catalogue, for example after an import. */
  reload(): Promise<void>;
  stop(): Promise<void>;
}
