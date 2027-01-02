/**
 * What the core cannot have by itself, because the same steps must give the same document in every
 * test: randomness and the time (docs/tech/architecture.md, "Workspace conventions").
 */
export interface Environment {
  /** Fresh random bytes: `crypto.getRandomValues` in the app, a seeded source in tests. */
  readonly randomBytes: (length: number) => Uint8Array;
  /** Milliseconds since 1970: `Date.now` in the app. */
  readonly now: () => number;
}
