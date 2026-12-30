import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import { joinProject, type ProjectSeat, type SeatEvents } from './project-seat.ts';

const step = fc.record({
  what: fc.constantFrom('open', 'open', 'leave', 'take over', 'take over'),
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

async function take(projectId: string, events: SeatEvents): Promise<ProjectSeat> {
  const joined = await joinProject(projectId, events);
  if (!joined.ok) throw new Error(joined.error.code);
  return joined.value;
}

let projects = 0;

it('STO-02 whatever windows do, never two write, one does in the end, and one that asks can', async () => {
  let handedOver = 0;
  await fc.assert(
    fc.property(
      fc.array(step, { minLength: 2, maxLength: 12 }),
      fc.nat({ max: 5 }),
      async (steps, last) => {
        projects += 1;
        const open: ProjectSeat[] = [];
        const writing = () => open.filter((seat) => seat.isWriter).length;
        /** All windows, also those that have left, which may still be storing. */
        const all: { seat?: ProjectSeat; isStoring: boolean }[] = [];
        let most = 0;
        const count = (): void => {
          const busy = all.filter(({ seat, isStoring }) => isStoring || seat?.isWriter === true);
          most = Math.max(most, busy.length);
        };
        let isStoringPossible = true;
        for (const { what, who, pause, storing, canStore } of steps) {
          const seat = open[who % Math.max(open.length, 1)];
          if (what === 'open' || seat === undefined) {
            const window: (typeof all)[number] = { isStoring: false };
            window.seat = await take(`prj-${String(projects)}`, {
              onWriter: count,
              onNews: () => undefined,
              onRefused: () => undefined,
              handOver: async () => {
                window.isStoring = true;
                await turns(storing);
                window.isStoring = false;
                return canStore || isStoringPossible;
              },
            });
            all.push(window);
            open.push(window.seat);
          } else if (what === 'leave') {
            open.splice(open.indexOf(seat), 1);
            seat.leave();
          } else {
            isStoringPossible = canStore;
            seat.takeOver();
          }
          count();
          await turns(pause);
        }

        // Everything said so far has arrived by then.
        await turnsUntil(() => writing() > 0);
        await turns(20);
        const inTheEnd = writing();
        isStoringPossible = true;
        const asking = open[last % Math.max(open.length, 1)];
        if (asking?.isWriter === false) {
          handedOver += 1;
          asking.takeOver();
          await turnsUntil(() => asking.isWriter);
        }
        const canTakeOver = open.find((seat) => seat.isWriter) === asking;
        for (const seat of open) seat.leave();
        expect({ most, inTheEnd, canTakeOver }).toEqual({
          most: 1,
          inTheEnd: Math.min(open.length, 1),
          canTakeOver: true,
        });
      },
    ),
  );
  expect(handedOver).toBeGreaterThan(10);
});
