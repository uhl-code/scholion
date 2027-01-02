// The views for an address that leads to nothing on this device.
import { Trans, useLingui } from '@lingui/react/macro';
import { ButtonLink, EmptyState } from '@scholion/ui';
import { usePageTitle } from './page-title.ts';

function ToStart() {
  return (
    <ButtonLink href="/">
      <Trans comment="Button on a page that has nothing to show; it leads to the first page of the app">
        Go to the start page
      </Trans>
    </ButtonLink>
  );
}

/** Until there are projects (M01-14a) and links to them (M01-19), every address of a project ends here. */
export function MissingProject() {
  const { t } = useLingui();
  const title = t({
    message: 'This project is not on this device',
    comment:
      'Heading of the page behind the address of a project that this browser does not have, such as a link from another device; also the title of the tab',
  });
  usePageTitle(title);
  return (
    <EmptyState title={title} action={<ToStart />}>
      <Trans comment="Below the heading “This project is not on this device”">
        Projects stay on the device and in the browser where they were written; this address works
        only there.
      </Trans>
    </EmptyState>
  );
}

export function UnknownAddress() {
  const { t } = useLingui();
  const title = t({
    message: 'There is no page at this address',
    comment:
      'Heading of the page behind an address that the app does not know; also the title of the tab',
  });
  usePageTitle(title);
  return (
    <EmptyState title={title} action={<ToStart />}>
      <Trans comment="Below the heading “There is no page at this address”">
        Perhaps a character is missing, or the link is out of date.
      </Trans>
    </EmptyState>
  );
}
