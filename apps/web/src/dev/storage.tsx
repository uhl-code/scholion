// The storage of this device at /dev/storage (M00-09l): where it is, whether the browser keeps it,
// whether it does what the app relies on, and how two windows share a project. For whoever checks a
// phone or a tablet, in English; the data-safety panel of the app comes with M01-16.
import { useCallback, useEffect, useState } from 'react';
import { usePageTitle } from '../shell/page-title.ts';
import { type AppStorage, openStorage } from '../storage.ts';
import { DeviceCheck } from './storage-check.tsx';
import { Report } from './storage-report.tsx';
import { Status } from './storage-status.tsx';
import { Windows } from './storage-windows.tsx';

/** One worker for the whole visit, as in the app. */
const opening = openStorage();

const PARTS = ['status', 'check', 'windows'] as const;
type Part = (typeof PARTS)[number];
type Lines = readonly string[];

export function StoragePage() {
  usePageTitle('Storage');
  const [found, setFound] = useState<Partial<Record<Part, Lines>>>({});
  const [storage, setStorage] = useState<AppStorage>();
  useEffect(() => {
    void opening.then(setStorage);
  }, []);
  const tell = useCallback((part: Part, lines: Lines) => {
    setFound((before) => ({ ...before, [part]: lines }));
  }, []);
  return (
    <div lang="en" className="px-[16px] pt-6 pb-16 tablet:px-[32px]">
      <h1 className="text-ui-heading">Storage</h1>
      <p className="mt-2 max-w-[560px] text-ink-muted">
        Where this device keeps what the app stores, and whether it does so reliably. Nothing leaves
        the device unless you copy the results.
      </p>
      {storage !== undefined && <Status storage={storage} onFound={tell} />}
      {storage?.place === 'browser' && (
        <>
          <DeviceCheck onFound={tell} />
          <Windows fs={storage.fs} onFound={tell} />
        </>
      )}
      <Report lines={PARTS.flatMap((part) => found[part] ?? [])} />
    </div>
  );
}
