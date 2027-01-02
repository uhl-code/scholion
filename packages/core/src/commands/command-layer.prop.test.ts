// Random commands with undo and redo on one device (APP-09): every undo gives back the state before.
import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { createProject } from '../document/index.ts';
import { BRIEF_TEXTS, type BriefText } from '../schema/brief.ts';
import { seededEnvironment } from '../testing/environment.ts';
import { must, nextTask } from '../testing/outline-script.ts';
import { briefText, readBrief } from '../document/brief.ts';
import { editBriefText, setBrief } from './brief.ts';
import { CommandLayer } from './command-layer.ts';
import { addPacks, renameProject, setContentLanguage } from './project.ts';
import { typedIn } from './text.ts';
import { goesOn, stepAfter, type TypingStep } from './typing.ts';

const field = fc.constantFrom<BriefText>(...BRIEF_TEXTS);
const pages = fc.constantFrom(null, 1, 2);
const act = fc.oneof(
  fc.record({ kind: fc.constant('rename'), title: fc.constantFrom('', 'A', 'B') }),
  fc.record({ kind: fc.constant('language'), contentLang: fc.constantFrom('de', 'la') }),
  fc.record({ kind: fc.constant('packs'), ids: fc.subarray(['law-de', 'math', 'x']) }),
  fc.record({ kind: fc.constant('brief'), pageLimit: pages, counts: fc.boolean() }),
  {
    weight: 6,
    arbitrary: fc.record({
      kind: fc.constant('edit'),
      field,
      at: fc.nat(),
      remove: fc.nat({ max: 3 }),
      insert: fc.constantFrom('', 'a', 'b ', ' c', '😀', 'ß'),
      isTyped: fc.boolean(),
      pause: fc.constantFrom(0, 100, 600),
    }),
  },
  { weight: 4, arbitrary: fc.record({ kind: fc.constantFrom('undo', 'undo', 'redo') }) },
);
type Act = typeof act extends fc.Arbitrary<infer Value> ? Value : never;

/** A step of the model; `after` changes as long as typing goes on with it. */
interface Step {
  readonly command: string;
  readonly before: unknown;
  after: unknown;
}

/** A run takes about 25 ms. */
const TIMEOUT_MS = 5_000 + (fc.readConfigureGlobal().numRuns ?? 100) * 150;

it(
  'APP-09 every undo gives back the state before the command it names, and every redo the one after',
  {
    timeout: TIMEOUT_MS,
  },
  async () => {
    let merged = 0;
    await fc.assert(
      fc.property(
        fc.nat(),
        fc.array(act, { minLength: 1, maxLength: 40, size: 'max' }),
        async (seed, acts) => {
          await nextTask();
          let time = 0;
          const doc = createProject({ title: 'T', contentLang: 'de' }, seededEnvironment(seed));
          const layer = new CommandLayer(doc, { ...seededEnvironment(seed), now: () => time });
          const done: Step[] = [];
          const undone: Step[] = [];
          // When typing goes on is tested by itself; here the layer has to do as these rules say.
          let typing: TypingStep | undefined;
          const state = (): unknown => doc.toJSON();

          const travel = (kind: 'undo' | 'redo'): void => {
            const [from, to] = kind === 'undo' ? [done, undone] : [undone, done];
            typing = undefined;
            const before = state();
            const result = layer[kind]();
            let step = from.pop();
            // Typed and deleted again in one go: nobody sees that step, so it is passed over.
            while (step !== undefined && isSame(step.before, step.after)) step = from.pop();
            if (step === undefined) {
              expect(result).toEqual({ kind: 'nothing' });
              expect(state()).toEqual(before);
              return;
            }
            const { command } = step;
            expect(result).toEqual({ kind: kind === 'undo' ? 'undone' : 'redone', command });
            expect(state()).toEqual(kind === 'undo' ? step.before : step.after);
            to.push(step);
          };

          /** The name of the command, and whether typing went on. */
          const run = (next: Act): readonly [string, boolean] => {
            if (next.kind === 'rename') {
              must(layer.run(renameProject, { title: next.title }));
              return [renameProject.name, false];
            }
            if (next.kind === 'language') {
              must(layer.run(setContentLanguage, { contentLang: next.contentLang }));
              return [setContentLanguage.name, false];
            }
            if (next.kind === 'packs') {
              must(layer.run(addPacks, { ids: next.ids }));
              return [addPacks.name, false];
            }
            if (next.kind === 'brief') {
              const { pageLimit, counts } = next;
              must(layer.run(setBrief, { pageLimit, wordLimitCountsFootnotes: counts }));
              return [setBrief.name, false];
            }
            let isMore = false;
            if (next.kind === 'edit') {
              time += next.pause;
              const text = Array.from(readBrief(doc).value[next.field]);
              const from = next.at % (text.length + 1);
              const edit = {
                at: text.slice(0, from).join('').length,
                remove: text.slice(from, from + next.remove).join(''),
                insert: next.insert,
              };
              if (next.isTyped) {
                const typed = typedIn(must(briefText(doc, next.field)), edit);
                isMore = typing !== undefined && goesOn(typing, typed, {}, time);
                typing = stepAfter(typed, {}, time);
              }
              const call = next.isTyped ? { typing: {} } : {};
              must(layer.run(editBriefText, { field: next.field, edit }, call));
            }
            return [editBriefText.name, isMore];
          };

          try {
            /** The step that typing goes on with, once it has written anything. */
            let open: Step | undefined;
            for (const next of acts) {
              if (next.kind === 'undo' || next.kind === 'redo') {
                travel(next.kind);
                continue;
              }
              const before = state();
              const [command, isMore] = run(next);
              if (!isMore) open = undefined;
              if (next.kind !== 'edit' || !next.isTyped) typing = undefined;
              const after = state();
              if (isSame(before, after)) continue;
              if (isMore && open !== undefined) {
                open.after = after;
              } else {
                open = { command, before, after };
                done.push(open);
              }
              merged += Number(isMore);
              undone.length = 0;
            }
            const end = undone[0]?.after ?? state();
            while (done.length > 0) travel('undo');
            travel('undo');
            while (undone.length > 0) travel('redo');
            travel('redo');
            expect(state()).toEqual(end);
          } finally {
            layer.free();
            doc.free();
          }
        },
      ),
    );
    expect(merged).toBeGreaterThan(0);
  },
);

const isSame = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);
