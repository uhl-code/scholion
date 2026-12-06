// The JSON a lab page copies for the maintainer to paste into a session.
import type { DeviceInfo } from './device.ts';

/** Raised when the fields of a result change meaning, so that old pastes are read correctly. */
export const REPORT_VERSION = 1;

export interface LabReport<Results> {
  readonly lab: typeof REPORT_VERSION;
  /** The page, e.g. `aes-gcm`. */
  readonly spike: string;
  /** Short commit of the lab's code, or `local` for a build on the laptop. */
  readonly build: string;
  /** The maintainer's name for the device, e.g. "S21 FE"; empty if none was given. */
  readonly label: string;
  /** ISO 8601, UTC. */
  readonly measuredAt: string;
  readonly device: DeviceInfo;
  /** `null` when the run failed. */
  readonly results: Results | null;
  /** Why the run failed; `null` when it did not. */
  readonly error: string | null;
}

export interface ReportFields<Results> {
  readonly spike: string;
  readonly build: string;
  readonly label: string;
  readonly measuredAt: Date;
  readonly device: DeviceInfo;
  readonly outcome: { readonly results: Results } | { readonly error: unknown };
}

function message(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return String(error);
}

export function labReport<Results>(fields: ReportFields<Results>): LabReport<Results> {
  const { outcome } = fields;
  return {
    lab: REPORT_VERSION,
    spike: fields.spike,
    build: fields.build,
    label: fields.label.trim(),
    measuredAt: fields.measuredAt.toISOString(),
    device: fields.device,
    results: 'results' in outcome ? outcome.results : null,
    error: 'error' in outcome ? message(outcome.error) : null,
  };
}

/** Indented, so that a pasted result stays readable in a chat. */
export const reportJson = (report: LabReport<unknown>): string => JSON.stringify(report, null, 2);
