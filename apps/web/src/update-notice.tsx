import { Trans, useLingui } from '@lingui/react/macro';
import { Button, IconButton, Menu } from '@scholion/ui';
import { CircleArrowUp } from 'lucide-react';
import { useEffect, useState, useSyncExternalStore } from 'react';
import type { Updates } from './updates.ts';

/** A status that has its text from the start is not read, so the text comes a moment later. */
const SAID_AFTER = 1000;
/** Then it goes: another language would have it read once more, and the button says the same. */
const SILENT_AFTER = 11_000;

/** Whether the status has its text: once, for a while. */
function useSaidOnce(isReady: boolean): boolean {
  const [isSaid, setIsSaid] = useState(false);
  useEffect(() => {
    if (!isReady) return;
    const timers = [
      setTimeout(setIsSaid, SAID_AFTER, true),
      setTimeout(setIsSaid, SILENT_AFTER, false),
    ];
    return () => {
      timers.forEach(clearTimeout);
    };
  }, [isReady]);
  return isSaid;
}

/**
 * “Update app” in the bar, once a newer version of the app has arrived. Nothing reloads before the
 * user presses it (PLT-05). It takes free room of the bar, so nothing moves: words where the bar has
 * 35 rem for its content (at the usual size of text from a small tablet up), and an icon where it has
 * less. No finger ever sees what an icon is called, so that one opens a menu with the words.
 */
export function UpdateNotice({ updates }: { readonly updates: Updates }) {
  const { t } = useLingui();
  const isReady = useSyncExternalStore(updates.subscribe, updates.isReady);
  const isSaid = useSaidOnce(isReady);
  const update = t({
    message: 'Update app',
    comment:
      'Button in the bar of the app: a newer version of the app has been loaded in the background and starts when this is pressed',
  });
  const available = t({
    message: 'Update available',
    comment:
      'Name of an icon button in the bar of the app on a phone; it opens a menu with “Update app”',
  });
  return (
    <>
      {/* Also read while a list or a dialog is open, for which React Aria silences the page. */}
      <p role="status" data-live-announcer="true" className="sr-only">
        {isSaid && (
          <Trans comment="Read out by screen readers when the button “Update app” appears in the bar">
            An update of the app is ready.
          </Trans>
        )}
      </p>
      {isReady && (
        <>
          <div className="@max-[35rem]:hidden">
            <Button kind="quiet" size="compact" icon={<CircleArrowUp />} onPress={updates.reload}>
              {update}
            </Button>
          </div>
          <div className="@min-[35rem]:hidden">
            <Menu
              label={available}
              align="end"
              trigger={
                <IconButton label={available}>
                  <CircleArrowUp />
                </IconButton>
              }
              groups={[[{ id: 'update', label: update, onAction: updates.reload }]]}
            />
          </div>
        </>
      )}
    </>
  );
}
