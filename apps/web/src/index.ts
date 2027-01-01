// Entry of the web app: the language first, so that no text ever appears in the wrong one.
import { availableLocales } from '@scholion/i18n';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app.tsx';
import { createAppRouter } from './routes.ts';
import { startLanguage } from './ui-language.ts';
import { watchUpdates } from './updates.ts';

// Not in the first stylesheet: Safari paints nothing as long as the page knows a font file that has not
// loaded (docs/ux/design-system.md#typefaces). Without them the stand-ins stay.
void import('@scholion/ui/fonts.css').catch(() => undefined);

const languages = availableLocales(__TEST_AIDS__);
// Not every browser offers it to every page, such as Firefox in private windows or a page on plain HTTP.
const updates =
  import.meta.env.PROD && 'serviceWorker' in navigator
    ? watchUpdates(navigator.serviceWorker)
    : undefined;
const root = document.getElementById('root');
if (root !== null) {
  const start = await startLanguage(languages);
  if (start === 'failed') {
    // Without messages the app has no text, so the page says so in words of its own.
    document.getElementById('not-loaded')?.classList.remove('appear-late');
  } else {
    const router = createAppRouter({
      devPages: __TEST_AIDS__
        ? {
            gallery: async () => (await import('./dev/gallery.tsx')).Gallery,
            storage: async () => (await import('./dev/storage.tsx')).StoragePage,
          }
        : undefined,
    });
    await router.load();
    createRoot(root).render(
      createElement(App, {
        router,
        languages,
        languageMissing: start === 'english-instead',
        updates,
      }),
    );
  }
}
