import { describe, expect, it, vi } from 'vitest';
import { failRunOnLateRequests } from './after-run.ts';

/** Vitest as the plugin sees it: it collects close handlers and runs them at the end. */
function fakeVitest(): {
  vitest: { onClose: (handler: () => Promise<void>) => void };
  close: () => Promise<unknown[]>;
  handlers: (() => Promise<void>)[];
} {
  const handlers: (() => Promise<void>)[] = [];
  return {
    vitest: {
      onClose: (handler) => {
        handlers.push(handler);
      },
    },
    close: () => Promise.all(handlers.map((handler) => handler())),
    handlers,
  };
}

describe('the network check after a Vitest run', () => {
  it("M00-13e requests stopped in Vitest's main process or after the last browser test fail the run", async () => {
    const plugin = failRunOnLateRequests([
      { when: "in Vitest's main process", take: () => ['Node TCP 192.0.2.1:443'] },
      {
        when: 'after the last test of a browser',
        take: () => Promise.resolve(['firefox: GET http://192.0.2.1/beacon']),
      },
    ]);
    const run = fakeVitest();
    // Vitest calls the hook for each project of the run.
    plugin.configureVitest(run);
    plugin.configureVitest(run);
    expect(run.handlers).toHaveLength(1);

    await expect(run.close()).rejects.toThrow(
      [
        "Network guard: in Vitest's main process, 1 request(s) went to an address outside loopback and were stopped. Tests use recorded responses, never the network (docs/tech/quality.md):",
        '  Node TCP 192.0.2.1:443',
        'Network guard: after the last test of a browser, 1 request(s) went to an address outside loopback and were stopped. Tests use recorded responses, never the network (docs/tech/quality.md):',
        '  firefox: GET http://192.0.2.1/beacon',
      ].join('\n'),
    );
  });

  it('M00-13e every load of the configuration in one process adds the check once per Vitest', async () => {
    const plugin = failRunOnLateRequests([{ when: 'anywhere', take: () => [] }]);
    vi.resetModules();
    const copy = await import('./after-run.ts');
    expect(copy.failRunOnLateRequests).not.toBe(failRunOnLateRequests);
    const run = fakeVitest();
    plugin.configureVitest(run);
    copy.failRunOnLateRequests([{ when: 'anywhere', take: () => [] }]).configureVitest(run);
    expect(run.handlers).toHaveLength(1);
    // A new Vitest in the same process (a restart in watch mode) gets its own check.
    const restarted = fakeVitest();
    plugin.configureVitest(restarted);
    expect(restarted.handlers).toHaveLength(1);
  });

  it('M00-13e a run without late requests closes quietly', async () => {
    const plugin = failRunOnLateRequests([{ when: 'anywhere', take: () => [] }]);
    const run = fakeVitest();
    plugin.configureVitest(run);
    await expect(run.close()).resolves.toEqual([undefined]);
  });
});
