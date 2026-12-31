// The second part of /dev/storage: whether the browser's storage does on this device what the app
// relies on (docs/tech/storage-sync.md#what-every-adapter-promises).
import {
  canCheckDevice,
  type CheckResult,
  DEVICE_CHECKS,
  findNameRules,
  runDeviceCheck,
  takeDevice,
} from '@scholion/vault/device-check';
import checkWorker from '@scholion/vault/device-check-worker?worker&url';
import { Button } from '@scholion/ui';
import { HardDrive } from 'lucide-react';
import { useState } from 'react';
import { scriptAddress } from '../script-address.ts';
import { Section } from './parts.tsx';

const workerAddress = scriptAddress('storage-check-worker', checkWorker);
const startWorker = (name: string): Worker => new Worker(workerAddress, { type: 'module', name });

const NAMES = [
  ['Upper and lower case', 'tellsCase'],
  ['Letters with an accent, in one piece or two', 'tellsNormalization'],
] as const;

async function namesOnDevice(): Promise<readonly string[]> {
  try {
    const rules = await findNameRules();
    return NAMES.map(
      ([what, rule]) => `${what}: ${rules[rule] ? 'different names' : 'the same name'}`,
    );
  } catch (error) {
    return [`Names: ${String(error)}`];
  }
}

const DONE_TEXT = 'The storage keeps every promise on this device.';

interface DeviceCheckProps {
  readonly onFound: (part: 'check', lines: readonly string[]) => void;
}

export function DeviceCheck({ onFound }: DeviceCheckProps) {
  const [running, setRunning] = useState(false);
  const [done, setDone] = useState<readonly CheckResult[]>([]);
  const [names, setNames] = useState<readonly string[]>([]);
  const broken = done.filter(({ problem }) => problem !== undefined);
  const isOver = !running && done.length > 0;

  const run = async (): Promise<void> => {
    setRunning(true);
    setNames([]);
    setDone([]);
    const results: CheckResult[] = [];
    const found = await takeDevice(async () => {
      for (const check of DEVICE_CHECKS) {
        results.push(await runDeviceCheck(check, startWorker));
        setDone([...results]);
      }
      return namesOnDevice();
    });
    setNames(found);
    setRunning(false);
    const problems = results.flatMap(({ name, problem }) =>
      problem === undefined ? [] : [`BROKEN ${name}: ${problem}`],
    );
    const seconds = results.reduce((sum, { milliseconds }) => sum + milliseconds, 0) / 1000;
    onFound('check', [
      `Check: ${String(results.length - problems.length)} of ${String(results.length)} promises kept, ${seconds.toFixed(1)} s`,
      ...problems,
      ...found,
    ]);
  };

  if (!canCheckDevice()) {
    return (
      <Section title="Check">
        <p className="mt-2 max-w-[560px]">
          This version of the browser lacks something that the check needs. The app needs less.
        </p>
      </Section>
    );
  }
  return (
    <Section title="Check">
      <p className="mt-2 max-w-[560px] text-ink-muted">
        Writes, replaces, interrupts and removes files as the app does, in folders of its own that
        are gone afterwards, or with the next check if the page is closed in the middle. It takes up
        to a minute; keep this page in front.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <Button
          kind="primary"
          icon={<HardDrive />}
          loading={running ? 'Checking the storage' : undefined}
          onPress={() => {
            void run();
          }}
        >
          Check the storage
        </Button>
        {running && (
          <p className="text-ui-small text-ink-muted">
            {done.length} of {DEVICE_CHECKS.length}
          </p>
        )}
        <p role="status">
          {isOver &&
            (broken.length === 0
              ? DONE_TEXT
              : `The storage breaks ${String(broken.length)} of ${String(done.length)} promises.`)}
        </p>
      </div>
      {isOver && (
        <ul className="mt-4 max-w-[560px] text-ui-small">
          {broken.map(({ name, problem }) => (
            <li key={name} className="mt-2 wrap-anywhere">
              <strong className="font-medium">{name}</strong>: {problem}
            </li>
          ))}
          {names.map((line) => (
            <li key={line} className="mt-2">
              {line}
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
