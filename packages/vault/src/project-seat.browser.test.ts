import { afterEach, describe, expect, it, vi } from 'vitest';
import { joinProject, type PageVisibility, type ProjectSeat } from './project-seat.ts';

let projects = 0;
let leftovers: (() => void)[] = [];

afterEach(() => {
  for (const close of leftovers) close();
  leftovers = [];
});

interface TestWindow {
  readonly seat: ProjectSeat;
  /** What it was told, in order. */
  readonly told: string[];
}

/** A window of its own, which a test sends into the background and brings back. */
class TestPage extends EventTarget implements PageVisibility {
  visibilityState: DocumentVisibilityState = 'visible';
  show(visibilityState: DocumentVisibilityState): void {
    this.visibilityState = visibilityState;
    this.dispatchEvent(new Event('visibilitychange'));
  }
}
const canStore = (): Promise<boolean> => Promise.resolve(true);

/** A project of its own for each test, and windows that open it. */
function createProject() {
  projects += 1;
  const id = `prj-${String(projects).padStart(8, '0')}`;
  const open = async (
    store: () => Promise<boolean> = () => Promise.resolve(true),
    page: PageVisibility = new TestPage(),
  ) => {
    const told: string[] = [];
    const joined = await joinProject(
      id,
      {
        onWriter: (isWriter) => told.push(isWriter ? 'write' : 'stop'),
        onNews: () => told.push('news'),
        onRefused: (reason) => told.push(reason),
        handOver: () => {
          told.push('hand over');
          return store();
        },
      },
      page,
    );
    if (!joined.ok) throw new Error(joined.error.code);
    const seat = joined.value;
    leftovers.push(() => {
      seat.leave();
    });
    return { seat, told };
  };
  return { id, open };
}

/** A window that can crash, and that stays in the foreground whatever the page does. */
function openInWorker(id: string) {
  const worker = new Worker(new URL('./testing/seat-worker.ts', import.meta.url), {
    type: 'module',
    name: id,
  });
  const said: unknown[] = [];
  worker.addEventListener('message', ({ data }) => said.push(data));
  const crash = () => {
    worker.terminate();
  };
  leftovers.push(crash);
  return { said, crash };
}

/** Takes the next exception that nobody handles, before the test runner fails the run with it. */
function nextUnhandled(): Promise<unknown> {
  return new Promise((resolve) => {
    globalThis.addEventListener(
      'unhandledrejection',
      (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
        resolve(event.reason);
      },
      { capture: true, once: true },
    );
  });
}

const writers = (windows: readonly TestWindow[]): boolean[] =>
  windows.map(({ seat }) => seat.isWriter);

/** Until what other windows say must have arrived: they hear a message of the test itself. */
async function untilHeard(id: string): Promise<void> {
  const from = new BroadcastChannel(`scholion-project-${id}`);
  const to = new BroadcastChannel(`scholion-project-${id}`);
  const heard = new Promise((resolve) => {
    to.addEventListener('message', ({ data }) => {
      if (data === 'heard?') resolve(undefined);
    });
  });
  from.postMessage('heard?');
  await heard;
  from.close();
  to.close();
}

describe('STO-02 one window writes a project', () => {
  it('STO-02 the first one, and the others hear of what it stores', async () => {
    const { id, open } = createProject();
    const windows = [await open(), await open(), await open()];
    expect(writers(windows)).toEqual([true, false, false]);
    windows[0]?.seat.announce();
    await vi.waitFor(() => {
      expect(windows.map(({ told }) => told)).toEqual([[], ['news'], ['news']]);
    });
    await untilHeard(id);
    expect(writers(windows)).toEqual([true, false, false]);
  });

  it('STO-02 windows with other projects write theirs', async () => {
    const windows = [await createProject().open(), await createProject().open()];
    expect(writers(windows)).toEqual([true, true]);
  });

  it('STO-02 the one that has waited longest is next when the writer leaves', async () => {
    const { id, open } = createProject();
    const [first, second] = [await open(), await open()];
    // Of no effect, since it writes already.
    first.seat.takeOver();
    await untilHeard(id);
    const third = await open();
    first.seat.leave();
    expect(first.seat.isWriter).toBe(false);
    await vi.waitFor(() => {
      expect(second.told).toEqual(['write']);
    });
    expect(writers([second, third])).toEqual([true, false]);
    second.seat.leave();
    await vi.waitFor(() => {
      expect(third.told).toEqual(['write']);
    });
    third.seat.announce();
    await untilHeard(id);
    expect(first.told).toEqual([]);
  });

  it('STO-02 the next one writes when the writer has crashed', async () => {
    const { id, open } = createProject();
    const crashing = openInWorker(id);
    await vi.waitFor(() => {
      expect(crashing.said).toEqual(['writes']);
    });
    const next = await open();
    expect(next.seat.isWriter).toBe(false);
    crashing.crash();
    await vi.waitFor(() => {
      expect(next.told).toEqual(['write']);
    });
  });

  it('STO-02 one that asks is next, after the writer has stored its work', async () => {
    const { id, open } = createProject();
    let storeNow: () => void = () => undefined;
    const first = await open(
      () =>
        new Promise((resolve) => {
          storeNow = () => {
            resolve(true);
          };
        }),
    );
    const [second, third] = [await open(), await open()];
    second.seat.takeOver();
    await vi.waitFor(() => {
      expect(first.told).toEqual(['hand over']);
    });
    await untilHeard(id);
    // The last one counts. Twice, as people do when nothing happens at once.
    third.seat.takeOver();
    third.seat.takeOver();
    await untilHeard(id);
    expect(writers([first, second, third])).toEqual([true, false, false]);
    storeNow();
    await vi.waitFor(() => {
      expect(third.told).toEqual(['write']);
    });
    expect(writers([first, second, third])).toEqual([false, false, true]);
    expect(first.told).toEqual(['hand over', 'stop']);

    // The old writer waits like the others, and whoever has waited longest is next again.
    third.seat.leave();
    await vi.waitFor(() => {
      expect(writers([first, second])).toEqual([true, false]);
    });
  });

  it('STO-02 a writer that cannot store its work goes on writing, and the one that asked hears so', async () => {
    const { id, open } = createProject();
    let canStore = false;
    const first = await open(() => Promise.resolve(canStore));
    const [second, third] = [await open(), await open()];
    third.seat.takeOver();
    await vi.waitFor(() => {
      expect(third.told).toEqual(['unsaved']);
    });
    await untilHeard(id);
    expect(writers([first, second, third])).toEqual([true, false, false]);
    expect(first.told).toEqual(['hand over']);
    expect(second.told).toEqual([]);

    canStore = true;
    third.seat.takeOver();
    await vi.waitFor(() => {
      expect(third.told).toEqual(['unsaved', 'write']);
    });

    // It has had its answer, so that the next change is no refusal to it.
    first.seat.takeOver();
    await vi.waitFor(() => {
      expect(first.seat.isWriter).toBe(true);
    });
    await untilHeard(id);
    expect(third.told).toEqual(['unsaved', 'write', 'hand over', 'stop']);
  });

  it.each([true, false])(
    'STO-02 of two windows that ask at the same time, neither is left waiting (stored: %s)',
    async (isStored) => {
      const { open } = createProject();
      const first = await open(() => Promise.resolve(isStored));
      const [second, third] = [await open(), await open()];
      second.seat.takeOver();
      third.seat.takeOver();
      await vi.waitFor(() => {
        const told = [...second.told, ...third.told];
        expect(told.toSorted()).toEqual(isStored ? ['taken', 'write'] : ['unsaved', 'unsaved']);
      });
      expect(writers([first, second, third]).filter(Boolean)).toHaveLength(1);
    },
  );

  it('STO-02 a bug while storing does not lock the others out for good', async () => {
    const { open } = createProject();
    let store = (): Promise<boolean> => {
      throw new Error('a bug in the app');
    };
    const [first, second] = [await open(() => store()), await open()];
    const bug = nextUnhandled();
    second.seat.takeOver();
    expect(await bug).toEqual(new Error('a bug in the app'));
    await vi.waitFor(() => {
      expect(second.told).toEqual(['unsaved']);
    });
    expect(writers([first, second])).toEqual([true, false]);
    store = () => Promise.resolve(true);
    second.seat.takeOver();
    await vi.waitFor(() => {
      expect(second.told).toEqual(['unsaved', 'write']);
    });
  });

  it('STO-02 a window with a bug when it is to write leaves that to the next one', async () => {
    const { id, open } = createProject();
    const first = await open();
    const joined = await joinProject(id, {
      onWriter: (isWriter) => {
        if (isWriter) throw new Error('a bug in the app');
      },
      onNews: vi.fn(),
      onRefused: vi.fn(),
      handOver: vi.fn(),
    });
    const third = await open();
    const bug = nextUnhandled();
    first.seat.leave();
    expect(await bug).toEqual(new Error('a bug in the app'));
    await vi.waitFor(() => {
      expect(third.told).toEqual(['write']);
    });
    expect(joined).toMatchObject({ value: { isWriter: false } });
  });

  it('STO-02 a writer whose lock is stolen knows that it may not write', async () => {
    const { id, open } = createProject();
    const first = await open();
    let giveBack: () => void = () => undefined;
    void navigator.locks.request(
      `scholion-project-${id}`,
      { steal: true },
      () =>
        new Promise<void>((resolve) => {
          giveBack = resolve;
        }),
    );
    await vi.waitFor(() => {
      expect(first.told).toEqual(['stop']);
    });
    expect(first.seat.isWriter).toBe(false);
    giveBack();
    await vi.waitFor(() => {
      expect(first.told).toEqual(['stop', 'write']);
    });
  });

  it('STO-02 a writer that goes into the background stores and lets go, and writes again when it is back', async () => {
    const { id, open } = createProject();
    const [pageOne, pageTwo] = [new TestPage(), new TestPage()];
    const [first, second] = [await open(canStore, pageOne), await open(canStore, pageTwo)];
    pageOne.show('hidden');
    await vi.waitFor(() => {
      expect(second.told).toEqual(['write']);
    });
    expect(first.told).toEqual(['hand over', 'stop']);
    pageTwo.show('hidden');
    pageOne.show('visible');
    await vi.waitFor(() => {
      expect(first.told).toEqual(['hand over', 'stop', 'write']);
    });
    pageOne.show('hidden');
    // With both in the background nobody has the lock, which a browser could freeze with them.
    await vi.waitFor(async () => {
      const { held = [], pending = [] } = await navigator.locks.query();
      expect([...held, ...pending].filter(({ name }) => name?.endsWith(id))).toEqual([]);
    });
  });

  it('STO-02 a window that waits and goes into the background is passed over', async () => {
    const { open } = createProject();
    const page = new TestPage();
    const [first, second, third] = [await open(), await open(canStore, page), await open()];
    page.show('hidden');
    first.seat.leave();
    await vi.waitFor(() => {
      expect(third.told).toEqual(['write']);
    });
    expect(second.told).toEqual([]);
    third.seat.leave();
    page.show('visible');
    await vi.waitFor(() => {
      expect(second.told).toEqual(['write']);
    });
  });

  it('STO-02 a writer in the background that cannot store keeps its work and the seat', async () => {
    const { id, open } = createProject();
    const page = new TestPage();
    let isPossible = false;
    const first = await open(() => Promise.resolve(isPossible), page);
    const second = await open();
    page.show('hidden');
    await untilHeard(id);
    expect(writers([first, second])).toEqual([true, false]);
    // It has not asked, so nobody tells it anything.
    expect(second.told).toEqual([]);
    second.seat.takeOver();
    await vi.waitFor(() => {
      expect(second.told).toEqual(['unsaved']);
    });
    isPossible = true;
    second.seat.takeOver();
    await vi.waitFor(() => {
      expect(second.told).toEqual(['unsaved', 'write']);
    });
  });

  it('STO-02 a writer in the background that can store again hands over then', async () => {
    const { id, open } = createProject();
    const page = new TestPage();
    let isPossible = false;
    const first = await open(() => Promise.resolve(isPossible), page);
    const second = await open();
    page.show('hidden');
    await untilHeard(id);
    expect(writers([first, second])).toEqual([true, false]);
    isPossible = true;
    first.seat.announce();
    await vi.waitFor(() => {
      // The lock may arrive before the message.
      expect(second.told.toSorted()).toEqual(['news', 'write']);
    });
    expect(first.told).toEqual(['hand over', 'hand over', 'stop']);
  });

  it('STO-02 a writer that is back before it has stored hands over all the same', async () => {
    const { open } = createProject();
    const page = new TestPage();
    const { promise: stored, resolve: finish } = Promise.withResolvers<boolean>();
    const first = await open(() => stored, page);
    page.show('hidden');
    page.show('visible');
    finish(true);
    // It was told to stop, so it has to hear that it may go on.
    await vi.waitFor(() => {
      expect(first.told).toEqual(['hand over', 'stop', 'write']);
    });
  });

  it('STO-02 a window that opens in the background writes only once it is in front', async () => {
    const { id, open } = createProject();
    const page = new TestPage();
    page.show('hidden');
    const behind = await open(canStore, page);
    expect(behind.seat.isWriter).toBe(false);
    const worker = openInWorker(id);
    await vi.waitFor(() => {
      expect(worker.said).toEqual(['writes']);
    });
    worker.crash();
    page.show('visible');
    await vi.waitFor(() => {
      expect(behind.told).toEqual(['write']);
    });
  });

  it('STO-02 the page of a window tells when it is in the background', async () => {
    const { open } = createProject();
    const first = await open(canStore, document);
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => {
      expect(first.told).toEqual(['hand over', 'stop']);
    });
    visibility.mockRestore();
    document.dispatchEvent(new Event('visibilitychange'));
    await vi.waitFor(() => {
      expect(first.told).toEqual(['hand over', 'stop', 'write']);
    });
  });

  it('STO-02 the project is not left without a writer if the one that asked is gone', async () => {
    const { open } = createProject();
    const [first, second, third] = [await open(), await open(), await open()];
    third.seat.takeOver();
    third.seat.leave();
    await vi.waitFor(() => {
      expect(first.told).toContain('stop');
      expect(writers([first, second]).filter(Boolean)).toHaveLength(1);
    });
  });

  it.each([true, false])(
    'STO-02 a writer that leaves while it stores lets go when that is over (stored: %s)',
    async (isStored) => {
      const { id, open } = createProject();
      let finish: () => void = () => undefined;
      const stored = new Promise<boolean>((resolve) => {
        finish = () => {
          resolve(isStored);
        };
      });
      const [first, second] = [await open(() => stored), await open()];
      second.seat.takeOver();
      await vi.waitFor(() => {
        expect(first.told).toEqual(['hand over']);
      });
      first.seat.leave();
      expect(first.seat.isWriter).toBe(false);
      await untilHeard(id);
      // Longer than the lock takes to arrive where it is free.
      await createProject().open();
      expect(second.told).toEqual([]);
      finish();
      await vi.waitFor(() => {
        expect(second.told).toEqual(['write']);
      });
      expect(first.told).toEqual(['hand over']);
    },
  );

  it('STO-02 a window that has left says and hears nothing more', async () => {
    const { id, open } = createProject();
    const [first, second] = [await open(), await open()];
    second.seat.leave();
    second.seat.announce();
    second.seat.takeOver();
    second.seat.leave();
    first.seat.announce();
    await untilHeard(id);
    expect(first.told).toEqual([]);
    expect(second.told).toEqual([]);
  });

  it('STO-02 a window that leaves when it is just about to write holds up nobody', async () => {
    const { open } = createProject();
    const [first, second, third] = [await open(), await open(), await open()];
    // The lock is on its way already: its request can no longer be taken back.
    const abort = vi.spyOn(AbortController.prototype, 'abort').mockImplementation(function (
      this: AbortController,
    ) {
      Object.defineProperty(this.signal, 'aborted', { value: true });
    });
    second.seat.leave();
    abort.mockRestore();
    first.seat.leave();
    await vi.waitFor(() => {
      expect(third.told).toEqual(['write']);
    });
    expect(second.told).toEqual([]);
  });

  it('STO-02 a browser that gives no locks lets nobody write', async () => {
    const request = vi
      .spyOn(navigator.locks, 'request')
      .mockRejectedValue(new DOMException('blocked', 'SecurityError'));
    const events = { onWriter: vi.fn(), onNews: vi.fn(), onRefused: vi.fn(), handOver: vi.fn() };
    const joined = await joinProject(createProject().id, events);
    request.mockRestore();
    expect(joined).toEqual({ ok: false, error: { code: 'unavailable' } });
  });

  it('STO-02 what no window of the app says is ignored', async () => {
    const { id, open } = createProject();
    const windows = [await open(), await open()];
    const channel = new BroadcastChannel(`scholion-project-${id}`);
    for (const message of [null, 'wanted', { type: 'wanted' }, { type: 'steal', by: 'x' }]) {
      channel.postMessage(message);
    }
    await untilHeard(id);
    channel.close();
    expect(windows.map(({ told }) => told)).toEqual([[], []]);
    expect(writers(windows)).toEqual([true, false]);
  });
});
