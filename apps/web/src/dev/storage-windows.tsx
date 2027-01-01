// The third part of /dev/storage: how several windows share a project, one of them writing
// (docs/tech/storage-sync.md#one-window-writes), and what a browser does to a window in the
// background.
import { Button } from '@scholion/ui';
import { joinProject, type ProjectSeat, type VaultFS } from '@scholion/vault';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Section } from './parts.tsx';

/** No project of a user can have this name. */
const PROJECT = 'dev-storage';
const FILE = 'dev/handover';
/** A window that stores and answers takes less. */
const PATIENCE = 5_000;
/** Timers come every second in a window that is awake. */
const TICK = 1_000;
const HELD_UP = 5_000;

const clock = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

type Role = 'joining' | 'writes' | 'reads' | 'unavailable';
const ROLES: Readonly<Record<Role, string>> = {
  joining: 'Joining the test project …',
  writes: 'This window writes.',
  reads: 'Another window writes; this one reads.',
  unavailable: 'The browser gives no locks, so no window may write.',
};

/**
 * Says what the browser does to the window in the background: it freezes it, or only lets its timers
 * run once in a while.
 */
function watchBackground(log: (line: string) => void): () => void {
  let last = Date.now();
  const timer = setInterval(() => {
    const now = Date.now();
    if (now - last > HELD_UP) {
      log(`its timers stood still for ${String(Math.round((now - last) / 1000))} s`);
    }
    last = now;
  }, TICK);
  const listeners = {
    visibilitychange: () => {
      log(document.visibilityState === 'hidden' ? 'in the background' : 'in front');
    },
    // In Chromium only; the others say nothing of it.
    freeze: () => {
      log('the browser freezes this window');
    },
    resume: () => {
      log('the browser lets this window go on');
    },
  };
  for (const [name, listener] of Object.entries(listeners)) {
    document.addEventListener(name, listener);
  }
  return () => {
    clearInterval(timer);
    for (const [name, listener] of Object.entries(listeners)) {
      document.removeEventListener(name, listener);
    }
  };
}

interface WindowsProps {
  readonly fs: VaultFS;
  readonly onFound: (part: 'windows', lines: readonly string[]) => void;
}

export function Windows({ fs, onFound }: WindowsProps) {
  const [role, setRole] = useState<Role>('joining');
  const [lines, setLines] = useState<readonly string[]>([]);
  const seat = useRef<ProjectSeat>(undefined);
  const waiting = useRef<ReturnType<typeof setTimeout>>(undefined);

  const log = useCallback((line: string) => {
    const entry = `${clock.format(new Date())} ${line}`;
    setLines((before) => [...before, entry]);
  }, []);
  useEffect(() => {
    onFound('windows', lines.length === 0 ? [] : ['Windows:', ...lines]);
  }, [lines, onFound]);

  useEffect(() => {
    let hasLeft = false;
    const settle = (next: Role, line: string): void => {
      clearTimeout(waiting.current);
      if (hasLeft) return;
      setRole(next);
      log(line);
    };
    const stopWatching = watchBackground(log);
    void joinProject(PROJECT, {
      onWriter: (isWriter) => {
        settle(isWriter ? 'writes' : 'reads', isWriter ? 'writes from now on' : 'has handed over');
      },
      async handOver() {
        const start = performance.now();
        const written = await fs.write(FILE, new Uint8Array(100_000), 'replace');
        const time = `${String(Math.round(performance.now() - start))} ms`;
        log(written.ok ? `stored in ${time}, to hand over` : `cannot store: ${written.error.code}`);
        await fs.remove(FILE);
        return written.ok;
      },
      onRefused: (reason) => {
        settle(
          'reads',
          reason === 'taken' ? 'another window writes now' : 'the writer cannot store its work',
        );
      },
      onNews: () => {
        log('hears that there is something new');
      },
    }).then((joined) => {
      if (!joined.ok) {
        settle('unavailable', 'no locks');
        return;
      }
      if (hasLeft) {
        joined.value.leave();
        return;
      }
      seat.current = joined.value;
      settle(
        joined.value.isWriter ? 'writes' : 'reads',
        joined.value.isWriter ? 'opened and writes' : 'opened and reads',
      );
    });
    return () => {
      hasLeft = true;
      stopWatching();
      clearTimeout(waiting.current);
      seat.current?.leave();
      seat.current = undefined;
    };
  }, [fs, log]);

  const askToWrite = (): void => {
    log('asks to write');
    clearTimeout(waiting.current);
    waiting.current = setTimeout(() => {
      log(`no answer for ${String(PATIENCE / 1000)} s`);
    }, PATIENCE);
    seat.current?.takeOver();
  };
  const tellOthers = (): void => {
    seat.current?.announce();
    log('says that there is something new');
  };

  return (
    <Section title="Two windows">
      <p className="mt-2 max-w-[560px] text-ink-muted">
        Open this page a second time, in another tab. Only the tab in front writes: one that goes
        into the background stores and hands over. Stay in the second tab for a few minutes, then go
        back to the first one: it should write again at once. Side by side, press “Write in this
        window” instead.
      </p>
      <p role="status" className="mt-4 font-medium">
        {ROLES[role]}
      </p>
      {(role === 'writes' || role === 'reads') && (
        // One button that changes, so that the focus stays where it was after a take-over.
        <div className="mt-4">
          <Button onPress={role === 'writes' ? tellOthers : askToWrite}>
            {role === 'writes' ? 'Tell the others' : 'Write in this window'}
          </Button>
        </div>
      )}
      {lines.length > 0 && (
        <ol aria-label="What happened" className="mt-4 text-ui-small tabular-nums">
          {lines.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ol>
      )}
    </Section>
  );
}
