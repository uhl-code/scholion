// ADR-0003, criterion "cursor stability for sentence anchors under random edits: 100 % resolvable"
// (M00-10d): Loro cursors as the ledger stores them, on two devices with random edits, marks, undo
// and redo, syncs and reloads; and what a shallow snapshot does to them.
import * as fc from 'fast-check';
import { LoroDoc } from 'loro-crdt';
import { describe, expect, it, vi } from 'vitest';
import { Anchors } from './anchors.ts';
import { codePoints, Oracle, quietLoro } from './testing/anchor-oracle.ts';
import {
  baseText,
  Fresh,
  placeAt,
  type Replica,
  SentenceIds,
  spanAt,
  startReplicas,
  type Step,
  step,
} from './testing/anchor-script.ts';
import { nextTask } from './testing/outline-script.ts';

// At least 1,000 runs (ADR-0003), more when FC_NUM_RUNS asks for more (nightly).
const RUNS = Math.max(1000, fc.readConfigureGlobal().numRuns ?? 0);
// A run took about 28 ms on the laptop (1,000 runs in 26–30 s); the limit leaves room for slower
// machines and for the other test files running alongside.
const TIMEOUT_MS = RUNS * 150;

/** Scenarios the property is about; it counts the runs each came up in. */
const SCENARIOS = [
  // A dead anchor checked against its former place.
  'placed',
  // An anchor that followed its character back after an undo or redo …
  'followed',
  // … with changes of the other device imported since the device's last command …
  'followedAcrossSync',
  // … found near where Loro put the cursor, not there (Loro's error with astral characters).
  'corrected',
  // A living anchor on a character outside the BMP.
  'astral',
  // A shallow snapshot that needed a dead anchor re-anchored.
  'dropped',
] as const;
type Scenario = (typeof SCENARIOS)[number];

/**
 * Found with seed 303 after 1,830 runs: undos on both devices bring the first character back, b
 * anchors a sentence on its own copy and deletes it, and a's undo finds the other copy.
 */
const TWO_COPIES: [number[], boolean, boolean, Step[]] = [
  [2],
  false,
  false,
  [
    { kind: 'replace', device: 'b', at: 230, length: 1, insert: 1 },
    { kind: 'type', device: 'a', at: 0, length: 2 },
    { kind: 'type', device: 'a', at: 0, length: 1 },
    { kind: 'delete', device: 'a', at: 0, length: 5 },
    { kind: 'paste', device: 'a', at: 0, sentences: [2] },
    { kind: 'undo', device: 'b', times: 1 },
    { kind: 'anchor', device: 'b', at: 0 },
    { kind: 'type', device: 'a', at: 0, length: 1 },
    { kind: 'undo', device: 'a', times: 3 },
    { kind: 'sync', from: 'a', both: true },
    { kind: 'replace', device: 'a', at: 42, length: 4, insert: 1 },
    { kind: 'replace', device: 'b', at: 0, length: 6, insert: 1 },
    { kind: 'sync', from: 'b', both: false },
    { kind: 'undo', device: 'a', times: 1 },
  ],
];

/**
 * Loro's panic in undo (still in 1.21.3) after the other device typed and deleted a character
 * outside the BMP (text-undo.test.ts): with 1.20.0 about one run in 4,500 that types such characters
 * met it, since 1.21.2 far fewer. The run ends there, its document broken.
 */
class KnownPanic extends Error {}
const KNOWN_PANIC = /panicked at .*string_slice\.rs/;

describe('sentence anchors on two devices', () => {
  it(
    'M00-10d anchors stay resolvable under random edits, marks, undo, redo, syncs and reloads, resolve exactly to a character that survives, follow it back after undo, and survive a shallow snapshot once re-anchored',
    async () => {
      let runs = 0;
      let trapped = 0;
      const coverage = new Map<Scenario | 'missed', number>();
      await fc.assert(
        fc.property(
          baseText,
          fc.boolean(),
          // Characters outside the BMP in half the runs: Loro moves carried cursors wrongly over
          // them, and only runs without them show that the carried cursors are right (rule 1).
          fc.boolean(),
          // size 'max': by default fast-check keeps an array to 2 × minLength + 10 elements.
          fc.array(step, { minLength: 1, maxLength: 60, size: 'max' }),
          async (base, swap, astral, steps) => {
            await nextTask();
            const seen = new Set<Scenario | 'missed'>();
            let passed = false;
            const oracle = new Oracle();
            const fresh = new Fresh(astral);
            const ids = new SentenceIds();
            const replicas = startReplicas(base, swap, fresh, ids);
            const { a, b } = replicas;
            for (const written of replicas.written) oracle.register(written, replicas.text);
            const byName = (name: 'a' | 'b'): Replica => (name === 'a' ? a : b);
            const otherOf = (replica: Replica): Replica => (replica === a ? b : a);
            // Loro prints a panic with its stack before it traps; the property reports the trap.
            const printed = quietLoro();

            const check = (replica: Replica, where: string): void => {
              const checked = oracle.check(replica.anchors, `${replica.name} ${where}`);
              if (checked.placed > 0) seen.add('placed');
              if (checked.astral > 0) seen.add('astral');
            };

            /** A text command: the oracle learns which characters it removed. */
            const command = (
              replica: Replica,
              name: string,
              edit: Parameters<Replica['command']>[1],
            ): void => {
              const before = replica.text;
              replica.command(name, edit);
              oracle.noteStep(before, replica.text);
            };

            const ledger = (replica: Replica, write: Parameters<Replica['ledger']>[0]): void => {
              const text = replica.text;
              for (const written of replica.ledger(write)) oracle.register(written, text);
            };

            const anchorBytes = (replica: Replica): Map<string, Uint8Array | undefined> =>
              new Map(replica.anchors.ids().map((id) => [id, replica.anchors.bytes(id)]));

            const undoOrRedo = (replica: Replica, kind: 'undo' | 'redo', times: number): void => {
              for (let i = 0; i < times; i++) {
                const before = replica.text;
                const { doc, text } = replica.block;
                const frontiers = doc.frontiers();
                const stored = anchorBytes(replica);
                const result = kind === 'undo' ? replica.history.undo() : replica.history.redo();
                if (result.kind === 'failed' && KNOWN_PANIC.test(printed().join('\n'))) {
                  throw new KnownPanic(result.error);
                }
                expect(result.kind).not.toBe('failed');
                // Every step on the stack is a text command: a step performed takes back operations
                // on the text, never the ledger's alone. (Not always visibly: a mark set where the
                // other device's equal mark already lay changed nothing to see, nor does its undo.)
                if (result.kind !== 'nothing') {
                  const touched = doc.diff(frontiers, doc.frontiers(), false).map(([id]) => id);
                  expect(touched, `${kind} took back operations on the text`).toContain(text.id);
                }
                const after = replica.text;
                oracle.noteStep(before, after);
                const had = new Set(before);
                const has = new Set(after);
                const at = new Map(codePoints(after).map(({ cp, offset }) => [offset, cp]));
                const givenAll = replica.anchors.takeGiven();
                // Only the carrier moves an anchor in an undo or redo: the stack holds no ledger
                // writes.
                for (const { id, written } of givenAll) if (written) stored.set(id, written.bytes);
                expect(anchorBytes(replica), `${kind} wrote only what the carrier wrote`).toEqual(
                  stored,
                );
                for (const given of givenAll) {
                  const label = `${given.id} after ${kind}`;
                  const cp = oracle.targetOf(given.was);
                  if (given.written !== undefined) {
                    // A carried anchor moves only onto the character it was on, come back.
                    expect(at.get(given.written.offset), label).toBe(cp);
                    oracle.register(given.written, after);
                  }
                  if (given.corrected && astral) {
                    seen.add('corrected');
                  } else if (given.corrected) {
                    // Without characters outside the BMP, Loro puts the cursor exactly on the
                    // character the step brought back. The head finds another place only for a
                    // character the step did not bring back — the other device's undo did, and
                    // Loro's place means nothing — or for one that undos on both devices brought
                    // back, whose sentence starts at the other copy, also when the anchor's own
                    // copy is deleted since.
                    const broughtBack = cp !== undefined && !had.has(cp) && has.has(cp);
                    expect(broughtBack && !oracle.doubled.has(cp), `${label} corrected`).toBe(
                      false,
                    );
                  }
                  if (cp === undefined || had.has(cp) || !has.has(cp)) continue;
                  // The step brought the anchor's character back: the anchor follows it, unless
                  // the sentence's first characters did not come back as they were.
                  const now = replica.anchors.resolve(given.id);
                  const followed = now?.dead === false && at.get(now.offset) === cp;
                  if (!astral) {
                    const intact = [...at].some(
                      ([offset, point]) => point === cp && after.startsWith(given.head, offset),
                    );
                    expect(followed, `${label} with its head back`).toBe(intact);
                  }
                  if (followed) {
                    seen.add('followed');
                    if (replica.importedSinceCommand) seen.add('followedAcrossSync');
                  } else {
                    seen.add('missed');
                  }
                }
                check(replica, kind);
                if (result.kind === 'nothing') return;
              }
            };

            const run = (s: Step): void => {
              if (s.kind === 'sync') {
                const from = byName(s.from);
                const to = otherOf(from);
                if (to.importFrom(from)) check(to, 'import');
                if (s.both && from.importFrom(to)) check(from, 'import');
                return;
              }
              const replica = byName(s.device);
              const text = replica.text;
              switch (s.kind) {
                case 'type': {
                  const at = placeAt(text, s.at, true) ?? 0;
                  const typed = fresh.take(s.length);
                  command(replica, 'insert', (t) => {
                    t.insert(at, typed);
                  });
                  break;
                }
                case 'delete': {
                  const span = spanAt(text, s.at, s.length);
                  if (span === undefined) return;
                  command(replica, 'delete', (t) => {
                    t.delete(span.start, span.end - span.start);
                  });
                  break;
                }
                case 'replace': {
                  const span = spanAt(text, s.at, s.length);
                  if (span === undefined) return;
                  const typed = fresh.take(s.insert);
                  command(replica, 'replace', (t) => {
                    t.splice(span.start, span.end - span.start, typed);
                  });
                  break;
                }
                case 'paste': {
                  const at = placeAt(text, s.at, true) ?? 0;
                  const pasted = s.sentences.map((count) => fresh.take(count));
                  command(replica, 'paste', (t) => {
                    t.insert(at, pasted.join(''));
                  });
                  // The ledger's commit records the pasted sentences.
                  let start = at;
                  ledger(replica, (anchors) =>
                    pasted.map((sentence) => {
                      const written = anchors.set(ids.next(), start);
                      start += sentence.length;
                      return written;
                    }),
                  );
                  break;
                }
                case 'mark': {
                  const span = spanAt(text, s.at, s.length);
                  if (span === undefined) return;
                  command(replica, s.remove ? 'unmark' : 'mark', (t) => {
                    if (s.remove) t.unmark(span, s.style);
                    else t.mark(span, s.style, s.style === 'link' ? 'l' : true);
                  });
                  break;
                }
                case 'anchor': {
                  const at = placeAt(text, s.at, false);
                  if (at === undefined) return;
                  ledger(replica, (anchors) => [anchors.set(ids.next(), at)]);
                  break;
                }
                case 'reanchor':
                  ledger(replica, (anchors) => anchors.ids().map((id) => anchors.reanchor(id)));
                  break;
                case 'undo':
                case 'redo':
                  undoOrRedo(replica, s.kind, s.times);
                  return;
                case 'reload':
                  replica.reload();
                  check(replica, 'reload');
                  return;
              }
              check(replica, s.kind);
            };

            try {
              for (const s of steps) run(s);

              // Both devices end with the same document.
              a.importFrom(b);
              b.importFrom(a);
              check(a, 'end');
              check(b, 'end');
              expect(b.block.doc.toJSON()).toEqual(a.block.doc.toJSON());

              // A shallow snapshot keeps the anchors of living characters. It drops the others
              // (anchors.test.ts) until they are re-anchored, which makes every anchor resolve.
              const full = new Map(a.anchors.ids().map((id) => [id, a.anchors.resolve(id)]));
              const shallowOf = (): { anchors: Anchors; doc: LoroDoc } => {
                const doc = LoroDoc.fromSnapshot(
                  a.block.doc.export({
                    mode: 'shallow-snapshot',
                    frontiers: a.block.doc.oplogFrontiers(),
                  }),
                );
                return { doc, anchors: new Anchors(doc, doc.getText('text')) };
              };
              const shallow = shallowOf();
              let dead = 0;
              for (const [id, resolved] of full) {
                if (resolved?.dead === false) {
                  expect(shallow.anchors.resolve(id), `${id} shallow`).toEqual(resolved);
                } else {
                  dead++;
                }
              }
              shallow.doc.free();
              if (dead > 0) seen.add('dropped');
              ledger(a, (anchors) => anchors.prepareShallow());
              const kept = shallowOf();
              for (const [id, resolved] of full) {
                expect(kept.anchors.resolve(id), `${id} re-anchored`).toEqual({
                  offset: resolved?.offset,
                  dead: false,
                  update: undefined,
                });
              }
              kept.doc.free();
              // Loro printed nothing: no panic, no cursor it could not find.
              expect(printed()).toEqual([]);
              passed = true;
              runs++;
              for (const scenario of seen)
                coverage.set(scenario, (coverage.get(scenario) ?? 0) + 1);
            } catch (error) {
              if (error instanceof KnownPanic) {
                trapped++;
                return;
              }
              const messages = printed();
              if (messages.length === 0) throw error;
              throw new Error(
                `${String(error)}\nLoro printed:\n${messages.join('\n').slice(0, 2000)}`,
                {
                  cause: error,
                },
              );
            } finally {
              // A document Loro panicked in stays borrowed and cannot be freed (text-undo.test.ts).
              vi.restoreAllMocks();
              if (passed) {
                a.free();
                b.free();
              }
            }
          },
        ),
        { numRuns: RUNS, examples: [TWO_COPIES] },
      );
      // The check of the checks: the runs reach what the property is about. Fewer than 3 in 1,000
      // means the steps no longer get there. Runs in which an anchor's character came back
      // without it ('missed': its sentence's head did not come back as it was) are only counted.
      const least = Math.ceil(RUNS * 0.003);
      expect(runs + trapped).toBe(RUNS);
      expect(trapped, 'runs ended by the known panic').toBeLessThan(least);
      for (const scenario of SCENARIOS) {
        expect(coverage.get(scenario) ?? 0, scenario).toBeGreaterThanOrEqual(least);
      }
    },
    TIMEOUT_MS,
  );
});
