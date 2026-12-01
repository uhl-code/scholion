// Browser profiles of Vitest browser mode (docs/tech/quality.md#test-levels). WebKit offers the
// origin private file system only in a persistent context — as Safari refuses it in private
// windows — and Playwright's contexts are private unless it launches the browser with a profile
// folder. Every engine gets one, so that the engines behave alike, in a fresh folder per run;
// nothing carries over from one run to the next.
import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import path from 'node:path';
import type { Engine } from '@scholion/test-utils/engines';

/** Inside the package that runs the tests, never in a shared temporary folder. */
export const PROFILE_FOLDER = path.join('node_modules', '.cache', 'vitest-browser');

export interface BrowserProfiles {
  /** The profile folder of an engine; Playwright creates it when it launches the browser. */
  readonly folderOf: (engine: Engine) => string;
  /** Removes every profile folder of this run. */
  readonly remove: () => void;
}

export function browserProfiles(engines: readonly Engine[], cwd: string): BrowserProfiles {
  const folders = new Map(
    engines.map((engine) => [engine, path.join(cwd, PROFILE_FOLDER, `${engine}-${randomUUID()}`)]),
  );
  return {
    folderOf: (engine) => {
      const folder = folders.get(engine);
      if (folder === undefined) throw new Error(`No browser profile for ${engine} in this run.`);
      return folder;
    },
    remove: () => {
      for (const folder of folders.values()) rmSync(folder, { recursive: true, force: true });
    },
  };
}
