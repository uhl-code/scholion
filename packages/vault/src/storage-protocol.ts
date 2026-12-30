// What the page and its storage worker say to each other. Both come from the same build.
import type { VaultFS } from './storage.ts';

export type Method = 'read' | 'write' | 'list' | 'remove' | 'rename' | 'tidy' | 'persistence';

export type AnswerTo<M extends Method> = Awaited<ReturnType<VaultFS[M]>>;

export interface Question<M extends Method = Method> {
  readonly id: number;
  readonly method: M;
  readonly args: Parameters<VaultFS[M]>;
}

export type Answer =
  | { readonly id: number; readonly answer: AnswerTo<Method> }
  /** An exception, so a bug: every failure to be expected is part of the answer. */
  | { readonly id: number; readonly exception: string };
