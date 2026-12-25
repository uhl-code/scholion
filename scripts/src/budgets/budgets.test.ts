import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import { REPO_ROOT } from '../workspace.ts';
import {
  type BudgetOutcome,
  type BudgetReport,
  checkInitialJavaScript,
  formatReport,
  INITIAL_JAVASCRIPT,
  isWithinBudget,
  readBudget,
} from './check.ts';

const QUALITY = readFileSync(path.join(REPO_ROOT, 'docs/tech/quality.md'), 'utf8');
const LIMIT = readBudget(QUALITY, INITIAL_JAVASCRIPT);

const folders: string[] = [];
afterAll(() => {
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true });
});

/** Bytes that gzip cannot shrink, the same on every run (xorshift32). */
function incompressible(length: number, seed = 0x2545f491): Buffer {
  const bytes = Buffer.alloc(length);
  let state = seed;
  for (let i = 0; i < length; i += 1) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    bytes[i] = state & 0xff;
  }
  return bytes;
}

/** A build folder with a Vite manifest and the given files. */
function writeBuild(
  manifest: Record<string, unknown>,
  files: Readonly<Record<string, Buffer | string>>,
): string {
  const dist = mkdtempSync(path.join(tmpdir(), 'scholion-budgets-'));
  folders.push(dist);
  for (const [file, content] of Object.entries({
    '.vite/manifest.json': JSON.stringify(manifest),
    ...files,
  })) {
    mkdirSync(path.dirname(path.join(dist, file)), { recursive: true });
    writeFileSync(path.join(dist, file), content);
  }
  return dist;
}

const CATALOG = '../../packages/i18n/locales/en/messages.po';

/** A build whose first-run page loads one script of `bytes` incompressible bytes. */
function singleScriptBuild(bytes: number): string {
  return writeBuild(
    {
      'index.html': { file: 'assets/index.js', isEntry: true },
      [CATALOG]: { file: 'assets/en.js', isDynamicEntry: true },
    },
    { 'assets/index.js': incompressible(bytes), 'assets/en.js': '' },
  );
}

function measured(outcome: BudgetOutcome): BudgetReport {
  if (outcome.kind !== 'measured') throw new Error(`expected a measurement, got ${outcome.kind}`);
  return outcome;
}

describe('the bundle budget check', () => {
  it('M00-04 budget check fails above the limit', () => {
    const report = measured(checkInitialJavaScript({ distDir: singleScriptBuild(LIMIT) }));
    // gzip adds its header and block framing to bytes it cannot compress.
    expect(report.totalBytes).toBeGreaterThan(LIMIT);
    expect(isWithinBudget(report)).toBe(false);
    expect(formatReport(report)).toMatch(/over the limit of 180\.0 KB[\s\S]*assets\/index\.js/);
  });

  it('M00-04 budget check passes at the limit and fails one byte above it', () => {
    const dist = singleScriptBuild(10_000);
    const size = measured(checkInitialJavaScript({ distDir: dist })).totalBytes;
    const at = measured(checkInitialJavaScript({ distDir: dist, limitBytes: size }));
    const below = measured(checkInitialJavaScript({ distDir: dist, limitBytes: size - 1 }));
    expect(isWithinBudget(at)).toBe(true);
    expect(formatReport(at)).toMatch(/to spare\.$/);
    expect(isWithinBudget(below)).toBe(false);
  });

  it('M00-04 budget check counts static imports but neither lazy chunks nor CSS', () => {
    const files = {
      'assets/index.js': incompressible(3000, 1),
      'assets/shared.js': incompressible(2000, 2),
      'assets/vendor.js': incompressible(1000, 3),
      'assets/editor.js': incompressible(50_000, 4),
      'assets/index.css': incompressible(50_000, 5),
      'assets/en.js': incompressible(500, 6),
    };
    const dist = writeBuild(
      {
        'index.html': {
          file: 'assets/index.js',
          isEntry: true,
          imports: ['_shared.js', '_vendor.js'],
          dynamicImports: ['src/editor.ts'],
          css: ['assets/index.css'],
        },
        '_shared.js': { file: 'assets/shared.js', imports: ['_vendor.js', 'index.html'] },
        '_vendor.js': { file: 'assets/vendor.js' },
        'src/editor.ts': {
          file: 'assets/editor.js',
          isDynamicEntry: true,
          imports: ['_vendor.js'],
        },
        [CATALOG]: { file: 'assets/en.js', isDynamicEntry: true },
      },
      files,
    );
    const report = measured(checkInitialJavaScript({ distDir: dist }));
    expect(report.files.map(({ file }) => file)).toEqual([
      'assets/index.js',
      'assets/shared.js',
      'assets/vendor.js',
      'assets/en.js',
    ]);
    expect(report.totalBytes).toBe(
      ['assets/index.js', 'assets/shared.js', 'assets/vendor.js', 'assets/en.js']
        .map((file) => gzipSync(files[file as keyof typeof files]).length)
        .reduce((a, b) => a + b),
    );
  });

  it('M00-05a budget check counts the catalog of one language, the largest', () => {
    const catalog = (locale: string): string => `../../packages/i18n/locales/${locale}/messages.po`;
    const dist = writeBuild(
      {
        'index.html': {
          file: 'assets/index.js',
          isEntry: true,
          dynamicImports: [catalog('en'), catalog('de'), 'src/editor.ts'],
        },
        [catalog('en')]: { file: 'assets/en.js', isDynamicEntry: true },
        [catalog('de')]: { file: 'assets/de.js', isDynamicEntry: true },
        'src/editor.ts': { file: 'assets/editor.js', isDynamicEntry: true },
      },
      {
        'assets/index.js': incompressible(3000, 1),
        'assets/en.js': incompressible(1000, 2),
        'assets/de.js': incompressible(1200, 3),
        'assets/editor.js': incompressible(50_000, 4),
      },
    );
    const report = measured(checkInitialJavaScript({ distDir: dist }));
    expect(report.files.map(({ file }) => file)).toEqual(['assets/index.js', 'assets/de.js']);
  });

  it('M00-04 budget check reads its limit from the table in quality.md', () => {
    expect(LIMIT).toBe(180_000);
    expect(readBudget(QUALITY, 'JavaScript incl. sketch editor (gzip)')).toBe(300_000);
    expect(() => readBudget(QUALITY, 'No such metric')).toThrow(/no budget row/);
    const table = '## Performance budgets\n\n| Metric | Budget |\n|---|---|\n';
    expect(readBudget(`${table}| A | ≤ 1.5 MB |\n`, 'A')).toBe(1_500_000);
    expect(() => readBudget(`${table}| A | ≤ 180 KiB |\n`, 'A')).toThrow(/is not "≤ <n> KB\|MB"/);
  });

  it('M00-04 budget check reports a missing build instead of passing', () => {
    const dist = mkdtempSync(path.join(tmpdir(), 'scholion-budgets-'));
    folders.push(dist);
    expect(checkInitialJavaScript({ distDir: dist })).toEqual({
      kind: 'missing-build',
      manifestFile: path.join(dist, '.vite/manifest.json'),
    });
  });

  it('M00-04 budget check rejects a manifest that is not the Vite format', () => {
    const noPage = writeBuild({ 'main.ts': { file: 'assets/main.js' } }, {});
    expect(() => checkInitialJavaScript({ distDir: noPage })).toThrow(/no chunk "index\.html"/);
    const wrongShape = writeBuild({ 'index.html': { file: 42 } }, {});
    expect(() => checkInitialJavaScript({ distDir: wrongShape })).toThrow(/not a Vite manifest/);
  });

  it('M00-05a budget check stops when it finds no catalog instead of leaving it out', () => {
    const dist = writeBuild(
      { 'index.html': { file: 'assets/index.js', isEntry: true } },
      { 'assets/index.js': 'x' },
    );
    expect(() => checkInitialJavaScript({ distDir: dist })).toThrow(/names no catalog of messages/);
  });
});
