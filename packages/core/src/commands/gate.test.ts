// Who waits for a composition, with a composition and a clock made up for it.
import { describe, expect, it } from 'vitest';
import { FINISH_MS, Gate, LIMIT_MS, REST_MS } from './gate.ts';

/** A clock that only tests move. */
class FakeClock {
  time = 0;
  #timers = new Map<number, { at: number; run: () => void }>();
  #last = 0;

  readonly schedule = (run: () => void, ms: number): (() => void) => {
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

function start() {
  const clock = new FakeClock();
  const errors: unknown[] = [];
  const gate = new Gate(clock.schedule, (error) => void errors.push(error));
  const seen: string[] = [];
  const says = (what: string) => () => void seen.push(what);
  /** An editor that says at once that it has finished, as a browser does, or never does. */
  const compose = (isDeaf = false) => {
    const composition = gate.begin(() => {
      seen.push('finish');
      if (!isDeaf) composition.isOver();
    });
    return composition;
  };
  return { clock, gate, seen, says, compose, errors };
}

describe('the gate for compositions', () => {
  it('M01-02b lets everything through at once while nobody composes', () => {
    const { clock, gate, seen, says } = start();
    gate.whenQuiet(says('import'));
    gate.atOnce(says('button'));
    expect(seen).toEqual(['import', 'button']);
    expect(clock.count).toBe(0);
  });

  it('M01-02b keeps changes back until the composition is over, and then runs them in their order', () => {
    const { clock, gate, seen, says, compose } = start();
    const composition = compose();
    gate.whenQuiet(says('first'));
    gate.whenQuiet(says('second'));
    clock.pass(REST_MS - 1);
    expect(seen).toEqual([]);
    composition.isOver();
    expect(seen).toEqual(['first', 'second']);
    expect(clock.count).toBe(0);
    // What the editor says afterwards means nothing any more.
    composition.goesOn();
    composition.isOver();
    gate.whenQuiet(says('third'));
    expect(seen).toEqual(['first', 'second', 'third']);
  });

  it('M01-02b finishes the composition once the author pauses in it, if something waits', () => {
    const { clock, gate, seen, says, compose } = start();
    const composition = compose();
    clock.pass(LIMIT_MS * 2);
    expect(seen).toEqual([]);
    gate.whenQuiet(says('change'));
    for (let times = 0; times < 5; times++) {
      clock.pass(REST_MS - 1);
      composition.goesOn();
    }
    expect(seen).toEqual([]);
    clock.pass(REST_MS);
    expect(seen).toEqual(['finish', 'change']);
    expect(clock.count).toBe(0);
  });

  it('M01-02b lets nothing wait for longer than the limit, however busy the author is', () => {
    const { clock, gate, seen, says, compose } = start();
    let composition = compose();
    gate.whenQuiet(says('change'));
    for (let time = 0; time < LIMIT_MS - 1_000; time += 1_000) {
      clock.pass(1_000);
      composition.goesOn();
    }
    // A later change does not begin the wait anew.
    gate.whenQuiet(says('another'));
    expect(seen).toEqual([]);
    clock.pass(1_000);
    expect(seen).toEqual(['finish', 'change', 'another']);
    composition = compose();
    gate.whenQuiet(says('next'));
    clock.pass(1_000);
    expect(seen).toHaveLength(3);
    composition.isOver();
    expect(seen.at(-1)).toBe('next');
  });

  it('M01-02b finishes the composition for a button, which goes ahead of what waits', () => {
    const { gate, seen, says, compose } = start();
    compose();
    gate.whenQuiet(says('change'));
    gate.atOnce(says('button'));
    expect(seen).toEqual(['finish', 'button', 'change']);
  });

  it('M01-02b waits for the last letters of a composition that is being finished, but not for ever', () => {
    const { clock, gate, seen, says, compose } = start();
    const slow = compose(true);
    gate.atOnce(says('button'));
    gate.atOnce(says('second button'));
    gate.whenQuiet(says('change'));
    slow.goesOn();
    expect(seen).toEqual(['finish']);
    slow.isOver();
    expect(seen).toEqual(['finish', 'button', 'second button', 'change']);

    seen.length = 0;
    compose(true);
    gate.whenQuiet(says('change'));
    clock.pass(REST_MS + FINISH_MS - 1);
    expect(seen).toEqual(['finish']);
    clock.pass(1);
    expect(seen).toEqual(['finish', 'change']);
    expect(clock.count).toBe(0);
  });

  it('M01-02b takes a composition for broken off when another one begins', () => {
    const { clock, gate, seen, says, compose } = start();
    const lost = compose();
    gate.whenQuiet(says('change'));
    const next = compose();
    lost.isOver();
    expect(seen).toEqual([]);
    clock.pass(REST_MS - 1);
    lost.goesOn();
    clock.pass(1);
    expect(seen).toEqual(['finish', 'change']);
    next.isOver();
    expect(seen).toHaveLength(2);
  });

  it('M01-02b runs everything that waits, whatever one of them does', () => {
    const { clock, gate, seen, says, compose, errors } = start();
    const fails = (what: string) => () => {
      seen.push(what);
      throw new Error(what);
    };
    let composition = compose();
    gate.whenQuiet(fails('bad'));
    gate.whenQuiet(() => {
      gate.whenQuiet(says('from a task'));
      seen.push('task');
    });
    composition.isOver();
    expect(seen).toEqual(['bad', 'task', 'from a task']);

    // A button is not told what went wrong with something else.
    compose();
    gate.whenQuiet(fails('one'));
    gate.atOnce(fails('two'));
    expect(errors).toEqual(['bad', 'two', 'one'].map((what) => new Error(what)));

    // One that makes an editor compose again leaves the rest to wait for that.
    seen.length = 0;
    composition = compose();
    gate.whenQuiet(() => void compose());
    gate.whenQuiet(says('later'));
    composition.isOver();
    expect(seen).toEqual([]);
    clock.pass(REST_MS);
    expect(seen).toEqual(['finish', 'later']);

    // And not for longer than the limit either.
    seen.length = 0;
    composition = compose();
    gate.whenQuiet(() => void (composition = compose()));
    gate.whenQuiet(says('later'));
    for (let time = 0; time < LIMIT_MS; time += 1_000) {
      if (time === LIMIT_MS / 2) composition.isOver();
      composition.goesOn();
      clock.pass(1_000);
    }
    expect(seen).toEqual(['finish', 'later']);
  });

  it('M01-02b gives a composition its time that begins while another one is being finished', () => {
    const { clock, gate, seen, says, compose } = start();
    compose(true);
    gate.whenQuiet(says('change'));
    clock.pass(REST_MS);
    expect(seen).toEqual(['finish']);
    const next = compose();
    clock.pass(REST_MS - 1);
    next.goesOn();
    clock.pass(REST_MS - 1);
    expect(seen).toEqual(['finish']);
    clock.pass(1);
    expect(seen).toEqual(['finish', 'finish', 'change']);
  });

  it('M01-02b lets a button wait for no other composition, and nothing for more than a minute', () => {
    const { clock, gate, seen, says, compose } = start();
    compose(true);
    gate.atOnce(says('button'));
    clock.pass(100);
    compose();
    expect(seen).toEqual(['finish']);
    clock.pass(0);
    expect(seen).toEqual(['finish', 'finish', 'button']);

    // Nor for an editor that never says that it has finished, however often it begins anew.
    seen.length = 0;
    compose(true);
    gate.atOnce(says('button'));
    for (let time = 0; time < FINISH_MS; time += 250) {
      expect(seen).not.toContain('button');
      compose(true);
      clock.pass(250);
    }
    expect(seen.at(-1)).toBe('button');
    expect(clock.count).toBe(0);

    // With an author who never pauses.
    seen.length = 0;
    gate.whenQuiet(says('before'));
    let composition = compose(true);
    gate.whenQuiet(says('change'));
    for (let time = 0; time < LIMIT_MS + FINISH_MS; time += 500) {
      if (time % 4_000 === 0) composition = compose(true);
      composition.goesOn();
      clock.pass(500);
    }
    expect(seen.filter((what) => what !== 'finish')).toEqual(['before', 'change']);
    expect(clock.count).toBe(0);
  });

  it('M01-02b runs a command once although the editor fails to finish', () => {
    const { clock, gate, seen, says, errors } = start();
    gate.begin(() => {
      throw new Error('editor');
    });
    gate.atOnce(says('button'));
    expect(seen).toEqual(['button']);
    clock.pass(FINISH_MS);
    expect(seen).toEqual(['button']);
    expect(errors).toEqual([new Error('editor')]);
    expect(clock.count).toBe(0);
  });

  it('M01-02b waits again for a composition that goes on after all', () => {
    const { clock, gate, seen, says, compose } = start();
    const composition = compose(true);
    gate.atOnce(says('button'));
    clock.pass(FINISH_MS);
    expect(seen).toEqual(['finish', 'button']);
    composition.goesOn();
    gate.whenQuiet(says('change'));
    clock.pass(REST_MS - 1);
    expect(seen).toEqual(['finish', 'button']);
    composition.isOver();
    composition.goesOn();
    gate.whenQuiet(says('another'));
    expect(seen).toEqual(['finish', 'button', 'change', 'another']);
  });
});
