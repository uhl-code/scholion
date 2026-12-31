// The last part of /dev/storage: everything the page has found out, as text to send to whoever asked
// for it.
import { Button } from '@scholion/ui';
import { Copy } from 'lucide-react';
import { useState } from 'react';
import { Section } from './parts.tsx';

/** False where the browser refuses, or has no clipboard for the page, as without HTTPS. */
async function copy(text: string): Promise<boolean> {
  const { clipboard } = navigator as { readonly clipboard?: Clipboard };
  if (clipboard === undefined) return false;
  return clipboard.writeText(text).then(
    () => true,
    () => false,
  );
}

export function Report({ lines }: { readonly lines: readonly string[] }) {
  const text = [navigator.userAgent, ...lines].join('\n');
  const [outcome, setOutcome] = useState('');
  return (
    <Section title="Results">
      <pre className="mt-2 max-w-[720px] rounded-control border border-line bg-vellum p-3 text-ui-small whitespace-pre-wrap wrap-anywhere">
        {text}
      </pre>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <Button
          icon={<Copy />}
          onPress={() => {
            void copy(text).then((isCopied) => {
              setOutcome(
                isCopied
                  ? 'Copied.'
                  : 'The browser does not allow it. Select the text above and copy it.',
              );
            });
          }}
        >
          Copy results
        </Button>
        <p role="status" className="text-ui-small text-ink-muted">
          {outcome}
        </p>
      </div>
    </Section>
  );
}
