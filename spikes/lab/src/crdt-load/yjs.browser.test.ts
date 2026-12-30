// The Yjs measurement of the page crdt-load (M00-10f) with each engine's real Yjs, Loro (which
// generates) and file system, on a small project; the reload between generating and opening is a
// stub, except in the frame, which opens the stored files as the reloaded page does.
import { describe, expect, it, vi } from 'vitest';
import labIndexHtml from '../../index.html?raw';
import { messageScheduler } from '../shared/blocking.ts';
import { settingsFrom } from './benchmark.ts';
import { YJS_HEADING } from './mount.ts';
import type { CrdtLoadSettings } from './stored.ts';
import { yjsLoadTable } from './table.ts';
import { movingClock } from './testing/clock.ts';
import {
  benchmarkYjsLoad,
  YJS_FOLDER,
  type YjsLoadEnvironment,
  type YjsLoadResults,
} from './yjs.ts';

const SMALL: CrdtLoadSettings = { pages: 10, updateFiles: 40, seed: 7, runs: 2 };
const now = movingClock();

function environment(
  storage: () => Promise<FileSystemDirectoryHandle | undefined>,
  reload: () => void,
  build = 'test',
): YjsLoadEnvironment {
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
    build,
  };
}

/** Runs the generating page until it reloads, and returns the names it stored. */
async function generateAndStore(
  settings: CrdtLoadSettings,
  root: FileSystemDirectoryHandle,
  build = 'test',
): Promise<string[]> {
  let reloaded: () => void = () => undefined;
  const reload = new Promise<void>((resolve) => {
    reloaded = resolve;
  });
  const generating = benchmarkYjsLoad(
    settings,
    environment(() => Promise.resolve(root), reloaded, build),
  );
  // The generating page never reports: it reloads.
  expect(await Promise.race([reload.then(() => 'reloaded'), generating])).toBe('reloaded');
  const names: string[] = [];
  for await (const name of (await root.getDirectoryHandle(YJS_FOLDER)).keys()) names.push(name);
  return names.sort();
}

function expectOpened(results: YjsLoadResults, settings: CrdtLoadSettings): void {
  expect(results.crdt).toBe('yjs');
  expect(results.sameState).toBe(true);
  expect(results.open.runs).toHaveLength(settings.runs);
  expect(results.compacted.runs).toHaveLength(3);
  for (const run of [...results.open.runs, ...results.compacted.runs]) {
    expect(run.totalMs).toBeGreaterThanOrEqual(run.readMs + run.verifyMs);
  }
  expect(results.versions.yjs).toMatch(/^13\.\d+\.\d+$/);
  expect(results.versions.loro).toBe('1.21.3');
  expect(results.project.pages).toBe(settings.pages);
  expect(results.project.yjs.updateFiles).toBe(settings.updateFiles);
  expect(results.project.yjs.stateBytes).toBeGreaterThan(0);
  expect(results.compacted.bytes).toBeGreaterThan(0);
  expect(results.wholeDocumentMs).toBeGreaterThan(0);
  const table = yjsLoadTable(results);
  expect(table.caption).toBe(
    `Yjs ${results.versions.yjs}: open a project of ${String(settings.pages)} pages`,
  );
  expect(table.rows.find(([name]) => name === 'Same state as generated')).toEqual([
    'Same state as generated',
    'yes',
  ]);
}

describe('opening the stored Yjs files', () => {
  it('M00-10f generates with Loro, stores the Yjs files beside the Loro project, reloads, and the reloaded page opens them', async () => {
    const root = await navigator.storage.getDirectory();
    try {
      expect(await generateAndStore(SMALL, root)).toEqual([
        '.scholion',
        'compacted.yjs',
        'manifest.json',
      ]);
      const results = await benchmarkYjsLoad(
        SMALL,
        environment(
          () => Promise.resolve(root),
          () => {
            throw new Error('the reloaded page must not reload again');
          },
        ),
      );
      expect(results).toMatchObject({ storage: 'opfs', freshPage: true });
      // The probe of the main thread ran while Yjs loaded, in both pages.
      for (const start of [results.start.generatingPage, results.start.thisPage]) {
        expect(Number.isFinite(start?.longestBlockMs)).toBe(true);
        expect(start?.importMs).toBeGreaterThanOrEqual(0);
      }
      expect(results.project.writeMs).toBeGreaterThan(0);
      expectOpened(results, SMALL);
    } finally {
      await root.removeEntry(YJS_FOLDER, { recursive: true });
    }
  }, 60_000);

  it('M00-10f a project stored by another build is generated again', async () => {
    const root = await navigator.storage.getDirectory();
    try {
      await generateAndStore(SMALL, root, 'one');
      let reloads = 0;
      void benchmarkYjsLoad(
        SMALL,
        environment(
          () => Promise.resolve(root),
          () => {
            reloads++;
          },
          'two',
        ),
      );
      await expect.poll(() => reloads, { timeout: 30_000 }).toBe(1);
    } finally {
      await root.removeEntry(YJS_FOLDER, { recursive: true });
    }
  }, 60_000);

  it('M00-10f without a writable file system it opens the Yjs files from memory, in the same page', async () => {
    const results = await benchmarkYjsLoad(SMALL, {
      ...environment(
        () => Promise.resolve(undefined),
        () => {
          throw new Error('nothing stored, nothing to reload for');
        },
      ),
      jsHeapBytes: () => 50_000_000,
      collectedMemoryBytes: () => Promise.resolve(20_000_000),
    });
    expect(results).toMatchObject({
      storage: 'memory',
      freshPage: false,
      start: { generatingPage: null },
      memory: {
        jsHeapBytes: { beforeOpen: 50_000_000, afterOpen: 50_000_000 },
        afterOpenCollected: 20_000_000,
      },
    });
    expect(results.project.writeMs).toBeNull();
    const rows = new Map(yjsLoadTable(results).rows.map(([name, value]) => [name, value]));
    expect(rows.get('Memory after garbage collection')).toBe(
      '20.0 MB with the project open (JavaScript of the page, WebAssembly not included)',
    );
    expect(rows.get('JS heap (Chromium, garbage included)')).toBe(
      'before opening 50.0 MB, after opening 50.0 MB, after whole document 50.0 MB',
    );
    expectOpened(results, SMALL);
  }, 60_000);

  it('M00-10f a reloaded page that finds the stored files gone opens them from memory, without reloading again', async () => {
    const root = await navigator.storage.getDirectory();
    const results = await benchmarkYjsLoad(SMALL, {
      ...environment(
        () => Promise.resolve(root),
        () => {
          throw new Error('a reloaded page must not reload again');
        },
      ),
      reloaded: true,
    });
    expect(results).toMatchObject({ storage: 'memory-after-loss', freshPage: false });
    await expect(root.getDirectoryHandle(YJS_FOLDER)).rejects.toThrow();
    const rows = new Map(yjsLoadTable(results).rows.map(([name, value]) => [name, value]));
    expect(rows.get('Files')).toMatch(/in memory \(the stored files were gone after the reload\)$/);
    expect(rows.get('JS heap (Chromium, garbage included)')).toBe('not reported by this browser');
    expect(rows.get('Memory after garbage collection')).toBe(
      'not measured (Chromium in a cross-origin isolated page only)',
    );
    expectOpened(results, SMALL);
  }, 60_000);
});

describe('the page crdt-load/?crdt=yjs', () => {
  it('M00-10f is linked from the start page', () => {
    const links = [
      ...new DOMParser().parseFromString(labIndexHtml, 'text/html').querySelectorAll('a'),
    ];
    expect(links.map((a) => a.getAttribute('href'))).toContain('/crdt-load/?crdt=yjs');
  });

  it("M00-10f the reloaded page opens the Yjs files and fetches none of Loro's files", async () => {
    const search = '?crdt=yjs&pages=10';
    const build = 'frame-test';
    const root = await navigator.storage.getDirectory();
    // This document generates and stores, as the page does before its reload; it loads Loro.
    await generateAndStore(settingsFrom(search), root, build);
    const frame = document.createElement('iframe');
    const entry = new URL('./testing/frame.ts', import.meta.url).href;
    const html =
      `<!doctype html><html lang="en" data-search="${search.replace('&', '&amp;')}" ` +
      `data-build="${build}"><head><title>Loro: open a 300-page project</title></head>` +
      `<body><h1>Loro: open a 300-page project</h1><div id="lab"></div>` +
      `<script type="module" src="${entry}"></script></body></html>`;
    frame.src = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    try {
      const loaded = new Promise((resolve) => {
        frame.addEventListener('load', resolve, { once: true });
      });
      document.body.append(frame);
      await loaded;
      const page = frame.contentDocument;
      const view = frame.contentWindow;
      if (page === null || view === null) throw new Error('the frame has no document');
      const runButton = (): HTMLButtonElement | undefined =>
        [...page.querySelectorAll('button')].find((button) => button.textContent === 'Run');
      await vi.waitFor(() => {
        expect(runButton()).toBeDefined();
      });
      expect(page.querySelector('h1')?.textContent).toBe(YJS_HEADING);
      expect(page.title).toBe(`${YJS_HEADING} · Spike lab`);
      runButton()?.click();
      await vi.waitFor(
        () => {
          expect(page.querySelector('[role="status"]')?.textContent).toBe(
            'Done. Copy the results and paste them into the session.',
          );
        },
        { timeout: 60_000, interval: 100 },
      );
      const json = page.querySelector('textarea')?.value ?? '';
      const report = JSON.parse(json) as { spike: string; results: YjsLoadResults };
      expect(report.spike).toBe('crdt-load-yjs');
      expect(report.results).toMatchObject({ storage: 'opfs', freshPage: true, sameState: true });

      const fetched = view.performance
        .getEntriesByType('resource')
        .map((entry) => new URL(entry.name).pathname);
      // The frame loaded the page and Yjs's loader (proof that it saw its requests) …
      expect(fetched.some((path) => path.endsWith('/crdt-load/mount.ts'))).toBe(true);
      expect(fetched.some((path) => path.endsWith('/crdt/src/yjs/load.ts'))).toBe(true);
      // … and nothing of Loro: no module of its spike, no package, no WebAssembly.
      expect(fetched.filter((path) => /loro/i.test(path))).toEqual([]);
      // The page reports what it fetched for Yjs.
      expect(report.results.start.thisPage.resources.length).toBeGreaterThan(0);
    } finally {
      frame.remove();
      await root.removeEntry(YJS_FOLDER, { recursive: true });
    }
  }, 120_000);
});
