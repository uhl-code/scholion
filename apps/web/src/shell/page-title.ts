import { APP_NAME } from '@scholion/core';
import { useEffect } from 'react';

/** The title of the page while a view is open: its heading and the name of the app, or the name alone. */
export function usePageTitle(heading?: string): void {
  useEffect(() => {
    document.title = heading === undefined ? APP_NAME : `${heading} – ${APP_NAME}`;
  }, [heading]);
}
