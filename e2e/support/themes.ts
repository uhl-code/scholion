// The themes in which axe checks every view and the gallery is compared (docs/ux/accessibility.md,
// "Testing"): light, dark, both halves of high contrast and the colours of the system.
export const THEME_MEDIA = [
  ['light', { colorScheme: 'light' }],
  ['dark', { colorScheme: 'dark' }],
  ['high contrast', { colorScheme: 'light', contrast: 'more' }],
  ['high contrast, dark', { colorScheme: 'dark', contrast: 'more' }],
  ['forced colours', { colorScheme: 'dark', forcedColors: 'active' }],
] as const;
