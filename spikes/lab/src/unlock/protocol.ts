// What the page asks its stand-in for the storage worker, one question at a time.

export type Question =
  /** Opens the project with the key file of this many passes and keeps its key. */
  | { readonly kind: 'unlock'; readonly passes: number }
  /** Argon2id alone, also with memory that packages/crypto does not accept (yet). */
  | { readonly kind: 'derive'; readonly memoryKiB: number; readonly passes: number }
  /** Encrypts files with the key of the last unlock. */
  | { readonly kind: 'seal'; readonly bytes: number; readonly files: number };

export interface Answers {
  readonly unlock: { readonly totalMs: number };
  /** `totalMs` counts from starting the worker to its answer. */
  readonly derive: { readonly totalMs: number; readonly deriveMs: number };
  readonly seal: { readonly eachMs: readonly number[] };
}

export type Answer = Answers[keyof Answers] | { readonly error: string };

export type Ask = <Kind extends Question['kind']>(
  question: Extract<Question, { readonly kind: Kind }>,
) => Promise<Answers[Kind]>;
