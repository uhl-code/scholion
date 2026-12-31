// The first part of /dev/storage: where the storage is, whether the browser keeps it, how much it has.
import { Button } from '@scholion/ui';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { type AppStorage, askToKeep, type StorageStatus, storageStatus } from '../storage.ts';
import { Section } from './parts.tsx';

const KEPT = {
  persistent: 'Yes. The browser has promised to keep it when space runs short.',
  'best-effort': 'Not promised. The browser may clear it when space runs short.',
  unknown: 'The browser does not say.',
} as const;

const WHY = {
  'no-https': 'This page did not come over HTTPS, so the browser lets it store nothing.',
  refused: 'The browser refuses to store files for this page, as Safari does in a private window.',
} as const;
const WAY_ON = {
  'no-https': 'Open the address with https:// at its start.',
  refused:
    'Open the page in a normal window. If this is one, allow the site to store data in the settings of the browser.',
} as const;

const megabytes = new Intl.NumberFormat('en', {
  style: 'unit',
  unit: 'megabyte',
  maximumFractionDigits: 1,
});
const size = (bytes: number | undefined): string =>
  bytes === undefined ? 'unknown' : megabytes.format(bytes / 1_000_000);

const space = ({ usage, quota }: StorageStatus): string =>
  usage === undefined && quota === undefined
    ? 'The browser does not say.'
    : `${size(usage)} used of about ${size(quota)}`;

function Fact({ name, children }: { readonly name: string; readonly children: ReactNode }) {
  return (
    <div className="mt-3">
      <dt className="text-ui-small font-medium">{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}

interface StatusProps {
  readonly storage: AppStorage;
  readonly onFound: (part: 'status', lines: readonly string[]) => void;
}

export function Status({ storage, onFound }: StatusProps) {
  const [status, setStatus] = useState<StorageStatus>();
  const [answer, setAnswer] = useState('');
  const show = useCallback(
    (found: StorageStatus) => {
      setStatus(found);
      onFound(
        'status',
        storage.place === 'memory'
          ? [`Place: memory of the page (${storage.reason})`]
          : ['Place: this browser', `Kept: ${found.persistence}`, `Space: ${space(found)}`],
      );
    },
    [storage, onFound],
  );
  useEffect(() => {
    void storageStatus(storage).then(show);
  }, [storage, show]);

  if (status === undefined) return null;
  if (storage.place === 'memory') {
    return (
      <Section title="Status">
        <p role="alert" className="mt-2 max-w-[560px]">
          {WHY[storage.reason]} What is written here stays in the memory of the page and is gone
          when the page closes. {WAY_ON[storage.reason]}
        </p>
      </Section>
    );
  }
  return (
    <Section title="Status">
      <dl className="max-w-[560px]">
        <Fact name="Place">The private storage of this browser, on this device</Fact>
        <Fact name="Kept">{KEPT[status.persistence]}</Fact>
        <Fact name="Space">{space(status)}</Fact>
      </dl>
      <p className="mt-3 max-w-[560px] text-ui-small text-ink-muted">
        Whatever it promises: a private window forgets everything when it closes, and Safari clears
        a site that has not been used for seven days, unless it is on the Home Screen.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <Button
          onPress={() => {
            setAnswer('Asked. Some browsers ask you in turn.');
            void askToKeep().then(async (isKept) => {
              show(await storageStatus(storage));
              setAnswer(isKept ? 'The browser keeps it.' : 'The browser did not promise it.');
            });
          }}
        >
          Ask the browser to keep it
        </Button>
        <p role="status" className="text-ui-small text-ink-muted">
          {answer}
        </p>
      </div>
    </Section>
  );
}
