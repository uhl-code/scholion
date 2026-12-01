// The network guard of Vitest browser mode (docs/tech/quality.md#no-live-network). Each engine
// Vitest launches gets a trap proxy of its own (trap.ts), and the browser setup file asks it after
// each test, through browser commands that run in Vitest's Node process, what it stopped. A trap
// cannot tell which page sent a request, so the test files of one engine run one after another
// (`fileParallelism: false` on each instance), and a test that starts while another session of
// the same engine is inside a test fails, instead of blaming the wrong test.
import type { Engine } from '../engines.ts';
import type { NetworkGuardCommands } from './browser-commands.ts';
import { LOOPBACK_BYPASS, type NetworkTrap, startNetworkTrap } from './trap.ts';

/** The part of Vitest's command context the guard reads: which engine, which page session. */
export interface GuardCommandContext {
  readonly sessionId: string;
  readonly project: { readonly config: { readonly browser: { readonly name: string } } };
}

/**
 * The commands as Vitest registers them: the context first, then what the browser passes. They
 * answer at once; the browser receives the answer as a promise.
 */
export type GuardCommands = {
  readonly [Name in keyof NetworkGuardCommands]: (
    context: GuardCommandContext,
  ) => Awaited<ReturnType<NetworkGuardCommands[Name]>>;
};

export interface BrowserNetworkGuard {
  /** Proxy settings for the launch options of `engine`; only loopback bypasses the trap. */
  readonly proxyFor: (engine: Engine) => { readonly server: string; readonly bypass: string };
  /** Registered in `browser.commands`; the browser setup file calls them. */
  readonly commands: GuardCommands;
  /**
   * Stops the traps, once, and returns what arrived after the last test, by engine; the
   * configuration reports it after the run (vitest/after-run.ts).
   */
  readonly close: () => Promise<string[]>;
}

interface EngineTrap {
  readonly trap: NetworkTrap;
  /** Page sessions inside a test, and how many tests each runs (`it.concurrent`). */
  readonly inTest: Map<string, number>;
}

// Vitest loads the configuration more than once in one process — again for each project that
// changes Vite's settings, such as the browser project — and each load bundles a copy of this
// module. The browsers use the traps of the first load, so every load must get the same guard,
// or the check after the run would close traps no browser used. The guard lives on the global
// object until it is closed, as the Node guard does.
const RUNNING: unique symbol = Symbol.for('@scholion/test-utils/browser-network-guard');

interface GuardHolder {
  [RUNNING]?:
    { readonly engines: string; readonly guard: Promise<BrowserNetworkGuard> } | undefined;
}

/** The guard of this process: started on the first call, shared until it is closed. */
export async function startBrowserNetworkGuard(
  engines: readonly Engine[],
): Promise<BrowserNetworkGuard> {
  const holder = globalThis as GuardHolder;
  const key = engines.join(',');
  const running = holder[RUNNING];
  if (running !== undefined) {
    if (running.engines !== key) {
      throw new Error(
        `The network guard of the browsers already runs for ${running.engines}, not ${key}.`,
      );
    }
    return running.guard;
  }
  // A closed guard, or one that failed to start, makes way for the next.
  const forget = (): void => {
    if (holder[RUNNING]?.guard === guard) holder[RUNNING] = undefined;
  };
  const guard = startGuard(engines, forget);
  holder[RUNNING] = { engines: key, guard };
  guard.catch(forget);
  return guard;
}

async function startGuard(
  engines: readonly Engine[],
  onClose: () => void,
): Promise<BrowserNetworkGuard> {
  const traps = new Map<string, EngineTrap>();
  for (const engine of engines) {
    traps.set(engine, { trap: await startNetworkTrap(), inTest: new Map() });
  }

  const trapOf = (engine: string): EngineTrap => {
    const found = traps.get(engine);
    if (found === undefined) {
      throw new Error(`The network guard has no trap for the browser "${engine}".`);
    }
    return found;
  };

  const commands: GuardCommands = {
    networkGuardBeginTest: ({ sessionId, project }) => {
      const engine = project.config.browser.name;
      const { trap, inTest } = trapOf(engine);
      for (const [session, count] of inTest) {
        if (session !== sessionId && count > 0) {
          throw new Error(
            `Network guard: two test files ran in ${engine} at the same time, so a stopped request could not be told apart. Keep fileParallelism: false on every browser instance (docs/tech/quality.md#no-live-network).`,
          );
        }
      }
      inTest.set(sessionId, (inTest.get(sessionId) ?? 0) + 1);
      trap.beginTest();
    },
    networkGuardEndTest: ({ sessionId, project }) => {
      const { trap, inTest } = trapOf(project.config.browser.name);
      const count = (inTest.get(sessionId) ?? 1) - 1;
      if (count > 0) inTest.set(sessionId, count);
      else inTest.delete(sessionId);
      return trap.endTest();
    },
    networkGuardTakeOutsideTests: ({ project }) =>
      trapOf(project.config.browser.name).trap.takeOutsideTests(),
  };

  let closing: Promise<string[]> | undefined;
  const close = (): Promise<string[]> => {
    if (closing === undefined) {
      onClose();
      closing = Promise.all(
        [...traps].map(async ([engine, { trap }]) =>
          (await trap.close()).map((request) => `${engine}: ${request}`),
        ),
      ).then((lists) => lists.flat());
    }
    return closing;
  };

  return {
    proxyFor: (engine) => ({ server: trapOf(engine).trap.server, bypass: LOOPBACK_BYPASS }),
    commands,
    close,
  };
}
