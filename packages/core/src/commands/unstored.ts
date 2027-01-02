// What this session has written and nobody has stored yet (docs/tech/storage-sync.md, "Reading and
// writing them").
import { decodeImportBlobMeta, type LoroDoc } from 'loro-crdt';
import type { CommandLayer } from './command-layer.ts';

/** Something the session wrote, as bytes that another document can take in. */
export interface Batch {
  /** Loro's ID of the session. */
  readonly peer: string;
  /** How many operations the session had written at the end of it. */
  readonly end: number;
  readonly payload: Uint8Array;
}

export class Unstored {
  readonly #doc: LoroDoc;
  readonly #layer: Pick<CommandLayer, 'ended' | 'failed'>;
  readonly #peer: string;
  /**
   * As Loro hands it out with every commit. So nothing has to be asked of a document that is broken,
   * and what the author typed before that is stored all the same.
   */
  #commits: readonly Batch[] = [];
  /** So many operations of the session are stored. */
  #stored = 0;
  readonly #stop: () => void;

  /** What the session has written before counts as well. `onMore` hears of every commit. */
  constructor(
    doc: LoroDoc,
    layer: Pick<CommandLayer, 'ended' | 'failed'>,
    onMore: () => void = () => undefined,
  ) {
    this.#doc = doc;
    this.#layer = layer;
    this.#peer = doc.peerIdStr;
    const end = doc.oplogVersion().get(doc.peerIdStr) ?? 0;
    if (end > 0) this.#commits = [{ peer: this.#peer, end, payload: this.#export(0, end) }];
    this.#stop = doc.subscribeLocalUpdates((payload) => {
      const ends = decodeImportBlobMeta(payload, false).partialEndVersionVector;
      this.#commits = [
        ...this.#commits,
        { peer: this.#peer, end: ends.get(doc.peerIdStr) ?? 0, payload },
      ];
      onMore();
    });
  }

  /** All of it, in order, commit by commit. */
  get commits(): readonly Batch[] {
    return this.#commits;
  }

  get isEmpty(): boolean {
    return this.#commits.length === 0;
  }

  /**
   * All of it, in order: in one piece, which takes less room, or commit by commit if the document
   * cannot be asked any more.
   */
  batches(): readonly Batch[] {
    const last = this.#commits.at(-1);
    if (last === undefined || this.#isBroken) return this.#commits;
    try {
      return [{ ...last, payload: this.#export(this.#stored, last.end) }];
    } catch (error) {
      if (this.#layer.failed(error) === undefined) throw error;
      return this.#commits;
    }
  }

  /** Forgets what is in this batch: it is stored. */
  isStored({ end }: Batch): void {
    this.#stored = end;
    this.#commits = this.#commits.filter((commit) => commit.end > end);
  }

  free(): void {
    if (!this.#isBroken) this.#stop();
  }

  get #isBroken(): boolean {
    return this.#layer.ended?.code === 'broken';
  }

  /** Only what this session wrote: what others did is stored in files of theirs. */
  #export(counter: number, end: number): Uint8Array {
    const id = { peer: this.#doc.peerIdStr, counter };
    return this.#doc.export({ mode: 'updates-in-range', spans: [{ id, len: end - counter }] });
  }
}
