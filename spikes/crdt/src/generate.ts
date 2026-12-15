// A synthetic project for measuring Loro (M00-10, ADR-0003): a work of `pages` pages written over
// many sessions, each with its own peer, then stored as storage-sync.md stores it — one snapshot,
// and after it the update files of two devices that edited at once, offline, partly in the same
// paragraph, so that loading has to merge. The same seed gives the same project everywhere.
import { LoroDoc, type VersionVector } from 'loro-crdt/web';
import type { Doc as YDoc } from 'yjs';
import { Author, type Device, type Paragraph, type Section, type Shadow } from './author.ts';
import { Handles, TEXT_STYLES } from './doc.ts';
import { canonicalJson, type DocumentStats, documentStats } from './json.ts';
import {
  deleteSentence,
  draftParagraph,
  draftSentence,
  markWords,
  paragraphWords,
  reviseSentence,
} from './prose.ts';
import { encodeFile, type ProjectFile, snapshotPath, updatePath } from './files.ts';
import { createRandom, type Random } from './random.ts';
import type { YjsMirror, YjsProject } from './yjs/baseline.ts';
import {
  addComment,
  addExcerpt,
  addInboxItem,
  addNote,
  addSource,
  moveInboxItem,
  removeInboxItem,
  resolveComment,
} from './records.ts';

export interface GenerateSettings {
  readonly pages: number;
  /** Persisted batches after the snapshot, half from each of two devices. */
  readonly updateFiles: number;
  readonly seed: number;
  /** Also writes the project with Yjs, as the baseline of ADR-0003 (M00-10b). */
  readonly yjs?: boolean;
}

export const GENERATE_DEFAULTS: GenerateSettings = { pages: 300, updateFiles: 500, seed: 20261207 };

/**
 * The shape of a work per page or section: a German legal or humanities thesis, about 350 words
 * of body text a page, a section every page and a half, eight sketch blocks a section. Sentences
 * average 19 words and paragraphs 110; footnote, citation and formula rates are in author.ts.
 */
export const SHAPE = {
  proseWordsPerPage: 350,
  pagesPerSection: 1.5,
  pagesPerChapter: 40,
  paragraphWords: [60, 160],
  sketchBlocksPerSection: [4, 12],
  sessionsPerPage: 0.8,
  /** Drafted sentences deleted later; drafting writes this much more than the target. */
  deletedShare: 0.12,
  /** Revisions per drafted sentence: about 30 % of sentences are revised once or twice. */
  revisionsPerSentence: 0.45,
  perPage: { sources: 4 / 3, excerpts: 2, notes: 0.2, comments: 0.5, resolved: 0.2, inbox: 1 / 3 },
} as const;

const WORDS_PER_SENTENCE = 19;
/** Words an update file adds to the body text: a drafted sentence in about half of them. */
const TAIL_WORDS_PER_FILE = 0.55 * WORDS_PER_SENTENCE;
const START = Date.UTC(2026, 0, 5, 8) / 1000;
const DAY = 86_400;

export interface ProjectStats {
  readonly pages: number;
  readonly document: DocumentStats;
  readonly sessions: number;
  readonly peers: number;
  readonly changes: number;
  readonly operations: number;
  readonly snapshotBytes: number;
  readonly updateFiles: number;
  readonly updateBytes: number;
  readonly largestUpdateBytes: number;
  /** One snapshot of the merged document, as after compaction. */
  readonly compactedBytes: number;
}

export interface GeneratedProject {
  /** The snapshot first, then the update files in the order they were written. */
  readonly files: readonly ProjectFile[];
  readonly compacted: ProjectFile;
  /** `canonicalJson` of the state every device reaches once it has all files. */
  readonly expectedJson: string;
  readonly stats: ProjectStats;
  /** The same project written with Yjs, when the settings ask for it. */
  readonly yjs?: YjsProject;
}

/** Both devices' documents after the update files, before they merge: for tests. */
export interface DeviceDocuments {
  readonly loro: LoroDoc;
  readonly yjs: YDoc | undefined;
}

export interface GenerateEnvironment {
  readonly crypto: Crypto;
  readonly progress?: (note: string) => void;
  /** Lets the page paint between sessions; generating 300 pages takes seconds. */
  readonly yieldToBrowser?: () => Promise<void>;
  readonly inspect?: (devices: readonly DeviceDocuments[]) => void;
}

interface SectionPlan {
  readonly level: 1 | 2 | 3;
  /** Index of the parent in the plan. */
  readonly parent: number | null;
  /** Words to draft, deletions included. */
  readonly draft: number;
  readonly blocks: number;
}

/** Chapters, sections and subsections in document order, with the words each will hold. */
function planOutline(pages: number, updateFiles: number, random: Random): SectionPlan[] {
  const total = Math.max(3, Math.round(pages / SHAPE.pagesPerSection));
  const chapters = Math.max(1, Math.round(pages / SHAPE.pagesPerChapter));
  const second = Math.max(1, Math.round((total - chapters) * 0.35));
  const third = Math.max(0, total - chapters - second);
  const levels: { level: 1 | 2 | 3; parent: number | null }[] = [];
  let secondLeft = second;
  let thirdLeft = third;
  for (let chapter = 0; chapter < chapters; chapter++) {
    const chapterIndex = levels.push({ level: 1, parent: null }) - 1;
    const seconds = Math.ceil(secondLeft / (chapters - chapter));
    secondLeft -= seconds;
    for (let s = 0; s < seconds; s++) {
      const sectionIndex = levels.push({ level: 2, parent: chapterIndex }) - 1;
      const thirds = Math.ceil(thirdLeft / (secondLeft + seconds - s));
      thirdLeft -= thirds;
      for (let t = 0; t < thirds; t++) levels.push({ level: 3, parent: sectionIndex });
    }
  }
  const weights = levels.map(() => 0.5 + random.next());
  const sum = weights.reduce((a, b) => a + b, 0);
  // The target is the final text: the update files add theirs, and each section ends about half a
  // sentence past its share, so both come off what the history drafts.
  const target = pages * SHAPE.proseWordsPerPage;
  const later = updateFiles * TAIL_WORDS_PER_FILE + levels.length * WORDS_PER_SENTENCE * 0.5;
  const draftWords = Math.max(target / 2, target - later) / (1 - SHAPE.deletedShare);
  return levels.map((level, index) => ({
    ...level,
    draft: ((weights[index] ?? 1) / sum) * draftWords,
    blocks: random.int(...SHAPE.sketchBlocksPerSection),
  }));
}

type Action = (author: Author) => boolean;

/** What happens between drafted paragraphs, as totals over the whole project. */
function sideWork(pages: number, sections: number, blocks: number): [Action, number][] {
  const sentences =
    (pages * SHAPE.proseWordsPerPage) / (1 - SHAPE.deletedShare) / WORDS_PER_SENTENCE;
  const { perPage } = SHAPE;
  return [
    [addSource, pages * perPage.sources],
    [addExcerpt, pages * perPage.excerpts],
    [addNote, pages * perPage.notes],
    [addComment, pages * perPage.comments],
    [resolveComment, pages * perPage.resolved],
    [addInboxItem, pages * perPage.inbox],
    [moveInboxItem, pages * perPage.inbox * 0.3],
    [removeInboxItem, pages * perPage.inbox * 0.4],
    [(author) => reviseSentence(author), sentences * SHAPE.revisionsPerSentence],
    [(author) => deleteSentence(author), sentences * SHAPE.deletedShare],
    [(author) => markWords(author), sentences * 0.05],
    [(author) => author.moveSection(), sections * 0.1],
    [(author) => author.renameSection(), sections * 0.5],
    [(author) => author.setStatus(), sections * 2],
    [(author) => author.moveBlock(), blocks * 0.05],
    [(author) => author.editBlock(), blocks * 0.5],
  ];
}

const emptyShadow = (): Shadow => ({ sections: [], sources: [], paragraphs: [], comments: [] });

function newDevice(random: Random, id: string, doc: LoroDoc, shadow: Shadow, time: number): Device {
  doc.setRecordTimestamp(true);
  doc.configTextStyle(TEXT_STYLES);
  const device: Device = {
    id,
    doc,
    handles: new Handles(doc),
    shadow,
    peer: random.peer(),
    time,
  };
  doc.setPeerId(device.peer);
  return device;
}

/** The whole history up to the snapshot, as one device that all sessions synced into. */
async function writeHistory(
  author: Author,
  settings: GenerateSettings,
  otherDevice: string,
  environment: GenerateEnvironment,
): Promise<number> {
  const { random } = author;
  const plan = planOutline(settings.pages, settings.updateFiles, random);
  const blocks = plan.reduce((sum, section) => sum + section.blocks, 0);
  const side = sideWork(settings.pages, plan.length, blocks);
  const draftWords = plan.reduce((sum, section) => sum + section.draft, 0);
  const paragraphs = draftWords / ((SHAPE.paragraphWords[0] + SHAPE.paragraphWords[1]) / 2);
  const sessions = Math.max(2, Math.round(settings.pages * SHAPE.sessionsPerPage));
  const actions = plan.length + blocks + paragraphs + side.reduce((sum, [, n]) => sum + n, 0);
  const perSession = Math.max(1, Math.ceil(actions / sessions));

  let session = 0;
  let done = 0;
  const deviceOf = (index: number): string => (index % 10 < 7 ? author.device.id : otherDevice);
  author.startSession(START);
  const step = async (): Promise<void> => {
    if (++done % perSession !== 0) return;
    author.endSession(deviceOf(session));
    session++;
    environment.progress?.(
      `Writing the project: session ${String(session)} of about ${String(sessions)}…`,
    );
    await environment.yieldToBrowser?.();
    author.startSession(START + session * DAY + random.int(0, 3) * 3600);
  };

  author.createProject(settings.pages);
  const sections: Section[] = [];
  for (const item of plan) {
    const parent = item.parent === null ? null : (sections[item.parent] ?? null);
    const section = author.createSection(item.level, parent);
    sections.push(section);
    await step();
    for (let block = 0; block < item.blocks; block++) {
      author.addBlock(section);
      await step();
    }
  }

  const pending = side.map(() => 0);
  const doSide = async (flush: boolean): Promise<void> => {
    for (const [index, [action, total]] of side.entries()) {
      pending[index] = (pending[index] ?? 0) + (flush ? 0 : total / paragraphs);
      // Work that finds nothing to work on yet (no sources, no text) waits for a later turn.
      let attempts = flush ? Math.ceil(pending[index] ?? 0) * 3 : 3;
      while ((pending[index] ?? 0) >= (flush ? 0.5 : 1) && attempts-- > 0) {
        if (action(author)) pending[index] = (pending[index] ?? 0) - 1;
        await step();
      }
    }
  };
  for (const [index, section] of sections.entries()) {
    const target = plan[index]?.draft ?? 0;
    let drafted = 0;
    while (drafted < target) {
      const words = Math.min(random.int(...SHAPE.paragraphWords), Math.max(20, target - drafted));
      drafted += draftParagraph(author, section, words);
      await step();
      await doSide(false);
    }
  }
  await doSide(true);
  author.endSession(deviceOf(session));
  return session + 1;
}

/** Last paragraph of the last section with text: where both devices keep writing. */
function focus(shadow: Shadow): { section: Section; paragraph: Paragraph } {
  for (const section of [...shadow.sections].reverse()) {
    const paragraph = section.items.findLast((item) => item.kind === 'paragraph');
    if (paragraph !== undefined) return { section, paragraph };
  }
  throw new Error('the project has no paragraph to continue');
}

/** One persisted batch of edits: mostly typing, sometimes revising, the sketch or a note. */
function tailBatch(author: Author): void {
  const { section, paragraph } = focus(author.device.shadow);
  const roll = author.random.next();
  if (roll < 0.55) {
    if (paragraphWords(paragraph) > SHAPE.paragraphWords[1]) {
      draftParagraph(author, section, author.random.int(10, 30));
    } else {
      draftSentence(author, paragraph);
    }
  } else if (roll < 0.75) {
    reviseSentence(author, section);
  } else if (roll < 0.85) {
    author.editBlock(section);
  } else if (roll < 0.9) {
    markWords(author, section);
  } else if (roll < 0.95) {
    addComment(author);
  } else {
    addExcerpt(author);
  }
}

export async function generateProject(
  settings: GenerateSettings,
  environment: GenerateEnvironment,
): Promise<GeneratedProject> {
  if (settings.pages < 1 || settings.updateFiles < 0) {
    throw new RangeError('pages must be positive and updateFiles not negative');
  }
  const random = createRandom(settings.seed);
  const doc = new LoroDoc();
  doc.getTree('outline').enableFractionalIndex(0);
  const baseline = settings.yjs === true ? await import('./yjs/baseline.ts') : undefined;
  const mirrorA = baseline?.YjsMirror.start(doc);
  const a = new Author(random, newDevice(random, random.id('dev'), doc, emptyShadow(), START));
  const otherId = random.id('dev');
  const sessions = await writeHistory(a, settings, otherId, environment);

  environment.progress?.('Writing the update files of two devices…');
  const snapshotTime = a.device.time;
  const snapshot = doc.export({ mode: 'snapshot' });
  const forkVersion = doc.oplogVersion();
  const yjsState = mirrorA?.state();
  const docB = doc.fork();
  const mirrorB = mirrorA?.fork(docB);
  const b = new Author(
    random,
    newDevice(random, otherId, docB, structuredClone(a.device.shadow), snapshotTime + 3600),
  );
  a.startSession(snapshotTime + 2 * 3600);
  const updates: { path: string; payload: Uint8Array }[] = [];
  const yjsUpdates: { path: string; payload: Uint8Array }[] = [];
  const written = new Map<
    Author,
    { version: VersionVector; counter: number; id: string; mirror: YjsMirror | undefined }
  >([
    [a, { version: forkVersion, counter: 0, id: a.device.id, mirror: mirrorA }],
    [b, { version: forkVersion, counter: 0, id: b.device.id, mirror: mirrorB }],
  ]);
  for (let index = 0; index < settings.updateFiles; index++) {
    const author = index % 2 === 0 ? a : b;
    const state = written.get(author);
    if (state === undefined) throw new Error('unknown device');
    tailBatch(author);
    author.commit();
    const payload = author.device.doc.export({ mode: 'update', from: state.version });
    state.version = author.device.doc.oplogVersion();
    const counter = state.counter++;
    updates.push({ path: updatePath(state.id, author.device.peer, counter), payload });
    if (state.mirror !== undefined) {
      yjsUpdates.push({
        path: updatePath(state.id, author.device.peer, counter, 'yjs'),
        payload: state.mirror.takeUpdate(),
      });
    }
    if (index % 50 === 49) await environment.yieldToBrowser?.();
  }

  environment.inspect?.([
    { loro: doc, yjs: mirrorA?.doc },
    { loro: docB, yjs: mirrorB?.doc },
  ]);
  environment.progress?.('Merging and checking the project…');
  const merged = doc.fork();
  merged.import(docB.export({ mode: 'update', from: forkVersion }));
  const json: unknown = merged.toJSON();
  const compacted = merged.export({ mode: 'snapshot' });
  const { crypto } = environment;
  const files: ProjectFile[] = [
    {
      path: snapshotPath(a.device.id, new Date(snapshotTime * 1000)),
      bytes: await encodeFile(crypto, 'snapshot', snapshot),
    },
  ];
  for (const { path, payload } of updates) {
    files.push({ path, bytes: await encodeFile(crypto, 'update', payload) });
  }
  const sizes = updates.map(({ payload }) => payload.length);
  const stats: ProjectStats = {
    pages: settings.pages,
    document: documentStats(json),
    sessions: sessions + 2,
    peers: merged.oplogVersion().toJSON().size,
    changes: merged.changeCount(),
    operations: merged.opCount(),
    snapshotBytes: snapshot.length,
    updateFiles: updates.length,
    updateBytes: sizes.reduce((sum, size) => sum + size, 0),
    largestUpdateBytes: Math.max(0, ...sizes),
    compactedBytes: compacted.length,
  };
  const compactedAt = new Date(a.device.time * 1000);
  const yjs =
    baseline === undefined ||
    mirrorA === undefined ||
    mirrorB === undefined ||
    yjsState === undefined
      ? undefined
      : await baseline.yjsProject(crypto, {
          a: mirrorA,
          b: mirrorB,
          state: {
            path: snapshotPath(a.device.id, new Date(snapshotTime * 1000), 'yjs'),
            payload: yjsState,
          },
          updates: yjsUpdates,
          compactedPath: snapshotPath(a.device.id, compactedAt, 'yjs'),
        });
  const result: GeneratedProject = {
    files,
    compacted: {
      path: snapshotPath(a.device.id, compactedAt),
      bytes: await encodeFile(crypto, 'snapshot', compacted),
    },
    expectedJson: canonicalJson(json),
    stats,
    ...(yjs === undefined ? {} : { yjs }),
  };
  merged.free();
  docB.free();
  doc.free();
  return result;
}
