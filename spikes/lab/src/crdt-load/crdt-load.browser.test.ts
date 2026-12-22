// The page's measurement with each engine's real Loro and file system, on a small project; the
// reload that the page does between generating and opening is a stub here.
import { describe, expect, it, vi } from 'vitest';
import labIndexHtml from '../../index.html?raw';
import pageHtml from '../../crdt-load/index.html?raw';
import { messageScheduler } from '../shared/blocking.ts';
import { describeDevice } from '../shared/device.ts';
import { mountLabPage } from '../shared/page.ts';
import {
  benchmarkCrdtLoad,
  type CrdtLoadEnvironment,
  type CrdtLoadResults,
  type CrdtLoadSettings,
} from './benchmark.ts';
import { noteResume, takeResume } from './resume.ts';
import { crdtLoadTable } from './table.ts';
import { movingClock } from './testing/clock.ts';

const SMALL: CrdtLoadSettings = { pages: 10, updateFiles: 40, seed: 7, runs: 2 };
const now = movingClock();

function environment(
  storage: () => Promise<FileSystemDirectoryHandle | undefined>,
  reload: () => void,
): CrdtLoadEnvironment {
  return {
    crypto,
    now,
    schedule: messageScheduler(),
    resources: () => [],
    jsHeapBytes: () => null,
    collectedMemoryBytes: () => Promise.resolve(null),
    storage,
    reload,
    reloaded: false,
    yieldToBrowser: () => Promise.resolve(),
    build: 'test',
  };
}

function expectOpened(results: CrdtLoadResults): void {
  expect(results.sameState).toBe(true);
  expect(results.open.runs).toHaveLength(SMALL.runs);
  expect(results.compacted.runs).toHaveLength(3);
  for (const run of [...results.open.runs, ...results.compacted.runs]) {
    expect(run.totalMs).toBeGreaterThanOrEqual(run.readMs + run.verifyMs);
  }
  expect(results.project.updateFiles).toBe(SMALL.updateFiles);
  expect(results.memory.afterOpen.documentBytes).toBeGreaterThan(0);
  expect(results.memory.afterWholeDocument.wasmLinearBytes).toBeGreaterThan(0);
  expect(results.start.thisPage.loro).toMatchObject({ version: '1.20.0', streaming: true });
  const table = crdtLoadTable(results);
  expect(table.caption).toBe('Loro 1.20.0: open a project of 10 pages');
  expect(table.rows.find(([name]) => name === 'Same state as generated')).toEqual([
    'Same state as generated',
    'yes',
  ]);
}

describe('opening a stored project', () => {
  it('M00-10 generates and stores it, reloads, and the reloaded page opens it', async () => {
    const root = await navigator.storage.getDirectory();
    try {
      let reloaded: () => void = () => undefined;
      const reload = new Promise<void>((resolve) => {
        reloaded = resolve;
      });
      const first = benchmarkCrdtLoad(
        SMALL,
        environment(() => Promise.resolve(root), reloaded),
      );
      // The generating page never reports: it reloads.
      expect(await Promise.race([reload.then(() => 'reloaded'), first])).toBe('reloaded');
      const folder = await root.getDirectoryHandle('crdt-load');
      const names: string[] = [];
      for await (const name of folder.keys()) names.push(name);
      expect(names.sort()).toEqual(['.scholion', 'compacted.loro', 'manifest.json']);

      const results = await benchmarkCrdtLoad(
        SMALL,
        environment(
          () => Promise.resolve(root),
          () => {
            throw new Error('the reloaded page must not reload again');
          },
        ),
      );
      expect(results).toMatchObject({ storage: 'opfs', freshPage: true });
      expect(results.start.generatingPage?.loro.version).toBe('1.20.0');
      // The probe of the main thread ran while Loro started, in both pages.
      for (const start of [results.start.generatingPage, results.start.thisPage]) {
        expect(Number.isFinite(start?.longestBlockMs)).toBe(true);
      }
      // Only the first start fetches and compiles. Both "pages" of this test share one realm, so
      // the second finds Loro started and may finish within one task: WebKit then counts no tick.
      // A real reload is a fresh realm and starts Loro again.
      expect(results.start.generatingPage?.ticks).toBeGreaterThan(0);
      expect(results.start.thisPage.ticks).toBeGreaterThanOrEqual(0);
      expect(results.project.writeMs).toBeGreaterThan(0);
      expectOpened(results);
    } finally {
      await root.removeEntry('crdt-load', { recursive: true });
    }
  }, 60_000);

  it('M00-10 a project stored by another build is generated again', async () => {
    const root = await navigator.storage.getDirectory();
    try {
      let reloads = 0;
      const env = (build: string): CrdtLoadEnvironment => ({
        ...environment(
          () => Promise.resolve(root),
          () => {
            reloads++;
          },
        ),
        build,
      });
      void benchmarkCrdtLoad(SMALL, env('one'));
      await expect.poll(() => reloads, { timeout: 30_000 }).toBe(1);
      void benchmarkCrdtLoad(SMALL, env('two'));
      await expect.poll(() => reloads, { timeout: 30_000 }).toBe(2);
    } finally {
      await root.removeEntry('crdt-load', { recursive: true });
    }
  }, 60_000);

  it('M00-10 without a writable file system it opens the files from memory, in the same page', async () => {
    const results = await benchmarkCrdtLoad(
      SMALL,
      environment(
        () => Promise.resolve(undefined),
        () => {
          throw new Error('nothing stored, nothing to reload for');
        },
      ),
    );
    expect(results).toMatchObject({
      storage: 'memory',
      freshPage: false,
      start: { generatingPage: null },
      memory: { afterOpenCollected: null },
    });
    expect(results.project.writeMs).toBeNull();
    expectOpened(results);
  }, 60_000);

  it('M00-10f reports the memory after a garbage collection, where the browser measures it', async () => {
    const results = await benchmarkCrdtLoad(SMALL, {
      ...environment(
        () => Promise.resolve(undefined),
        () => {
          throw new Error('nothing stored, nothing to reload for');
        },
      ),
      collectedMemoryBytes: () => Promise.resolve(90_000_000),
    });
    expect(results.memory.afterOpenCollected).toBe(90_000_000);
    const rows = new Map(crdtLoadTable(results).rows.map(([name, value]) => [name, value]));
    expect(rows.get('Memory after garbage collection')).toBe(
      '90.0 MB with the project open (JavaScript of the page, WebAssembly not included)',
    );
  }, 60_000);

  it('M00-10 a reloaded page that finds the stored files gone opens them from memory, without reloading again', async () => {
    const root = await navigator.storage.getDirectory();
    const results = await benchmarkCrdtLoad(SMALL, {
      ...environment(
        () => Promise.resolve(root),
        () => {
          throw new Error('a reloaded page must not reload again');
        },
      ),
      reloaded: true,
    });
    expect(results).toMatchObject({ storage: 'memory-after-loss', freshPage: false });
    await expect(root.getDirectoryHandle('crdt-load')).rejects.toThrow();
    expect(crdtLoadTable(results).rows.find(([name]) => name === 'Files')?.[1]).toMatch(
      /in memory \(the stored files were gone after the reload\)$/,
    );
    expectOpened(results);
  }, 60_000);
});

describe('the page crdt-load/index.html', () => {
  it('M00-10 is linked from the start page and loads its entry into #lab', () => {
    const parse = (html: string): Document => new DOMParser().parseFromString(html, 'text/html');
    const links = [...parse(labIndexHtml).querySelectorAll('a')].map((a) => a.getAttribute('href'));
    expect(links).toContain('/crdt-load/');
    const page = parse(pageHtml);
    expect(page.getElementById('lab')).not.toBeNull();
    const scripts = [...page.querySelectorAll('script')].map((script) => [
      script.type,
      script.getAttribute('src'),
    ]);
    expect(scripts).toEqual([['module', '/src/crdt-load/main.ts']]);
  });

  it('M00-10 a page mounted to go on by itself runs without a click; otherwise it waits', async () => {
    const mount = (autoRun: boolean): { container: HTMLElement; runs: () => number } => {
      let runs = 0;
      const container = document.createElement('div');
      document.body.append(container);
      mountLabPage({
        container,
        spike: 'crdt-load',
        build: 'test',
        run: () => {
          runs++;
          return Promise.resolve({});
        },
        table: () => ({ caption: 'Test', head: ['A'], rows: [['1']] }),
        device: () =>
          describeDevice({ navigator, screen, devicePixelRatio, crossOriginIsolated, now }),
        clock: () => new Date(Date.UTC(2026, 11, 7)),
        storage: undefined,
        clipboard: undefined,
        autoRun,
      });
      return { container, runs: () => runs };
    };
    const going = mount(true);
    const waiting = mount(false);
    try {
      await vi.waitFor(() => {
        expect(going.container.querySelector('[role="status"]')?.textContent).toBe(
          'Done. Copy the results and paste them into the session.',
        );
      });
      expect(going.runs()).toBe(1);
      expect(waiting.runs()).toBe(0);
    } finally {
      going.container.remove();
      waiting.container.remove();
    }
  });

  it('M00-10 its entry uses up the note of another reload and waits for Run', async () => {
    const globals = globalThis as Record<string, unknown>;
    globals['__LAB_BUILD__'] = 'test';
    const container = document.createElement('div');
    container.id = 'lab';
    document.body.append(container);
    const other = `${location.search}&other`;
    noteResume(sessionStorage, other);
    try {
      await import('./main.ts');
      const run = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Run');
      expect(run?.disabled).toBe(false);
      expect(container.querySelector('[role="status"]')?.textContent).not.toBe('Running…');
      expect(takeResume(sessionStorage, other)).toBe(false);
    } finally {
      container.remove();
      delete globals['__LAB_BUILD__'];
    }
  });
});
