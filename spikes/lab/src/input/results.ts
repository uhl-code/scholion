// What the page gives to copy: how Loro started, and each task.
import type { ResultTable } from '../shared/page.ts';
import type { TaskResult } from './guide.ts';
import type { LoroStart, StartStep } from './startup.ts';
import { TASKS } from './tasks.ts';

export interface InputResults {
  /** `text` is our own binding (M00-11k). */
  readonly binding: 'loro-prosemirror' | 'text';
  readonly loro: LoroStart;
  readonly tasks: readonly TaskResult[];
}

function resultOf({ outcome, error, judgement }: TaskResult): string {
  if (error !== null) return `${outcome}: ${error}`;
  if (judgement === null) return outcome;
  const { problems, arrival } = judgement;
  return [
    problems.length === 0 ? outcome : `${outcome}: ${problems.join(', ')}`,
    ...(arrival === null ? [] : [`the other device typed ${arrival}`]),
  ].join('; ');
}

export function inputTable({ loro, tasks }: InputResults): ResultTable {
  const start = (name: string, { ms, longestBlockMs }: StartStep): readonly string[] => [
    name,
    `${ms.toFixed(0)} ms, page blocked for ${longestBlockMs.toFixed(0)} ms at most`,
    '–',
    '–',
  ];
  return {
    caption: 'What was typed, and how Loro started',
    head: ['Task', 'Result', 'Compositions', 'Undo steps'],
    rows: [
      ...tasks.map((result) => [
        TASKS.find(({ id }) => id === result.task)?.title ?? result.task,
        resultOf(result),
        String(result.judgement?.compositions.started ?? '–'),
        String(result.judgement?.undo.steps ?? '–'),
      ]),
      start('Loro’s JavaScript', loro.module),
      start('Loro’s WebAssembly, loaded and compiled', loro.compile),
      start('Loro’s WebAssembly, started', loro.instantiate),
    ],
  };
}
