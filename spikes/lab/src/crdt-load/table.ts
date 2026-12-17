// The result tables of the page crdt-load (M00-10, M00-10f): what the page shows below Run.
import type { ResultTable } from '../shared/page.ts';
import type { CrdtLoadResults, MemorySample, StartMeasure } from './benchmark.ts';
import type { CodeStart, OpenSeries, StorageKind } from './stored.ts';
import type { YjsLoadResults } from './yjs.ts';

const STORAGE_TEXT: Record<StorageKind, string> = {
  opfs: 'OPFS',
  memory: 'memory',
  'memory-after-loss': 'memory (the stored files were gone after the reload)',
};

const ms = (value: number): string => `${value.toFixed(1)} ms`;
const mb = (bytes: number): string => `${(bytes / 1_000_000).toFixed(1)} MB`;
const kb = (bytes: number): string => `${(bytes / 1000).toFixed(0)} KB`;
const count = (value: number): string => value.toLocaleString('en');

const sum = (
  start: CodeStart,
  size: (resource: CodeStart['resources'][number]) => number,
): number => start.resources.reduce((total, resource) => total + size(resource), 0);

function startRow(name: string, start: StartMeasure): string[] {
  const wasm = start.resources.find((resource) => resource.name.endsWith('.wasm'));
  return [
    name,
    `${ms(start.importMs + start.loro.totalMs)}; main thread blocked at most ${ms(start.longestBlockMs)}; ` +
      `${kb(sum(start, (resource) => resource.transferBytes))} transferred` +
      (wasm === undefined
        ? ''
        : ` (WebAssembly ${kb(wasm.encodedBytes)} of ${kb(wasm.decodedBytes)})`),
  ];
}

/** Yjs is JavaScript only: what the page fetched for it, compressed and as it runs. */
function codeRow(name: string, start: CodeStart): string[] {
  return [
    name,
    `${ms(start.importMs)}; main thread blocked at most ${ms(start.longestBlockMs)}; ` +
      `${kb(sum(start, (resource) => resource.transferBytes))} transferred ` +
      `(${String(start.resources.length)} files, ${kb(sum(start, (resource) => resource.encodedBytes))} ` +
      `of ${kb(sum(start, (resource) => resource.decodedBytes))})`,
  ];
}

function collectedRow(bytes: number | null): string[] {
  return [
    'Memory after garbage collection',
    bytes === null
      ? 'not measured (Chromium in a cross-origin isolated page only)'
      : `${mb(bytes)} with the project open (JavaScript of the page, WebAssembly not included)`,
  ];
}

function projectRow(document: CrdtLoadResults['project']['document']): string[] {
  return [
    'Project',
    `${count(document.words.prose)} words of text, ${count(document.footnotes)} footnotes ` +
      `(${count(document.words.footnotes)} words), ${count(document.words.sketch)} words of sketch, ` +
      `${String(document.sections)} sections, ${count(document.sentences.active)} sentences`,
  ];
}

function generatedRow(project: { generateMs: number; writeMs: number | null }): string[] {
  return [
    'Generated, stored',
    `${(project.generateMs / 1000).toFixed(1)} s` +
      (project.writeMs === null ? '' : `, ${ms(project.writeMs)}`),
  ];
}

function openRows(open: OpenSeries, freshPage: boolean, snapshot: string): string[][] {
  const first = open.runs[0];
  return [
    [
      'Open (read to first view)',
      `first ${first === undefined ? '–' : ms(first.totalMs)}, median ${ms(open.total.medianMs)}, ` +
        `max ${ms(open.total.maxMs)} (${String(open.runs.length)} runs` +
        (freshPage ? ', fresh page)' : ', same page as generating)'),
    ],
    ['· read files (median)', ms(open.median.readMs)],
    ['· check sums', ms(open.median.verifyMs)],
    [`· import ${snapshot}`, ms(open.median.snapshotMs)],
    ['· import updates', ms(open.median.updatesMs)],
    ['· outline and first section', ms(open.median.firstViewMs)],
  ];
}

export function crdtLoadTable(results: CrdtLoadResults): ResultTable {
  const { project, open, memory, compacted, start } = results;
  const memoryText = (sample: MemorySample): string =>
    `document ${mb(sample.documentBytes)}, WebAssembly ${mb(sample.wasmLinearBytes)}` +
    (sample.jsHeapBytes === null ? '' : `, JS heap ${mb(sample.jsHeapBytes)}`);
  return {
    caption: `Loro ${start.thisPage.loro.version}: open a project of ${String(project.pages)} pages`,
    head: ['Measure', 'Result'],
    rows: [
      ...(start.generatingPage === null
        ? []
        : [startRow('Start Loro (first page)', start.generatingPage)]),
      startRow('Start Loro (this page)', start.thisPage),
      projectRow(project.document),
      [
        'History',
        `${String(project.sessions)} sessions, ${count(project.changes)} changes, ` +
          `${count(project.operations)} operations`,
      ],
      [
        'Files',
        `snapshot ${mb(project.snapshotBytes)} + ${String(project.updateFiles)} updates ` +
          `(${kb(project.updateBytes)}), in ${STORAGE_TEXT[results.storage]}`,
      ],
      generatedRow(project),
      ...openRows(open, results.freshPage, 'snapshot'),
      ['Whole document as JSON', ms(results.wholeDocumentMs)],
      ['Memory after opening', memoryText(memory.afterOpen)],
      ['Memory after whole document', memoryText(memory.afterWholeDocument)],
      collectedRow(memory.afterOpenCollected),
      ['Compacted snapshot', `${mb(compacted.bytes)}: median ${ms(compacted.total.medianMs)}`],
      ['Same state as generated', results.sameState ? 'yes' : 'NO'],
    ],
  };
}

const heap = (bytes: number | null): string => (bytes === null ? '–' : mb(bytes));

export function yjsLoadTable(results: YjsLoadResults): ResultTable {
  const { project, open, memory, compacted, start } = results;
  const { yjs } = project;
  const { jsHeapBytes } = memory;
  return {
    caption: `Yjs ${results.versions.yjs}: open a project of ${String(project.pages)} pages`,
    head: ['Measure', 'Result'],
    rows: [
      ...(start.generatingPage === null
        ? []
        : [codeRow('Start Yjs (first page)', start.generatingPage)]),
      codeRow('Start Yjs (this page)', start.thisPage),
      projectRow(project.document),
      [
        'History',
        `${String(project.sessions)} sessions, ${String(yjs.clients)} clients, ` +
          `${count(yjs.structs)} structs; generated with Loro ${results.versions.loro}`,
      ],
      [
        'Files',
        `state file ${mb(yjs.stateBytes)} + ${String(yjs.updateFiles)} updates ` +
          `(${kb(yjs.updateBytes)}), in ${STORAGE_TEXT[results.storage]}`,
      ],
      generatedRow(project),
      ...openRows(open, results.freshPage, 'state file'),
      ['Whole document as JSON', ms(results.wholeDocumentMs)],
      [
        'JS heap (Chromium, garbage included)',
        jsHeapBytes.afterOpen === null
          ? 'not reported by this browser'
          : `before opening ${heap(jsHeapBytes.beforeOpen)}, after opening ${heap(jsHeapBytes.afterOpen)}, ` +
            `after whole document ${heap(jsHeapBytes.afterWholeDocument)}`,
      ],
      collectedRow(memory.afterOpenCollected),
      ['Compacted state file', `${mb(compacted.bytes)}: median ${ms(compacted.total.medianMs)}`],
      ['Same state as generated', results.sameState ? 'yes' : 'NO'],
    ],
  };
}
