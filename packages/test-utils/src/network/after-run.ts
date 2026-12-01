// The last check of the network guards in a Vitest run (docs/tech/quality.md#no-live-network): what
// was stopped where no test can be failed — in Vitest's own process (configuration, plugins,
// globalSetup, browser commands), or by a browser's trap after the last test of its engine, such as
// a beacon sent while a page closes — fails the run.
import { networkReport } from './request-log.ts';

/** Where requests were stopped that no test reported, and how to collect them. */
export interface LateRequests {
  /** Completes "N request(s) went …": `in Vitest's main process`. */
  readonly when: string;
  readonly take: () => readonly string[] | Promise<readonly string[]>;
}

/** The Vitest instances that have the check, shared by every load of the configuration. */
const REGISTERED: unique symbol = Symbol.for('@scholion/test-utils/network-guard-after-run');

interface RegisteredHolder {
  [REGISTERED]?: WeakSet<object>;
}

/** The part of a Vite plugin with Vitest's hook that this check needs. */
export interface AfterRunPlugin {
  readonly name: string;
  readonly configureVitest: (context: {
    readonly vitest: { readonly onClose: (handler: () => Promise<void>) => void };
  }) => void;
}

/**
 * A plugin that collects `sources` once Vitest closes, and fails the run (an error during close
 * sets exit code 1) when any of them stopped a request. Vitest closes the browser pages before
 * it calls close handlers, so a request a page sends while it closes is seen too.
 */
export function failRunOnLateRequests(sources: readonly LateRequests[]): AfterRunPlugin {
  return {
    name: 'scholion:network-guard-after-run',
    // Vitest calls this once for each project of the run, from more than one load of the
    // configuration (browser-guard.ts says why); the run needs one check.
    configureVitest: ({ vitest }) => {
      const holder = globalThis as RegisteredHolder;
      let registered = holder[REGISTERED];
      if (registered === undefined) {
        registered = new WeakSet();
        holder[REGISTERED] = registered;
      }
      if (registered.has(vitest)) return;
      registered.add(vitest);
      vitest.onClose(async () => {
        const report: string[] = [];
        for (const { when, take } of sources) report.push(...networkReport(await take(), when));
        if (report.length > 0) throw new Error(report.join('\n'));
      });
    },
  };
}
