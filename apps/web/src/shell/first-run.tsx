import { Trans } from '@lingui/react/macro';
import { usePageTitle } from './page-title.ts';

/**
 * The page before the first project (docs/ux/onboarding-and-help.md#first-run). The question is a
 * heading until M01-05 makes it the line to write in: what someone typed here could not be kept.
 */
export function FirstRun() {
  usePageTitle();
  return (
    // The margins do not grow with the text, which needs the room on a small phone.
    <div className="flex flex-1 flex-col px-[16px] wrap-break-word tablet:px-[32px]">
      <div className="mx-auto flex w-full max-w-[760px] flex-1 flex-col justify-center py-10">
        {/* The block stands a little above the middle of the page, where the eye looks for it. */}
        <div className="pb-8">
          {/* Never larger than 15 % of the window, or a long word breaks at 320 px and twice the size. */}
          <h1 className="font-writing text-write-question text-[length:min(var(--text-write-question),15vw)] tracking-[-0.01em] text-balance text-ink-muted tablet:max-w-[24ch]">
            <Trans comment="The one large line on the first page, where the author later writes the research question of a new project">
              What question should this work answer?
            </Trans>
          </h1>
          <p className="mt-6 text-ui-body text-pretty text-ink-muted">
            <Trans comment="Under the question on the first page, as long as the app cannot keep any text yet">
              Writing is not possible yet: this is an early preview of the app.
            </Trans>
          </p>
        </div>
      </div>
      <p className="pb-6 text-center text-ui-small text-ink-muted">
        <Trans comment="Quiet line on the first page; “this device” is the visitor’s own computer or phone">
          No account. Everything stays on this device.
        </Trans>
      </p>
    </div>
  );
}
