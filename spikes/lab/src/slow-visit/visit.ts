/** What main.ts and arrival.ts hand each other through the storage of the tab. */
export interface Visit {
  readonly page: string;
  /** When the browser first painted something; null where it had not when the script ran. */
  readonly paintedMs: number | null;
  readonly scriptMs: number;
  saw: 'nothing' | 'bar' | 'message' | null;
}
