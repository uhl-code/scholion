// ADR-0003, criterion "undo across structural commands: correct per local peer", on two devices
// (M00-10e): undo and redo take back only the device's own changes, what the other device decided
// later stays, and nothing the other device made disappears from view.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import type { SectionId } from './outline.ts';
import {
  baseOutlineOf,
  type Device,
  type Effect,
  type Intent,
  Names,
  nextTask,
  peerStep,
  runIntent,
  startDevices,
  syncInto,
} from './testing/outline-script.ts';
import {
  changed,
  isHidden,
  isWithdrawn,
  relocated,
  snapshot,
  structure,
  tokens,
  wordChanges,
} from './testing/outline-snapshot.ts';
import { KINDS, opsOf, type Peer, peerOf, Writes } from './testing/peer-writes.ts';

// At least 1,000 runs (ADR-0003), more when FC_NUM_RUNS asks for more (nightly).
const RUNS = Math.max(1000, fc.readConfigureGlobal().numRuns ?? 0);
// A run took about 17 ms on the laptop (1,000 runs 17 s, 10,000 runs 148 s); the limit leaves room
// for slower machines and for the other test files running alongside.
const TIMEOUT_MS = RUNS * 150;

/** How often the scenarios the property is about came up, over all runs. */
interface Coverage {
  runs: number;
  rescued: number;
  shownWithdrawn: number;
  laterDecision: number;
  twice: number;
}

describe('random commands, undo, redo and syncs on two devices', () => {
  it(
    'M00-10e undo and redo take back only the own device’s changes, keep what the other device decided later, and lose nothing it made',
    async () => {
      const coverage: Coverage = {
        runs: 0,
        rescued: 0,
        shownWithdrawn: 0,
        laterDecision: 0,
        twice: 0,
      };
      await fc.assert(
        fc.asyncProperty(
          // A small base, so that commands often pick the sections the devices made themselves.
          baseOutlineOf(1, 4),
          fc.boolean(),
          // size 'max': by default fast-check keeps an array to 2 × minLength + 10 elements (12
          // here), whatever maxLength says.
          fc.array(peerStep, { minLength: 1, maxLength: 50, size: 'max' }),
          async (base, swap, steps) => {
            await nextTask();
            const seen = {
              rescued: false,
              shownWithdrawn: false,
              laterDecision: false,
              twice: false,
            };
            const names = new Names();
            const devices = startDevices(base, swap, names);
            const known = devices.base.map(({ section }) => section);
            const a = peerOf('a', devices.a, known);
            const b = peerOf('b', devices.b, known);
            const otherOf = (peer: Peer): Peer => (peer === a ? b : a);
            // The test's own account of every section's birth.
            const creator = new Map<SectionId, Device>();
            const bornWord = new Map<SectionId, string>();
            const bornIn = new Map(devices.base.map(({ section, parent }) => [section, parent]));
            const writes = new Writes();
            /** How many of the other device's operations `peer` has seen. */
            const knowsOf = (peer: Peer): number =>
              opsOf(peer.outline.doc.oplogVersion(), otherOf(peer));
            const decidedLater = (
              peer: Peer,
              section: SectionId,
              attribute: 'place' | 'status',
            ): boolean => writes.decidedLater(peer, otherOf(peer), section, attribute);

            const check = (peer: Peer): void => {
              const snap = snapshot(peer.outline);
              expect(peer.outline.problems()).toEqual([]);
              // Every section this device has seen is there exactly once.
              expect([...snap.parent.keys()].sort()).toEqual([...peer.known].sort());
              const shown = new Set(peer.outline.shownInTrash());
              for (const id of snap.children.get('trash') ?? []) {
                expect(shown.has(id), `deleted ${id}`).toBe(true);
              }
              for (const id of snap.children.get('nursery') ?? []) {
                // Nothing is stranded in a withdrawn section, and one that holds more than it was
                // born with (another device's words, a status) is shown; one as born is not.
                expect(snap.children.get(id), `withdrawn ${id}`).toEqual([]);
                const asBorn =
                  snap.words.get(id) === bornWord.get(id) && snap.status.get(id) === 'idea';
                expect(shown.has(id), `withdrawn ${id}`).toBe(!asBorn);
                if (!asBorn) seen.shownWithdrawn = true;
              }
              for (const words of snap.words.values()) {
                if (new Set(words.split(' ')).size < words.split(' ').length) seen.twice = true;
              }
            };

            /** What the command layer does after every undo, redo and import. */
            const rescue = (peer: Peer): void => {
              const knows = knowsOf(peer);
              const before = snapshot(peer.outline);
              const rescued = peer.outline.rescueStranded();
              const after = snapshot(peer.outline);
              const stranded = [...before.parent]
                .filter(
                  ([, at]) =>
                    at !== null && at !== 'trash' && at !== 'nursery' && isWithdrawn(before, at),
                )
                .map(([id]) => id);
              expect(rescued.map(({ section }) => section).sort()).toEqual(stranded.sort());
              for (const { section, from, to } of rescued) {
                expect(before.parent.get(section)).toBe(from);
                expect(after.parent.get(section)).toBe(to);
                // The section the withdrawn one was born in, or the nearest birthplace up the chain
                // that is in the outline.
                let target = bornIn.get(from) ?? null;
                while (target !== null && isHidden(before, target))
                  target = bornIn.get(target) ?? null;
                expect(to).toBe(target);
                writes.add(peer, section, 'place', knows);
                seen.rescued = true;
              }
              // At the end of their target, in the order the rescue lists them; nothing else moved.
              for (const to of new Set(rescued.map(({ to }) => to))) {
                const into = rescued.filter((r) => r.to === to).map(({ section }) => section);
                expect(after.children.get(to)?.slice(-into.length)).toEqual(into);
              }
              const moved = rescued.map(({ section }) => section);
              expect(structure(after, ...moved)).toEqual(structure(before, ...moved));
              expect(after.title).toEqual(before.title);
              expect(after.status).toEqual(before.status);
              expect(after.deletedAt).toEqual(before.deletedAt);
            };

            const command = (peer: Peer, intent: Intent): void => {
              const knows = knowsOf(peer);
              const version = JSON.stringify(peer.outline.doc.frontiers());
              const effect: Effect | null = peer.history.run((outline) =>
                runIntent(outline, peer.name, intent, names),
              );
              if (JSON.stringify(peer.outline.doc.frontiers()) === version) return;
              switch (effect?.kind) {
                case 'created':
                  creator.set(effect.section, peer.name);
                  bornWord.set(effect.section, effect.word);
                  bornIn.set(effect.section, effect.parent);
                  peer.known.add(effect.section);
                  peer.placed.add(effect.section);
                  writes.add(peer, effect.section, 'place', knows);
                  break;
                case 'moved':
                case 'trashed':
                case 'restored':
                  if (effect.kind === 'restored') peer.restored.add(effect.section);
                  peer.placed.add(effect.section);
                  writes.add(peer, effect.section, 'place', knows);
                  break;
                case 'wordInserted':
                  peer.words.add(effect.word);
                  break;
                case 'wordsDeleted':
                  for (const word of effect.words.flatMap(tokens)) peer.words.add(word);
                  break;
                case 'statusSet':
                  peer.statused.add(effect.section);
                  writes.add(peer, effect.section, 'status', knows);
                  break;
                case undefined:
                  throw new Error('a command that did nothing wrote');
              }
              check(peer);
            };

            const travel = (peer: Peer, way: 'undo' | 'redo'): void => {
              const vv = peer.outline.doc.oplogVersion();
              const knows = opsOf(vv, otherOf(peer));
              const ownEnd = opsOf(vv, peer);
              const before = snapshot(peer.outline);
              const keptPlaces = new Set(
                [...peer.placed].filter((id) => decidedLater(peer, id, 'place')),
              );
              const keptStatuses = new Set(
                [...peer.statused].filter((id) => decidedLater(peer, id, 'status')),
              );
              if (keptPlaces.size + keptStatuses.size > 0) seen.laterDecision = true;
              const result = way === 'undo' ? peer.history.undo() : peer.history.redo();
              const after = snapshot(peer.outline);
              // Sections this undo or redo wrote a move for. Steps the history passes over because
              // they change nothing can still write one that leaves the section where it is (found
              // by this property); a move is a decision all the same, so each counts as written.
              const written = [...after.parent.keys()].filter((id) => {
                const last = peer.outline.lastMove(id);
                return last?.peer === peer.peer && last.counter >= ownEnd;
              });
              for (const id of written) writes.add(peer, id, 'place', knows);
              // Nothing else moved, and of these one at most: one whose move alone explains the
              // change. Two neighbours that swapped are both such a one; the step moved one of them
              // and wrote a move for the other that left it where it was (found by this property).
              expect(structure(after, ...written)).toEqual(structure(before, ...written));
              const moved = structure(after) !== structure(before);
              const movers = moved ? relocated(before, after, written) : [];
              if (moved) expect(movers, 'more than one section moved').not.toEqual([]);
              if (result.kind === 'nothing') {
                expect(after).toEqual(before);
                return;
              }
              // Not `failed`: the whole result shows when it is.
              expect(result).toMatchObject({ kind: way === 'undo' ? 'undone' : 'redone' });
              if (result.kind !== 'undone' && result.kind !== 'redone') return;
              const statuses = changed(before.status, after.status);
              // Raw titles: undoing the insertion of a word that the other device has deleted since
              // takes away only the spaces around it (found by this property).
              const titles = changed(before.title, after.title);
              const dates = changed(before.deletedAt, after.deletedAt);
              // One command at a time, and of the kind the result names.
              switch (KINDS[result.command]) {
                case 'status': {
                  expect([moved, titles, dates]).toEqual([false, [], []]);
                  expect(statuses).toHaveLength(1);
                  const [section] = statuses as [SectionId];
                  expect(peer.statused.has(section), section).toBe(true);
                  expect(keptStatuses.has(section), section).toBe(false);
                  writes.add(peer, section, 'status', knows);
                  break;
                }
                case 'title': {
                  expect([moved, statuses, dates]).toEqual([false, [], []]);
                  expect(titles).toHaveLength(1);
                  const [section] = titles as [SectionId];
                  // Only words this device typed or deleted come and go.
                  for (const word of wordChanges(
                    before.words.get(section) ?? '',
                    after.words.get(section) ?? '',
                  )) {
                    expect(peer.words.has(word), word).toBe(true);
                  }
                  break;
                }
                case 'place': {
                  // A step of a structural command moves one section, dates or undates its
                  // deletion, or both; Loro may drop either half when the other device changed it
                  // since (found by this property), so only a move counts as deciding the place.
                  expect([statuses, titles]).toEqual([[], []]);
                  // Of two neighbours that swapped, the one this device may move.
                  const section =
                    movers.find((id) => peer.placed.has(id) && !keptPlaces.has(id)) ??
                    movers[0] ??
                    dates[0];
                  if (section === undefined) throw new Error('a place step changed nothing');
                  expect(dates.filter((id) => id !== section)).toEqual([]);
                  expect(peer.placed.has(section), section).toBe(true);
                  if (!moved) break;
                  expect(keptPlaces.has(section), section).toBe(false);
                  // Only the device that made a section, or took it out of the trash view, withdraws
                  // it.
                  if (isWithdrawn(after, section) && !isWithdrawn(before, section)) {
                    expect(
                      creator.get(section) === peer.name || peer.restored.has(section),
                      section,
                    ).toBe(true);
                  }
                  break;
                }
                case undefined:
                  throw new Error(`unknown command ${result.command}`);
              }
            };

            const receive = (to: Peer, from: Peer): number => {
              syncInto(to.outline, from.outline);
              for (const id of from.known) to.known.add(id);
              const before = to.outline.doc.oplogVersion();
              rescue(to);
              check(to);
              return opsOf(to.outline.doc.oplogVersion(), to) - opsOf(before, to);
            };

            try {
              for (const next of steps) {
                if ('sync' in next) {
                  if (next.sync !== 'b→a') receive(b, a);
                  if (next.sync !== 'a→b') receive(a, b);
                } else {
                  const peer = next.device === 'a' ? a : b;
                  if ('history' in next) {
                    for (let time = 0; time < next.times; time++) {
                      travel(peer, next.history);
                      rescue(peer);
                      check(peer);
                    }
                  } else {
                    command(peer, next.intent);
                  }
                }
              }
              // Sync until neither device has anything left to rescue: both see the same.
              for (let round = 0; receive(b, a) + receive(a, b) > 0; round++) {
                expect(round).toBeLessThan(3);
              }
              expect(b.outline.doc.toJSON()).toEqual(a.outline.doc.toJSON());
              expect(b.outline.view()).toEqual(a.outline.view());
              coverage.runs++;
              if (seen.rescued) coverage.rescued++;
              if (seen.shownWithdrawn) coverage.shownWithdrawn++;
              if (seen.laterDecision) coverage.laterDecision++;
              if (seen.twice) coverage.twice++;
            } finally {
              a.history.free();
              b.history.free();
              a.outline.doc.free();
              b.outline.doc.free();
            }
          },
        ),
        { numRuns: RUNS },
      );
      // The check of the checks: the runs reached what the property is about. In 1,000 runs each
      // case came up in 10 to 155 of them; fewer than 3 in 1,000 means the steps no longer get there.
      const least = Math.ceil(RUNS * 0.003);
      for (const [scenario, runs] of Object.entries(coverage)) {
        expect(runs, scenario).toBeGreaterThanOrEqual(least);
      }
    },
    TIMEOUT_MS,
  );
});
