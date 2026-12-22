// What the page and its worker say to each other: one request, one answer, then the page ends the
// worker, as the app will after every unlock – that is what frees the 64 MiB.
import type { Argon2idInput } from './vectors.ts';

export const BUILD_NAMES = ['hash-wasm', 'argon2id', '@phi-ag/argon2', '@noble/hashes'] as const;
export type BuildName = (typeof BUILD_NAMES)[number];

/**
 * The builds that take a secret and associated data, which only the test vector of RFC 9106 has.
 * hash-wasm takes a secret alone, @phi-ag/argon2 neither.
 */
export const KEYED: ReadonlySet<BuildName> = new Set(['argon2id', '@noble/hashes']);

export interface Request {
  readonly build: BuildName;
  readonly input: Argon2idInput;
}

export interface Derived {
  /** Lower-case hexadecimal. */
  readonly tag: string;
  /** Fetching, compiling and starting the build. */
  readonly loadMs: number;
  readonly deriveMs: number;
}

export type Answer = Derived | { readonly error: string };
