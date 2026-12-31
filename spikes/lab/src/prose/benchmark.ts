// The typing measurement of M00-11a (ADR-0003): the same 20,000-word section in three surfaces –
// the prose editor bound to Loro, the same editor without a binding, and a copy of its DOM in a
// plain editable element, which is what the browser alone costs. First by script, then a person
// types into each of them.
import { startLoro } from '@scholion/spike-crdt';
import {
  createProseEditor,
  type JSONContent,
  type ProseEditor,
  type ProseSource,
  SKIP_OFF_SCREEN,
} from '@scholion/spike-editor/prose';
import { LoroDoc } from 'loro-crdt/web';
import type { ResultTable } from '../shared/page.ts';
import type { Timing } from '../shared/stats.ts';
import { type HandTiming, watchTyping } from './hand.ts';
import {
  SECTION_WORDS,
  sectionAsText,
  type SectionStats,
  wordsOf,
  writeSection,
} from './section.ts';
import { placeCaret, type PlaceTiming, typeByScript, type TypingSurface } from './typing.ts';

export const SURFACES = ['loro', 'prosemirror', 'plain'] as const;
export type SurfaceName = (typeof SURFACES)[number];

export interface ProseSettings {
  readonly words: number;
  /** Characters typed by script at each of the three places. */
  readonly characters: number;
  /**
   * What the browser lays out: with `visible` it skips the paragraphs off screen
   * (`content-visibility`, prose.css), with `all` it lays out and paints the whole section.
   */
  readonly layout: 'visible' | 'all';
  /**
   * How the editor is bound to Loro: `tree` with loro-prosemirror, `text` with a binding of our own
   * on one Loro text for the section (M00-11k).
   */
  readonly binding: 'tree' | 'text';
}

export const PROSE_DEFAULTS: ProseSettings = {
  words: SECTION_WORDS,
  characters: 80,
  layout: 'visible',
  binding: 'tree',
};

/**
 * `?words=2000` measures a section of usual length, `?layout=all` the whole section laid out, and
 * `?characters=20` types less, for a quick look; `?binding=text` measures the binding of M00-11k. The criterion of ADR-0003 uses the defaults.
 */
export function settingsFrom(search: string): ProseSettings {
  const asked = new URLSearchParams(search);
  const one = (name: string, offered: readonly number[], otherwise: number): number => {
    const value = Number(asked.get(name));
    return offered.includes(value) ? value : otherwise;
  };
  return {
    words: one('words', [2000], PROSE_DEFAULTS.words),
    characters: one('characters', [10, 20, 40], PROSE_DEFAULTS.characters),
    layout: asked.get('layout') === 'all' ? 'all' : PROSE_DEFAULTS.layout,
    binding: asked.get('binding') === 'text' ? 'text' : PROSE_DEFAULTS.binding,
  };
}

export interface ProseResults {
  readonly settings: ProseSettings;
  readonly section: SectionStats;
  /** From creating the editor until its section is laid out: what opening it blocks. */
  readonly openMs: { readonly loro: number; readonly prosemirror: number };
  readonly byScript: Readonly<Record<SurfaceName, readonly PlaceTiming[]>>;
  /** `null` where nobody typed. */
  readonly byHand: Readonly<Record<SurfaceName, HandTiming | null>>;
}

export interface ProseEnvironment {
  /** Where the surfaces go, one at a time. */
  readonly stage: HTMLElement;
  readonly now: () => number;
  readonly schedule: (callback: () => void) => void;
  readonly progress: (note: string) => void;
  /** Resolves when the person has finished typing into the surface named. */
  readonly finished: (surface: SurfaceName) => Promise<void>;
}

const frame = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => {
      resolve();
    });
  });

const round = (ms: number): number => Math.round(ms * 10) / 10;

interface Opened {
  readonly prose: ProseEditor;
  readonly surface: TypingSurface;
  readonly openMs: number;
}

async function open(
  environment: ProseEnvironment,
  source: Parameters<typeof createProseEditor>[0]['source'],
): Promise<Opened> {
  const { stage, now } = environment;
  const start = now();
  const prose = createProseEditor({
    element: stage,
    source,
    random: (bytes) => crypto.getRandomValues(bytes),
    label: 'Text',
    lang: 'de',
  });
  await prose.ready;
  const element = prose.editor.view.dom;
  element.getBoundingClientRect();
  const openMs = round(now() - start);
  const surface = { element, length: () => prose.editor.state.doc.content.size };
  return { prose, surface, openMs };
}

function plain(stage: HTMLElement, original: HTMLElement): TypingSurface {
  const element = original.cloneNode(true) as HTMLElement;
  stage.replaceChildren(element);
  return { element, length: () => element.textContent.length };
}

async function byHand(
  name: SurfaceName,
  surface: TypingSurface,
  environment: ProseEnvironment,
): Promise<HandTiming | null> {
  await placeCaret(surface, 'middle', frame);
  const watch = watchTyping(surface.element, environment);
  await environment.finished(name);
  const timing = await watch.stop();
  return timing.keystrokes === 0 ? null : timing;
}

/** The text of a node as loro-prosemirror stores it: a run of text, or a map with `children`. */
function storedText(value: unknown): string {
  if (typeof value === 'string') return value;
  const children: unknown = (value as Partial<Record<string, unknown>> | null)?.['children'];
  return Array.isArray(children) ? children.map(storedText).join('') : '';
}

export async function benchmarkProse(
  settings: ProseSettings,
  environment: ProseEnvironment,
): Promise<ProseResults> {
  const { stage, now, progress } = environment;
  const typing = { now, frame };
  stage.classList.toggle(SKIP_OFF_SCREEN, settings.layout === 'visible');
  progress('Writing the section…');
  await startLoro(now);
  const tree = new LoroDoc();
  const name = 'prose:sec-0000000a';
  const { containerId, stats } = writeSection(tree, name, settings.words);
  const source: ProseSource =
    settings.binding === 'text' ? sectionAsText(tree, name) : { doc: tree, containerId };

  progress('Typing by script: editor with Loro (1 of 3)…');
  const bound = await open(environment, source);
  const loro = await typeByScript(bound.surface, settings.characters, typing);
  const stored = 'text' in source ? wordsOf(source.text) : storedText(tree.getMap(name).toJSON());
  if (stored !== bound.prose.editor.state.doc.textContent) {
    throw new Error('Loro does not hold what was typed');
  }
  const content: JSONContent = bound.prose.editor.getJSON();
  bound.prose.destroy();

  progress('Typing by script: editor without Loro (2 of 3)…');
  const unbound = await open(environment, { content });
  const prosemirror = await typeByScript(unbound.surface, settings.characters, typing);
  const original = unbound.surface.element.cloneNode(true) as HTMLElement;
  unbound.prose.destroy();

  progress('Typing by script: plain element (3 of 3)…');
  const alone = await typeByScript(plain(stage, original), settings.characters, typing);

  progress('Now you (1 of 3): type two sentences into the text below, then press “Next”.');
  const boundAgain = await open(environment, source);
  const handLoro = await byHand('loro', boundAgain.surface, environment);
  boundAgain.prose.destroy();
  progress('Again (2 of 3): two sentences into the text below, then “Next”.');
  const unboundAgain = await open(environment, { content });
  const handUnbound = await byHand('prosemirror', unboundAgain.surface, environment);
  unboundAgain.prose.destroy();
  progress('One last time (3 of 3): two sentences into the text below, then “Finish”.');
  const handPlain = await byHand('plain', plain(stage, original), environment);
  stage.replaceChildren();

  return {
    settings,
    section: stats,
    openMs: { loro: bound.openMs, prosemirror: unbound.openMs },
    byScript: { loro, prosemirror, plain: alone },
    byHand: { loro: handLoro, prosemirror: handUnbound, plain: handPlain },
  };
}

const SURFACE_NAMES: Readonly<Record<SurfaceName, string>> = {
  loro: 'editor with Loro',
  prosemirror: 'editor without Loro',
  plain: 'plain element',
};

const ms = (value: number): string => value.toFixed(1);
const medianAndP95 = (timing: Timing | null): string =>
  timing === null ? '–' : `${ms(timing.medianMs)} (${ms(timing.p95Ms)})`;

export function proseTable(results: ProseResults): ResultTable {
  const { section, settings, byScript, byHand: hand } = results;
  const eventTiming = ({ eventTiming: summary }: HandTiming): string => {
    if (summary === null) return 'not offered';
    return summary.p95Ms === 0 ? 'under 16' : ms(summary.p95Ms);
  };
  return {
    caption:
      `Typing in a section of ${String(section.words)} words, ` +
      `${settings.layout === 'all' ? 'all of it laid out' : 'paragraphs off screen skipped'}, ` +
      'milliseconds per character: median (p95)',
    head: ['What', 'Milliseconds'],
    rows: [
      ...SURFACES.flatMap((surface) =>
        byScript[surface].map(({ place, work }) => [
          `By script, ${SURFACE_NAMES[surface]}, ${place}`,
          medianAndP95(work),
        ]),
      ),
      ...SURFACES.flatMap((surface) => {
        const timing = hand[surface];
        if (timing === null) return [];
        const name = `By hand, ${SURFACE_NAMES[surface]} (${String(timing.keystrokes)} characters)`;
        return [
          [`${name}: until written`, medianAndP95(timing.handled)],
          [`${name}: until painted`, medianAndP95(timing.painted)],
          [`${name}: Event Timing, p95`, eventTiming(timing)],
        ];
      }),
      ['Open the section, with Loro', ms(results.openMs.loro)],
      ['Open the section, without Loro', ms(results.openMs.prosemirror)],
    ],
  };
}
