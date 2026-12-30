// Which of the windows that have a project open may write it
// (docs/tech/storage-sync.md#one-window-writes).
import { failure, type Result, success } from '@scholion/crypto';
import { z } from 'zod';

// Without this, zod tries `new Function` for each object it reads, which the app's content security
// policy forbids and reports.
z.config({ jitless: true });

export interface ProjectSeat {
  /** Whether this window may write. Of all windows with the project open, at most one may. */
  readonly isWriter: boolean;
  /**
   * Asks the window that writes to hand over to this one. If neither `onWriter` nor `onRefused`
   * follows within some seconds, that window hangs, and only closing it frees the project.
   */
  takeOver(): void;
  /** Tells the other windows that there is something new in the storage. */
  announce(): void;
  /** Gives the seat back, for a writer only after its last write or while it hands over. */
  leave(): void;
}

export interface SeatEvents {
  /**
   * `isWriter` has changed since `joinProject` answered. After `true`, load what is stored before
   * writing: a writer that has crashed announced nothing. After `false`, write nothing more.
   */
  onWriter(isWriter: boolean): void;
  /**
   * Another window wants to write: store everything and stop. Answers whether that worked;
   * otherwise this window stays the writer.
   */
  handOver(): Promise<boolean>;
  /** After `takeOver`: this window does not write, at least not yet. */
  onRefused(reason: SeatRefusal): void;
  /** The writer has announced something new in the storage. */
  onNews(): void;
}

/**
 * `unsaved`: the writer cannot store its work, which closing that window would lose.
 * `taken`: another window has become the writer.
 */
export type SeatRefusal = 'unsaved' | 'taken';

/** The browser gives no locks, as where it blocks all storage. Then nobody may write. */
export interface SeatError {
  readonly code: 'unavailable';
}

/** Between windows, which may run different versions of the app. */
const messageSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('wanted'), by: z.string() }),
  z.object({ type: z.literal('taken'), by: z.string() }),
  z.object({ type: z.literal('refused') }),
  z.object({ type: z.literal('news') }),
]);
type Message = z.infer<typeof messageSchema>;

/** Missing in a worker, which is never in the background. */
const page = (globalThis as { readonly document?: Document }).document;
const isInBackground = (): boolean => page?.visibilityState === 'hidden';

/**
 * Takes a seat at a project: the first window writes. When the writer leaves or crashes, the window
 * that has waited longest is next, unless another one has asked with `takeOver`.
 */
export async function joinProject(
  projectId: string,
  events: SeatEvents,
): Promise<Result<ProjectSeat, SeatError>> {
  const name = `scholion-project-${projectId}`;
  const self = crypto.randomUUID();
  const channel = new BroadcastChannel(name);
  let hasLeft = false;
  /** Who is to write next, if it is not simply the next in the queue. */
  let wantedBy: string | undefined;
  /** Whether `takeOver` still waits for an answer. */
  let hasAsked = false;
  /** Lets go of the lock. There only while this window holds it. */
  let letGo: (() => void) | undefined;
  const isHolding = (): boolean => letGo !== undefined;
  let isHandingOver = false;
  /** Calls off the request for the lock while it waits. */
  let waiting = new AbortController();
  let wake: () => void = () => undefined;

  const post = (message: Message): void => {
    if (!hasLeft) channel.postMessage(message);
  };

  const hold = (): Promise<void> =>
    new Promise((resolve) => {
      letGo = resolve;
      wantedBy = undefined;
      hasAsked = false;
      post({ type: 'taken', by: self });
    });

  const stopHolding = (): void => {
    const free = letGo;
    letGo = undefined;
    free?.();
  };

  const refuse = (reason: SeatRefusal): void => {
    if (!hasAsked) return;
    hasAsked = false;
    events.onRefused(reason);
  };

  const waitForLock = (): Promise<void> => {
    waiting = new AbortController();
    const { signal } = waiting;
    return navigator.locks.request(name, { signal }, async () => {
      // Called off when the lock was already on its way.
      if (signal.aborted) return;
      if (wantedBy !== undefined && wantedBy !== self) {
        // Passed on once only, because that window may have gone.
        wantedBy = undefined;
        return;
      }
      const held = hold();
      try {
        events.onWriter(true);
      } catch (error) {
        stopHolding();
        throw error;
      }
      await held;
    });
  };

  /** Ends when this window leaves, or with an exception of the app, which would only come again. */
  const queue = async (request: Promise<void>): Promise<void> => {
    for (let next = request; ; next = waitForLock()) {
      try {
        await next;
      } catch (error) {
        if (isHolding()) {
          // Stolen, which no version of the app does so far.
          stopHolding();
          events.onWriter(false);
        } else if (!waiting.signal.aborted) throw error;
      }
      while (!hasLeft && isInBackground()) {
        await new Promise<void>((resolve) => {
          wake = resolve;
        });
      }
      if (hasLeft) return;
    }
  };

  const handOver = async (): Promise<void> => {
    if (!isHolding() || isHandingOver) return;
    isHandingOver = true;
    let isStored = false;
    try {
      isStored = await events.handOver();
    } finally {
      isHandingOver = false;
      if (hasLeft) stopHolding();
      else if (!isStored) post({ type: 'refused' });
    }
    if (!isStored || !isHolding()) return;
    stopHolding();
    // Before any other window has the lock, which goes only when this step is over.
    events.onWriter(false);
  };

  const onMessage = (event: MessageEvent<unknown>): void => {
    const message = messageSchema.safeParse(event.data);
    if (!message.success) return;
    const { data } = message;
    switch (data.type) {
      case 'news':
        events.onNews();
        break;
      case 'wanted':
        wantedBy = data.by;
        void handOver();
        break;
      case 'taken':
        if (wantedBy === data.by) wantedBy = undefined;
        refuse('taken');
        break;
      case 'refused':
        refuse('unsaved');
    }
  };

  /** A browser may freeze a window in the background, and one that held the lock would keep it. */
  const onVisibilityChange = (): void => {
    if (isInBackground()) waiting.abort();
    else wake();
  };

  const { promise: isRefused, resolve: answer } = Promise.withResolvers<boolean>();
  const first = navigator.locks.request(name, { ifAvailable: true }, async (lock) => {
    const held = lock === null ? undefined : hold();
    answer(false);
    await held;
  });
  first.catch(() => {
    answer(true);
  });
  if (await isRefused) {
    channel.close();
    return failure({ code: 'unavailable' });
  }
  void queue(first);
  channel.addEventListener('message', onMessage);
  page?.addEventListener('visibilitychange', onVisibilityChange);

  return success({
    get isWriter() {
      return isHolding() && !hasLeft;
    },
    takeOver() {
      if (isHolding()) return;
      wantedBy = self;
      hasAsked = true;
      post({ type: 'wanted', by: self });
    },
    announce() {
      post({ type: 'news' });
    },
    leave() {
      hasLeft = true;
      waiting.abort();
      // Otherwise once its work is stored.
      if (!isHandingOver) stopHolding();
      channel.close();
      page?.removeEventListener('visibilitychange', onVisibilityChange);
    },
  });
}
