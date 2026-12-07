// The result table of the page crdt-load (M00-10): what the page shows below Run.
import type { ResultTable } from '../shared/page.ts';
import type { CrdtLoadResults, MemorySample, StartMeasure } from './benchmark.ts';

const STORAGE_TEXT: Record<CrdtLoadResults['storage'], string> = {
  opfs: 'OPFS',
  memory: 'memory',
  'memory-after-loss': 'memory (the stored files were gone after the reload)',
};

const ms = (value: number): string => `${value.toFixed(1)} ms`;
const mb = (bytes: number): string => `${(bytes / 1_000_000).toFixed(1)} MB`;
const kb = (bytes: number): string => `${(bytes / 1000).toFixed(0)} KB`;
const count = (value: number): string => value.toLocaleString('en');

function startRow(name: string, start: StartMeasure): string[] {
  const wasm = start.resources.find((resource) => resource.name.endsWith('.wasm'));
  const transfer = start.resources.reduce((sum, resource) => sum + resource.transferBytes, 0);
  return [
    name,
    `${ms(start.importMs + start.loro.totalMs)}; main thread blocked at most ${ms(start.longestBlockMs)}; ` +
      `${kb(transfer)} transferred` +
      (wasm === undefined
        ? ''
        : ` (WebAssembly ${kb(wasm.encodedBytes)} of ${kb(wasm.decodedBytes)})`),
  ];
}

export function crdtLoadTable(results: CrdtLoadResults): ResultTable {
  const { project, open, memory, compacted, start } = results;
  const { document } = project;
  const first = open.runs[0];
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
      [
        'Project',
        `${count(document.words.prose)} words of text, ${count(document.footnotes)} footnotes ` +
          `(${count(document.words.footnotes)} words), ${count(document.words.sketch)} words of sketch, ` +
          `${String(document.sections)} sections, ${count(document.sentences.active)} sentences`,
      ],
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
      [
        'Generated, stored',
        `${(project.generateMs / 1000).toFixed(1)} s` +
          (project.writeMs === null ? '' : `, ${ms(project.writeMs)}`),
      ],
      [
        'Open (read to first view)',
        `first ${first === undefined ? '–' : ms(first.totalMs)}, median ${ms(open.total.medianMs)}, ` +
          `max ${ms(open.total.maxMs)} (${String(open.runs.length)} runs` +
          (results.freshPage ? ', fresh page)' : ', same page as generating)'),
      ],
      ['· read files (median)', ms(open.median.readMs)],
      ['· check sums', ms(open.median.verifyMs)],
      ['· import snapshot', ms(open.median.snapshotMs)],
      ['· import updates', ms(open.median.updatesMs)],
      ['· outline and first section', ms(open.median.firstViewMs)],
      ['Whole document as JSON', ms(results.wholeDocumentMs)],
      ['Memory after opening', memoryText(memory.afterOpen)],
      ['Memory after whole document', memoryText(memory.afterWholeDocument)],
      ['Compacted snapshot', `${mb(compacted.bytes)}: median ${ms(compacted.total.medianMs)}`],
      ['Same state as generated', results.sameState ? 'yes' : 'NO'],
    ],
  };
}
