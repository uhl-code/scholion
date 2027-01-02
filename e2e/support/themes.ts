// The themes in which axe checks every view and the gallery is compared (docs/ux/accessibility.md,
// "Testing"): light, dark, both halves of high contrast, the colours of the system and the reading
// room, which no setting of the system brings about.
import type { Page } from '@playwright/test';

export const THEMES = [
  ['light', { colorScheme: 'light' }],
  ['dark', { colorScheme: 'dark' }],
  ['high contrast', { colorScheme: 'light', contrast: 'more' }],
  ['high contrast, dark', { colorScheme: 'dark', contrast: 'more' }],
  ['forced colours', { colorScheme: 'dark', forcedColors: 'active' }],
  ['reading room', { colorScheme: 'light', choice: 'reading-room' }],
] as const;

export type ThemeName = (typeof THEMES)[number][0];
type Theme = (typeof THEMES)[number][1];

/** Shows an open page in a theme: as the system asks for it, or as the user's choice of it does. */
export async function showTheme(page: Page, theme: Theme): Promise<void> {
  const { choice, ...media } = { choice: undefined, ...theme };
  await page.emulateMedia(media);
  if (choice === undefined) return;
  await page.evaluate((name) => {
    document.documentElement.setAttribute('data-theme', name);
  }, choice);
}
