// Typing latency in the prose editor of the spike lab (M00-11a, ADR-0003), measured by the page the
// maintainer opens on the devices: in Chromium with 4× CPU throttling, with real keys and Event
// Timing. The numbers go into the report; there is no limit here yet, because the editor bound to
// Loro misses 16 ms at this throttling (ADR-0003). M00-16 removes it with the lab.
import { LAB_ORIGIN } from '../support/lab.ts';
import { throttleCpu } from '../support/perf.ts';
import { expect, test } from '../support/test.ts';

const TYPED =
  'und so bleibt die Frage offen ob der Schuldner haftet wenn die Frist noch nicht verstrichen ist ';

interface HandTiming {
  readonly keystrokes: number;
  readonly handled: { readonly medianMs: number; readonly p95Ms: number };
  readonly eventTiming: { readonly p95Ms: number; readonly latencies: Record<string, number> };
}

interface Report {
  readonly error: string | null;
  readonly results: {
    readonly section: { readonly words: number };
    readonly byHand: Readonly<Record<'loro' | 'prosemirror' | 'plain', HandTiming>>;
  };
}

// `tree`: loro-prosemirror; `text`: the binding of our own on one Loro text (M00-11k).
for (const binding of ['tree', 'text'])
  test(`M00-11a M00-11k typing in a 20,000-word section, bound as a ${binding}, at 4× CPU throttling is measured from key to paint`, async ({
    page,
  }, testInfo) => {
    // Two editors of 20,000 words, typing by script in three surfaces, and 288 real keys.
    test.setTimeout(120_000);
    await page.goto(`${LAB_ORIGIN}/prose/?characters=20&binding=${binding}`);
    await throttleCpu(page, 4);
    await page.getByRole('button', { name: 'Run' }).click();

    for (const done of ['Next', 'Next', 'Finish']) {
      const button = page.getByRole('button', { name: done });
      await expect(button).toBeVisible({ timeout: 60_000 });
      await page.keyboard.type(TYPED, { delay: 50 });
      await button.click();
    }

    const json = page.getByRole('textbox', { name: 'Results as JSON' });
    await expect(json).toBeVisible();
    const report = JSON.parse(await json.inputValue()) as Report;
    expect(report.error).toBeNull();
    await testInfo.attach(`prose-typing-${binding}.json`, {
      body: JSON.stringify({ cpuThrottling: 4, report }, null, 2),
      contentType: 'application/json',
    });

    // The measurement saw what it claims to: the whole section, every key in each surface, and Event
    // Timing's entries – without them its p95 would read 0, "under 16 ms".
    expect(report.results.section.words).toBeGreaterThanOrEqual(20_000);
    for (const timing of Object.values(report.results.byHand)) {
      expect(timing.keystrokes).toBe(TYPED.length);
      expect(timing.handled.medianMs).toBeGreaterThan(0);
    }
    const { eventTiming } = report.results.byHand.loro;
    expect(Object.keys(eventTiming.latencies)).not.toHaveLength(0);
    expect(eventTiming.p95Ms).toBeGreaterThanOrEqual(report.results.byHand.loro.handled.medianMs);
  });
