import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import {
  joinProject,
  type PageVisibility,
  type ProjectSeat,
  type SeatEvents,
} from './project-seat.ts';

const step = fc.record({
  what: fc.constantFrom('open', 'open', 'leave', 'take over', 'take over', 'turn', 'turn'),
  who: fc.nat({ max: 5 }),
  /** Turns of the event loop before the next step. */
  pause: fc.nat({ max: 4 }),
  /** Turns a writer takes to store its work, and whether it can. */
  storing: fc.nat({ max: 3 }),
  canStore: fc.oneof({ weight: 9, arbitrary: fc.constant(true) }, fc.constant(false)),
});

/** One turn of the event loop, without the millisecond that a timer takes at least. */
function nextTurn(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(undefined);
  });
}
async function turns(count: number): Promise<void> {
  for (let turn = 0; turn < count; turn += 1) await nextTurn();
}

async function turnsUntil(isDone: () => boolean): Promise<void> {
  for (let turn = 0; turn < 100 && !isDone(); turn += 1) await nextTurn();
}

/** A window of its own, which can go into the background and come back. */
class TestPage extends EventTarget implements PageVisibility {
  visibilityState: DocumentVisibilityState = 'visible';
  turn(): void {
    this.visibilityState = this.visibilityState === 'visible' ? 'hidden' : 'visible';
    this.dispatchEvent(new Event('visibilitychange'));
  }
}

interface TestWindow {
  readonly seat: ProjectSeat;
  readonly page: TestPage;
}

async function take(
  projectId: string,
  events: SeatEvents,
  page: PageVisibility,
): Promise<ProjectSeat> {
  const joined = await joinProject(projectId, events, page);
  if (!joined.ok) throw new Error(joined.error.code);
  return joined.value;
}

let projects = 0;

it('STO-02 whatever windows do, never two write, one in front does in the end, and one that asks can', async () => {
  let handedOver = 0;
  await fc.assert(
    fc.property(
      fc.array(step, { minLength: 2, maxLength: 12 }),
      fc.nat({ max: 5 }),
      async (steps, last) => {
        projects += 1;
        const open: TestWindow[] = [];
        const inFront = () => open.filter(({ page }) => page.visibilityState === 'visible');
        const writer = () => open.find(({ seat }) => seat.isWriter);
        /** All windows, also those that have left, which may still be storing. */
        const all: { seat?: ProjectSeat; isStoring: boolean; canStore: boolean }[] = [];
        let most = 0;
        const count = (): void => {
          const busy = all.filter(({ seat, isStoring }) => isStoring || seat?.isWriter === true);
          most = Math.max(most, busy.length);
        };
        let isStoringPossible = true;
        for (const { what, who, pause, storing, canStore } of steps) {
          const chosen = open[who % Math.max(open.length, 1)];
          if (what === 'open' || chosen === undefined) {
            const window: (typeof all)[number] = { isStoring: false, canStore: true };
            const page = new TestPage();
            // One in six opens behind the others, as a link in a new tab does.
            if (who === 0) page.turn();
            const events: SeatEvents = {
              onWriter: count,
              onNews: () => undefined,
              onRefused: () => undefined,
              handOver: async () => {
                window.isStoring = true;
                await turns(storing);
                window.isStoring = false;
                window.canStore = canStore || isStoringPossible;
                return window.canStore;
              },
            };
            const seat = await take(`prj-${String(projects)}`, events, page);
            window.seat = seat;
            all.push(window);
            open.push({ seat, page });
          } else if (what === 'leave') {
            open.splice(open.indexOf(chosen), 1);
            chosen.seat.leave();
          } else {
            isStoringPossible = canStore;
            if (what === 'turn') chosen.page.turn();
            else chosen.seat.takeOver();
          }
          count();
          await turns(pause);
        }

        // Everything said so far has arrived by then.
        await turnsUntil(() => writer() !== undefined);
        await turns(20);
        const settled = writer();
        const work = all.find(({ seat }) => seat === settled?.seat);
        // Behind others, only a window that cannot store its work goes on writing.
        const isRightOne =
          settled === undefined
            ? inFront().length === 0
            : settled.page.visibilityState === 'visible' || work?.canStore === false;
        isStoringPossible = true;
        const asking = inFront()[last % Math.max(inFront().length, 1)];
        if (asking?.seat.isWriter === false) {
          handedOver += 1;
          asking.seat.takeOver();
          await turnsUntil(() => asking.seat.isWriter);
        }
        const canTakeOver = asking === undefined || writer() === asking;
        for (const { seat } of open) seat.leave();
        expect({ isOneAtMost: most <= 1, isRightOne, canTakeOver }).toEqual({
          isOneAtMost: true,
          isRightOne: true,
          canTakeOver: true,
        });
      },
    ),
  );
  expect(handedOver).toBeGreaterThan(10);
});
