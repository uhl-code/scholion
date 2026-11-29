// What the shared Vitest configuration (scripts/src/vitest/config.ts) hands to the setup files.

/** fast-check settings from the environment; empty for a normal local run. */
export interface FastCheckSettings {
  /** FC_NUM_RUNS: nightly runs raise the number of runs per property. */
  readonly numRuns?: number;
  /** FC_SEED: replays the seed a failing run printed. */
  readonly seed?: number;
}

declare module 'vitest' {
  export interface ProvidedContext {
    readonly fastCheck: FastCheckSettings;
  }
}
