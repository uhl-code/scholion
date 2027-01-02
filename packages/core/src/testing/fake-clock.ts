import type { Schedule } from '../commands/gate.ts';

/** A clock that only tests move. */
export class FakeClock {
  time = 0;
  #timers = new Map<number, { at: number; run: () => void }>();
  #last = 0;

  readonly schedule: Schedule = (run, ms) => {
    const id = ++this.#last;
    this.#timers.set(id, { at: this.time + ms, run });
    return () => void this.#timers.delete(id);
  };

  get count(): number {
    return this.#timers.size;
  }

  pass(ms: number): void {
    const end = this.time + ms;
    for (;;) {
      const due = [...this.#timers].filter(([, { at }]) => at <= end);
      const next = due.toSorted(([, one], [, two]) => one.at - two.at)[0];
      if (next === undefined) break;
      const [id, { at, run }] = next;
      this.#timers.delete(id);
      this.time = at;
      run();
    }
    this.time = end;
  }
}
