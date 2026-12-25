import { useLingui } from '@lingui/react/macro';
import { APP_NAME } from '@scholion/core';
import { useEffect } from 'react';

/** The title of the page while a view is open: its heading and the name of the app, or the name alone. */
export function usePageTitle(heading?: string): void {
  const { t } = useLingui();
  const title =
    heading === undefined
      ? APP_NAME
      : t({
          message: `${heading} – ${APP_NAME}`,
          comment:
            'Title of the browser tab: the heading of the view, then the name of the app. Only the order and the sign between them can change',
        });
  useEffect(() => {
    document.title = title;
  }, [title]);
}
